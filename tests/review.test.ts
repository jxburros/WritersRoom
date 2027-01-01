import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { openRoom } from '../src/api/index.js';
import type { Room } from '../src/api/room.js';
import { agentActor, parseArgs } from '../src/cli.js';
import { Engine } from '../src/core/engine.js';
import { ACTION_TOOL, McpServer } from '../src/mcp.js';
import { RoomError } from '../src/core/util.js';
import { actor, cleanUp, share, tempDir } from './helpers.js';
import { letterPlan, letterScene } from './fixtures.js';

/**
 * Faults that an independent review of the engine found after the acceptance
 * suite passed. Each test is the scenario in which one of them showed.
 */

afterEach(() => { vi.restoreAllMocks(); cleanUp(); });
const ann = actor('Ann');
const wes = actor('Wes', ['writer']);
const rev = actor('Rev', ['reviewer']);
const both = actor('Dee', ['writer', 'planner', 'reviewer']);
const code = (run: () => unknown): string => { try { run(); } catch (error) { if (error instanceof RoomError) return error.code; throw error; } return 'ok'; };
const item = (room: Room, scene: string, id: string, who = ann) => room.call(who, 'validate', { scenes: [scene], include_passing: true }).findings.find((finding: any) => finding.item === id);

function kitchen(): Room {
  const room = openRoom(tempDir());
  room.call(ann, 'put_records', { records: [
    { type: 'object', id: 'cal', kind: 'person', name: 'Cal' }, { type: 'object', id: 'jamie', kind: 'person', name: 'Jamie' }, { type: 'object', id: 'noah', kind: 'person', name: 'Noah' },
    { type: 'object', id: 'letter', kind: 'item', name: 'The letter', scanName: false }, { type: 'object', id: 'twin', kind: 'secret', name: 'The twin', description: 'Cal has one.', scanName: false },
    { type: 'scene', id: 's1', order: 1 }, { type: 'scene', id: 's2', order: 2 },
    { type: 'contract', scene: 's1', requirements: [{ id: 'there', target: 'cal', predicate: 'physically_present' }] },
  ] });
  room.call(ann, 'import_text', { scene: 's1', text: 'Cal entered the kitchen.' });
  return room;
}

describe('the state and the journal', () => {
  it('a record changed twice in one request is one version, and its history can be walked', () => {
    const room = openRoom(tempDir());
    letterPlan(room, ann);
    const versions = room.engine.history('s14');
    expect(versions.every((version) => version.prev !== version.rev)).toBe(true);
    room.call(ann, 'import_text', { scene: 's14', text: 'One.' });
    room.call(ann, 'branches', { action: 'create', name: 'alt' });
    room.call(ann, 'put_records', { records: [{ id: 's14', title: 'Changed' }], branch: 'alt' });
    expect(room.call(ann, 'branches', { action: 'compare', name: 'alt' }).records.map((record: any) => record.id)).toEqual(['s14']);
    expect(room.call(ann, 'get_history', { id: 's14' }).versions.length).toBeGreaterThan(1);
    expect(room.call(ann, 'branches', { action: 'merge', name: 'alt' }).records).toBe(1);
  });

  it('a change that could not be saved is not part of the project, here or anywhere', () => {
    const dir = tempDir();
    const engine = new Engine(dir);
    engine.write(ann, [{ op: 'create', type: 'object', id: 'one', data: {} }]);
    const real = fs.writeFileSync;
    const spy = vi.spyOn(fs, 'writeFileSync').mockImplementation((...args: any[]) => { if (String(args[0]).includes('journal')) throw Object.assign(new Error('no space left'), { code: 'ENOSPC' }); return (real as any)(...args); });
    expect(() => engine.write(ann, [{ op: 'create', type: 'object', id: 'ghost', data: {} }])).toThrow('no space');
    spy.mockRestore();
    engine.write(ann, [{ op: 'create', type: 'object', id: 'two', data: {} }]);
    const other = new Engine(dir);
    expect(other.branch().get('ghost')).toBeUndefined();
    expect(other.log().map((entry) => entry.id)).toEqual(engine.log().map((entry) => entry.id));
    expect(other.branch().all('object').map((one) => one.id).sort()).toEqual(['one', 'two']);
  });

  it('sets aside a file it cannot use, and puts back one of its own that was removed', () => {
    const dir = tempDir();
    const engine = new Engine(dir);
    engine.write(ann, [{ op: 'create', type: 'object', id: 'one', data: {} }]);
    const journal = path.join(dir, 'journal');
    fs.writeFileSync(path.join(journal, 'zzzz-0001.jsonl'), `${JSON.stringify({ wr: 1, writer: 'zzzz', segment: 1 })}\n${JSON.stringify({ writer: 'zzzz', n: 1, ops: [null] })}\n`);
    fs.writeFileSync(path.join(journal, 'yyyy-0001.jsonl'), `${JSON.stringify({ wr: 1, writer: 'yyyy', segment: 1, sealed: true, check: 'anything' })}\n~AAAA\n`);
    expect(() => engine.sync()).not.toThrow();
    const again = new Engine(dir);
    expect(again.branch().get('one')).toBeDefined();
    expect([...again.journal.problems.keys()].sort()).toEqual(['yyyy-0001.jsonl', 'zzzz-0001.jsonl']);
    // A project that is sealed throughout is still refused without its key.
    const sealed = tempDir('sealed');
    new Engine(sealed, { seal: 'k' }).write(ann, [{ op: 'create', type: 'object', id: 'one', data: {} }]);
    expect(() => new Engine(sealed)).toThrow('sealed');

    const [own] = fs.readdirSync(journal).filter((name) => name.startsWith(engine.journal.writer));
    fs.rmSync(path.join(journal, own!));
    engine.sync();
    expect(new Engine(dir).branch().get('one')).toBeDefined();
  });

  it('a request under a key that did not go through can be sent again under it', () => {
    const room = openRoom(tempDir());
    const ids = letterScene(room, ann);
    // Refused at the gate: nothing was done, so sending it again is not a replay of a success.
    expect(code(() => room.call(wes, 'commit_change', { scene: 's14', revision: ids.revision }, { key: 'k1' }))).toBe('unresolved_gate');
    expect(code(() => room.call(wes, 'commit_change', { scene: 's14', revision: ids.revision }, { key: 'k1' }))).toBe('unresolved_gate');
    expect(room.call(ann, 'get_records', { type: 'change' }).records).toEqual([]);

    // Lost to a change made on another copy at the same time: the notice says to send it again, and that works.
    const [a, b] = [tempDir('a'), tempDir('b')];
    const left = openRoom(a);
    left.call(ann, 'put_records', { records: [{ type: 'object', id: 'cal', kind: 'person', name: 'Cal' }] });
    share(a, b);
    const right = openRoom(b);
    left.call(ann, 'put_records', { records: [{ id: 'cal', name: 'Caleb' }] }, { key: 'rename' });
    right.call(ann, 'put_records', { records: [{ id: 'cal', name: 'Calum' }] }, { key: 'rename-too' });
    share(a, b);
    const lost = [left, right].find((room) => (room.call(ann, 'get_project', {}).notices ?? []).length)!;
    const mine = lost === left ? ['Caleb', 'rename'] : ['Calum', 'rename-too'];
    const fresh = openRoom(lost.dir);
    expect(fresh.call(ann, 'put_records', { records: [{ id: 'cal', name: mine[0] }] }, { key: mine[1] })).toMatchObject({ ok: true });
    expect(fresh.call(ann, 'get_records', { ids: ['cal'] }).records[0].data.name).toBe(mine[0]);
  });

  it('a reviewer can look at a draft of a reserved scene, and a reservation extended by a coordinator stays its holder\u2019s', () => {
    const room = kitchen();
    const work = room.call(wes, 'claim_work', { scenes: ['s1'] }).assignment.id;
    const draft = room.call(wes, 'submit_draft', { scene: 's1', assignment: work, text: 'Cal entered the kitchen and sat.', partial: true });
    expect(room.call(rev, 'get_coverage', { scene: 's1', revision: draft.revision }).items).toHaveLength(1);
    expect(room.call(rev, 'validate', { scenes: ['s1'], revision: draft.revision }).findings.length).toBeGreaterThan(0);
    room.call(actor('Cora', ['coordinator'], 'human'), 'claim_work', { assignment: work, minutes: 90 });
    expect(room.call(wes, 'submit_draft', { scene: 's1', assignment: work, text: 'Cal entered the kitchen and stood.', partial: true }).ok).toBe(true);
    expect(code(() => room.call(actor('Yan', ['writer']), 'submit_draft', { scene: 's1', text: 'Mine now.' }))).toBe('leased');
    // A finished draft is nobody's to keep.
    room.call(wes, 'submit_draft', { scene: 's1', assignment: work, text: 'Cal entered the kitchen and stood there.' });
    expect(room.call(actor('Yan', ['writer']), 'submit_draft', { scene: 's1', text: 'Mine now.' }).ok).toBe(true);
    expect(() => room.call(actor('Cora', ['coordinator'], 'human'), 'claim_work', { assignment: work })).toThrow('handed this in');
  });

  it('a merge takes every record that differs, however many', () => {
    const room = openRoom(tempDir());
    room.call(ann, 'put_records', { records: [{ type: 'scene', id: 's1' }] });
    room.call(ann, 'import_text', { scene: 's1', text: 'Before.' });
    room.call(ann, 'branches', { action: 'create', name: 'alt' });
    room.call(ann, 'put_records', { records: Array.from({ length: 320 }, (_, index) => ({ type: 'object', id: `thing-${index}`, kind: 'item', name: `Thing ${index}`, scanName: false })), branch: 'alt' });
    room.call(ann, 'import_text', { scene: 's1', text: 'After.', branch: 'alt' });
    expect(room.call(ann, 'branches', { action: 'compare', name: 'alt' })).toMatchObject({ total: 322 });
    const merge = room.call(ann, 'branches', { action: 'merge', name: 'alt' });
    expect(merge.records).toBe(322);
    room.call(ann, 'commit_change', { change: merge.change });
    expect(room.call(ann, 'read_scene', { scene: 's1' }).blocks[0].text).toBe('After.');
  });
});

describe('who may judge what', () => {
  it('only a reviewer gives or changes a verdict, and never on their own evidence, however it got stale', () => {
    const room = kitchen();
    const link = room.call(wes, 'add_links', { scene: 's1', links: [{ target: 'cal', relation: 'enters', quote: 'Cal entered' }] }).links[0].id;
    room.call(rev, 'review_link', { links: [link], disposition: 'accept' });
    expect(item(room, 's1', 'there').outcome).toBe('pass');
    // A writer cannot take a reviewed link back to "unclear" to clear a finding that rests on it.
    expect(code(() => room.call(wes, 'review_link', { links: [link], disposition: 'ambiguous' }))).toBe('forbidden');
    room.call(ann, 'import_text', { scene: 's1', text: 'Cal never entered the kitchen.' });
    expect(item(room, 's1', 'there').outcome).toBe('unknown');
    expect(code(() => room.call(wes, 'review_link', { links: [link], disposition: 'accept' }))).toBe('forbidden');
    // Nor somebody who is a reviewer too, on what they proposed themselves.
    const own = room.call(both, 'add_links', { scene: 's1', links: [{ target: 'cal', relation: 'present', quote: 'Cal never entered' }] }).links[0].id;
    expect(code(() => room.call(both, 'review_link', { links: [own], disposition: 'accept' }))).toBe('forbidden');
    expect(item(room, 's1', 'there').outcome).toBe('unknown');
  });

  it('an agent cannot make its own fact true in two steps, sign the review of its own text, or approve a change that publishes it', () => {
    const room = kitchen();
    const fact = room.call(both, 'put_records', { records: [{ type: 'fact', subject: 'letter', predicate: 'holder', object: 'jamie', status: 'proposed' }] }).records[0].id;
    expect(code(() => room.call(both, 'put_records', { records: [{ id: fact, status: 'accepted' }] }))).toBe('forbidden');
    room.call(both, 'put_records', { records: [{ id: fact, status: 'planned' }] });
    expect(code(() => room.call(both, 'put_records', { records: [{ id: fact, status: 'accepted' }] }))).toBe('forbidden');
    room.call(rev, 'put_records', { records: [{ id: fact, status: 'accepted' }] });

    const draft = room.call(both, 'submit_draft', { scene: 's1', text: 'Cal entered the kitchen alone.' });
    expect(code(() => room.call(both, 'sign_review', { scene: 's1', kind: 'complete_review', revision: draft.revision }))).toBe('missing_authority');
    // A first draft can be signed for by somebody else, before anything is published.
    const first = room.call(both, 'submit_draft', { scene: 's2', text: 'Nobody came.' });
    expect(room.call(rev, 'sign_review', { scene: 's2', kind: 'complete_cast', revision: first.revision, present: [] })).toMatchObject({ ok: true });
    // Somebody else proposing it does not make it reviewable by its author.
    const change = room.call(wes, 'propose_change', { scene: 's1', revision: draft.revision }).change;
    expect(code(() => room.call(both, 'approve', { change, verdict: 'approve' }))).toBe('missing_authority');
  });

  it('a session keeps the name it did its work under', () => {
    const mcp = new McpServer(tempDir(), agentActor(parseArgs(['mcp'])));
    const tool = (name: string, args: Record<string, unknown> = {}) => { const answer = (mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: ACTION_TOOL[name] ? { name: ACTION_TOOL[name], arguments: { action: name, options: args } } : { name, arguments: args } }) as any).result; return { failed: answer.isError, ...JSON.parse(answer.content[0].text) }; };
    tool('put_records', { records: [{ type: 'scene', id: 's1' }] });
    expect(tool('sign_in', { name: 'Somebody Else' })).toMatchObject({ failed: true, code: 'forbidden' });
    // A long scene is given in parts that fit.
    tool('submit_draft', { scene: 's1', text: Array.from({ length: 400 }, (_, index) => `Paragraph ${index} of a long scene, with enough words in it to take up room on the page and in an answer.`).join('\n\n') });
    const draft = tool('read_scene', { scene: 's1' }).drafts[0].id;
    const part = tool('read_scene', { scene: 's1', revision: draft });
    expect(part.failed).toBe(false);
    expect(part.blocks.length).toBeLessThan(400);
    expect(tool('read_scene', { scene: 's1', revision: draft, after: part.next_after }).blocks[0].id).toBe(`p${part.blocks.length + 1}`);
  });

  it('a note on a finding is not a waiver, whoever writes it and in whatever order', () => {
    const room = kitchen();
    room.call(ann, 'import_text', { scene: 's1', text: 'Nobody entered the kitchen.' });
    const finding = item(room, 's1', 'there');
    expect(finding.blocks).toBe(true);
    room.call(ann, 'resolve_finding', { finding: finding.key, disposition: 'note', reason: 'Known.' });
    expect(item(room, 's1', 'there').blocks).toBe(true);
    room.call(ann, 'resolve_finding', { finding: finding.key, disposition: 'waive', reason: 'He comes in the next scene.' });
    room.call(rev, 'resolve_finding', { finding: finding.key, disposition: 'note', reason: 'Seen.' });
    expect(item(room, 's1', 'there')).toMatchObject({ blocks: false, outcome: 'unknown', waiver: { by: 'Ann', blocking: true } });
  });
});

describe('evidence that should stop counting', () => {
  it('goes stale when the event it shows is rewritten to say something else', () => {
    const room = kitchen();
    room.call(ann, 'put_records', { records: [{ type: 'event', id: 'ev-give', title: 'The letter is handed over', effects: [{ kind: 'transfer', item: 'letter', from: 'cal', to: 'noah' }], status: 'planned' }, { id: 's1.contract', exit: [{ id: 'has', target: 'letter', predicate: 'holder_at_exit', equals: 'jamie' }] }] });
    const link = room.call(wes, 'add_links', { scene: 's1', links: [{ target: 'ev-give', relation: 'transfers', quote: 'entered the kitchen' }] }).links[0].id;
    room.call(rev, 'review_link', { links: [link], disposition: 'accept' });
    expect(item(room, 's1', 'has')).toMatchObject({ outcome: 'fail', observed: 'noah' });
    room.call(ann, 'put_records', { records: [{ id: 'ev-give', effects: [{ kind: 'transfer', item: 'letter', from: 'cal', to: 'jamie' }] }] });
    expect(item(room, 's1', 'has').outcome).toBe('unknown');
    expect(room.call(ann, 'read_scene', { scene: 's1', links: true }).links.find((one: any) => one.id === link)).toMatchObject({ validity: 'stale', counts: false });
    // Accepting the event as true changes its status, not what it says.
    room.call(rev, 'review_link', { links: [link], disposition: 'accept' });
    room.call(ann, 'put_records', { records: [{ id: 'ev-give', status: 'accepted' }] });
    expect(item(room, 's1', 'has')).toMatchObject({ outcome: 'pass' });
  });

  it('keeps a prohibition open while a proposed passage that would break it waits, whatever was signed', () => {
    const room = kitchen();
    room.call(ann, 'put_records', { records: [{ id: 's1.contract', prohibited: [{ id: 'quiet', target: 'twin', predicate: 'link_exists', relation: 'reveals_to_reader' }] }] });
    room.call(ann, 'sign_review', { scene: 's1', kind: 'complete_review' });
    expect(item(room, 's1', 'quiet').outcome).toBe('pass');
    room.call(wes, 'add_links', { scene: 's1', links: [{ target: 'twin', relation: 'reveals_to_reader', quote: 'Cal entered' }] });
    expect(item(room, 's1', 'quiet').outcome).toBe('unknown');
  });

  it('a name is a whole word, with what English hangs on it; a word that grew past it is no longer it', () => {
    const room = kitchen();
    room.call(ann, 'put_records', { records: [{ type: 'object', id: 'will', kind: 'person', name: 'Will', commonName: true }, { id: 's1.contract', requirements: [{ id: 'named', target: 'cal', predicate: 'name_count', min: 2 }, { id: 'will', target: 'will', predicate: 'name_count', min: 1 }] }] });
    room.call(ann, 'import_text', { scene: 's1', text: 'Cal\u2019ll be here. Cal\u2019d said so. Will bent to the fire.' });
    expect(item(room, 's1', 'named')).toMatchObject({ outcome: 'pass', observed: { named: 2 } });
    const hit = room.call(ann, 'read_scene', { scene: 's1', links: true }).links.find((link: any) => link.target === 'will');
    room.call(ann, 'review_link', { links: [hit.id], disposition: 'accept' });
    expect(item(room, 's1', 'will').outcome).toBe('pass');
    room.call(ann, 'import_text', { scene: 's1', text: 'Cal\u2019ll be here. Cal\u2019d said so. Willow bent to the fire.' });
    expect(item(room, 's1', 'will')).toMatchObject({ outcome: 'fail', observed: { named: 0 } });
  });

  it('a fact that says until when is not taken to hold after', () => {
    const room = kitchen();
    room.call(ann, 'put_records', { records: [{ type: 'fact', subject: 'letter', predicate: 'holder', object: 'cal', until: 's1', status: 'accepted' }] });
    expect(room.call(ann, 'get_state', { object: 'letter', at: 's1:entry' }).holder).toMatchObject({ id: 'cal', certainty: 'known' });
    expect(room.call(ann, 'get_state', { object: 'letter', at: 's2:entry' }).holder).toMatchObject({ id: null, certainty: 'unknown' });
  });

  it('gives each item of a contract an id of its own', () => {
    const room = kitchen();
    room.call(ann, 'put_records', { records: [{ id: 's1.contract', requirements: [], entry: [{ target: 'letter', predicate: 'holder_at_entry', equals: 'cal' }], exit: [{ target: 'letter', predicate: 'holder_at_exit', equals: 'jamie' }], editorial: ['Quietly.'] }] });
    const keys = room.call(ann, 'validate', { scenes: ['s1'], include_passing: true }).findings.map((finding: any) => finding.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(code(() => room.call(ann, 'put_records', { records: [{ id: 's1.contract', entry: [{ id: 'x', target: 'letter', predicate: 'holder_at_entry', equals: 'cal' }], exit: [{ id: 'x', target: 'letter', predicate: 'holder_at_exit', equals: 'jamie' }] }] }))).toBe('invalid');
  });
});

describe('what a restricted actor is not shown', () => {
  const lim = actor('Lim', ['writer', 'planner'], 'agent', { clearance: 'limited' });

  it('learns nothing of a secret through a change, a contract, a note, a context, or by trying ids', () => {
    const room = kitchen();
    room.call(ann, 'put_records', { records: [{ id: 's1.contract', requirements: [{ id: 'k', target: 'cal', predicate: 'knows_at_exit', what: 'twin' }], cast: { expected: ['cal'], forbidden: ['twin'], closed: true } }] });
    room.call(ann, 'discuss', { about: 'twin', scene: 's1', text: 'The twin must not be seen yet.' });
    room.call(ann, 'propose_change', { title: 'Another secret', records: [{ type: 'object', id: 'other-secret', kind: 'secret', name: 'The other twin', scanName: false }] });
    const change = room.call(ann, 'get_records', { type: 'change' }).records[0].id;
    for (const [operation, input] of [['read_scene', { scene: 's1', links: true }], ['get_context', { scene: 's1' }], ['get_coverage', { scene: 's1' }], ['inspect_passage', { scene: 's1', block: 'p1' }], ['get_records', { type: 'comment' }], ['get_records', { type: 'change' }], ['get_records', { ids: [change, 's1.contract'] }], ['list_work', {}], ['review_queue', {}]] as const) {
      expect(JSON.stringify(room.call(lim, operation, input)), operation).not.toMatch(/twin|Twin/);
    }
    // Naming what it may not see fails as naming nothing does, and a taken name gives nothing away.
    const about = (id: string) => { try { room.call(lim, 'put_records', { records: [{ type: 'fact', subject: id, predicate: 'is', value: 'x' }] }); } catch (error) { return (error as RoomError).message.replace(id, '*'); } return 'ok'; };
    expect(about('twin')).toBe(about('twinn'));
    expect(room.call(lim, 'put_records', { records: [{ type: 'object', kind: 'person', name: 'The twin' }] }).records[0].id).not.toBe('twin-2');
  });

  it('two open records that name each other are both open', () => {
    const room = kitchen();
    room.call(ann, 'put_records', { records: [{ type: 'event', id: 'ev-a', title: 'Jamie learns it', status: 'planned' }, { type: 'fact', id: 'f-a', subject: 'cal', predicate: 'is', value: 'late', event: 'ev-a' }] });
    room.call(ann, 'put_records', { records: [{ id: 'ev-a', effects: [{ kind: 'learn', who: 'jamie', what: 'f-a' }] }] });
    expect(room.call(lim, 'get_records', { ids: ['ev-a', 'f-a'] }).records).toHaveLength(2);
  });

  it('a limit that is not there is a limit of nothing', () => {
    const room = kitchen();
    room.call(ann, 'import_text', { scene: 's2', text: 'Later.' });
    const lost = actor('Rae', ['reader'], 'agent', { through: 's130' });
    expect(room.call(lost, 'get_project', {}).scenes).toEqual([]);
    expect(code(() => room.call(lost, 'read_scene', { scene: 's1' }))).toBe('not_found');
    const part = actor('Ray', ['reader'], 'agent', { through: 's1#p1' });
    expect(room.call(part, 'get_project', {}).scenes).toMatchObject([{ id: 's1', words: 4 }]);
  });
});

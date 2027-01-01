import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openRoom } from '../src/api/index.js';
import type { Room } from '../src/api/room.js';
import { wordCount } from '../src/core/text.js';
import { pack, unpack } from '../src/package.js';
import { actor, cleanUp, share, tempDir } from './helpers.js';

/**
 * The exit conditions of the delivery sequence, section 10, for the milestones
 * after the first. The first is tests/opening.test.ts. Everything is made up.
 */

afterEach(cleanUp);
const ann = actor('Ann');
const rev = actor('Rev', ['reviewer']);

/** A ten-chapter story, written without contradictions. Each chapter is one scene. */
function tenChapters(room: Room): void {
  room.call(ann, 'put_records', { records: [
    { type: 'project', title: 'The Lamp Road' }, { type: 'book', id: 'book1', title: 'One' },
    { type: 'object', id: 'mara', kind: 'person', name: 'Mara' }, { type: 'object', id: 'tobin', kind: 'person', name: 'Tobin' }, { type: 'object', id: 'ivo', kind: 'person', name: 'Ivo' },
    { type: 'object', id: 'inn', kind: 'place', name: 'The inn', scanName: false }, { type: 'object', id: 'mill', kind: 'place', name: 'The mill', scanName: false }, { type: 'object', id: 'ferry', kind: 'place', name: 'The ferry', scanName: false },
    { type: 'object', id: 'key', kind: 'item', name: 'The brass key', scanName: false },
    { type: 'object', id: 'ledger-secret', kind: 'secret', name: 'The ledger is forged', scanName: false },
    { type: 'object', id: 'lamp', kind: 'promise', name: 'The lamp will be lit again', scanName: false, plot: { question: 'Who lights it?', by: 's9' } },
    { type: 'object', id: 'river', kind: 'thread', name: 'What the river took', scanName: false },
    { type: 'fact', id: 'key-start', subject: 'key', predicate: 'holder', object: 'mara', status: 'accepted' },
    ...Array.from({ length: 10 }, (_, index) => ({ type: 'chapter', id: `c${index + 1}`, title: `Chapter ${index + 1}`, book: 'book1', order: index + 1 })),
    ...Array.from({ length: 10 }, (_, index) => ({ type: 'scene', id: `s${index + 1}`, chapter: `c${index + 1}`, order: 1, time: { start: (index + 1) * 10, end: (index + 1) * 10 + 5 }, location: index === 3 ? 'mill' : index === 6 ? 'ferry' : 'inn' })),
    { type: 'event', id: 'ev-burn', title: 'The ledger is burned', status: 'planned', scene: 's8', prerequisites: ['ev-find'] },
    { type: 'event', id: 'ev-find', title: 'Mara finds the ledger', status: 'planned', scene: 's5' },
  ] });
  const text: Record<string, string> = {
    s1: 'Mara hung the brass key by the door. \u201cThe lamp stays dark until he comes home,\u201d she said.',
    s2: 'Tobin watched the road. Nobody lit the lamp.',
    s3: 'Mara pressed the key into Tobin\u2019s hand. \u201cKeep it from Ivo.\u201d',
    s4: 'At the mill Ivo counted sacks. The river ran loud under the floor.',
    s5: 'Mara found the ledger under the flour bin. The figures were in two hands.',
    s6: 'Tobin turned the key over and over. He did not ask what it opened.',
    s7: 'Ivo crossed on the ferry at dusk, alone.',
    s8: 'Mara fed the ledger to the stove, page by page.',
    s9: 'Tobin lit the lamp. It was the first light on the road in a year.',
    s10: 'Something had been lost to the river, and nobody said what.',
  };
  for (const [scene, prose] of Object.entries(text)) room.call(ann, 'import_text', { scene, text: prose });
  const link = (scene: string, links: Array<Record<string, unknown>>) => room.call(ann, 'add_links', { scene, links });
  link('s1', [{ target: 'lamp', relation: 'sets_up', quote: 'The lamp stays dark until he comes home' }, { target: 'key', relation: 'holds', who: 'mara', quote: 'hung the brass key by the door' }, { target: 'mara', relation: 'present', quote: 'Mara hung' }]);
  link('s3', [{ target: 'key', relation: 'transfers', from: 'mara', to: 'tobin', quote: 'pressed the key into Tobin\u2019s hand' }, { target: 'mara', relation: 'present', quote: 'Mara pressed' }]);
  link('s4', [{ target: 'ivo', relation: 'present', quote: 'Ivo counted sacks' }, { target: 'river', relation: 'sets_up', quote: 'The river ran loud' }]);
  link('s5', [{ target: 'ev-find', relation: 'depicts', quote: 'Mara found the ledger' }, { target: 'ledger-secret', relation: 'learns', who: 'mara', quote: 'The figures were in two hands' }]);
  link('s6', [{ target: 'key', relation: 'uses', who: 'tobin', quote: 'turned the key over and over' }]);
  link('s7', [{ target: 'ivo', relation: 'present', quote: 'Ivo crossed on the ferry' }]);
  link('s8', [{ target: 'ev-burn', relation: 'depicts', quote: 'fed the ledger to the stove' }, { target: 'ledger-secret', relation: 'uses', who: 'mara', quote: 'page by page' }]);
  link('s9', [{ target: 'lamp', relation: 'pays_off', quote: 'Tobin lit the lamp' }]);
  link('s10', [{ target: 'river', relation: 'echoes', quote: 'lost to the river' }]);
}

describe('milestone 2: continuity', () => {
  it('a ten-chapter story with nothing wrong has nothing open, and what was left unsaid on purpose is not an error', () => {
    const room = openRoom(tempDir());
    tenChapters(room);
    expect(room.call(ann, 'validate', {}).findings).toEqual([]);
    // What the river took is never said, and never will be. That is a choice, and it is on record as one.
    room.call(ann, 'put_records', { records: [{ id: 'river', plot: { state: 'unresolved', question: 'What was lost?' } }], reason: 'Left open on purpose' });
    expect(room.call(ann, 'validate', {}).findings).toEqual([]);
    expect(room.call(ann, 'get_timeline', {}).threads.find((thread: any) => thread.id === 'river')).toMatchObject({ state: 'unresolved', last: 's10' });
  });

  it('catches each contradiction that is planted in it, where it is, and nothing else', () => {
    const room = openRoom(tempDir());
    tenChapters(room);
    const open = () => room.call(ann, 'validate', { limit: 200 }).findings as any[];
    const only = (rule: string, scene: string) => { const found = open(); expect(found.map((one) => [one.rule, one.scene])).toEqual([[rule, scene]]); return found[0]; };

    // 1. Possession: Mara, who gave the key away in chapter 3, locks a door with it in chapter 6.
    const use = room.call(ann, 'add_links', { scene: 's6', links: [{ target: 'key', relation: 'holds', who: 'mara', quote: 'He did not ask what it opened' }] }).links[0].id;
    expect(only('ITEM-01', 's6')).toMatchObject({ outcome: 'fail', target: 'key', expected: 'tobin', observed: 'mara' });
    room.call(ann, 'review_link', { links: [use], disposition: 'reject', reason: 'Planted for the test.' });
    expect(open()).toEqual([]);

    // 2. Time: Ivo is at the mill while he is also said to be on the ferry.
    room.call(ann, 'put_records', { records: [{ id: 's7', time: { start: 42, end: 48 } }] });
    expect(only('TIME-01', 's7')).toMatchObject({ outcome: 'fail', target: 'ivo' });
    // With no end to the earlier scene it is only possible, and is reported as that.
    room.call(ann, 'put_records', { records: [{ id: 's4', time: { start: 40 } }, { id: 's7', time: { start: 70, end: 75 } }] });
    expect(only('TIME-01', 's7')).toMatchObject({ outcome: 'unknown', severity: 'warning' });
    room.call(ann, 'put_records', { records: [{ id: 's4', time: { start: 40, end: 45 } }] });
    expect(open()).toEqual([]);

    // 3. Knowledge: Tobin acts on the forgery two chapters before anyone could have told him.
    const knows = room.call(ann, 'add_links', { scene: 's3', links: [{ target: 'ledger-secret', relation: 'uses', who: 'tobin', quote: 'Keep it from Ivo' }] }).links[0].id;
    expect(only('KNOW-01', 's3')).toMatchObject({ outcome: 'fail', target: 'tobin' });
    room.call(ann, 'review_link', { links: [knows], disposition: 'reject' });

    // 4. Reader order: the reader is told the secret before the scene the plan keeps it for.
    room.call(ann, 'put_records', { records: [{ id: 'ledger-secret', revealAfter: 's8' }] });
    const early = room.call(ann, 'add_links', { scene: 's5', links: [{ target: 'ledger-secret', relation: 'reveals_to_reader', quote: 'The figures were in two hands' }] }).links[0].id;
    expect(only('READ-01', 's5')).toMatchObject({ outcome: 'fail', expected: 'not before s8' });
    room.call(ann, 'review_link', { links: [early], disposition: 'reject' });

    // 5. Plot: the ledger is burned before it is found.
    room.call(ann, 'put_records', { records: [{ id: 's8', chapter: 'c4', order: 2, time: { start: 46, end: 47 } }] });
    expect(open().map((one) => [one.rule, one.outcome])).toContainEqual(['PLOT-01', 'fail']);
    room.call(ann, 'put_records', { records: [{ id: 's8', chapter: 'c8', order: 1, time: { start: 80, end: 85 } }] });
    expect(open()).toEqual([]);
    // And a circle of prerequisites cannot even be written down.
    expect(() => room.call(ann, 'put_records', { records: [{ id: 'ev-find', prerequisites: ['ev-burn'] }] })).toThrow('circle');

    // 6. A promise that runs past the point it was to be kept by.
    room.call(ann, 'put_records', { records: [{ id: 'lamp', plot: { by: 's6' } }] });
    const lit = room.call(ann, 'find_passages', { target: 'lamp', relations: ['pays_off'] }).passages[0].id;
    room.call(ann, 'review_link', { links: [lit], disposition: 'reject' });
    expect(only('PLOT-01', 's6')).toMatchObject({ outcome: 'fail', target: 'lamp', severity: 'warning' });
    room.call(ann, 'review_link', { links: [lit], disposition: 'accept' });
    expect(open()).toEqual([]);

    // 7. A change preview says all this before anything is published.
    const draft = room.call(ann, 'submit_draft', { scene: 's3', text: 'Mara kept the key. \u201cKeep clear of Ivo.\u201d' });
    const preview = room.call(ann, 'propose_change', { scene: 's3', revision: draft.revision });
    expect(preview.impact.scenes[0].connections.lost.length + preview.impact.scenes[0].connections.stale.length).toBeGreaterThan(0);
    expect(preview.impact.needs_review).toContain('s6');
    expect(preview.impact.findings.new.map((one: any) => one.rule)).toContain('ITEM-01');
    expect(open()).toEqual([]);
  });
});

describe('milestone 3: parallel production', () => {
  it('three writers on three copies finish scenes that touch each other, lose nothing, and learn no secret they were not given', () => {
    const [shared, a, b, c] = [tempDir('shared'), tempDir('a'), tempDir('b'), tempDir('c')];
    const seal = 'the key the three programs were started with';
    const home = openRoom(shared, { seal });
    home.call(ann, 'put_records', { records: [
      { type: 'project', title: 'Three hands', continuity: 'off', policy: { approvals: 1, reviews: 'off' }, voice: { sample: ['s14'] } },
      { type: 'object', id: 'cal', kind: 'person', name: 'Cal' }, { type: 'object', id: 'jamie', kind: 'person', name: 'Jamie' },
      { type: 'object', id: 'letter', kind: 'item', name: 'The letter', scanName: false },
      { type: 'object', id: 'maker', kind: 'secret', name: 'Who made the seal', description: 'Jamie\u2019s mother.', scanName: false },
      { type: 'fact', id: 'start', subject: 'letter', predicate: 'holder', object: 'cal', status: 'accepted' },
      { type: 'scene', id: 's14', order: 14 }, { type: 'scene', id: 's15', order: 15 }, { type: 'scene', id: 's30', order: 30 },
      { type: 'contract', scene: 's14', exit: [{ id: 'd', target: 'letter', predicate: 'holder_at_exit', equals: 'jamie' }] },
      { type: 'contract', scene: 's15', entry: [{ id: 'has', target: 'letter', predicate: 'holder_at_entry', equals: 'jamie' }] },
    ] });
    const rooms = { a: openRoom(a, { seal }), b: openRoom(b, { seal }), c: openRoom(c, { seal }) };
    const sync = () => { share(shared, a, b, c); for (const room of [home, ...Object.values(rooms)]) room.engine.sync(); };
    sync();
    const ada = actor('Ada', ['writer', 'reviewer']);
    const bo = actor('Bo', ['writer', 'reviewer']);
    const cy = actor('Cy', ['writer'], 'agent', { clearance: 'limited' });

    // All three claim at once, each on its own copy.
    const workA = rooms.a.call(ada, 'claim_work', { scenes: ['s14'] }).assignment.id;
    const workB = rooms.b.call(bo, 'claim_work', { scenes: ['s15'], assumptions: [{ q: 'holder', item: 'letter', at: 's15:entry', expected: 'jamie' }] }).assignment.id;
    const workC = rooms.c.call(cy, 'claim_work', { scenes: ['s30'] }).assignment.id;
    // Ada and a late fourth both want Scene 14. One gets it, and the other is told.
    const late = rooms.c.call(actor('Di', ['writer']), 'claim_work', { scenes: ['s14'] });
    expect(late.ok).toBe(true);
    sync();
    const told = [...(rooms.a.call(ada, 'list_work', {}).notices ?? []), ...(rooms.c.call(actor('Di', ['writer']), 'list_work', {}).notices ?? [])];
    expect(told).toHaveLength(1);
    expect(told[0]).toMatchObject({ code: 'leased' });
    const holderOfScene = told[0].tx.startsWith(rooms.a.engine.journal.writer) ? 'Di' : 'Ada';
    if (holderOfScene === 'Di') rooms.c.call(actor('Di', ['writer']), 'release_work', { assignment: late.assignment.id, notes: 'Ada had it first in her own mind.' });
    sync();
    const mineA = holderOfScene === 'Di' ? rooms.a.call(ada, 'claim_work', { scenes: ['s14'] }).assignment.id : workA;

    // They draft at the same time.
    const draftA = rooms.a.call(ada, 'submit_draft', { scene: 's14', assignment: mineA, text: 'Cal slid the envelope across the table. I slipped it into my coat.', links: [{ target: 'letter', relation: 'transfers', from: 'cal', to: 'jamie', quote: 'slid the envelope across the table' }] });
    const draftB = rooms.b.call(bo, 'submit_draft', { scene: 's15', assignment: workB, text: 'I opened the letter on the train.', links: [{ target: 'letter', relation: 'uses', who: 'jamie', quote: 'opened the letter' }] });
    const draftC = rooms.c.call(cy, 'submit_draft', { scene: 's30', assignment: workC, text: 'Far away, somebody mended a net.' });
    expect(JSON.stringify(rooms.c.call(cy, 'get_context', { scene: 's30', assignment: workC }))).not.toMatch(/maker|mother|Who made/);
    expect(JSON.stringify(rooms.c.call(cy, 'get_records', { type: 'object' }))).not.toMatch(/maker|mother/);
    const changeA = rooms.a.call(ada, 'propose_change', { scene: 's14', revision: draftA.revision, assignment: mineA }).change;
    const changeB = rooms.b.call(bo, 'propose_change', { scene: 's15', revision: draftB.revision, assignment: workB }).change;
    const changeC = rooms.c.call(cy, 'propose_change', { scene: 's30', revision: draftC.revision, assignment: workC }).change;
    sync();

    // They review each other. Nobody can accept their own evidence or approve their own change.
    expect(() => rooms.a.call(ada, 'review_link', { links: [draftA.links[0].id], disposition: 'accept' })).toThrow('someone else');
    rooms.b.call(bo, 'review_link', { links: [draftA.links[0].id], disposition: 'accept' });
    rooms.b.call(bo, 'approve', { change: changeA, verdict: 'approve' });
    rooms.a.call(ada, 'review_link', { links: [draftB.links[0].id], disposition: 'accept' });
    rooms.a.call(ada, 'approve', { change: changeB, verdict: 'approve' });
    rooms.a.call(ada, 'approve', { change: changeC, verdict: 'approve' });
    sync();

    // Cy's scene depends on nothing and goes in. Bo's waits for Ada's.
    expect(rooms.c.call(cy, 'commit_change', { change: changeC }).published).toMatchObject([{ scene: 's30' }]);
    expect(() => rooms.b.call(bo, 'commit_change', { change: changeB })).toThrow(/finding|assumption/);
    rooms.a.call(ada, 'commit_change', { change: changeA });
    sync();
    expect(rooms.b.call(bo, 'list_work', { mine: true }).assignments[0].assumptions[0]).toMatchObject({ holds: true });
    rooms.b.call(bo, 'commit_change', { change: changeB });
    sync();

    // Every copy holds the same book, with all three scenes, and nothing was written over.
    const books = [home, rooms.a, rooms.b, rooms.c].map((room) => room.call(ann, 'export', {}).text);
    expect(new Set(books).size).toBe(1);
    expect(books[0]).toContain('slid the envelope');
    expect(books[0]).toContain('opened the letter');
    expect(books[0]).toContain('mended a net');
    // Nothing is wrong. That nobody has read all of it blind yet is told, and is all that is.
    expect(home.call(ann, 'validate', {}).findings.map((one: any) => one.key)).toEqual(['DONE-01:-:story']);
    expect(home.call(ann, 'get_history', {}).changes.filter((change: any) => change.status === 'rejected')).toHaveLength(1);
    expect(new Set([home, rooms.a, rooms.b, rooms.c].map((room) => room.engine.snapshot())).size).toBe(1);
    // The folder itself tells nobody the secret.
    for (const name of fs.readdirSync(path.join(shared, 'journal'))) expect(fs.readFileSync(path.join(shared, 'journal', name), 'utf8')).not.toMatch(/mother|maker/);

    // A program that stopped halfway picks up from the folder: its drafts and assignments are all there.
    const again = openRoom(b, { seal });
    expect(again.call(bo, 'list_work', { mine: true, all: true }).assignments[0]).toMatchObject({ id: workB, status: 'committed' });
  });
});

describe('milestone 4: creative development', () => {
  it('compares a branch with the story it left, and brings it back through review', () => {
    const room = openRoom(tempDir());
    tenChapters(room);
    room.call(ann, 'branches', { action: 'create', name: 'ivo-stays', note: 'What if Ivo never takes the ferry?' });
    room.call(ann, 'import_text', { scene: 's7', text: 'Ivo stood on the bank and let the ferry go.', branch: 'ivo-stays' });
    room.call(ann, 'put_records', { records: [{ type: 'object', id: 'ferryman', kind: 'person', name: 'The ferryman', scanName: false }], branch: 'ivo-stays' });
    room.call(ann, 'import_text', { scene: 's2', text: 'Tobin watched the road until the light went.' });
    expect(room.call(ann, 'read_scene', { scene: 's7' }).blocks[0].text).toContain('crossed on the ferry');
    const compared = room.call(ann, 'branches', { action: 'compare', name: 'ivo-stays' });
    expect(compared.scenes.map((scene: any) => scene.scene)).toEqual(['s2', 's7']);
    expect(compared.records.find((record: any) => record.id === 'ferryman')).toMatchObject({ change: 'added', in: 'ivo-stays' });
    expect(compared.records.find((record: any) => record.id === 's2')).toMatchObject({ in: 'main' });
    expect(compared.findings.only_in_source.map((finding: any) => finding.rule)).toEqual(['LINK-01']);

    const merge = room.call(ann, 'branches', { action: 'merge', name: 'ivo-stays' });
    expect(merge.impact.scenes).toMatchObject([{ scene: 's7' }]);
    // The evidence that Ivo was on the ferry no longer holds. Somebody has to say that this is known before it goes in.
    expect(() => room.call(ann, 'commit_change', { change: merge.change })).toThrow('no decision yet');
    for (const finding of merge.checks.undisposed) room.call(ann, 'resolve_finding', { finding: finding.key, change: merge.change, reason: 'He never boards in this version.', disposition: 'note' });
    room.call(ann, 'commit_change', { change: merge.change });
    expect(room.call(ann, 'read_scene', { scene: 's7' }).blocks[0].text).toContain('let the ferry go');
    expect(room.call(ann, 'read_scene', { scene: 's2' }).blocks[0].text).toContain('until the light went');
    expect(room.call(ann, 'get_records', { ids: ['ferryman'] }).records).toHaveLength(1);
  });

  it('collects answers to a plot question blind, shows them together, and keeps the ones not chosen with the reason', () => {
    const room = openRoom(tempDir());
    tenChapters(room);
    const ada = actor('Ada', ['planner']);
    const bo = actor('Bo', ['planner']);
    const round = room.call(ada, 'alternatives', { action: 'open', question: 'Why does Ivo leave?' }).round;
    const one = room.call(ada, 'alternatives', { action: 'propose', round, title: 'He is the forger', motivation: 'Fear.', cost: 'Chapter 4 needs a tell.' }).alternative;
    const two = room.call(bo, 'alternatives', { action: 'propose', round, title: 'He is covering for Tobin', surprise: 'The reader has trusted Tobin.' }).alternative;
    expect(room.call(bo, 'alternatives', { action: 'list', round }).rounds[0]).toMatchObject({ alternatives: [{ id: two }], hidden: 1 });
    room.call(ada, 'alternatives', { action: 'reveal', round });
    expect(room.call(bo, 'alternatives', { action: 'list', round }).rounds[0].alternatives.map((alternative: any) => alternative.id).sort()).toEqual([one, two].sort());
    expect(() => room.call(ada, 'alternatives', { action: 'decide', round, chosen: two })).toThrow('reason');
    const decided = room.call(ada, 'alternatives', { action: 'decide', round, chosen: two, reasons: { [one]: 'Too easy to guess.' } });
    expect(decided.data).toMatchObject({ state: 'decided', chosen: two, reasons: { [one]: 'Too easy to guess.' } });
    expect(decided.alternatives).toHaveLength(2);
  });

  it('gives a writer how a character has spoken before and never after, and sets new lines against old ones', () => {
    const room = openRoom(tempDir());
    tenChapters(room);
    room.call(ann, 'add_links', { scene: 's1', links: [{ target: 'mara', relation: 'speaks', quote: 'The lamp stays dark until he comes home' }] });
    room.call(ann, 'add_links', { scene: 's3', links: [{ target: 'mara', relation: 'speaks', quote: 'Keep it from Ivo.' }, { target: 'tobin', relation: 'addressed', quote: 'Keep it from Ivo.' }] });
    expect(room.call(ann, 'dialogue', { speaker: 'mara' }).lines.map((line: any) => line.scene)).toEqual(['s1', 's3']);
    expect(room.call(ann, 'dialogue', { speaker: 'mara', before: 's3' }).lines.map((line: any) => line.scene)).toEqual(['s1']);
    expect(room.call(ann, 'dialogue', { speaker: 'mara', listener: 'tobin' }).lines).toMatchObject([{ scene: 's3', listeners: ['tobin'] }]);
    const voice = room.call(ann, 'get_context', { scene: 's3', budget_tokens: 4000 }).sections.find((section: any) => section.id === 'voice.mara');
    expect(voice.text).toContain('The lamp stays dark');
    expect(voice.text).not.toContain('Keep it from Ivo');
    const compared = room.call(ann, 'dialogue', { speaker: 'mara', compare: '\u201cThe lamp stays dark until he comes home,\u201d she said again. \u201cAnd keep it from Ivo, whatever he says.\u201d' });
    expect(compared.matches.map((match: any) => [match.kind, match.earlier.scene])).toEqual([['same line', 's1'], ['same words', 's3']]);
  });

  it('lets a reader who has seen only the prose report on it, with every remark tied to a passage', () => {
    const room = openRoom(tempDir());
    tenChapters(room);
    room.call(ann, 'put_records', { records: [{ type: 'contract', scene: 's8', editorial: ['The burning should feel like relief, not triumph.'] }] });
    const reader = actor('Rae', ['reader'], 'agent', { through: 's8' });
    const filed = room.call(reader, 'file_report', { kind: 'reader', scene: 's8', text: 'I expected the key to matter by now.', quotes: [{ scene: 's6', quote: 'He did not ask what it opened', note: 'Still waiting on this.' }], scores: { voice: 3, coherence: 4, pacing: 2, credibility: 4 } });
    const report = room.call(ann, 'get_records', { ids: [filed.id] }).records[0];
    expect(report.data.quotes[0]).toMatchObject({ scene: 's6', range: { block: 'p1', quote: 'He did not ask what it opened' } });
    expect(report.data).toMatchObject({ through: 's8', scores: { pacing: 2 } });
    // The open-ended intention waits for a person, and takes their verdict.
    expect(room.call(ann, 'review_queue', {}).items.filter((one: any) => one.kind === 'editorial')).toHaveLength(1);
    room.call(rev, 'file_report', { kind: 'editorial', scene: 's8', item: 'e1', verdict: 'pass', text: 'Page by page does it.' });
    expect(room.call(ann, 'validate', { scenes: ['s8'], include_passing: true }).findings.find((finding: any) => finding.item === 'e1')).toMatchObject({ outcome: 'pass', basis: 'editorial' });
  });
});

describe('milestone 5: long form', () => {
  it('a 100,000-word manuscript survives reorder, rename, deletion, branch merge and a round trip, at a speed that can be worked with', () => {
    const dir = tempDir();
    const room = openRoom(dir);
    const names = ['Mara', 'Tobin', 'Ivo', 'Senna', 'Ruth', 'Old Pell'];
    room.call(ann, 'put_records', { records: [{ type: 'project', title: 'The long road' }, ...names.map((name) => ({ type: 'object', id: name.toLowerCase().replace(/ /g, '-'), kind: 'person', name })), { type: 'object', id: 'coin', kind: 'item', name: 'The cut coin', scanName: false }, { type: 'object', id: 'debt', kind: 'thread', name: 'The debt', scanName: false }] });
    // 40 chapters of 5 scenes of 25 paragraphs of about 20 words.
    const sentence = (chapter: number, scene: number, paragraph: number) => `${names[(chapter + scene + paragraph) % names.length]} walked the lamp road through chapter ${chapter} and scene ${scene}, counting step ${paragraph} against the weather, and said nothing to anyone about the coin.`;
    let manuscript = '# The long road\n';
    for (let chapter = 1; chapter <= 40; chapter += 1) {
      manuscript += `\n## Chapter ${chapter}\n`;
      for (let scene = 1; scene <= 5; scene += 1) manuscript += `\n${Array.from({ length: 25 }, (_, paragraph) => sentence(chapter, scene, paragraph + 1)).join('\n\n')}\n${scene < 5 ? '\n* * *\n' : ''}`;
    }
    expect(wordCount(manuscript)).toBeGreaterThan(100_000);
    const started = Date.now();
    const imported = room.call(ann, 'import_text', { text: manuscript });
    expect(imported.scenes).toHaveLength(200);
    // A coin that changes hands every tenth scene, a thread that moves every fifth.
    const scenes = imported.scenes.map((scene: any) => scene.id) as string[];
    let holder = 'mara';
    room.call(ann, 'put_records', { records: [{ type: 'fact', subject: 'coin', predicate: 'holder', object: 'mara', status: 'accepted' }] });
    for (let index = 0; index < scenes.length; index += 5) {
      const links: Array<Record<string, unknown>> = [{ target: 'debt', relation: 'advances', block: 'p3', quote: 'against the weather' }];
      if (index % 10 === 0 && index > 0) { const next = names[(index / 10) % names.length]!.toLowerCase().replace(/ /g, '-'); if (next !== holder) { links.push({ target: 'coin', relation: 'transfers', from: holder, to: next, block: 'p5', quote: 'about the coin' }); holder = next; } }
      room.call(ann, 'add_links', { scene: scenes[index]!, links });
    }
    const built = Date.now() - started;

    const timed = <T>(run: () => T): [T, number] => { const from = Date.now(); const result = run(); return [result, Date.now() - from]; };
    const [checked, first] = timed(() => room.call(ann, 'validate', { limit: 50 }));
    // It was made with the same number of scenes in every chapter, and is told so.
    // And its prose, which a program wrote, is told that it repeats itself.
    expect([...new Set(checked.findings.map((one: any) => one.rule))].filter((rule) => !String(rule).startsWith('CRAFT'))).toEqual(['RHYTHM-01']);
    const [, second] = timed(() => room.call(ann, 'validate', { limit: 50 }));
    const [found, searching] = timed(() => room.call(ann, 'find_passages', { target: 'old-pell', limit: 20 }));
    expect(found.total).toBeGreaterThan(800);
    const [, reading] = timed(() => room.call(ann, 'read_scene', { scene: scenes[100]!, links: true }));
    const files = fs.readdirSync(path.join(dir, 'journal'));
    const sizes = files.map((name) => fs.statSync(path.join(dir, 'journal', name)).size);
    // What Togetherness can carry: files it will list, each small enough to be kept as text.
    expect(files.length).toBeLessThan(120);
    expect(Math.max(...sizes)).toBeLessThan(400 * 1024);

    // Reorder: the last chapter becomes the first. Ids and links do not move.
    const before = room.call(ann, 'find_passages', { target: 'debt' }).passages.map((passage: any) => passage.id).sort();
    room.call(ann, 'put_records', { records: [{ id: 'ch40', order: 0 }] });
    expect(room.call(ann, 'get_project', {}).scenes[0].chapter).toBe('ch40');
    expect(room.call(ann, 'find_passages', { target: 'debt' }).passages.map((passage: any) => passage.id).sort()).toEqual(before);
    room.call(ann, 'put_records', { records: [{ id: 'ch40', order: 40 }] });

    // Rename: the text is not touched, and both names lead to the same person.
    room.call(ann, 'put_records', { records: [{ id: 'ivo', name: 'Ivan' }] });
    expect(room.call(ann, 'find_passages', { target: 'ivo', limit: 1 }).total).toBeGreaterThan(800);

    // Deletion: a scene is cut. Only what pointed into it is reported.
    const cut = scenes[10]!;
    room.call(ann, 'import_text', { scene: cut, text: 'Nothing happened here after all.' });
    const afterCut = room.call(ann, 'validate', { limit: 50 }).findings.filter((finding: any) => finding.rule !== 'RHYTHM-01' && !finding.rule.startsWith('CRAFT'));
    expect(afterCut.length).toBeGreaterThan(0);
    expect(new Set(afterCut.map((finding: any) => finding.target))).toEqual(new Set(['coin', 'debt']));
    expect(afterCut.every((finding: any) => finding.outcome !== 'fail' || finding.rule === 'ITEM-01')).toBe(true);

    // Branch and merge.
    room.call(ann, 'branches', { action: 'create', name: 'shorter' });
    room.call(ann, 'import_text', { scene: scenes[51]!, text: 'Senna cut the chapter short.', branch: 'shorter' });
    const [merge, merging] = timed(() => room.call(ann, 'branches', { action: 'merge', name: 'shorter' }));
    room.call(ann, 'commit_change', { change: merge.change });
    expect(room.call(ann, 'read_scene', { scene: scenes[51]! }).blocks[0].text).toBe('Senna cut the chapter short.');

    // Round trip: clean prose out, the whole project out and in again.
    const prose = room.call(ann, 'export', { to_folder: true });
    const text = fs.readFileSync(path.join(path.dirname(dir), prose.file), 'utf8');
    expect(text).not.toMatch(/\bp\d+\b|link_|rev_/);
    expect(wordCount(text)).toBeGreaterThan(95_000);
    const copy = tempDir('copy');
    unpack(JSON.parse(JSON.stringify(pack(dir))), copy);
    const [restored, opening] = timed(() => openRoom(copy));
    expect(restored.engine.snapshot()).toBe(room.engine.snapshot());
    expect(restored.call(ann, 'validate', { limit: 50 })).toEqual(room.call(ann, 'validate', { limit: 50 }));
    expect(restored.call(ann, 'read_scene', { scene: scenes[0]!, links: true })).toEqual(room.call(ann, 'read_scene', { scene: scenes[0]!, links: true }));

    console.log(`100,000 words: built in ${built} ms; first validation ${first} ms, again ${second} ms; passages ${searching} ms; a scene with links ${reading} ms; merge preview ${merging} ms; reopening from ${files.length} files ${opening} ms.`);
    expect(first).toBeLessThan(20_000);
    expect(second).toBeLessThan(1_000);
    expect(opening).toBeLessThan(10_000);
  }, 180_000);
});

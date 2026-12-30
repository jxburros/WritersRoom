import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openRoom } from '../src/api/index.js';
import type { Room } from '../src/api/room.js';
import { pack, unpack } from '../src/package.js';
import { RoomError } from '../src/core/util.js';
import { actor, cleanUp, share, tempDir } from './helpers.js';
import { letterPlan, letterScene, P1, P2 } from './fixtures.js';

/**
 * The acceptance suite of the specification, section 11, by its numbers. All
 * the stories are made up for the tests.
 */

afterEach(cleanUp);
const ann = actor('Ann');
const ada = actor('Ada', ['writer', 'planner']);
const bo = actor('Bo', ['writer', 'planner']);
const rev = actor('Rev', ['reviewer']);

const findings = (room: Room, scene: string, who = ann) => room.call(who, 'validate', { scenes: [scene], include_passing: true }).findings as any[];
const item = (room: Room, scene: string, id: string) => findings(room, scene).find((finding) => finding.item === id);
const fails = (run: () => unknown, code: string): RoomError => {
  try { run(); } catch (error) { expect(error).toBeInstanceOf(RoomError); expect((error as RoomError).code).toBe(code); return error as RoomError; }
  throw new Error(`Expected it to fail with ${code}.`);
};

/** One scene with Cal in the plan and a contract that asks for his name and his presence. */
function oneScene(text: string, more: Array<Record<string, unknown>> = []): Room {
  const room = openRoom(tempDir());
  room.call(ann, 'put_records', { records: [
    { type: 'object', id: 'cal', kind: 'person', name: 'Cal' },
    { type: 'scene', id: 's1', title: 'One', frames: [{ id: 'memory', mode: 'memory' }] },
    { type: 'contract', scene: 's1', requirements: [{ id: 'name', target: 'cal', predicate: 'name_count', min: 1 }, { id: 'there', target: 'cal', predicate: 'physically_present' }] },
    ...more,
  ] });
  room.call(ann, 'import_text', { scene: 's1', text });
  return room;
}

describe('names, presence and ambiguity', () => {
  it('01: Cal inside "Calvin" is no mention of Cal', () => {
    const room = oneScene('Calvin waited by the radical old gate. Calvin\u2019s coat was wet.');
    expect(item(room, 's1', 'name')).toMatchObject({ outcome: 'fail', basis: 'text', observed: { named: 0, ambiguous: 0 } });
    expect(room.call(ann, 'find_passages', { target: 'cal' }).passages).toEqual([]);
  });

  it('02: "Where is Cal?" names him and does not put him in the room', () => {
    const room = oneScene('\u201cWhere is Cal?\u201d');
    expect(item(room, 's1', 'name')).toMatchObject({ outcome: 'pass' });
    expect(item(room, 's1', 'there')).toMatchObject({ outcome: 'unknown' });
  });

  it('03: a silent Cal known only by a reviewed pronoun is present and not named', () => {
    const room = oneScene('He stood by the door and said nothing.');
    room.call(ann, 'add_links', { scene: 's1', links: [{ target: 'cal', relation: 'present', quote: 'He stood by the door' }] });
    expect(item(room, 's1', 'there')).toMatchObject({ outcome: 'pass', basis: 'structured' });
    expect(item(room, 's1', 'name')).toMatchObject({ outcome: 'fail', basis: 'text' });
  });

  it('04: by phone, or only in a memory, is not being there now', () => {
    const phone = oneScene('Cal\u2019s voice crackled on the line. \u201cI can\u2019t come.\u201d');
    phone.call(ann, 'add_links', { scene: 's1', links: [{ target: 'cal', relation: 'speaks', channel: 'phone', quote: 'I can\u2019t come.' }] });
    expect(item(phone, 's1', 'there')).toMatchObject({ outcome: 'unknown', observed: 'remote or not now' });

    const memory = oneScene('placeholder');
    memory.call(ann, 'submit_draft', { scene: 's1', blocks: [{ text: 'I waited alone.' }, { text: 'Cal had stood here once, laughing.', frame: 'memory' }], links: [{ target: 'cal', relation: 'present', quote: 'Cal had stood here once' }] });
    const draft = memory.call(ann, 'read_scene', { scene: 's1' }).drafts[0].id;
    memory.engine.write(ann, [{ op: 'patch', id: 's1', set: { revision: draft } }]);
    expect(memory.call(ann, 'read_scene', { scene: 's1', links: true }).links.find((link: any) => link.relation === 'present')).toMatchObject({ frame: 'memory', counts: true });
    expect(item(memory, 's1', 'there')).toMatchObject({ outcome: 'unknown' });
  });

  it('05: a name two people share stays unresolved until somebody says who is meant', () => {
    const room = oneScene('Sam laughed.', [{ type: 'object', id: 'sam-r', kind: 'person', name: 'Sam Reyes', aliases: ['Sam'] }, { type: 'object', id: 'sam-o', kind: 'person', name: 'Sam Okafor', aliases: ['Sam'] }, { type: 'contract', id: 's1.contract', requirements: [{ id: 'sam', target: 'sam-r', predicate: 'name_count', min: 1 }] }]);
    expect(item(room, 's1', 'sam')).toMatchObject({ outcome: 'unknown', observed: { named: 0, ambiguous: 1 } });
    const links = room.call(ann, 'read_scene', { scene: 's1', links: true }).links;
    expect(links.map((link: any) => [link.target, link.review, link.counts])).toEqual([['sam-o', 'ambiguous', false], ['sam-r', 'ambiguous', false]]);
    expect(findings(room, 's1').filter((finding) => finding.rule === 'LINK-01')).toHaveLength(1);
    // A name that is also a word is unresolved even with one bearer.
    const hope = oneScene('There was hope yet.', [{ type: 'object', id: 'hope', kind: 'person', name: 'Hope', commonName: true }]);
    expect(hope.call(ann, 'read_scene', { scene: 's1', links: true }).links[0]).toMatchObject({ target: 'hope', review: 'ambiguous' });

    room.call(ann, 'review_link', { links: [links.find((link: any) => link.target === 'sam-r').id], disposition: 'accept', reason: 'Reyes is the one in the room.' });
    expect(item(room, 's1', 'sam')).toMatchObject({ outcome: 'pass', observed: { named: 1, ambiguous: 0 } });
    expect(room.call(ann, 'find_passages', { target: 'sam-o' }).passages).toEqual([]);
  });
});

describe('links in both directions, and through revisions', () => {
  it('06: from the clue to its sentence and back is one link in one revision', () => {
    const room = openRoom(tempDir());
    const ids = letterScene(room, ann);
    room.engine.write(ann, [{ op: 'patch', id: 's14', set: { revision: ids.revision } }]);
    const fromPlan = room.call(ann, 'find_passages', { target: 'seal-clue' }).passages[0];
    const fromProse = room.call(ann, 'inspect_passage', { scene: 's14', block: fromPlan.ranges[0].block, start: fromPlan.ranges[0].start, end: fromPlan.ranges[0].end }).links.find((link: any) => link.relation === 'sets_up');
    expect([fromProse.id, fromProse.revision]).toEqual([fromPlan.id, fromPlan.revision]);
    expect(fromPlan.id).toBe(ids.wax);
  }, 20_000);

  it('07: a passage is followed through an emoji, a split and a duplicate; where it cannot be shown to be the same, a person decides', () => {
    const room = openRoom(tempDir());
    room.call(ann, 'put_records', { records: [{ type: 'object', id: 'letter', kind: 'item', name: 'The letter', scanName: false }, { type: 'scene', id: 's1' }] });
    room.call(ann, 'import_text', { scene: 's1', text: 'It rained. Cal slid the envelope across.' });
    const made = room.call(ann, 'add_links', { scene: 's1', links: [{ target: 'letter', relation: 'referred_to', quote: 'envelope' }] });
    const link = () => room.call(ann, 'read_scene', { scene: 's1', links: true }).links.find((one: any) => one.id === made.links[0].id);
    expect(link().ranges[0]).toMatchObject({ block: 'p1', start: 24, end: 32 });

    // An emoji is one character, whatever an editor counts.
    room.call(ann, 'import_text', { scene: 's1', text: 'It rained \u{1F327}. Cal slid the envelope across.' });
    expect(link()).toMatchObject({ validity: 'current', moved: 'moved', counts: true });
    expect(link().ranges[0]).toMatchObject({ block: 'p1', start: 26, end: 34, quote: 'envelope' });

    // Split: the second half is a new paragraph that says where it came from.
    room.call(ann, 'import_text', { scene: 's1', text: 'It rained \u{1F327}.\n\nCal slid the envelope across.' });
    expect(room.call(ann, 'read_scene', { scene: 's1' }).blocks.map((block: any) => block.id)).toEqual(['p1', 'p2']);
    expect(link()).toMatchObject({ validity: 'current', counts: true });
    expect(link().ranges[0]).toMatchObject({ block: 'p2', start: 13, end: 21 });

    // The same word a second time, elsewhere: the first is still shown to be the first.
    room.call(ann, 'import_text', { scene: 's1', text: 'It rained \u{1F327}.\n\nCal slid the envelope across.\n\nA second envelope lay on the sill.' });
    expect(link()).toMatchObject({ validity: 'current' });
    expect(link().ranges[0]).toMatchObject({ block: 'p2', start: 13 });

    // Rewritten so that nothing shows which of two it is: nobody guesses.
    room.call(ann, 'import_text', { scene: 's1', text: 'It rained \u{1F327}.\n\nAn envelope, then another envelope, and Cal gone.\n\nThe sill was bare.' });
    expect(link()).toMatchObject({ validity: 'ambiguous', counts: false });
    const comparison = room.call(ann, 'compare_revisions', { scene: 's1' });
    expect(comparison.links[0]).toMatchObject({ fate: 'ambiguous' });
    fails(() => room.call(ann, 'review_link', { links: [made.links[0].id], disposition: 'accept' }), 'invalid_anchor');
    // Gone altogether: the link stays on record, pointing at nothing.
    room.call(ann, 'import_text', { scene: 's1', text: 'It rained.\n\nNothing came.' });
    expect(link()).toMatchObject({ validity: 'deleted', counts: false });
  });

  it('08: "Cal entered" to "Cal never entered" keeps the name and ends the approval', () => {
    const room = oneScene('Cal entered. The room went quiet.');
    const made = room.call(ann, 'add_links', { scene: 's1', links: [{ target: 'cal', relation: 'enters', quote: 'Cal entered' }] });
    expect(item(room, 's1', 'there')).toMatchObject({ outcome: 'pass' });
    room.call(ann, 'import_text', { scene: 's1', text: 'Cal never entered. The room went quiet.' });
    expect(item(room, 's1', 'name')).toMatchObject({ outcome: 'pass' });
    expect(item(room, 's1', 'there')).toMatchObject({ outcome: 'unknown' });
    const link = room.call(ann, 'read_scene', { scene: 's1', links: true }).links.find((one: any) => one.id === made.links[0].id);
    expect(link).toMatchObject({ review: 'accepted', validity: 'stale', counts: false });
    // An edit elsewhere in the paragraph would not have done that.
    const other = oneScene('Cal entered. The room went quiet.');
    other.call(ann, 'add_links', { scene: 's1', links: [{ target: 'cal', relation: 'enters', quote: 'Cal entered' }] });
    other.call(ann, 'import_text', { scene: 's1', text: 'Cal entered. The room went very quiet.' });
    expect(item(other, 's1', 'there')).toMatchObject({ outcome: 'pass' });
  });

  it('08b: a passage moved into a memory is no longer evidence that somebody is there now', () => {
    const room = oneScene('Cal entered. The room went quiet.');
    const made = room.call(ann, 'add_links', { scene: 's1', links: [{ target: 'cal', relation: 'enters', quote: 'Cal entered' }] });
    expect(item(room, 's1', 'there')).toMatchObject({ outcome: 'pass' });
    const moved = room.call(ann, 'submit_draft', { scene: 's1', blocks: [{ id: 'p1', text: 'Cal entered. The room went quiet.', frame: 'memory' }] });
    room.engine.write(ann, [{ op: 'patch', id: 's1', set: { revision: moved.revision } }]);
    expect(room.call(ann, 'read_scene', { scene: 's1', links: true }).links.find((link: any) => link.id === made.links[0].id)).toMatchObject({ validity: 'stale', frame: 'memory', counts: false });
    expect(item(room, 's1', 'there')).toMatchObject({ outcome: 'unknown' });
    expect(item(room, 's1', 'name')).toMatchObject({ outcome: 'pass' });
  });

  it('09: removing the only handoff ends its support, flags who holds the item after, and leaves the rest alone', () => {
    const room = openRoom(tempDir());
    const ids = letterScene(room, ann);
    room.engine.write(ann, [{ op: 'patch', id: 's14', set: { revision: ids.revision } }]);
    room.call(ann, 'put_records', { records: [{ type: 'contract', scene: 's15', entry: [{ id: 'has', target: 'letter', predicate: 'holder_at_entry', equals: 'jamie' }] }] });
    room.call(ann, 'import_text', { scene: 's15', text: 'The train was late.' });
    room.call(ann, 'import_text', { scene: 's13', text: 'Rain all morning.' });
    expect(item(room, 's15', 'has')).toMatchObject({ outcome: 'pass' });

    room.call(ann, 'import_text', { scene: 's14', text: `${P1}\n\nCal kept his hands in his pockets.` });
    const support = findings(room, 's14').find((finding) => finding.rule === 'ITEM-01' && !finding.item);
    expect(support).toMatchObject({ outcome: 'unknown', target: 'letter' });
    expect(support.message).toContain('no longer supported');
    expect(item(room, 's15', 'has')).toMatchObject({ outcome: 'unknown' });
    expect(room.call(ann, 'get_state', { object: 'letter', at: 's15:entry' }).holder).toMatchObject({ certainty: 'unknown' });
    expect(findings(room, 's13').filter((finding) => finding.outcome !== 'pass')).toEqual([]);
    // The event is still in the plan, and its history is still there.
    expect(room.call(ann, 'get_records', { ids: ['ev-handoff'] }).records).toHaveLength(1);
    expect(room.call(ann, 'read_scene', { scene: 's14', links: true }).links.find((link: any) => link.id === ids.transfer)).toMatchObject({ validity: 'deleted', review: 'accepted' });
  });
});

describe('truth, belief and the order of reading', () => {
  it('10: a lie can become what the listener believes, and changes nothing that is true', () => {
    const room = openRoom(tempDir());
    room.call(ann, 'put_records', { records: [
      { type: 'object', id: 'cal', kind: 'person', name: 'Cal' }, { type: 'object', id: 'jamie', kind: 'person', name: 'Jamie' }, { type: 'object', id: 'noah', kind: 'person', name: 'Noah' },
      { type: 'object', id: 'murder', kind: 'secret', name: 'The death at the mill', scanName: false },
      { type: 'fact', id: 'truth', subject: 'murder', predicate: 'done_by', object: 'cal', status: 'accepted', authority: 'fixed' },
      { type: 'fact', id: 'lie', subject: 'murder', predicate: 'done_by', object: 'noah', status: 'proposed', perspective: 'jamie' },
      { type: 'scene', id: 's1' },
    ] });
    room.call(ann, 'import_text', { scene: 's1', text: '\u201cIt was Noah,\u201d Cal said. I believed him.' });
    room.call(ann, 'add_links', { scene: 's1', links: [{ target: 'lie', relation: 'reports', who: 'cal', audience: 'jamie', quote: 'It was Noah' }] });
    const world = () => room.call(ann, 'get_state', { object: 'murder', at: 's1' }).facts.filter((fact: any) => fact.applies);
    expect(world().map((fact: any) => fact.value)).toEqual(['cal']);
    expect(room.call(ann, 'get_state', { object: 'jamie', at: 's1' }).knows).toMatchObject([{ what: 'lie', state: 'told' }]);

    room.call(ann, 'add_links', { scene: 's1', links: [{ target: 'lie', relation: 'believes', who: 'jamie', quote: 'I believed him' }] });
    room.call(ann, 'put_records', { records: [{ id: 'lie', status: 'accepted' }] });
    expect(room.call(ann, 'get_state', { object: 'jamie', at: 's1' }).knows).toMatchObject([{ what: 'lie', state: 'believes' }]);
    expect(room.call(ann, 'get_state', { object: 'murder', at: 's1', perspective: 'jamie' }).facts.filter((fact: any) => fact.applies).map((fact: any) => fact.value)).toEqual(['noah']);
    expect(world().map((fact: any) => fact.value)).toEqual(['cal']);
    // And nobody but the author moves what is fixed.
    fails(() => room.call(ada, 'put_records', { records: [{ id: 'truth', object: 'noah' }] }), 'forbidden');
  });

  it('11: a revelation moved ahead of its setup fails for the reader, though nothing moved in the story\u2019s own time', () => {
    const room = openRoom(tempDir());
    room.call(ann, 'put_records', { records: [
      { type: 'object', id: 'seal', kind: 'clue', name: 'The blue seal', scanName: false },
      { type: 'scene', id: 's1', order: 1, time: { start: 10, end: 11 } }, { type: 'scene', id: 's2', order: 2, time: { start: 20, end: 21 } },
    ] });
    room.call(ann, 'import_text', { scene: 's1', text: 'Blue wax, pressed with a thumb.' });
    room.call(ann, 'import_text', { scene: 's2', text: 'The seal was her father\u2019s.' });
    room.call(ann, 'add_links', { scene: 's1', links: [{ target: 'seal', relation: 'sets_up', quote: 'Blue wax' }] });
    room.call(ann, 'add_links', { scene: 's2', links: [{ target: 'seal', relation: 'pays_off', quote: 'The seal was her father\u2019s' }] });
    const open = () => room.call(ann, 'validate', { rules: ['READ-01'] }).findings;
    expect(open()).toEqual([]);
    const before = room.call(ann, 'get_timeline', {}).scenes.map((scene: any) => [scene.id, scene.start]);

    room.call(ann, 'put_records', { records: [{ id: 's2', order: 0 }], reason: 'Open on the revelation' });
    expect(open()).toMatchObject([{ rule: 'READ-01', outcome: 'fail', scene: 's2', target: 'seal' }]);
    const after = room.call(ann, 'get_timeline', {}).scenes;
    expect(after.map((scene: any) => scene.id)).toEqual(['s2', 's1']);
    expect(after.map((scene: any) => [scene.id, scene.start]).sort()).toEqual(before.sort());
    expect(room.call(ann, 'get_reader_exposure', { position: 's2' }).exposures).toEqual([]);
  });
});

describe('several at work', () => {
  /** Scene 14 drafted by Ada and waiting; Scene 15 claimed by Bo on the assumption that Jamie will hold the letter. */
  function twoWriters() {
    const room = openRoom(tempDir());
    letterPlan(room, ann);
    // What a draft owes for continuity has tests of its own.
    room.call(ann, 'put_records', { records: [{ type: 'project', continuity: 'off', voice: { sample: ['s14'] } }] });
    room.call(ann, 'put_records', { records: [{ id: 's14.contract', requirements: [{ id: 'd', target: 'letter', predicate: 'holder_at_exit', equals: 'jamie' }], editorial: [] }] });
    const a = room.call(ada, 'claim_work', { scenes: ['s14'] }).assignment.id;
    const b = room.call(bo, 'claim_work', { scenes: ['s15'], assumptions: [{ q: 'holder', item: 'letter', at: 's15:entry', expected: 'jamie', note: 'Scene 14 ends with the handoff.' }] }).assignment.id;
    return { room, a, b };
  }

  it('12: a draft that rests on something not yet established is kept, and cannot be approved until it is', () => {
    const { room, a, b } = twoWriters();
    expect(room.call(bo, 'list_work', { mine: true }).assignments[0]).toMatchObject({ state: 'working_from_assumptions' });
    const context = room.call(bo, 'get_context', { scene: 's15', assignment: b });
    // As things are accepted now, Cal still has it.
    expect(context.assumptions[0]).toMatchObject({ holds: false, now: 'char-cal' });
    const draft = room.call(bo, 'submit_draft', { scene: 's15', assignment: b, text: 'I opened the letter on the train.' });
    const change = room.call(bo, 'propose_change', { scene: 's15', revision: draft.revision, assignment: b }).change;
    room.call(rev, 'approve', { change, verdict: 'approve' });
    const refused = fails(() => room.call(bo, 'commit_change', { change }), 'unresolved_gate');
    expect(refused.detail).toMatchObject({ gate: 'assumptions' });
    expect(room.call(ann, 'read_scene', { scene: 's15' }).blocks).toEqual([]);
    expect(room.call(ann, 'read_scene', { scene: 's15', revision: draft.revision }).blocks[0].text).toContain('opened the letter');

    // Scene 14 is written, reviewed and published: now it holds.
    const first = room.call(ada, 'submit_draft', { scene: 's14', assignment: a, text: `${P1}\n\n${P2}`, links: [{ target: 'ev-handoff', relation: 'transfers', quote: 'slid the envelope across' }] });
    fails(() => room.call(ada, 'review_link', { links: [first.links[0].id], disposition: 'accept' }), 'forbidden');
    room.call(rev, 'review_link', { links: [first.links[0].id], disposition: 'accept' });
    const publish = room.call(ada, 'propose_change', { scene: 's14', revision: first.revision, assignment: a });
    expect(publish.impact.assignments).toMatchObject([{ id: b, actor: 'Bo' }]);
    fails(() => room.call(ada, 'commit_change', { change: publish.change }), 'unresolved_gate');
    fails(() => room.call(ada, 'approve', { change: publish.change, verdict: 'approve' }), 'missing_authority');
    room.call(rev, 'approve', { change: publish.change, verdict: 'approve' });
    expect(room.call(ada, 'commit_change', { change: publish.change }).assignments_to_reconcile).toMatchObject([{ id: b }]);
    // Bo's input changed, as hoped. Asking for the context again takes note of it.
    expect(room.call(bo, 'list_work', { mine: true }).assignments[0]).toMatchObject({ state: 'needs_reconciliation' });
    expect(room.call(bo, 'get_context', { scene: 's15', assignment: b }).assumptions[0]).toMatchObject({ holds: true });
    expect(room.call(bo, 'commit_change', { change }).published).toMatchObject([{ scene: 's15' }]);
  });

  it('12b: if the earlier scene turns out otherwise, the later draft is told what changed; work that did not rely on it carries on', () => {
    const { room, a, b } = twoWriters();
    room.call(ann, 'put_records', { records: [{ type: 'object', id: 'copy', kind: 'item', name: 'A copy of the letter', scanName: false }, { type: 'scene', id: 's20', title: 'Elsewhere' }] });
    const c = room.call(actor('Cy', ['writer']), 'claim_work', { scenes: ['s20'] }).assignment.id;
    room.call(actor('Cy', ['writer']), 'get_context', { scene: 's20', assignment: c });
    room.call(bo, 'get_context', { scene: 's15', assignment: b });
    const first = room.call(ada, 'submit_draft', { scene: 's14', assignment: a, text: `${P1}\n\nCal slid a copy across the table and kept the letter.`, links: [{ target: 'copy', relation: 'transfers', from: 'char-cal', to: 'jamie', quote: 'slid a copy across the table' }, { target: 'letter', relation: 'holds', who: 'char-cal', quote: 'kept the letter' }] });
    room.call(rev, 'review_link', { links: first.links.map((link: any) => link.id), disposition: 'accept' });
    room.call(ann, 'put_records', { records: [{ id: 's14.contract', requirements: [] }] });
    room.call(ann, 'commit_change', { scene: 's14', revision: first.revision });
    const work = room.call(ann, 'list_work', {}).assignments;
    const mine = work.find((one: any) => one.id === b);
    expect(mine.state).toBe('needs_reconciliation');
    expect(mine.assumptions[0]).toMatchObject({ holds: false, now: 'char-cal' });
    expect(mine.assumptions[0].because[0]).toMatchObject({ scene: 's14', quote: 'kept the letter' });
    expect(mine.inputs_changed).toMatchObject([{ query: { q: 'text', scene: 's14' }, now: first.revision }]);
    expect(work.find((one: any) => one.id === c)).toMatchObject({ state: 'active' });
  });

  it('12c: a draft brings along what it adds to the story, as a proposal that a reviewer accepts', () => {
    const { room, a } = twoWriters();
    const draft = room.call(ada, 'submit_draft', {
      scene: 's14', assignment: a, text: `${P1}\n\nCal pushed the letter under the door and ran. I picked it up.`,
      records: [{ type: 'event', id: 'ev-door', title: 'Cal leaves the letter under the door', effects: [{ kind: 'transfer', item: 'letter', from: 'char-cal', to: 'jamie' }], scene: 's14' }],
      links: [{ target: 'ev-door', relation: 'depicts', quote: 'pushed the letter under the door' }], deviations: ['He does not hand it over; he cannot face her.'],
    });
    expect(draft).toMatchObject({ unresolved: [], records: [{ id: 'ev-door', made: true }], links: [{ review: 'proposed' }] });
    // Ada plans as well as writes, so it is planned; from somebody who only writes it would be a proposal.
    expect(room.call(ann, 'get_records', { ids: ['ev-door'] }).records[0].data).toMatchObject({ status: 'planned' });
    expect(draft.checks.findings.find((finding: any) => finding.item === 'd')).toMatchObject({ outcome: 'unknown' });
    // Planned, it changes nothing. Once the passage that shows it is accepted as evidence, it does.
    room.call(rev, 'review_link', { links: [draft.links[0].id], disposition: 'accept' });
    expect(room.call(ann, 'get_coverage', { scene: 's14', revision: draft.revision }).items.find((one: any) => one.item === 'd')).toMatchObject({ outcome: 'pass' });
    expect(room.call(ann, 'get_records', { type: 'comment', about: 's14' }).records).toHaveLength(1);
  });

  it('13: of two changes made from one base the second is refused with what differs, and neither text is lost', () => {
    const room = openRoom(tempDir());
    room.call(ann, 'put_records', { records: [{ type: 'project', title: 'T', continuity: 'off', voice: { sample: ['s1'] } }, { type: 'scene', id: 's1' }] });
    room.call(ann, 'import_text', { scene: 's1', text: 'The door was shut.\n\nNobody came.' });
    const base = room.call(ann, 'read_scene', { scene: 's1' }).revision.id;
    const one = room.call(ada, 'submit_draft', { scene: 's1', base, text: 'The door was open.\n\nNobody came.' });
    const two = room.call(bo, 'submit_draft', { scene: 's1', base, text: 'The door was shut.\n\nSomebody came.' });
    const [first, second] = [room.call(ada, 'propose_change', { scene: 's1', revision: one.revision }), room.call(bo, 'propose_change', { scene: 's1', revision: two.revision })];
    for (const change of [first.change, second.change]) room.call(rev, 'approve', { change, verdict: 'approve' });
    room.call(ada, 'commit_change', { change: first.change, expected_head: first.head });
    const refused = fails(() => room.call(bo, 'commit_change', { change: second.change, expected_head: second.head }), 'conflict');
    expect(refused.detail).toMatchObject({ changed: [{ id: 's1', by: 'Ada', fields: expect.arrayContaining(['revision']) }], draft_kept: [two.revision] });
    expect((refused.detail as any).differences[0].blocks).toEqual([
      { block: 'p1', base: 'The door was shut.', theirs: 'The door was open.', yours: 'The door was shut.', both_changed: false },
      { block: 'p2', base: 'Nobody came.', theirs: 'Nobody came.', yours: 'Somebody came.', both_changed: false },
    ]);
    expect(room.call(ann, 'read_scene', { scene: 's1' }).blocks[0].text).toBe('The door was open.');
    expect(room.call(ann, 'read_scene', { scene: 's1', revision: two.revision }).blocks[1].text).toBe('Somebody came.');
  });

  it('13b: the same on two copies of the folder: both keep working, and once the copies meet, one change stands and the other author is told', () => {
    const [a, b] = [tempDir('a'), tempDir('b')];
    const left = openRoom(a);
    left.call(ann, 'put_records', { records: [{ type: 'project', title: 'Two copies', continuity: 'off', policy: { approvals: 0 }, voice: { sample: ['s1'] } }, { type: 'scene', id: 's1' }] });
    left.call(ann, 'import_text', { scene: 's1', text: 'The door was shut.' });
    share(a, b);
    const right = openRoom(b);
    const mine = left.call(ada, 'submit_draft', { scene: 's1', text: 'The door was open.' });
    const theirs = right.call(bo, 'submit_draft', { scene: 's1', text: 'The door was ajar.' });
    left.call(ada, 'commit_change', { scene: 's1', revision: mine.revision });
    right.call(bo, 'commit_change', { scene: 's1', revision: theirs.revision });
    share(a, b);
    const texts = [left, right].map((room) => room.call(ann, 'read_scene', { scene: 's1' }).blocks[0].text);
    expect(texts[0]).toBe(texts[1]);
    const notices = [...(left.call(ada, 'get_project', {}).notices ?? []), ...(right.call(bo, 'get_project', {}).notices ?? [])];
    expect(notices).toHaveLength(1);
    expect(notices[0]).toMatchObject({ code: 'conflict' });
    expect(notices[0].message).toContain('did not last');
    // Both drafts are there for whoever looks.
    for (const revision of [mine.revision, theirs.revision]) expect(left.call(ann, 'read_scene', { scene: 's1', revision }).blocks).toHaveLength(1);
    expect(left.engine.snapshot()).toBe(right.engine.snapshot());
  });

  it('14: a request sent again after an interruption is done once', () => {
    const dir = tempDir();
    const room = openRoom(dir);
    const ids = letterScene(room, ann);
    room.call(ann, 'put_records', { records: [{ id: 's14.contract', requirements: [{ id: 'd', target: 'letter', predicate: 'holder_at_exit', equals: 'jamie' }], editorial: [] }] });
    const first = room.call(ann, 'commit_change', { scene: 's14', revision: ids.revision }, { key: 'commit-1' });
    expect(room.call(ann, 'commit_change', { scene: 's14', revision: ids.revision }, { key: 'commit-1' })).toEqual(first);
    // The engine was stopped in between, and the caller does not know whether it got through.
    const again = openRoom(dir);
    expect(again.call(ann, 'commit_change', { scene: 's14', revision: ids.revision }, { key: 'commit-1' })).toMatchObject({ ok: true, replayed: true });
    const commits = again.call(ann, 'get_history', {}).changes.filter((change: any) => change.status === 'applied' && change.changes.some((line: string) => line.startsWith('create change chg_')));
    expect(commits).toHaveLength(1);
    expect(again.call(ann, 'get_state', { object: 'letter', at: 's14' }).holder.evidence.filter((one: any) => one.value === 'jamie')).toHaveLength(1);
    fails(() => again.call(ann, 'put_records', { records: [{ type: 'object', kind: 'person', name: 'Mo' }] }, { key: 'commit-1' }), 'key_reuse');
  });
});

describe('what an actor is not shown', () => {
  it('15: a reader gets released prose up to a point, and nothing of what comes after or lies behind it', () => {
    const room = openRoom(tempDir());
    const ids = letterScene(room, ann);
    room.engine.write(ann, [{ op: 'patch', id: 's14', set: { revision: ids.revision } }]);
    room.call(ann, 'import_text', { scene: 's13', text: 'Rain all morning. Nobody came.' });
    room.call(ann, 'import_text', { scene: 's15', text: 'The seal was her father\u2019s, pressed in blue wax.' });
    const reader = actor('Rae', ['reader'], 'agent', { through: 's13' });
    expect(reader.roles).toEqual(['reader']);
    expect(room.call(reader, 'get_project', {}).scenes.map((scene: any) => scene.id)).toEqual(['s13']);
    expect(room.call(reader, 'read_scene', { scene: 's13' }).blocks[0].text).toContain('Rain');
    expect(room.call(reader, 'search', { query: 'blue wax' })).toMatchObject({ hits: [], total: 0 });
    expect(room.call(reader, 'export', {}).text).not.toContain('wax');
    fails(() => room.call(reader, 'read_scene', { scene: 's14' }), 'not_found');
    fails(() => room.call(reader, 'read_scene', { scene: 'no-such-scene' }), 'not_found');
    for (const [operation, input] of [['find_passages', { target: 'seal-clue' }], ['get_records', { ids: ['seal-clue'] }], ['validate', {}], ['get_coverage', { object: 'seal-clue' }], ['get_history', { id: 'seal-clue' }], ['inspect_passage', { scene: 's14', block: 'p2' }], ['get_reader_exposure', { position: 's15' }], ['put_records', { records: [] }]] as const) {
      fails(() => room.call(reader, operation, input), 'forbidden');
    }
    const report = room.call(reader, 'file_report', { kind: 'reader', scene: 's13', text: 'Quiet, and I want to know who was expected.', quotes: [{ scene: 's13', quote: 'Nobody came' }] });
    expect(report).toMatchObject({ ok: true, quotes: 1 });
    fails(() => room.call(reader, 'file_report', { kind: 'reader', text: 'x', quotes: [{ scene: 's14', quote: 'blue wax' }] }), 'not_found');

    // An agent that may see the plan but not its secrets learns nothing of them, by any route.
    const limited = actor('Lim', ['writer'], 'agent', { clearance: 'limited' });
    room.call(ann, 'add_links', { scene: 's15', links: [{ target: 'seal-maker', relation: 'reveals_to_reader', quote: 'The seal was her father\u2019s' }] });
    const all = room.call(ann, 'validate', {});
    const seen = room.call(limited, 'validate', {});
    expect(all.findings.some((finding: any) => finding.target === 'seal-maker')).toBe(true);
    expect(JSON.stringify(seen)).not.toMatch(/seal-maker|Who made the seal/);
    expect(seen.unknown).toBeLessThan(all.unknown);
    expect(seen.withheld).toBeDefined();
    expect(room.call(limited, 'get_records', { type: 'object' }).records.map((record: any) => record.id)).not.toContain('seal-maker');
    fails(() => room.call(limited, 'find_passages', { target: 'seal-maker' }), 'not_found');
    fails(() => room.call(limited, 'get_state', { object: 'seal-maker' }), 'not_found');
    for (const [operation, input] of [['read_scene', { scene: 's15', links: true }], ['read_scene', { scene: 's14' }], ['get_coverage', { scene: 's14' }], ['get_context', { scene: 's14' }], ['get_reader_exposure', { position: 's15' }], ['get_timeline', {}], ['review_queue', {}], ['inspect_passage', { scene: 's15', block: 'p1' }], ['get_project', {}]] as const) {
      expect(JSON.stringify(room.call(limited, operation, input)), operation).not.toMatch(/seal-maker|Who made the seal/);
    }
  });

  it('15b: with a seal, the files in the folder give nothing away either', () => {
    const dir = tempDir();
    const room = openRoom(dir, { seal: 'a long key that only the program is given' });
    const ids = letterScene(room, ann);
    expect(ids.revision).toBeTruthy();
    for (const name of fs.readdirSync(path.join(dir, 'journal'))) expect(fs.readFileSync(path.join(dir, 'journal', name), 'utf8').split('\n').slice(1).join('\n')).not.toMatch(/blue wax|envelope|char-cal|Who made|"scene"|referred_to/);
  });
});

describe('export, history and repetition', () => {
  it('16: prose leaves clean, and the package brings back every id, passage, decision and link', () => {
    const dir = tempDir();
    const room = openRoom(dir);
    const ids = letterScene(room, ann);
    const proposed = room.call(ann, 'propose_change', { scene: 's14', revision: ids.revision });
    for (const finding of proposed.checks.blocking) room.call(ann, 'resolve_finding', { finding: finding.key, change: proposed.change, reason: 'Left open.' });
    room.call(ann, 'commit_change', { change: proposed.change });
    const prose = room.call(ann, 'export', {}).text;
    expect(prose).toBe(`# The Blue Seal\n\n## Three\n\n${P1}\n\n${P2}\n`);
    expect(prose).not.toMatch(/p1|p2|link_|rev_|\[|\{/);

    const packed = JSON.parse(JSON.stringify(pack(dir)));
    const copy = tempDir('copy');
    unpack(packed, copy);
    const restored = openRoom(copy);
    expect(restored.engine.snapshot()).toBe(room.engine.snapshot());
    const both = (operation: string, input: Record<string, unknown>) => expect(restored.call(ann, operation, input)).toEqual(room.call(ann, operation, input));
    both('read_scene', { scene: 's14', links: true });
    both('validate', { include_passing: true });
    both('get_records', { ids: ['char-cal', 'ev-handoff', 's14.contract', proposed.change] });
    both('get_history', { id: 's14' });
    expect(restored.call(ann, 'validate', {}).findings.filter((finding: any) => finding.waiver)).toHaveLength(proposed.checks.blocking.length);
    expect(() => unpack(packed, copy)).toThrow('already a project');
  });

  it('17: the same snapshot gives the same findings, in the same order, with no model anywhere', () => {
    const room = openRoom(tempDir());
    const ids = letterScene(room, ann);
    room.engine.write(ann, [{ op: 'patch', id: 's14', set: { revision: ids.revision } }]);
    const first = room.call(ann, 'validate', { include_passing: true });
    expect(room.call(ann, 'validate', { include_passing: true })).toEqual(first);
    expect(first.rules['TXT-01']).toBe(1);
    // Later changes do not reach back into a snapshot.
    room.call(ann, 'import_text', { scene: 's14', text: 'Nothing happened.' });
    expect(room.call(ann, 'validate', { include_passing: true }).findings).not.toEqual(first.findings);
    expect(room.call(ann, 'validate', { include_passing: true, snapshot: first.snapshot })).toEqual(first);
    // Another engine on the same files agrees.
    expect(openRoom(room.dir).call(ann, 'validate', { include_passing: true, snapshot: first.snapshot })).toEqual(first);
  });

  it('18: a person renamed in the plan keeps their old name in the text, and both names can be traced by scene', () => {
    const room = oneScene('Cal waited.', [{ type: 'scene', id: 's2' }]);
    room.call(ann, 'put_records', { records: [{ id: 'cal', name: 'Caleb' }], reason: 'His full name, from chapter two on' });
    room.call(ann, 'import_text', { scene: 's2', text: 'Caleb did not wait a second time.' });
    expect(room.call(ann, 'read_scene', { scene: 's1' }).blocks[0].text).toBe('Cal waited.');
    expect(item(room, 's1', 'name')).toMatchObject({ outcome: 'pass' });
    const passages = room.call(ann, 'find_passages', { target: 'cal' }).passages;
    expect(passages.map((passage: any) => [passage.scene, passage.alias, passage.ranges[0].quote])).toEqual([['s1', 'cal', 'Cal'], ['s2', 'caleb', 'Caleb']]);
    const history = room.call(ann, 'get_history', { id: 'cal' });
    expect(history.versions[0]).toMatchObject({ reason: 'His full name, from chapter two on', changed: { name: { from: 'Cal', to: 'Caleb' } } });
    expect(history.record.data.aliases).toEqual([{ text: 'Cal', note: 'former name' }]);
    expect(history.connections.scenes.map((scene: any) => [scene.scene, scene.observed.named])).toEqual([['s1', 1], ['s2', 1]]);
  });

  it('19: something marked as background can be nowhere in the text without that being an error, and still has its view', () => {
    const room = oneScene('Cal waited.', [{ type: 'object', id: 'war', kind: 'theme', name: 'The old war', coverage: 'background' }, { type: 'object', id: 'aunt', kind: 'person', name: 'Aunt Vi', coverage: 'required' }]);
    const view = room.call(ann, 'get_coverage', { object: 'war' }).coverage;
    expect(view).toMatchObject({ policy: 'background', scenes: [], totals: { mentions: 0, missing: 0 } });
    expect(view.notes.join(' ')).toContain('does not have to appear');
    expect(JSON.stringify(room.call(ann, 'validate', {}))).not.toContain('war');
    expect(room.call(ann, 'get_coverage', { object: 'aunt' }).coverage.notes.join(' ')).toContain('Required on the page');
  });

  it('20: a repeated line that is meant is excused where it was approved, and nowhere else', () => {
    const room = openRoom(tempDir());
    const line = '\u201cYou always say that when it rains.\u201d';
    room.call(ann, 'put_records', { records: [{ type: 'scene', id: 's1', order: 1 }, { type: 'scene', id: 's2', order: 2 }, { type: 'scene', id: 's3', order: 3 }] });
    for (const scene of ['s1', 's2', 's3']) room.call(ann, 'import_text', { scene, text: `Something else first.\n\n${line}` });
    const repeats = () => room.call(ann, 'validate', { rules: ['TXT-02'] }).findings.map((finding: any) => finding.scene);
    expect(repeats()).toEqual(['s2', 's3']);
    room.call(ann, 'put_records', { records: [{ type: 'exception', scene: 's2', block: 'p2', reason: 'A callback: the second time it is said, it is said back.' }] });
    expect(repeats()).toEqual(['s3']);
  });
});

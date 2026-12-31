import { afterEach, describe, expect, it } from 'vitest';
import { openRoom, type Room } from '../src/api/index.js';
import { actor, cleanUp, share, tempDir } from './helpers.js';

/** The review board: a change flags what it touches, flags add up, and anybody who did not cause them alone may read. */

afterEach(cleanUp);
const author = actor('Ann');
const ada = actor('Ada', ['planner', 'writer', 'reviewer']);
const ben = actor('Ben', ['planner', 'writer', 'reviewer']);
const cleo = actor('Cleo', ['reviewer']);
type Who = typeof author;
const put = (room: Room, who: Who, ...records: Array<Record<string, unknown>>) => room.call(who, 'put_records', { records });
const entry = (does: string, subject: string, about: string, value: string, quote: string) => ({ does, subject, about, value, quote });
const board = (room: Room, who: Who, more = {}) => room.call(who, 'review_board', { limit: 200, ...more });
const open = (room: Room, who: Who = cleo, more = {}): string[] => board(room, who, more).blocks.map((one: any) => one.block).sort();
const read = (room: Room, who: Who, block: string, more = {}) => board(room, who, { block, ...more });
const sign = (room: Room, who: Who, block: string, verdict = 'holds', more = {}) => board(room, who, { block, print: read(room, who, block, more).print, verdict, note: 'Read it all.', ...more });
const signAll = (room: Room, who: Who, more = {}) => { for (const key of open(room, who, more)) sign(room, who, key, 'holds', more); };

/** Publishing is not what most of these are about, so the board only tells. */
function story(reviews = 'note', dir = tempDir()): Room {
  const room = openRoom(dir);
  put(room, author, { type: 'project', title: 'T', policy: { reviews, approvals: 0 }, voice: { sample: ['s1'] } }, { type: 'object', id: 'above', kind: 'narrator', name: 'From above', narrator: { mode: 'omniscient' } }, { type: 'project', narrator: 'above' }, { type: 'book', id: 'b', title: 'B' },
    { type: 'chapter', id: 'c1', book: 'b', title: 'One' }, { type: 'chapter', id: 'c2', book: 'b', title: 'Two' }, { type: 'object', id: 'colin', kind: 'person', name: 'Colin', voice: { says: ['lass'] } }, { type: 'object', id: 'gwen', kind: 'person', name: 'Gwen' }, { type: 'object', id: 'oak', kind: 'place', name: 'The Oak' },
    { type: 'scene', id: 's1', title: 'First', chapter: 'c1' }, { type: 'scene', id: 's2', title: 'Second', chapter: 'c1' }, { type: 'scene', id: 's3', title: 'Third', chapter: 'c2' });
  return room;
}
const draft = (room: Room, who: Who, scene: string, text: string, continuity: unknown[]) => { const { revision } = room.call(who, 'submit_draft', { scene, text, continuity }); return room.call(who, 'propose_change', { scene, revision }).change as string; };
/** Published by the author, past the reviews that other rules ask for. */
const publish = (room: Room, who: Who, scene: string, text: string, continuity: unknown[]) => {
  const change = draft(room, who, scene, text, continuity);
  const revision = room.call(author, 'get_records', { ids: [change] }).records?.[0]?.ops?.[0]?.set?.revision ?? room.engine.branch('main').get(change)!.data.ops[0].set.revision;
  for (const kind of ['continuity_review', 'voice_review']) room.call(author, 'sign_review', { scene, revision, kind });
  for (const one of room.call(cleo, 'second_look', { scenes: [scene] }).waiting) room.call(cleo, 'second_look', { records: [{ id: one.id, print: one.print }] });
  room.call(author, 'commit_change', { change });
};
const first = (room: Room, who: Who = ada) => publish(room, who, 's1', 'Colin feared the oak.\n\n"Mind it, lass," said Colin.', [entry('sets', 'colin', 'fear', 'the oak', 'Colin feared the oak')]);

describe('the review board', () => {
  it('cuts what a scene touches into small blocks, and leaves a person who works alone in peace', () => {
    const room = story();
    room.call(author, 'import_text', { scene: 's1', text: 'Colin feared the oak.' });
    expect(open(room)).toEqual([]);
    first(room);
    // The scene and its log were signed for already.
    expect(open(room)).toEqual(['dialogue:colin:c1', 'facts:colin', 'ledger:c1', 'plan:colin', 'scene:s1', 'whole_plan']);
    expect(open(room, cleo, { scene: 's1', kinds: ['facts', 'plan'] })).toEqual(['facts:colin', 'plan:colin']);
    const facts = read(room, cleo, 'facts:colin');
    expect(facts).toMatchObject({ flags: 1, changed_by: ['Ada'], open_to_you: true, last_review: null, read: [{ flag: 'new', by: ['Ada'], text: expect.stringContaining('fear: sets "the oak"') }] });
    expect(facts.how).toContain('why would they do what they do');
    // Only what one person says in one chapter, and how they are meant to sound.
    expect(read(room, cleo, 'dialogue:colin:c1').read.map((one: any) => one.text)).toEqual([expect.stringContaining('"Mind it, lass,"'), expect.stringContaining('Voice:')]);
  });

  it('runs out when something changes, only where it matters, and adds up until it is read', () => {
    const room = story();
    first(room);
    signAll(room, cleo);
    expect(open(room)).toEqual([]);
    publish(room, ada, 's2', 'Colin sent Gwen to the oak alone.', [entry('sets', 'colin', 'sent', 'Gwen to the oak', 'sent Gwen to the oak'), entry('sets', 'gwen', 'whereabouts', 'the oak', 'Gwen to the oak')]);
    // Nobody said anything, and nothing was planned.
    expect(open(room)).toEqual(['facts:colin', 'facts:gwen', 'ledger:c1', 'plan:colin', 'plan:gwen', 'scene:s2']);
    publish(room, ben, 's3', 'Colin was never afraid of anything.', [entry('changes', 'colin', 'fear', 'nothing', 'never afraid')]);
    expect(read(room, cleo, 'facts:colin')).toMatchObject({ flags: 2, pieces: 3, changed_by: ['Ada', 'Ben'], last_review: { by: 'Cleo' } });
    // One reading clears them all.
    sign(room, cleo, 'facts:colin');
    expect(open(room)).not.toContain('facts:colin');
  });

  it('is not for whoever alone caused it, and is for either of two who did', () => {
    const room = story();
    first(room);
    expect(board(room, ada).blocks.find((one: any) => one.block === 'facts:colin')).toMatchObject({ open_to_you: false, why_not: expect.stringContaining('somebody else reads it') });
    expect(() => sign(room, ada, 'facts:colin')).toThrow('Only your own changes');
    expect(() => board(room, ada, { claim: ['facts:colin'] })).toThrow('Only your own changes');
    publish(room, ben, 's2', 'Colin was tired.', [entry('sets', 'colin', 'mood', 'tired', 'Colin was tired')]);
    expect(sign(room, ada, 'facts:colin')).toMatchObject({ ok: true, verdict: 'holds' });
    expect(() => sign(room, ben, 'scene:s2')).toThrow('Only your own changes');
    expect(sign(room, author, 'scene:s2').ok).toBe(true);
    // Who only reads the story signs for nothing.
    expect(() => board(room, actor('Rae', ['writer']), { claim: ['ledger:c1'] })).toThrow('Only a reviewer');
    expect(() => board(room, actor('Lim', ['reviewer'], 'agent', { clearance: 'limited' }))).toThrow('may see all of it');
  });

  it('can be claimed by one at a time, also on two copies, and is given back by itself', () => {
    const [here, there] = [tempDir('here'), tempDir('there')];
    const room = story('note', here);
    first(room);
    expect(board(room, cleo, { claim: ['facts:colin', 'plan:colin'] })).toMatchObject({ claimed: ['facts:colin', 'plan:colin'] });
    expect(() => board(room, ben, { claim: ['facts:colin'] })).toThrow('Cleo is reading');
    expect(() => sign(room, ben, 'facts:colin')).toThrow('Cleo is reading');
    expect(board(room, ben).blocks.find((one: any) => one.block === 'facts:colin')).toMatchObject({ claimed_by: 'Cleo', open_to_you: false });
    expect(() => board(room, cleo, { claim: ['ledger:c1', 'scene:s1', 'whole_plan', 'dialogue:colin:c1'] })).toThrow('At most 5');
    sign(room, cleo, 'facts:colin');
    expect(board(room, cleo, { release: ['plan:colin'] })).toMatchObject({ released: 1 });
    expect(board(room, ben, { claim: ['plan:colin'] }).ok).toBe(true);
    expect(() => board(room, cleo, { claim: ['facts:colin'] })).toThrow('Nothing in facts:colin has changed');
    share(here, there);
    const copy = openRoom(there);
    expect(board(copy, cleo).blocks.find((one: any) => one.block === 'plan:colin')).toMatchObject({ claimed_by: 'Ben' });
  });

  it('is signed for what was read, says what was checked, and can find a problem that stays until it is mended', () => {
    const room = story();
    first(room);
    const { print } = read(room, cleo, 'facts:colin');
    publish(room, ben, 's2', 'Colin was tired.', [entry('sets', 'colin', 'mood', 'tired', 'Colin was tired')]);
    expect(() => board(room, cleo, { block: 'facts:colin', print, verdict: 'holds', note: 'x' })).toThrow('not as you read it');
    expect(() => board(room, cleo, { block: 'facts:colin', print: read(room, cleo, 'facts:colin').print, verdict: 'holds' })).toThrow('what you checked');
    expect(sign(room, cleo, 'facts:colin', 'problem', { note: 'Afraid of the oak, and sends her there.' })).toMatchObject({ next: expect.stringContaining('stays on the board') });
    expect(read(room, ben, 'facts:colin')).toMatchObject({ problems: [{ by: 'Cleo', note: 'Afraid of the oak, and sends her there.' }] });
    publish(room, ben, 's2', 'Colin was tired of the oak.', [entry('sets', 'colin', 'mood', 'tired of it', 'Colin was tired of the oak')]);
    expect(open(room)).toContain('facts:colin');
    sign(room, cleo, 'facts:colin');
    expect(open(room)).not.toContain('facts:colin');
  });

  it('asks for the whole plan again when the plan changes, and for the person it is about', () => {
    const room = story();
    first(room);
    signAll(room, cleo);
    put(room, ada, { type: 'fact', id: 'why', subject: 'colin', predicate: 'reason', value: 'he wanted a second pair of ears', status: 'planned' });
    // A scene with Colin in it has to agree with what is now planned for him.
    expect(open(room)).toEqual(['plan:colin', 'scene:s1', 'whole_plan']);
    expect(read(room, cleo, 'whole_plan').read[0]).toMatchObject({ text: expect.any(String) });
    expect(read(room, cleo, 'whole_plan').read.filter((one: any) => one.flag)).toMatchObject([{ flag: 'new', by: ['Ada'] }]);
    // Whoever reads all of it has taken a second look at it too.
    expect(room.call(cleo, 'second_look', {}).waiting.map((one: any) => one.id)).toEqual(['why']);
    sign(room, cleo, 'whole_plan');
    expect(room.call(cleo, 'second_look', {}).waiting).toEqual([]);
    // What goes is missed as well, and what is put back as it was is not.
    put(room, ada, { id: 'gwen', delete: true });
    expect(read(room, cleo, 'whole_plan').gone).toMatchObject([{ what: 'person "Gwen"', by: ['Ada'] }]);
    sign(room, cleo, 'whole_plan');
    sign(room, cleo, 'plan:colin');
    sign(room, cleo, 'scene:s1');
    put(room, ada, { id: 'why', value: 'he was in a hurry' });
    expect(open(room)).toEqual(['plan:colin', 'scene:s1', 'whole_plan']);
    put(room, ada, { id: 'why', value: 'he wanted a second pair of ears' });
    expect(open(room)).toEqual([]);
    // A suggestion is not the plan yet.
    put(room, ada, { type: 'fact', subject: 'colin', predicate: 'height', value: 'tall', status: 'proposed' });
    expect(open(room)).toEqual([]);
  });

  it('reads the lines of one person again when they or their voice change, and nobody else\'s', () => {
    const room = story();
    publish(room, ada, 's1', '"Mind it, lass," said Colin.\n\n"I will," said Gwen.', [entry('sets', 'colin', 'mood', 'kind', 'Mind it, lass')]);
    signAll(room, cleo);
    publish(room, ben, 's1', '"Mind it, lass," said Colin.\n\n"I shan\'t," said Gwen.', [entry('sets', 'colin', 'mood', 'kind', 'Mind it, lass')]);
    expect(open(room, cleo, { kinds: ['dialogue'] })).toEqual(['dialogue:gwen:c1']);
    expect(read(room, cleo, 'dialogue:gwen:c1')).toMatchObject({ changed_by: ['Ben'], flags: 1 });
    sign(room, cleo, 'dialogue:gwen:c1');
    put(room, ada, { id: 'colin', voice: { says: ['lad'] } });
    expect(open(room, cleo, { kinds: ['dialogue'] })).toEqual(['dialogue:colin:c1']);
    expect(read(room, cleo, 'dialogue:colin:c1')).toMatchObject({ changed_by: ['Ada'] });
  });

  it('reads a later chapter again when what it takes over from an earlier one changes', () => {
    const room = story();
    first(room);
    publish(room, ben, 's3', 'Colin feared nothing now.', [entry('changes', 'colin', 'fear', 'nothing', 'feared nothing')]);
    signAll(room, cleo);
    publish(room, ada, 's1', 'Colin feared the ash.\n\n"Mind it, lass," said Colin.', [entry('sets', 'colin', 'fear', 'the ash', 'Colin feared the ash')]);
    expect(open(room, cleo, { kinds: ['ledger'] })).toEqual(['ledger:c1', 'ledger:c2']);
    expect(read(room, cleo, 'ledger:c2')).toMatchObject({ flags: 1, changed_by: ['Ada'] });
  });

  it('holds a scene until what it touches is read, takes reviews of the draft, and no agent can switch it off', () => {
    const room = story('block');
    const change = draft(room, ada, 's1', '"Mind it, lass," said Colin.', [entry('sets', 'colin', 'mood', 'kind', 'Mind it, lass')]);
    room.call(cleo, 'sign_review', { scene: 's1', revision: room.engine.branch('main').get(change)!.data.ops[0].set.revision, kind: 'voice_review' });
    expect(() => room.call(author, 'commit_change', { change })).toThrow(/blocks? approval/);
    expect(room.call(author, 'validate', { change, rules: ['FLAG-01'], scenes: ['s1'] }).findings).toMatchObject([{ blocks: true, message: expect.stringContaining('review_board') }]);
    // Nothing of a draft is on the board of what is out.
    expect(open(room)).toEqual(['whole_plan']);
    expect(open(room, cleo, { change })).toEqual(['dialogue:colin:c1', 'facts:colin', 'filed:s1', 'ledger:c1', 'plan:colin', 'scene:s1', 'whole_plan']);
    expect(() => put(room, ben, { type: 'project', policy: { reviews: 'off' } })).toThrow();
    signAll(room, cleo, { change });
    expect(open(room)).toEqual([]);
    room.call(author, 'commit_change', { change });
    // What was read as a draft has been read.
    expect(open(room)).toEqual([]);
    expect(room.call(author, 'validate', { rules: ['CONT-02', 'FLAG-01'] }).findings).toEqual([]);
  });
});

describe('what a scene reads from', () => {
  it('asks for the scene again when anybody or anything it names changes, and not for what it does not name', () => {
    const room = story();
    first(room);
    publish(room, ada, 's2', 'Gwen walked out to the oak.', [entry('sets', 'gwen', 'whereabouts', 'the oak', 'Gwen walked out to the oak')]);
    signAll(room, cleo);
    expect(open(room)).toEqual([]);
    put(room, ben, { id: 'gwen', description: 'A miller, older than she looks.' });
    expect(open(room)).toContain('scene:s2');
    expect(open(room)).not.toContain('scene:s1');
    expect(read(room, cleo, 'scene:s2').read.filter((one: any) => one.flag)).toMatchObject([{ flag: 'changed', by: ['Ben'], text: expect.stringContaining('older than she looks') }]);
    // How somebody talks is the dialogue's to read, not every scene's.
    signAll(room, cleo);
    put(room, ben, { id: 'colin', voice: { says: ['lass', 'aye'] } });
    expect(open(room).filter((key) => key.startsWith('scene:'))).toEqual([]);
    expect(open(room)).toContain('dialogue:colin:c1');
    // A fact planned about her, which holds by then, is something the scene has to agree with.
    signAll(room, cleo);
    put(room, ben, { type: 'fact', id: 'lame', subject: 'gwen', predicate: 'walks', value: 'with a stick, since s1', from: 's1', status: 'planned' });
    expect(open(room)).toContain('scene:s2');
  });
});

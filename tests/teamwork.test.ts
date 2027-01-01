import { afterEach, describe, expect, it } from 'vitest';
import { openRoom, type Room } from '../src/api/index.js';
import { actor, cleanUp, share, tempDir } from './helpers.js';

/** A team that works from one list: scenes side by side, everybody checking everybody, changes that ripple, and a story that is done only when all of it has been read as it stands. */

afterEach(cleanUp);
const author = actor('Ann');
const names = ['Ada', 'Ben', 'Cleo', 'Dov', 'Eve', 'Fay', 'Gus'];
const team = names.map((name) => actor(name, ['planner', 'writer', 'reviewer']));
const [ada, ben, cleo, dov] = team as [typeof author, typeof author, typeof author, typeof author];
type Who = typeof author;
const put = (room: Room, who: Who, ...records: Array<Record<string, unknown>>) => room.call(who, 'put_records', { records });
const code = (run: () => unknown): string => { try { run(); } catch (error) { return (error as { code: string }).code; } return 'fine'; };

const PEOPLE: Array<[string, string]> = [['colin', 'Colin'], ['gwen', 'Gwen']];
/** What each scene says: a paragraph on one person, and one on the other. */
const TEXT: Record<string, [string, string, string]> = {
  s1: ['colin', 'the oak', 'Colin kept well away from the oak while the kettle boiled.'], s2: ['gwen', 'the mill', 'Gwen counted eleven sacks at the mill and wrote down ten.'], s3: ['colin', 'a borrowed ladder', 'Colin carried a borrowed ladder past the chapel, twice.'],
  s4: ['gwen', 'the ferry', 'Gwen missed the ferry because the clock there was honest.'], s5: ['colin', 'a tin of nails', 'Colin emptied a tin of nails onto the vicar\u2019s desk.'], s6: ['gwen', 'the last sack', 'Gwen split the last sack open with a bread knife.'],
};

function story(dir = tempDir(), voice: Record<string, unknown> = { sample: ['s1'] }): Room {
  const room = openRoom(dir);
  put(room, author, { type: 'project', title: 'T', ...(Object.keys(voice).length ? { voice } : {}) }, { type: 'object', id: 'above', kind: 'narrator', name: 'From above', narrator: { mode: 'omniscient' } }, { type: 'project', narrator: 'above' }, { type: 'book', id: 'b', title: 'B' },
    { type: 'chapter', id: 'c1', book: 'b', title: 'One' }, { type: 'chapter', id: 'c2', book: 'b', title: 'Two' }, ...PEOPLE.map(([id, name]) => ({ type: 'object', id, kind: 'person', name })),
    ...['s1', 's2', 's3'].map((id) => ({ type: 'scene', id, title: `Title ${id}`, chapter: 'c1' })), ...['s4', 's5', 's6'].map((id) => ({ type: 'scene', id, title: `Title ${id}`, chapter: 'c2' })));
  return room;
}
const scene = (id: string) => { const [who, what, text] = TEXT[id]!; return { text, continuity: [{ does: 'sets', subject: who, about: `deed_${id}`, value: what, quote: what }] }; };

/** What an agent makes of a task it is given, going only by the answer. Returns what it did. */
function carryOut(room: Room, who: Who, given: any): string {
  const at = given.calls[given.calls.length - 1];
  const more = given.change ? { change: given.change } : {};
  switch (given.do) {
    case 'draft': return room.call(who, 'submit_draft', { scene: given.scene, assignment: given.assignment, propose: true, ...scene(given.scene) }) && 'draft';
    case 'audition': { const { revision } = room.call(who, 'submit_draft', { scene: given.scene, ...scene(given.scene) }); room.call(who, 'file_report', { kind: 'audition', revision, text: 'Dry.' }); return 'audition'; }
    case 'approve': case 'commit': case 'forward': room.call(who, at.action, { ...at.options, ...(at.action === 'approve' ? { note: 'Good.' } : {}) }); return given.do;
    case 'reread': room.call(who, 'mend', { scene: given.scene, reason: 'Read again with what changed. It holds.' }); return 'reread';
    case 'agree': room.call(who, 'file_report', { ...at.options, text: 'It is.' }); return 'agree';
    case 'read': {
      if (at.action === 'file_report') { room.call(who, 'file_report', { kind: 'reader', through: at.options.through, text: 'Fine.', read: [{ scene: at.options.through }] }); return 'panel'; }
      const { questions } = room.call(who, 'read_book', {});
      room.call(who, 'read_book', { answers: questions.map((one: any) => ({ question: one.id, answer: 'Nothing.' })) });
      return 'whole';
    }
    case 'check': {
      const action = at.action;
      if (action === 'review_board') {
        const { block } = at.options;
        let { print, next_cursor: cursor } = room.call(who, 'review_board', { block, ...more });
        while (cursor) ({ print, next_cursor: cursor } = room.call(who, 'review_board', { block, cursor, ...more }));
        room.call(who, 'review_board', { block, print, verdict: 'holds', note: 'Read all of it; thought of the last line, and left it.', ...more });
      } else if (action === 'second_look') {
        const ids = new Set(at.options.records.map((one: any) => one.id));
        room.call(who, 'second_look', { records: room.call(who, 'second_look', { limit: 200 }).waiting.filter((one: any) => ids.has(one.id)).map(({ id, print }: any) => ({ id, print })) });
      } else room.call(who, action, { ...at.options, note: 'It holds.' });
      return 'check';
    }
    default: {
      // Somebody decides on what is only a warning here.
      for (const key of given.because.map((one: string) => /\[([^\]]+)\]$/.exec(one)?.[1]).filter(Boolean)) room.call(who, 'resolve_finding', { finding: key, disposition: 'waive', reason: 'Right as it is.', ...more });
      return 'mend';
    }
  }
}

/** Everybody asks, does what they are given, and asks again, until nobody has anything to do. */
function run(room: Room, agents: Who[], rounds = 200): { did: Array<[string, string, string]>; refused: number } {
  let refused = 0;
  const did: Array<[string, string, string]> = [];
  for (let round = 0; round < rounds; round += 1) {
    // All of them take something first, so that they hold it at the same time.
    const given = agents.map((who) => [who, room.call(who, 'next_task', {})] as const);
    if (given.every(([, one]) => one.task === null)) return { did, refused };
    for (const [who, one] of given) if (one.task) {
      // While somebody reads, others change things. Who is told so goes on to the next.
      try { did.push([who.name, carryOut(room, who, one), one.scene ?? one.task]); } catch (error) { if (!['missing_authority', 'stale_input', 'conflict', 'unresolved_gate'].includes((error as { code: string }).code)) throw error; refused += 1; }
    }
  }
  throw new Error(`Still at it: ${JSON.stringify(room.call(author, 'next_task', { list: true }).tasks.slice(0, 6), null, 1)}`);
}

describe('one list for everybody', () => {
  it('gives several agents scenes to write at the same time, one each, in different chapters first', () => {
    const room = story();
    const given = [ada, ben, cleo].map((who) => room.call(who, 'next_task', {}));
    const drafts = given.filter((one) => one.do === 'draft');
    expect(drafts.length).toBeGreaterThanOrEqual(2);
    expect(new Set(drafts.map((one) => one.scene)).size).toBe(drafts.length);
    expect(new Set(drafts.slice(0, 2).map((one) => room.call(author, 'get_records', { ids: [one.scene] }).records[0].data.chapter)).size).toBe(2);
    expect(given[1]!.story).toMatchObject({ done: false, final_reading: 'later' });
    expect(drafts[0]).toMatchObject({ assignment: expect.any(String), how: expect.stringContaining('propose: true') });
    // Asking again gives back what was begun, and nobody holds a second scene or a chapter.
    expect(room.call(ada, 'next_task', {})).toMatchObject({ yours_already: true, scene: given[0]!.scene });
    expect(() => room.call(dov, 'claim_work', { scenes: ['s5', 's6'] })).toThrow('one scene at a time');
    const other = ['s1', 's2', 's3', 's4', 's5', 's6'].find((id) => !drafts.some((one) => one.scene === id))!;
    expect(() => room.call(ada, 'claim_work', { scenes: [other] })).toThrow('You still have');
  });

  it('frees a scene as soon as its draft is in, and turns its writer to other people\u2019s work', () => {
    const room = story();
    const mine = room.call(ada, 'next_task', {});
    const theirs = room.call(ben, 'next_task', {});
    carryOut(room, ada, mine);
    carryOut(room, ben, theirs);
    const next = room.call(ada, 'next_task', {});
    expect(next).toMatchObject({ do: 'check' });
    expect(next.scene ?? '').not.toBe(mine.scene);
    expect(room.call(ada, 'next_task', { list: true }).tasks.filter((one: any) => one.scene === mine.scene && one.do === 'check').every((one: any) => one.not_yours)).toBe(true);
    // Anybody may mend it now.
    expect(room.call(cleo, 'mend', { scene: mine.scene, edits: [{ block: 'p1', quote: TEXT[mine.scene]![2].split(' ')[0], with: 'Old ' + TEXT[mine.scene]![2].split(' ')[0] }], reason: 'Says who sooner.' })).toMatchObject({ ok: true, changed: ['p1'] });
  });

  it('carries a story from nothing to done, with everybody writing and everybody checking', () => {
    const room = story();
    const { did, refused } = run(room, team);
    expect(refused).toBeLessThan(did.length / 5);
    const end = room.call(ada, 'next_task', {});
    expect(end).toMatchObject({ task: null, done: true, story: { done: true, scenes: { asked: 6, written: 6, published: 6 }, checks_left: 0, final_reading: 'done' } });
    const project = room.call(author, 'get_project', {});
    expect(project.scenes.map((one: any) => one.standing)).toEqual(Array(6).fill('published'));
    expect(project.chapters.every((one: any) => one.done)).toBe(true);
    // Nobody wrote a whole chapter, and everybody checked.
    const writers = did.filter(([, what]) => what === 'draft');
    expect(writers).toHaveLength(6);
    expect(new Set(writers.map(([who]) => who)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(did.filter(([, what]) => what === 'check').map(([who]) => who)).size).toBe(team.length);
    // The blind reading of everything comes last.
    expect(did[did.length - 1]![1]).toBe('whole');

    // Published is not locked. One changed line brings the checks back, and the story is not done until it is read again.
    const mended = room.call(ben, 'mend', { scene: 's2', edits: [{ block: 'p1', quote: 'eleven', with: 'twelve' }], reason: 'Twelve is funnier beside ten.', continuity: [] });
    expect(mended).toMatchObject({ ok: true, published: false, continuity: { carried: 1 } });
    expect(room.call(author, 'read_scene', { scene: 's2' }).blocks[0].text).toContain('eleven');
    const again = run(room, team);
    expect(room.call(author, 'read_scene', { scene: 's2' }).blocks[0].text).toContain('twelve');
    expect(again.did.filter(([who]) => who === 'Ben').every(([, , what]) => what !== 's2')).toBe(true);
    expect(again.did.map(([, what]) => what)).toContain('whole');
    expect(room.call(ada, 'next_task', {})).toMatchObject({ done: true });
  }, 60_000);

  it('starts with an audition when the book has no voice, and waits for the author to choose', () => {
    const room = story(tempDir(), {});
    const given = team.slice(0, 4).map((who) => room.call(who, 'next_task', {}));
    expect(given.filter((one) => one.do === 'audition')).toHaveLength(3);
    // The others write on meanwhile, and not the scene the audition is about.
    expect(given.find((one) => one.do === 'draft')?.scene).not.toBe('s1');
    given.forEach((one, at) => { if (one.do === 'audition') carryOut(room, team[at]!, one); });
    const list = room.call(ada, 'next_task', { list: true });
    expect(list.waits_for_the_author[0]).toContain('Choose the voice');
    const { revision } = room.call(author, 'get_project', {}).voice.audition[0];
    put(room, author, { type: 'project', voice: { chosen: revision, why: 'It is alive.' } });
    expect(room.call(ada, 'next_task', { list: true }).tasks.find((one: any) => one.scene === 's1')).toMatchObject({ do: 'forward' });
  });

  it('gives agents on copies that have not met different work where it can, and says who got a scene that two took', () => {
    const dirs = team.slice(0, 4).map((who) => tempDir(who.id));
    const first = story(dirs[0]);
    share(...dirs);
    const rooms = [first, ...dirs.slice(1).map((dir) => openRoom(dir))];
    const given = rooms.map((room, at) => room.call(team[at]!, 'next_task', {}));
    expect(new Set(given.map((one) => one.task)).size).toBeGreaterThan(1);
    share(...dirs);
    const held = rooms.map((room, at) => room.call(team[at]!, 'next_task', {}));
    const scenes = held.filter((one) => one.do === 'draft').map((one) => one.scene);
    expect(new Set(scenes).size).toBe(scenes.length);
  });

  it('says when a team is too small to check itself', () => {
    const room = story();
    room.call(ada, 'next_task', {});
    expect(room.call(ada, 'next_task', {}).team).toContain('made for 6 or more');
  });
});

describe('mending', () => {
  const drafted = (): Room => { const room = story(); const one = room.call(ada, 'claim_work', { scenes: ['s1'] }).assignment.id; room.call(ada, 'submit_draft', { scene: 's1', assignment: one, propose: true, text: 'Colin kept away from the oak.\n\nGwen did not.', continuity: [{ does: 'sets', subject: 'colin', about: 'fear', value: 'the oak', quote: 'away from the oak' }, { does: 'sets', subject: 'gwen', about: 'fear', value: 'nothing', quote: 'did not' }] }); return room; };

  it('takes only what changes, carries the log, and replaces the change that waited', () => {
    const room = drafted();
    const before = room.call(ada, 'list_work', {}).changes[0].id;
    const made = room.call(ben, 'mend', { scene: 's1', edits: [{ block: 'p1', text: 'Colin kept away from the ash.' }, { after: 'p2', text: 'The kettle boiled.' }], reason: 'The oak was felled in chapter nought.' });
    expect(made).toMatchObject({ changed: ['p1', 'p3'], continuity: { carried: 1, needs_quote: [{ subject: 'colin' }] } });
    expect(room.call(ada, 'list_work', {}).changes.map((one: any) => one.id)).toEqual([made.change]);
    expect(made.change).not.toBe(before);
    // The entry that lost its words is not forgotten, and a later mend gives it new ones.
    const fixed = room.call(cleo, 'mend', { scene: 's1', continuity: [{ does: 'sets', subject: 'colin', about: 'fear', value: 'the ash', quote: 'away from the ash' }], reason: 'The log follows the text.' });
    expect(fixed.revision).toBe(made.revision);
    expect(fixed.continuity).not.toHaveProperty('needs_quote');
    expect(room.call(author, 'get_continuity', { scene: 's1', change: fixed.change }).log.entries.map((one: any) => one.value).sort()).toEqual(['nothing', 'the ash']);
    expect(code(() => room.call(dov, 'mend', { scene: 's1', revision: 'rev_gone', edits: [{ block: 'p1', text: 'X.' }], reason: 'x' }))).toBe('stale_input');
    expect(code(() => room.call(dov, 'mend', { scene: 's1', edits: [{ block: 'p1', text: 'X.' }], reason: ' ' }))).toBe('invalid');
  });

  it('is not signed for by whoever mended, nor by whoever wrote most of it', () => {
    const room = drafted();
    const { revision, change } = room.call(ben, 'mend', { scene: 's1', edits: [{ block: 'p2', text: 'Gwen did not, and did not say so.' }], reason: 'Gives her a secret.' });
    for (const who of [ben, cleo]) room.call(who, 'next_task', { list: true });
    room.call(cleo, 'discuss', { about: 's1', text: 'Here.' });
    expect(code(() => room.call(ben, 'sign_review', { scene: 's1', revision, kind: 'voice_review' }))).toBe('missing_authority');
    const long = room.call(ada, 'submit_draft', { scene: 's2', text: 'One.\n\nTwo.\n\nThree.', nothing_to_log: 'Only numbers.', propose: true });
    const last = room.call(ben, 'mend', { scene: 's2', revision: long.revision, edits: [{ block: 'p3', text: 'Four.' }], reason: 'A surprise.' });
    expect(() => room.call(ada, 'sign_review', { scene: 's2', revision: last.revision, kind: 'voice_review' })).toThrow('Most of this text is yours');
    expect(code(() => room.call(ada, 'approve', { change: last.change, verdict: 'approve' }))).toBe('missing_authority');
    expect(room.call(cleo, 'sign_review', { scene: 's2', revision: last.revision, kind: 'voice_review' }).ok).toBe(true);
    // A block with both their hands in it is read by somebody who had none.
    const block = room.call(ben, 'review_board', { change, limit: 200 }).blocks.find((one: any) => one.block === 'scene:s1');
    expect(block).toMatchObject({ open_to_you: false });
    expect(room.call(cleo, 'review_board', { change, limit: 200 }).blocks.find((one: any) => one.block === 'scene:s1')).toMatchObject({ open_to_you: true });
  });

  it('stops two agents who put a line back and forth, and leaves it to the author', () => {
    const room = drafted();
    const say = (who: Who, text: string) => room.call(who, 'mend', { scene: 's1', edits: [{ block: 'p2', text }], reason: 'Better.' });
    expect(say(ben, 'Gwen did not care.').ok).toBe(true);
    expect(say(ada, 'Gwen did not.').ok).toBe(true);
    const stopped = say(ben, 'Gwen did not care.');
    expect(stopped).toMatchObject({ ok: false, waits_for: 'author' });
    expect(code(() => say(cleo, 'Gwen went home.'))).toBe('missing_authority');
    expect(room.call(ada, 'next_task', { list: true }).waits_for_the_author.join()).toContain('nobody agrees');
    // Somebody else's paragraph is free, and the author's word frees this one.
    expect(room.call(cleo, 'mend', { scene: 's1', edits: [{ block: 'p1', quote: 'kept', with: 'stayed' }], reason: 'Plainer.' }).ok).toBe(true);
    room.call(author, 'file_report', { kind: 'verdict', item: stopped.note, verdict: 'decline', text: 'The short one.' });
    expect(say(dov, 'Gwen did not. She never had.').ok).toBe(true);
  });
});

describe('a change to the plan', () => {
  const written = (): Room => { const room = story(); put(room, author, { type: 'fact', id: 'age', subject: 'colin', predicate: 'age', value: '40', status: 'accepted' }); run(room, team); return room; };

  it('needs a reason and somebody else once scenes rest on it, and then brings up every scene, the near ones first', () => {
    const room = written();
    expect(() => put(room, ada, { id: 'age', value: '50' })).toThrow('First see whether the prose can be mended');
    expect(() => room.call(ada, 'propose_change', { records: [{ id: 'age', value: '50' }] })).toThrow('rationale');
    // Adding to the plan stays free.
    expect(put(room, ada, { type: 'object', id: 'vicar', kind: 'person', name: 'The vicar' }).ok).toBe(true);
    run(room, team);
    const { change } = room.call(ada, 'propose_change', { records: [{ id: 'age', value: '50' }], rationale: 'He remembers the flood.' });
    expect(code(() => room.call(ada, 'approve', { change, verdict: 'approve' }))).toBe('missing_authority');
    room.call(ben, 'approve', { change, verdict: 'approve' });
    room.call(ben, 'commit_change', { change });
    const { blocks } = room.call(cleo, 'review_board', { limit: 200 });
    const at = (key: string) => blocks.find((one: any) => one.block === key);
    for (const id of Object.keys(TEXT)) expect(at(`scene:${id}`)).toMatchObject({ because: [expect.stringContaining('the plan: the fact that Colin, age, is 50')] });
    expect(at('plan:gwen')).toMatchObject({ far: true });
    expect(at('scene:s1').far).toBeUndefined();
    expect(at('scene:s2').far).toBe(true);
    expect(blocks.findIndex((one: any) => one.block === 'scene:s1')).toBeLessThan(blocks.findIndex((one: any) => one.block === 'scene:s2'));
    // No scene is published in the full sense until it is read against the plan as it is now.
    const project = room.call(author, 'get_project', {});
    expect(project.scenes.every((one: any) => one.standing === 'checking')).toBe(true);
    expect(project.story).toMatchObject({ done: false });
    expect(room.call(author, 'validate', { rules: ['FLAG-01'], scenes: ['s1', 's2'] }).findings.map((one: any) => one.scene)).toEqual(['s1']);
    run(room, team);
    expect(room.call(ada, 'next_task', {})).toMatchObject({ done: true });
  }, 60_000);
});

describe('the last reading', () => {
  it('finds something, which is mended and checked, and then everything is read again', () => {
    const room = story();
    run(room, team);
    const { questions } = room.call(dov, 'read_book', {});
    room.call(dov, 'read_book', { answers: questions.map((one: any) => ({ question: one.id, answer: 'See below.' })), problems: [{ question: 'things', scene: 's6', quote: 'bread knife', what: 'She lost it in the river.', weight: 'heavy' }] });
    const given = room.call(ada, 'next_task', {});
    expect(given).toMatchObject({ do: 'mend', scene: 's6', story: { done: false } });
    room.call(ada, 'mend', { scene: 's6', edits: [{ block: 'p1', quote: 'a bread knife', with: 'her teeth' }], reason: 'The knife is gone.' });
    const { did } = run(room, team);
    expect(did.map(([, what]) => what)).toContain('whole');
    expect(room.call(ada, 'next_task', {})).toMatchObject({ done: true });
  }, 60_000);

  it('asks only for what was asked for, and no agent makes that less', () => {
    const room = story();
    put(room, author, { type: 'project', requested: ['c1'] });
    expect(() => room.call(actor('Cora', ['coordinator'], 'agent'), 'put_records', { records: [{ type: 'project', requested: ['s1'] }] })).toThrow('Only a person');
    run(room, team);
    expect(room.call(ada, 'next_task', {})).toMatchObject({ done: true, story: { scenes: { asked: 3, published: 3 } } });
    expect(room.call(author, 'get_project', {}).scenes.map((one: any) => one.standing)).toEqual(['published', 'published', 'published', 'planned', 'planned', 'planned']);
  }, 60_000);
});

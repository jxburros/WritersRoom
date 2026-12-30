import { afterEach, describe, expect, it } from 'vitest';
import { openRoom, type Room } from '../src/api/index.js';
import { actor, cleanUp, tempDir } from './helpers.js';

/** The story agrees with itself, and does what was planned. Most of these are mistakes a real run made. */

afterEach(cleanUp);
const author = actor('Ann');
const wendy = actor('Wendy', ['writer']);
const will = actor('Will', ['writer']);
const rex = actor('Rex', ['reviewer']);
const pia = actor('Pia', ['planner'], 'agent');
const put = (room: Room, ...records: Array<Record<string, unknown>>) => room.call(author, 'put_records', { records });

function story(): Room {
  const room = openRoom(tempDir());
  // The review board has tests of its own.
  put(room, { type: 'project', title: 'T', policy: { reviews: 'off' }, voice: { sample: ['s1'] } }, { type: 'object', id: 'teller', kind: 'narrator', name: 'From above', narrator: { mode: 'omniscient' } }, { type: 'project', narrator: 'teller' }, { type: 'book', id: 'b', title: 'B' }, { type: 'chapter', id: 'c1', book: 'b', title: 'One' }, { type: 'chapter', id: 'c2', book: 'b', title: 'Two' },
    { type: 'object', id: 'house', kind: 'group', name: 'The Household' }, { type: 'object', id: 'odile', kind: 'person', name: 'Odile', parent: 'house' }, { type: 'object', id: 'hask', kind: 'person', name: 'Hask', parent: 'house' },
    { type: 'scene', id: 's1', chapter: 'c1' }, { type: 'scene', id: 's2', chapter: 'c1' }, { type: 'scene', id: 's3', chapter: 'c2' });
  return room;
}
const entry = (does: string, subject: string, about: string, value: string, quote?: string, more = {}) => ({ does, subject, about, value, ...(quote ? { quote } : {}), ...more });
const draft = (room: Room, who: any, scene: string, text: string, continuity?: unknown[], more = {}) => room.call(who, 'submit_draft', { scene, text, ...(continuity ? { continuity } : {}), ...more }).revision as string;
const sign = (room: Room, scene: string, revision: string) => { room.call(rex, 'sign_review', { scene, revision, kind: 'voice_review' }); return room.call(rex, 'sign_review', { scene, revision, kind: 'continuity_review' }); };
const change = (room: Room, ...publish: Array<[string, string]>) => room.call(author, 'propose_change', { title: 'x', publish: publish.map(([scene, revision]) => ({ scene, revision })) }).change as string;
const clashes = (room: Room, id: string, rule = 'CONT-01') => room.call(author, 'validate', { change: id, rules: [rule] }).findings as any[];

describe('continuity', () => {
  it('sees a contradiction inside one scene: a hand that was just taken off', () => {
    const room = story();
    const text = 'Odile unscrewed the left hand.\n\nShe picked up the bar with the left hand.';
    const revision = draft(room, wendy, 's1', text, [entry('sets', 'house', 'left hand', 'off', 'unscrewed the left hand'), entry('relies_on', 'house', 'Left-Hand', 'on', 'with the left hand')]);
    expect(clashes(room, change(room, ['s1', revision]))).toMatchObject([{ scene: 's1', outcome: 'fail', severity: 'block', expected: 'off', observed: 'on', blocks: true }]);
  });

  it('sees that two drafts written side by side cannot both be true, though each is fine alone', () => {
    const room = story();
    const one = draft(room, wendy, 's1', 'Odile put the blotter in the safe.', [entry('sets', 'odile', 'the blotter', 'in her safe', 'put the blotter in the safe', { carry: true })]);
    const forgets = draft(room, will, 's2', 'Odile had the bath searched for a stamp.', [entry('sets', 'odile', 'mood', 'cross', 'had the bath searched')]);
    const wrong = draft(room, will, 's3', 'Odile had never seen a blotter.', [entry('relies_on', 'odile', 'the blotter', 'unknown to her', 'never seen a blotter')]);
    expect(clashes(room, change(room, ['s2', forgets]))).toEqual([]);
    expect(clashes(room, change(room, ['s1', one], ['s2', forgets], ['s3', wrong]))).toMatchObject([{ scene: 's2', observed: 'not dealt with' }, { scene: 's3', expected: 'in her safe' }]);
    // It can be dealt with by saying why it is let be.
    const lets = room.call(will, 'log_continuity', { scene: 's2', revision: forgets, entries: [entry('leaves', 'odile', 'the blotter', '', undefined, { why: 'She is not ready to say it.' })] });
    expect(lets.ok).toBe(true);
    expect(clashes(room, change(room, ['s1', one], ['s2', forgets]))).toEqual([]);
  });

  it('knows what the plan says, what happens out of sight, and that a change has to be shown', () => {
    const room = story();
    put(room, { type: 'fact', subject: 'odile', predicate: 'coat', value: 'green', status: 'accepted' }, { type: 'event', title: 'The coat is dyed', where: 'offstage', during: 's1', learned: 'never', status: 'accepted', leaves: [{ subject: 'odile', about: 'coat', value: 'black' }] });
    const first = draft(room, wendy, 's1', 'She wore the green coat.', [entry('relies_on', 'odile', 'coat', 'green', 'the green coat')]);
    const second = draft(room, wendy, 's2', 'The green coat hung there. A red scarf.', [entry('relies_on', 'odile', 'coat', 'green', 'green coat hung'), entry('relies_on', 'odile', 'scarf', 'red', 'A red scarf')]);
    const third = draft(room, wendy, 's3', 'Her coat was white.', [entry('sets', 'odile', 'coat', 'white', 'coat was white')]);
    expect(clashes(room, change(room, ['s1', first], ['s2', second], ['s3', third])).map((one) => [one.scene, one.outcome, one.expected ?? null])).toEqual([['s2', 'fail', 'black'], ['s2', 'unknown', null], ['s3', 'fail', 'black']]);
    room.call(wendy, 'log_continuity', { scene: 's3', revision: third, entries: [entry('changes', 'odile', 'coat', 'white', 'coat was white')] });
    expect(clashes(room, change(room, ['s1', first], ['s3', third]))).toEqual([]);
    expect(room.call(will, 'get_context', { scene: 's2' }).sections.find((one: any) => one.id === 'continuity').text).toContain('coat: black');
  });

  it('refuses words that cannot be said of anybody in that body, and lets a planner excuse them where they are said of someone else', () => {
    const room = story();
    put(room, { type: 'fact', id: 'face', subject: 'house', predicate: 'face', value: 'a woman of forty-six', status: 'accepted', rulesOut: ['unshaven', 'his beard'] });
    const revision = draft(room, wendy, 's1', 'Hask came down unshaven.\n\nThe carter was unshaven too.', [entry('sets', 'hask', 'mood', 'tired', 'Hask came down')]);
    const id = change(room, ['s1', revision]);
    expect(clashes(room, id)).toMatchObject([{ target: 'house', outcome: 'fail', evidence: [{ block: 'p1' }] }]);
    put(room, { type: 'exception', kind: 'trait', scene: 's1', block: 'p1', text: 'unshaven', reason: 'It is said of the dog.' });
    expect(clashes(room, id)).toEqual([]);
  });

  it('publishes no agent\'s scene without a log and a second reader, and lets the author alone', () => {
    const room = story();
    const bare = draft(room, wendy, 's1', 'Odile sat down.');
    expect(clashes(room, change(room, ['s1', bare]), 'CONT-02')).toMatchObject([{ blocks: true, observed: 'none' }]);
    expect(() => sign(room, 's1', bare)).toThrow('Nobody has written a continuity log');
    expect(() => room.call(wendy, 'log_continuity', { scene: 's1', revision: bare, entries: [] })).toThrow('empty');
    expect(() => room.call(wendy, 'log_continuity', { scene: 's1', revision: bare, entries: [entry('sets', 'odile', 'place', 'chair', 'stood up')] })).toThrow('not in one paragraph');
    room.call(wendy, 'log_continuity', { scene: 's1', revision: bare, entries: [entry('sets', 'odile', 'place', 'chair', 'sat down')] });
    const id = change(room, ['s1', bare]);
    expect(() => room.call(author, 'commit_change', { change: id })).toThrow('blocks approval');
    const both = actor('Wendy', ['writer', 'reviewer']);
    expect(() => room.call(both, 'sign_review', { scene: 's1', revision: bare, kind: 'continuity_review' })).toThrow('someone else');
    sign(room, 's1', bare);
    // A new log is not what was signed for.
    room.call(wendy, 'log_continuity', { scene: 's1', revision: bare, entries: [entry('sets', 'odile', 'place', 'floor', 'sat down')] });
    expect(clashes(room, id, 'CONT-02')).toMatchObject([{ observed: 'not signed' }]);
    sign(room, 's1', bare);
    expect(room.call(author, 'commit_change', { change: id }).ok).toBe(true);
    room.call(author, 'import_text', { scene: 's2', text: 'My own words.' });
    expect(room.call(author, 'validate', { scenes: ['s2'], rules: ['CONT-02'] }).findings).toEqual([]);
  });

  it('wants the facts of a scene filed under everybody, the place, the world and the plot, and gives them back by record', () => {
    const room = story();
    put(room, { type: 'object', id: 'bar', kind: 'place', name: 'The Bar' }, { type: 'object', id: 'tides', kind: 'system', name: 'Tides', system: { domain: 'everyday' } }, { type: 'object', id: 'debt', kind: 'subplot', name: 'The debt' }, { id: 's1', location: 'bar' });
    const text = 'Odile owed forty crowns. The bar smelled of tar. The tide turned at two.';
    const revision = draft(room, wendy, 's1', text, [entry('sets', 'house', 'debt', 'forty crowns', 'owed forty crowns')], { links: [{ target: 'odile', relation: 'present', quote: 'Odile owed' }, { target: 'tides', relation: 'uses_technique', technique: 'rule_shown_in_use', quote: 'The tide turned at two' }, { target: 'debt', relation: 'advances', quote: 'owed forty crowns' }] });
    const id = change(room, ['s1', revision]);
    room.call(rex, 'review_link', { links: room.call(rex, 'review_queue', { limit: 50 }).items.flatMap((one: any) => (one.kind === 'proposed' ? one.links.map((link: any) => link.id) : [])), disposition: 'accept' });
    // What is filed under the household holds for Odile. The rest is missing.
    expect(clashes(room, id, 'CONT-03')[0].observed.sort()).toEqual(['bar', 'debt', 'tides']);
    room.call(wendy, 'log_continuity', { scene: 's1', revision, entries: [entry('sets', 'odile', 'debt', 'forty crowns', 'owed forty crowns'), entry('sets', 'bar', 'smell', 'tar', 'smelled of tar'), entry('sets', 'tides', 'turns', 'at two', 'turned at two'), { does: 'leaves', subject: 'debt', why: 'Nothing new.' }] });
    expect(clashes(room, id, 'CONT-03')).toEqual([]);
    sign(room, 's1', revision);
    room.call(author, 'commit_change', { change: id });
    expect(room.call(author, 'get_continuity', { subject: 'bar' })).toMatchObject({ name: 'The Bar', facts: [{ about: 'smell', value: 'tar', scene: 's1', now: true }] });
    expect(room.call(will, 'get_context', { scene: 's2' }).sections.map((one: any) => one.id)).toContain('continuity');
  });

  it('keeps a log through an edit that leaves its words, and asks for a new one when they go', () => {
    const room = story();
    const one = draft(room, wendy, 's1', 'Odile sat down. It rained.', [entry('sets', 'odile', 'place', 'chair', 'sat down')]);
    const two = draft(room, wendy, 's1', 'Odile sat down. It snowed.', undefined, { base: one });
    expect(clashes(room, change(room, ['s1', two]))).toEqual([]);
    const three = draft(room, wendy, 's1', 'Odile stood. It snowed.', undefined, { base: two });
    expect(clashes(room, change(room, ['s1', three]))).toMatchObject([{ outcome: 'fail', message: expect.stringContaining('not in the text any more') }]);
  });
});

describe('the plan against the facts of the prose', () => {
  it('lets the prose add to the plan and never go against it, and holds it to what it added', () => {
    const room = story();
    put(room, { type: 'fact', id: 'job', subject: 'odile', predicate: 'work', value: 'keeps the books', status: 'accepted' }, { type: 'fact', subject: 'hask', predicate: 'work', value: 'none', status: 'accepted' });
    const one = draft(room, wendy, 's1', 'Odile kept the books. She was forty-six.', [entry('sets', 'odile', 'work', 'keeps the books', 'kept the books'), entry('sets', 'odile', 'age', 'forty-six', 'She was forty-six')]);
    const two = draft(room, wendy, 's2', 'Odile had left the books and sang now. She was fifty.', [entry('changes', 'odile', 'work', 'sings', 'sang now'), entry('sets', 'odile', 'age', 'fifty', 'She was fifty')]);
    const id = change(room, ['s1', one], ['s2', two]);
    // It said "changes", and is still against the plan. Its age is against the prose alone.
    expect(clashes(room, id, 'CONT-04')).toMatchObject([{ scene: 's2', outcome: 'fail', expected: 'keeps the books', observed: 'sings', blocks: true }]);
    expect(clashes(room, id, 'CONT-01')).toMatchObject([{ scene: 's2', expected: 'forty-six', observed: 'fifty' }]);
    const both = () => room.call(author, 'get_continuity', { change: id });
    expect(both().counts).toEqual({ agrees: 1, expands: 2, contradicts: 1, missing: 0, not_yet: 1 });
    // The scene may be right. Then the plan is changed, by somebody who may.
    put(room, { id: 'job', until: 's1' }, { type: 'fact', subject: 'odile', predicate: 'work', value: 'sings', from: 's2', status: 'accepted' });
    expect(clashes(room, id, 'CONT-04')).toEqual([]);
    expect(both().counts.contradicts).toBe(0);
  });

  it('wants what the plan has happen to be shown, and to leave behind what it says', () => {
    const room = story();
    put(room, { type: 'event', id: 'fire', title: 'The safe burns', scene: 's1', status: 'accepted', leaves: [{ subject: 'odile', about: 'papers', value: 'burnt' }] }, { type: 'event', id: 'rain', title: 'It rains', scene: 's1', status: 'accepted', coverage: 'optional' });
    const revision = draft(room, wendy, 's1', 'The safe burned. Odile saved her papers.', [entry('sets', 'odile', 'mood', 'cross', 'Odile saved')], { links: [{ target: 'fire', relation: 'depicts', quote: 'The safe burned' }] });
    const id = change(room, ['s1', revision]);
    expect(clashes(room, id, 'CONT-04').map((one) => [one.target, one.outcome]).sort()).toEqual([['fire', 'unknown'], ['odile', 'unknown']]);
    room.call(rex, 'review_link', { links: room.call(rex, 'review_queue', { limit: 50 }).items.flatMap((one: any) => (one.kind === 'proposed' ? one.links.map((link: any) => link.id) : [])), disposition: 'accept' });
    room.call(wendy, 'log_continuity', { scene: 's1', revision, entries: [entry('sets', 'odile', 'papers', 'saved', 'saved her papers')] });
    expect(clashes(room, id, 'CONT-04')).toMatchObject([{ target: 'odile', outcome: 'fail', expected: 'burnt', observed: 'saved' }]);
  });
});

describe('things that are kept track of', () => {
  it('cannot be used by somebody who does not have them, where they are not, without what they need, or once too often', () => {
    const room = story();
    put(room, { type: 'object', id: 'vault', kind: 'place', name: 'The Vault' }, { type: 'object', id: 'bar', kind: 'place', name: 'The Bar' }, { type: 'object', id: 'wig', kind: 'item', name: 'Peg\'s wig', tracked: true, power: { does: 'lets the wearer dance as Peg did', cost: 'eighteen hairs', uses: 1, needs: [{ about: 'state', value: 'dry' }] } },
      { type: 'event', title: 'Peg dies', where: 'backstory', when: 'long ago', learned: 'never', status: 'accepted', leaves: [{ subject: 'wig', about: 'with', value: 'odile' }, { subject: 'wig', about: 'state', value: 'dry' }] }, { id: 's1', location: 'bar' });
    const uses = (who: string, quote: string) => ({ does: 'uses', subject: 'wig', who, value: 'dances', quote });
    const log = (scene: string, revision: string, ...entries: unknown[]) => room.call(wendy, 'log_continuity', { scene, revision, entries });
    const at = (key: string, value: string, quote: string) => entry('changes', 'wig', key, value, quote);
    const one = draft(room, wendy, 's1', 'She danced in the wig. She danced again. It got wet.', [uses('odile', 'danced in the wig')]);
    const why = () => clashes(room, change(room, ['s1', one]), 'ITEM-02').map((found) => found.message.split('cannot: ')[1]);
    expect(why()).toEqual([]);
    log('s1', one, uses('odile', 'danced in the wig'), uses('odile', 'danced again'));
    expect(why()).toEqual(['it can be used once, and has been.']);
    log('s1', one, uses('hask', 'danced in the wig'));
    expect(why()).toEqual(['Odile has it, and not Hask.']);
    log('s1', one, at('with', 'nobody', 'She danced'), at('place', 'vault', 'in the wig'), uses('odile', 'danced again'));
    expect(why()).toEqual(['it is at The Vault, and the scene is not.']);
    log('s1', one, at('state', 'wet', 'She danced in'), uses('odile', 'danced again'));
    expect(why()[0]).toContain('it only works when state is "dry"');
    expect(() => log('s1', one, at('with', 'her aunt', 'It got wet'))).toThrow('is the id of whoever has it');
    log('s1', one, uses('odile', 'danced in the wig'), at('state', 'wet', 'It got wet'), { does: 'leaves', subject: 'bar', why: 'Nothing new of the place.' });
    sign(room, 's1', one);
    room.call(author, 'commit_change', { change: change(room, ['s1', one]) });
    expect(room.call(author, 'get_timeline', {}).items).toMatchObject([{ id: 'wig', with: 'odile', state: 'wet', used: 1, left: 0, turns: [{ about: 'with', event_title: 'Peg dies' }, { about: 'state' }, { about: 'use', who: 'odile', scene: 's1' }, { about: 'state', value: 'wet' }] }]);
    // To name it is to have to say where it is.
    const two = draft(room, wendy, 's2', 'Hask looked at Peg\'s wig.', [entry('sets', 'hask', 'mood', 'sad', 'Hask looked')]);
    expect(clashes(room, change(room, ['s2', two]), 'CONT-03')).toMatchObject([{ observed: ['wig'] }]);
    expect(room.call(will, 'get_context', { scene: 's2' }).sections.find((found: any) => found.id === 'items').text).toContain('Uses left: 0');
  });
});

const look = (room: Room) => room.call(rex, 'second_look', { records: room.call(rex, 'second_look', {}).waiting.map(({ id, print }: any) => ({ id, print })) });

describe('planned tropes', () => {
  const use = (technique: string, quote: string, stage?: string) => ({ relation: 'uses_technique', technique, quote, ...(stage ? { stage } : {}) });
  const log = [entry('sets', 'odile', 'place', 'here', 'Odile')];
  const plan = (room: Room, id: string) => (room.call(author, 'validate', { change: id, rules: ['PLAN-01'] }).findings as any[]).map((one) => [one.scene, one.key.split(':').pop(), one.outcome]);
  const accept = (room: Room, scene: string, revision: string) => { const ids: string[] = []; for (const one of room.call(rex, 'review_queue', { limit: 200 }).items) if (one.kind === 'proposed' && one.revision === revision && one.scene === scene) ids.push(...one.links.map((link: any) => link.id)); room.call(rex, 'review_link', { links: ids, disposition: 'accept' }); };

  it('have to land in the scene they were planned for, or be dropped with a reason', () => {
    const room = story();
    room.call(pia, 'put_records', { records: [{ id: 's1', techniques: ['banter', { technique: 'cliffhanger', note: 'on the stairs' }] }] });
    const revision = draft(room, wendy, 's1', 'Odile laughed. "You first." "After you."', log, { links: [use('banter', '"You first." "After you."')] });
    const id = change(room, ['s1', revision]);
    expect(plan(room, id)).toEqual([['s1', 'technique.banter', 'unknown'], ['s1', 'technique.cliffhanger', 'fail']]);
    accept(room, 's1', revision);
    room.call(pia, 'put_records', { records: [{ id: 's1', techniques: ['banter', { technique: 'cliffhanger', dropped: 'The quiet end is better.' }] }] });
    // One agent's word for it is not enough.
    expect(plan(room, id)).toEqual([['s1', 'technique.cliffhanger', 'fail']]);
    look(room);
    expect(plan(room, id)).toEqual([]);
  });

  it('can belong to a chapter or the whole book, and are due where that ends', () => {
    const room = story();
    room.call(pia, 'put_records', { records: [{ id: 'c1', techniques: [{ technique: 'only_one_bed', inverted: true, note: 'There are six beds.' }] }, { id: 'b', techniques: [{ technique: 'enemies_to_lovers', stance: 'lean' }, { technique: 'mentor', by: 's2', stance: 'lean' }] }] });
    expect(() => room.call(pia, 'put_records', { records: [{ id: 's1', techniques: [{ technique: 'mentor', by: 's2' }] }] })).toThrow('by');
    const first = draft(room, wendy, 's1', 'Odile counted the beds. There were six.', log, { links: [use('only_one_bed', 'Odile counted the beds', 'setup'), use('enemies_to_lovers', 'There were six', 'setup')] });
    accept(room, 's1', first);
    // Set up is not landed, and it is not due before the chapter ends.
    expect(plan(room, change(room, ['s1', first]))).toEqual([]);
    sign(room, 's1', first);
    look(room);
    room.call(author, 'commit_change', { change: change(room, ['s1', first]) });
    const told = room.call(wendy, 'get_context', { scene: 's2' }).sections.find((one: any) => one.id === 'tropes').text;
    expect(told).toContain('This chapter: only one bed [only_one_bed], turned over on purpose: There are six beds.. So far: set up in s1. IT HAS TO LAND IN THIS SCENE');
    expect(told).toContain('The whole book: enemies to lovers');
    const second = draft(room, wendy, 's2', 'Odile dragged hers over anyway.', log);
    expect(plan(room, change(room, ['s2', second]))).toEqual([['s2', 'book.b.mentor', 'fail'], ['s2', 'chapter.c1.only_one_bed', 'fail']]);
    room.call(wendy, 'add_links', { scene: 's2', revision: second, links: [use('only_one_bed', 'dragged hers over anyway', 'payoff')] });
    accept(room, 's2', second);
    expect(plan(room, change(room, ['s2', second]))).toEqual([['s2', 'book.b.mentor', 'fail']]);
    expect(room.call(author, 'get_points', {}).tropes.map((one: any) => [one.level, one.technique, one.state])).toEqual([['chapter', 'only_one_bed', 'under_way'], ['book', 'enemies_to_lovers', 'under_way'], ['book', 'mentor', 'ahead']]);
  });
});

describe('an id', () => {
  it('is not taken from one thing and given to another', () => {
    const room = openRoom(tempDir());
    put(room, { type: 'project', title: 'T' }, { type: 'object', id: 'tiplady', kind: 'place', name: "Tiplady's", description: 'A barber.' });
    expect(() => put(room, { type: 'object', id: 'tiplady', kind: 'person', name: 'Mrs Tiplady' })).toThrow('already belongs to the place');
    expect(room.call(author, 'get_records', { ids: ['tiplady'] }).records[0].data).toMatchObject({ kind: 'place', name: "Tiplady's" });
    // Meaning to is another matter.
    put(room, { id: 'tiplady', kind: 'group' });
    put(room, { id: 'tiplady', name: 'The Tipladys' });
    expect(room.call(author, 'get_records', { ids: ['tiplady'] }).records[0].data).toMatchObject({ kind: 'group', name: 'The Tipladys' });
  });
});

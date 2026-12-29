import { afterEach, describe, expect, it } from 'vitest';
import { openRoom, type Room } from '../src/api/index.js';
import { actor, cleanUp, tempDir } from './helpers.js';

/** What a story owes besides its plot on the page: a higher bar, people, places, a world, subplots, and what nobody sees. */

afterEach(cleanUp);
const author = actor('Ann');
const wendy = actor('Wendy', ['writer', 'planner', 'reviewer']);
const put = (room: Room, ...records: Array<Record<string, unknown>>) => room.call(author, 'put_records', { records });
const found = (room: Room, rule: string) => room.call(author, 'validate', { rules: [rule], include_passing: false }).findings as any[];
const write = (room: Room, scene: string, text: string) => room.call(author, 'import_text', { scene, text });
const long = (start: string) => `${start} ${'The rain kept on. '.repeat(200)}`;

function story(project: Record<string, unknown> = {}, count = 4): Room {
  const room = openRoom(tempDir());
  put(room, { type: 'project', title: 'T', scoring: { preset: 'three_act' }, ...project }, { type: 'object', id: 'ann', kind: 'person', name: 'Marta' }, ...Array.from({ length: count }, (_, at) => ({ type: 'scene', id: `s${at + 1}` })));
  return room;
}
const want = (room: Room, at = 0) => room.call(author, 'get_points', {}).scenes[at].want;

describe('how much is asked', () => {
  it('holds a story to one and a half times its shape, and more or less if told so', () => {
    const room = story();
    // The shape says mystery 2 and momentum 1 for the opening.
    expect(want(room)).toMatchObject({ mystery: { min: 3 }, momentum: { min: 2 }, character: { min: 3 }, setting: { min: 3 } });
    put(room, { type: 'project', scoring: { demand: 1 } });
    expect(want(room)).toMatchObject({ mystery: { min: 2 }, character: { min: 2 } });
    put(room, { type: 'project', scoring: { ground: { character: 5 } } });
    expect(want(room).character).toEqual({ min: 5 });
    expect(want(room).setting).toBeUndefined();
    expect(() => put(room, { type: 'project', scoring: { demand: 9 } })).toThrow();
    // Raising the bar is not changing the shape.
    expect(room.call(author, 'get_points', { catalog: true }).settings).toMatchObject({ preset: 'three_act', adjusted: false });
  });

  it('asks by the length of a scene, however long or short, and takes a curve of the author\'s own as it is', () => {
    const room = story();
    const [at, asked] = [(words: number) => `Marta ${'waited '.repeat(words - 1)}`, () => room.call(author, 'get_points', {}).scenes.map((one: any) => one.want.character.min)];
    [150, 750, 2000, 4000].forEach((words, index) => write(room, `s${index + 1}`, at(words)));
    expect(asked()).toEqual([1, 2, 3, 5]);
    // Before it is written, by what the planner thinks it will come to.
    const planned = story();
    put(planned, { id: 's1', words: 700 });
    expect(want(planned, 0).setting.min).toBeLessThan(want(planned, 1).setting.min);
    const own = story({ scoring: { curve: [{ at: 0, want: { tension: { min: 3 } } }], every: {} } });
    write(own, 's1', 'A note under the door.');
    expect(want(own)).toEqual({ tension: { min: 3 } });
  });

  it('advises a length for the book from its genre, until the author sets one', () => {
    const goal = (room: Room) => room.call(author, 'get_project', {}).length;
    const room = story({ scoring: { preset: 'three_act', genres: ['cozy_mystery'] } });
    expect(goal(room)).toMatchObject({ min: 60_000, max: 80_000, from: 'genre' });
    expect(goal(story({ genre: 'Historical, with ghosts' }))).toMatchObject({ min: 90_000, from: 'genre' });
    expect(goal(story())).toMatchObject({ min: 70_000, max: 100_000, from: 'usual' });
    expect(room.call(wendy, 'get_context', { scene: 's1' }).sections.find((one: any) => one.id === 'length').text).toContain('60,000 to 80,000');
    put(room, { type: 'project', length: 50_000 });
    expect(goal(room)).toMatchObject({ aim: 50_000, min: 45_000, from: 'author' });
    expect(() => room.call(wendy, 'put_records', { records: [{ type: 'project', length: 10 }] })).toThrow('author');
    put(room, { type: 'project', length: null });
    expect(goal(room).from).toBe('genre');
    expect(() => put(room, { type: 'project', length: { min: 9, max: 3 } })).toThrow('length');
  });

  it('asks for the world only where it is not the reader\'s own', () => {
    expect(want(story()).world).toBeUndefined();
    expect(want(story({ world: { kind: 'modern' } })).world).toBeUndefined();
    expect(want(story({ world: 'historical' })).world).toEqual({ min: 3 });
    expect(want(story({ scoring: { preset: 'three_act', genres: ['romantasy'] } })).world).toEqual({ min: 3 });
    expect(() => story({ world: { kind: 'odd' } })).toThrow('world.kind');
  });
});

describe('a world that is not ours', () => {
  it('has to be worked out, with a price and a limit, and to show', () => {
    const room = story({ world: { kind: 'invented', without: ['belief'] } });
    const missing = () => found(room, 'WORLD-01').filter((one) => one.key.includes('domain.')).map((one) => one.expected);
    expect(new Set(missing())).toEqual(new Set(['power', 'money', 'everyday', 'history', 'magic']));
    put(room, { type: 'object', id: 'tides', kind: 'system', name: 'Tide magic', system: { domain: 'magic', works: 'The sea lends.' } });
    expect(missing()).not.toContain('magic');
    expect(found(room, 'WORLD-01').find((one) => one.target === 'tides').observed).toEqual(['cost', 'limits']);
    put(room, { id: 'tides', system: { domain: 'magic', works: 'The sea lends.', cost: 'A year.', limits: 'Not inland.' } });
    for (const at of [1, 2, 3, 4]) write(room, `s${at}`, `The sea took a year from her in room ${at}.`);
    expect(found(room, 'WORLD-01').find((one) => one.target === 'tides').message).toContain('no reviewed passage shows it');
    room.call(author, 'add_links', { scene: 's2', links: [{ target: 'tides', relation: 'uses_technique', technique: 'price_paid_on_page', quote: 'The sea took a year from her' }] });
    expect(found(room, 'WORLD-01').some((one) => one.target === 'tides')).toBe(false);
    expect(found(story({ world: { kind: 'modern' } }), 'WORLD-01')).toEqual([]);
  });
});

describe('subplots, and what happens out of sight', () => {
  function plotted(): Room {
    const room = story();
    put(room, { type: 'object', id: 'debt', kind: 'subplot', name: 'The debt', plot: { maxGap: 1, next: 'She sells the boat.' } },
      { type: 'event', id: 'loan', title: 'Her father borrows', where: 'backstory', when: 'ten years before', time: { start: -3650 }, threads: ['debt'], learned: 's3', participants: ['ann'] },
      { type: 'event', id: 'birth', title: 'Marta is born', where: 'backstory', time: { start: -9000 }, learned: 'never' },
      { type: 'event', id: 'letter', title: 'The bank writes', where: 'offstage', during: 's2', threads: ['debt'], learned: 'later' },
      { type: 'event', id: 'visit', title: 'The bailiff comes', scene: 's1', threads: ['debt'] });
    return room;
  }

  it('puts everything in the order it happens, and follows a subplot through what is not shown', () => {
    const room = plotted();
    const line = room.call(author, 'get_timeline', {});
    expect(line.order).toEqual(['birth', 'loan', 'visit', 'letter']);
    expect(line.subplots).toMatchObject([{ id: 'debt', steps: ['loan', 'visit', 'letter'], moves: [{ scene: 's1', where: 'page' }, { scene: 's2', where: 'offstage' }], quiet: [] }]);
    expect(line.events.find((one: any) => one.id === 'letter')).toMatchObject({ where: 'offstage', during: 's2', learned: 'later', reader: 'waiting' });
    for (const at of [1, 2, 3, 4]) write(room, `s${at}`, `Room ${at} was cold.`);
    const quiet = found(room, 'PLOT-02').find((one) => one.key.includes('quiet'));
    expect(quiet).toMatchObject({ scene: 's4', outcome: 'fail', observed: 2 });
    put(room, { type: 'event', title: 'She counts what is left', where: 'offstage', during: 's3', threads: ['debt'], learned: 'never' });
    expect(found(room, 'PLOT-02').some((one) => one.key.includes('quiet'))).toBe(false);
  });

  it('reports what the reader should have been told, and what they were told too soon', () => {
    const room = plotted();
    for (const at of [1, 2, 3]) write(room, `s${at}`, 'My father borrowed it. The bank has written.');
    expect(found(room, 'PLOT-02').find((one) => one.target === 'loan')).toMatchObject({ scene: 's3', outcome: 'unknown' });
    room.call(author, 'add_links', { scene: 's3', links: [{ target: 'loan', relation: 'reports', quote: 'My father borrowed it' }] });
    expect(found(room, 'PLOT-02').some((one) => one.target === 'loan')).toBe(false);
    room.call(author, 'add_links', { scene: 's2', links: [{ target: 'letter', relation: 'reports', quote: 'The bank has written' }] });
    expect(found(room, 'PLOT-02').find((one) => one.target === 'letter')).toMatchObject({ scene: 's2', outcome: 'fail', message: expect.stringContaining('not to learn of it') });
  });

  it('tells a writer what goes on around the scene, and keeps a secret from whoever may not see it', () => {
    const room = plotted();
    put(room, { id: 'letter', visibility: 'secret' });
    const told = (who: any) => room.call(who, 'get_context', { scene: 's2' }).sections.find((one: any) => one.id === 'unseen')?.text ?? '';
    expect(told(wendy)).toContain('The bank writes');
    expect(told(wendy)).toContain('must not learn of it yet');
    expect(told(wendy)).toContain('She sells the boat.');
    const limited = actor('Lee', ['writer'], 'agent', { clearance: 'limited' });
    expect(told(limited)).not.toContain('The bank writes');
    expect(JSON.stringify(room.call(limited, 'get_timeline', {}))).not.toContain('The bank writes');
    expect(() => put(room, { type: 'event', title: 'x', where: 'offstage', scene: 's1' })).toThrow('out of sight');
    expect(() => put(room, { type: 'event', title: 'x', where: 'backstory', scene: 's1' })).toThrow('before the story');
  });
});

describe('chapters', () => {
  it('are pointed out when all have the same number of scenes', () => {
    const room = openRoom(tempDir());
    put(room, { type: 'project', title: 'T' }, { type: 'book', id: 'b', title: 'B' }, ...[1, 2, 3, 4].flatMap((at) => [{ type: 'chapter', id: `c${at}`, book: 'b', title: `C${at}` }, { type: 'scene', id: `s${at}a`, chapter: `c${at}` }, { type: 'scene', id: `s${at}b`, chapter: `c${at}` }]));
    expect(found(room, 'RHYTHM-01')).toMatchObject([{ severity: 'info', observed: [2, 2, 2, 2] }]);
    put(room, { type: 'scene', id: 's5', chapter: 'c2' });
    expect(found(room, 'RHYTHM-01')).toEqual([]);
  });
});

describe('a misspelled field', () => {
  it('is passed over, and whoever sent it is told', () => {
    const room = story();
    expect(room.call(author, 'get_points', { scen: 's1' }).ignored).toContain('scen');
    expect(room.call(author, 'get_points', { scene: 's1' }).ignored).toBeUndefined();
    expect(() => room.call(author, 'get_points', { scene: 'nope', limt: 3 })).toThrow('limt');
  });
});

describe('a change that publishes several scenes', () => {
  it('is measured whole, since a technique used again soon brings less', () => {
    const room = story({ scoring: { curve: [{ at: 0, want: { tension: { min: 4 } } }], every: {} } });
    const drafts = ['s1', 's2'].map((scene) => {
      const draft = room.call(wendy, 'submit_draft', { scene, text: `Ten minutes left in ${scene}.`, links: [{ relation: 'uses_technique', technique: 'ticking_clock', quote: 'Ten minutes left' }] });
      room.call(actor('Rex', ['reviewer']), 'review_link', { links: [draft.links[0].id], disposition: 'accept' });
      return { scene, revision: draft.revision };
    });
    for (const draft of drafts) expect(room.call(author, 'get_points', draft).earned.tension).toBe(4);
    const { change } = room.call(author, 'propose_change', { title: 'Both', publish: drafts });
    expect(room.call(author, 'get_points', { change }).scenes.slice(0, 2).map((one: any) => one.earned.tension)).toEqual([4, 2]);
    expect(room.call(author, 'validate', { change, rules: ['PACE-01'] }).findings).toMatchObject([{ scene: 's2', outcome: 'fail', observed: 2 }]);
    expect(room.call(author, 'get_points', {}).scenes[0].earned.tension ?? 0).toBe(0);
  });
});

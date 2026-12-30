import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openRoom, type Room } from '../src/api/index.js';
import { CATEGORIES, GENRES, SHAPES, TECHNIQUES } from '../src/core/points.js';
import { GUIDE } from '../src/guide.js';
import { scriptElements, scriptParagraphs, splitScript } from '../src/core/script.js';
import { actor, cleanUp, share, tempDir } from './helpers.js';

/** Points for interest, dialogue taken out of the story, and scripts. */

afterEach(cleanUp);
const author = actor('Ann');
const wendy = actor('Wendy', ['writer', 'planner', 'reviewer']);
const rex = actor('Rex', ['reviewer']);
const put = (room: Room, ...records: Array<Record<string, unknown>>) => room.call(author, 'put_records', { records });
const pace = (room: Room, scenes: string[] = [], passing = true) => room.call(author, 'validate', { rules: ['PACE-01'], scenes, include_passing: passing }).findings as any[];
const uses = (technique: string, quote: string, more = {}) => ({ relation: 'uses_technique', technique, quote, ...more });

function story(count = 3, scoring: Record<string, unknown> = { curve: [{ at: 0, want: { tension: { min: 3 } } }, { at: 1, want: { tension: { min: 7, max: 9 } } }], every: {} }): Room {
  const room = openRoom(tempDir());
  put(room, { type: 'project', title: 'T', continuity: 'off', scoring, voice: { sample: ['s1'] } }, { type: 'object', id: 'cal', kind: 'person', name: 'Cal' }, { type: 'object', id: 'noah', kind: 'person', name: 'Noah' },
    ...Array.from({ length: count }, (_, at) => ({ type: 'scene', id: `s${at + 1}`, title: `Scene ${at + 1}` })));
  return room;
}

describe('points for interest', () => {
  it('asks for nothing until a project turns it on', () => {
    const room = openRoom(tempDir());
    put(room, { type: 'project', title: 'T' }, { type: 'scene', id: 's1' });
    room.call(author, 'import_text', { scene: 's1', text: 'The clock ran.' });
    expect(pace(room)).toEqual([]);
    expect(room.call(author, 'get_points', { catalog: true })).toMatchObject({ on: false, scenes: [{ want: {}, gaps: [] }] });
    expect(room.call(wendy, 'get_context', { scene: 's1' }).sections.map((one: any) => one.id)).not.toContain('points');
  });

  it('draws the target between two places on the curve, and lets the author set one for a scene', () => {
    const room = story();
    const want = () => room.call(author, 'get_points', {}).scenes.map((one: any) => one.want.tension);
    expect(want()).toEqual([{ min: 3 }, { min: 5 }, { min: 7, max: 9 }]);
    put(room, { id: 's2', points: { tension: { max: 2 } } });
    expect(want()[1]).toEqual({ max: 2 });
    // Whoever has to reach a target does not move it.
    expect(() => room.call(wendy, 'put_records', { records: [{ id: 's2', points: { tension: 0 } }] })).toThrow('Only the author');
    expect(() => room.call(wendy, 'put_records', { records: [{ type: 'project', scoring: { on: false } }] })).toThrow('Only the author');
    // A book that is not outlined to the end can say how long it will be.
    put(room, { type: 'project', scoring: { scenes: 5 } });
    expect(want()).toEqual([{ min: 3 }, { max: 2 }, { min: 5 }]);
  });

  it('counts a technique once a reviewer accepts it, and tells the writer where a draft stands', () => {
    const room = story();
    const draft = room.call(wendy, 'submit_draft', { scene: 's1', text: 'Ten minutes left. Cal ran.', links: [uses('Ticking Clock', 'Ten minutes left')] });
    expect(draft.unresolved).toEqual([]);
    expect(draft.points).toMatchObject({ want: { tension: { min: 3 } }, earned: { total: 0 }, if_accepted: { tension: 4, momentum: 2, total: 6 }, gaps: [{ category: 'tension', state: 'waiting' }] });
    expect(draft.checks.findings.filter((one: any) => one.rule === 'PACE-01')).toMatchObject([{ outcome: 'unknown', severity: 'warning' }]);
    expect(() => room.call(wendy, 'review_link', { links: [draft.links[0].id], disposition: 'accept' })).toThrow('yourself');
    room.call(rex, 'review_link', { links: [draft.links[0].id], disposition: 'accept' });
    room.call(author, 'commit_change', { change: room.call(author, 'propose_change', { scene: 's1', revision: draft.revision }).change });
    expect(pace(room, ['s1'])).toMatchObject([{ outcome: 'pass', observed: 4 }]);
    // When the words around it change, it has to be looked at again.
    room.call(author, 'import_text', { scene: 's1', text: 'Ten minutes left, he lied. Cal ran.' });
    expect(pace(room, ['s1'])).toMatchObject([{ outcome: 'fail', observed: 0 }]);
  });

  it('gives less for the same trick again, and nothing for recording it twice', () => {
    const room = story(6);
    for (const at of [1, 2, 6]) {
      room.call(author, 'import_text', { scene: `s${at}`, text: 'Ten minutes left on the clock.' });
      room.call(author, 'add_links', { scene: `s${at}`, links: [uses('ticking_clock', 'Ten minutes left'), uses('ticking_clock', 'minutes left on the clock'), uses('ticking_clock', 'Ten minutes', { target: 'cal' })] });
    }
    const rows = room.call(author, 'get_points', {}).scenes;
    expect([1, 2, 6].map((at) => rows[at - 1].earned.tension)).toEqual([4, 2, 4]);
    const second = room.call(author, 'get_points', { scene: 's2' });
    expect(second).toMatchObject({ uses: [{ worth: 0.5 }], worn_out: ['ticking_clock'] });
    expect(second.would_help.tension).not.toContain('ticking_clock');
    expect(second.would_help.tension.length).toBeGreaterThan(0);
  });

  it('reports a scene that is too much, and a category that stays away too long', () => {
    const room = story(5, { curve: [{ at: 0, want: { total: [0, 5] } }], every: { humor: 2 } });
    for (let at = 1; at <= 4; at += 1) room.call(author, 'import_text', { scene: `s${at}`, text: `They fought in room ${at}.` });
    room.call(author, 'add_links', { scene: 's1', links: [uses('fight', 'They fought')] });
    expect(pace(room, [], false)).toMatchObject([{ scene: 's1', outcome: 'fail', observed: 6 }, { scene: 's3', outcome: 'fail', message: expect.stringContaining('No humor in 3') }]);
    room.call(author, 'add_links', { scene: 's2', links: [uses('banter', 'They fought')] });
    expect(pace(room, [], false).map((one) => one.scene)).toEqual(['s1']);
  });

  it('balances a plot before it is written, from the techniques planned for each scene', () => {
    const room = story();
    room.call(wendy, 'put_records', { records: [{ id: 's3', techniques: ['chase', { technique: 'confrontation', note: 'on the roof' }] }] });
    expect(() => room.call(wendy, 'put_records', { records: [{ id: 's3', techniques: ['deus_ex_machina'] }] })).toThrow('no technique');
    expect(room.call(author, 'get_points', { scene: 's3' })).toMatchObject({ planned: { tension: 5, momentum: 4 }, gaps: [{ category: 'tension', state: 'short', wanted: '7 to 9' }] });
    // A plan earns nothing.
    room.call(author, 'import_text', { scene: 's3', text: 'They talked.' });
    expect(room.call(author, 'get_points', { scene: 's3' })).toMatchObject({ earned: { total: 0 }, planned_not_found: ['chase', 'confrontation'] });
    const told = room.call(wendy, 'get_context', { scene: 's3' }).sections.find((one: any) => one.id === 'points').text;
    expect(told).toContain('100% of the way');
    expect(told).toContain('tension 7 to 9');
    expect(told).toContain('on the roof');
  });

  it('takes a project\'s own values, techniques and categories', () => {
    const room = story(2);
    put(room, { type: 'project', scoring: { categories: ['nostalgia'], techniques: { ticking_clock: { points: { nostalgia: 2 } }, empty_house: { name: 'the empty house', points: { nostalgia: 5 } }, fight: false } } });
    const catalog = room.call(author, 'get_points', { catalog: true, limit: 1000 }).techniques as any[];
    expect(catalog.find((one) => one.id === 'ticking_clock').points).toEqual({ nostalgia: 2 });
    expect(catalog.find((one) => one.id === 'empty_house')).toMatchObject({ name: 'the empty house', custom: true });
    expect(catalog.some((one) => one.id === 'fight')).toBe(false);
    // What was there before stays, and null puts a technique back.
    expect(room.call(author, 'get_points', {}).scenes[1].want).toEqual({ tension: { min: 7, max: 9 } });
    put(room, { type: 'project', scoring: { techniques: { ticking_clock: null } } });
    expect((room.call(author, 'get_points', { catalog: true, limit: 1000 }).techniques as any[]).find((one) => one.id === 'ticking_clock').points).toEqual({ tension: 4, momentum: 2 });
    for (const scoring of [{ preset: 'nope' }, { curve: [{ at: 2, want: {} }] }, { curve: [{ at: 0, want: { vibes: 2 } }] }, { techniques: { x: { points: { tension: 99 } } } }, { curve: [{ at: 0, want: { tension: [5, 2] } }] }]) expect(() => put(room, { type: 'project', scoring })).toThrow();
    put(room, { type: 'project', scoring: { preset: 'mystery' } });
    expect(room.call(author, 'get_points', {}).scenes[0].want.mystery).toEqual({ min: 5 }); // 3 in the shape, and half as much again
    // Sent back as it is, in whatever order, a shape stays what it was.
    const { curve } = room.call(author, 'get_points', { catalog: true }).settings;
    put(room, { type: 'project', scoring: { curve: curve.map((one: any) => ({ want: Object.fromEntries(Object.entries(one.want).reverse()), at: one.at })) } });
    expect(room.call(author, 'get_points', { catalog: true }).settings).toMatchObject({ preset: 'mystery', adjusted: false });
  });

  it('keeps from a limited agent what a technique is done with, and comes out the same on every copy', () => {
    const [one, two] = [tempDir('one'), tempDir('two')];
    const room = openRoom(one);
    put(room, { type: 'project', title: 'T', scoring: true }, { type: 'object', id: 'maker', kind: 'secret', name: 'The maker' }, { type: 'scene', id: 's1' });
    room.call(author, 'import_text', { scene: 's1', text: 'The wax was blue.' });
    room.call(author, 'add_links', { scene: 's1', links: [uses('planted_clue', 'The wax was blue', { target: 'maker' })] });
    expect(room.call(author, 'get_points', { scene: 's1' }).earned.mystery).toBe(3);
    const limited = actor('Lee', ['writer'], 'agent', { clearance: 'limited' });
    expect(room.call(limited, 'get_points', { scene: 's1' })).toMatchObject({ earned: { total: 0 }, uses: [] });
    share(one, two);
    expect(openRoom(two).call(author, 'get_points', {}).scenes).toEqual(room.call(author, 'get_points', {}).scenes);
  });

  it('refuses a connection that names no technique', () => {
    const room = story(1);
    room.call(author, 'import_text', { scene: 's1', text: 'Cal ran.' });
    expect(room.call(author, 'add_links', { scene: 's1', links: [uses('nonsense', 'Cal ran'), { relation: 'uses_technique', quote: 'Cal ran' }] }).unresolved).toHaveLength(2);
  });
});

describe('shapes, paths and genres', () => {
  const settings = (room: Room) => room.call(author, 'get_points', { catalog: true }).settings;

  it('has a library in which everything that is named exists and every target can be reached', () => {
    const known = new Set(TECHNIQUES.map((one) => one.id));
    expect(known.size).toBe(TECHNIQUES.length);
    for (const one of TECHNIQUES) { expect(one.about, one.id).toBeTruthy(); expect(Object.keys(one.points).every((category) => CATEGORIES[category]), one.id).toBe(true); }
    for (const genre of GENRES) for (const expected of genre.expects) for (const id of expected.any) expect(known.has(id), `${genre.id}: ${id}`).toBe(true);
    for (const shape of SHAPES.values()) {
      if (shape.of) expect(SHAPES.get(shape.of)?.of, shape.id).toBeUndefined();
      expect(new Set(shape.beats.map((one) => one.id)).size, shape.id).toBe(shape.beats.length);
      expect(shape.beats.map((one) => one.at), shape.id).toEqual(shape.beats.map((one) => one.at).sort((a, b) => a - b));
      for (const { want } of shape.curve) expect(Object.entries(want).reduce((sum, [category, bound]) => sum + (category === 'total' ? 0 : bound.min ?? 0), 0), shape.id).toBeLessThan(want.total!.max!);
    }
    for (const category of Object.keys(CATEGORIES)) expect(TECHNIQUES.filter((one) => (one.points[category] ?? 0) > 0).length, category).toBeGreaterThan(10);
  });

  it('takes every shape there is, and gives the library in answers that fit an agent', () => {
    const room = story(3);
    for (const id of SHAPES.keys()) { put(room, { type: 'project', scoring: { preset: id } }); expect(settings(room), id).toMatchObject({ preset: id, adjusted: false }); }
    for (const [name, input] of [['get_shapes', {}], ['get_shapes', { shape: 'fifteen_beats' }], ['get_points', { catalog: true }]] as const) expect(JSON.stringify(room.call(author, name, input)).length, name).toBeLessThan(36_000);
    for (const text of Object.values(GUIDE)) expect(text.length).toBeLessThan(35_000);
    expect(room.call(author, 'get_shapes', { of: 'romance' }).shapes.length).toBeGreaterThan(5);
    expect(room.call(author, 'get_points', { catalog: true, find: 'dread' }).techniques.every((one: any) => one.points.dread || /dread/.test(one.about))).toBe(true);
  });

  it('leans a path its own way without asking for the same thing in every scene', () => {
    const [parent, heist] = [SHAPES.get('page_turner')!, SHAPES.get('heist')!];
    expect(heist.curve).toEqual(parent.curve);
    expect(heist.every).toEqual({ ...parent.every, humor: 3 });
    expect(SHAPES.get('sitcom_episode')!.curve.every((one) => one.want.humor!.min === 2)).toBe(true);
  });

  it('uses a path as it is or as a template, and can go back to it', () => {
    const room = story(3);
    put(room, { type: 'project', scoring: { preset: 'fifteen_beats' } });
    expect(settings(room).beats).toHaveLength(15);
    put(room, { type: 'project', scoring: { beats: { midpoint: { at: 0.45, about: 'The letter is opened.' }, debate: false, the_storm: { name: 'The storm', at: 0.6 } } } });
    const now = settings(room);
    expect(now).toMatchObject({ preset: 'fifteen_beats', adjusted: true });
    expect(now.beats).toHaveLength(15);
    expect(now.beats.find((one: any) => one.id === 'midpoint')).toEqual({ id: 'midpoint', name: 'Midpoint', at: 0.45, about: 'The letter is opened.' });
    expect(now.beats.some((one: any) => one.id === 'debate')).toBe(false);
    // Naming the shape again undoes nothing. A reset does.
    put(room, { type: 'project', scoring: { preset: 'fifteen_beats' } });
    expect(settings(room).adjusted).toBe(true);
    put(room, { type: 'project', scoring: { preset: 'fifteen_beats', reset: true } });
    expect(settings(room).adjusted).toBe(false);
    expect(() => put(room, { type: 'project', scoring: { beats: [{ name: 'No place' }] } })).toThrow('needs at');
  });

  const path = (mode: string) => {
    const room = story(3, { curve: [{ at: 0, want: {} }], every: {}, path: mode, beats: [{ name: 'The call', at: 0, about: 'a letter comes' }, { name: 'The fall', at: 0.5, about: 'she loses it' }, { name: 'The end', at: 1, about: 'it is over' }] });
    return { room, shape: () => room.call(author, 'validate', { rules: ['SHAPE-01'], include_passing: true }).findings as any[], lands: (scene: string, beat: string) => room.call(author, 'add_links', { scene, links: [{ relation: 'lands_beat', beat, quote: 'It happened' }] }) };
  };

  it('tells a writer which beat a scene is, and checks for it only if the path is to be followed', () => {
    const { room, shape, lands } = path('follow');
    const told = room.call(wendy, 'get_context', { scene: 's2' }).sections.find((one: any) => one.id === 'points').text;
    expect(told).toContain('"The fall" [the_fall]: she loses it');
    expect(told).toContain('After it: "The end"');
    for (const id of ['s1', 's2']) room.call(author, 'import_text', { scene: id, text: 'It happened here.' });
    expect(shape()).toMatchObject([{ scene: 's1', outcome: 'fail', expected: 'the_call' }, { scene: 's2', outcome: 'fail', expected: 'the_fall' }]);
    lands('s2', 'the_call'); lands('s1', 'the_fall');
    expect(shape().map((one) => [one.scene, one.outcome, one.observed])).toEqual(expect.arrayContaining([['s2', 'pass', 'landed'], ['s1', 'pass', 'landed'], ['s1', 'fail', 'the_fall first']]));
    expect(lands('s1', 'no_such').unresolved).toHaveLength(1);
    const guide = path('guide');
    guide.room.call(author, 'import_text', { scene: 's1', text: 'It happened here.' });
    expect(guide.shape()).toEqual([]);
    expect(guide.room.call(author, 'get_points', {}).beats.map((one: any) => one.state)).toEqual(['missing', 'ahead', 'ahead']);
  });

  it('lets a planner move a beat to another scene, and a book have a shape of its own', () => {
    const { room } = path('guide');
    room.call(wendy, 'put_records', { records: [{ id: 's3', beats: ['the_fall'] }] });
    expect(room.call(author, 'get_points', {}).beats.find((one: any) => one.id === 'the_fall')).toMatchObject({ scene: 's3', planned: true });
    expect(() => room.call(wendy, 'put_records', { records: [{ id: 's3', beats: ['nope'] }] })).toThrow('no beat');
    put(room, { type: 'book', id: 'b2', title: 'Two', shape: 'kishotenketsu' }, { type: 'scene', id: 't1', book: 'b2' });
    expect(room.call(author, 'get_points', { book: 'b2' })).toMatchObject({ shapes: [{ name: 'Kish\u014dtenketsu' }], beats: [{ id: 'ki', book: 'b2' }, {}, {}, {}] });
    expect(() => room.call(wendy, 'put_records', { records: [{ id: 'b2', shape: 'heist' }] })).toThrow('Only the author');
  });

  it('says what readers of a genre still wait for, unless the author breaks it on purpose', () => {
    const room = story(2, { curve: [{ at: 0, want: {} }], every: {}, genres: ['romance'], path: 'follow' });
    put(room, { type: 'book', id: 'b', title: 'B' }, { id: 's1', book: 'b' }, { id: 's2', book: 'b' });
    for (const id of ['s1', 's2']) room.call(author, 'import_text', { scene: id, text: 'They spilled the wine.' });
    room.call(author, 'add_links', { scene: 's1', links: [uses('meet_cute', 'spilled the wine')] });
    const open = () => room.call(author, 'validate', { rules: ['SHAPE-01'] }).findings.filter((one: any) => one.key.includes('genre')).map((one: any) => one.key);
    expect(open()).toHaveLength(5);
    expect(open()).not.toContain('SHAPE-01:s1:genre.romance.the_meeting');
    // What belongs to the end is not met at the beginning.
    room.call(author, 'add_links', { scene: 's1', links: [uses('happily_ever_after', 'spilled')] });
    expect(open()).toHaveLength(5);
    put(room, { type: 'project', vision: { subverts: ['romance.together_at_the_end'] } });
    expect(open()).toHaveLength(4);
    expect(room.call(wendy, 'get_context', { scene: 's2' }).sections.find((one: any) => one.id === 'vision').text).toContain('Together at the end (romance)');
    // Romance may not stay away for more than two scenes, whatever the shape says.
    expect(room.call(author, 'get_points', {}).shapes[0].every.romance).toBe(2);
  });
});

describe('what the author means', () => {
  it('is the author\'s alone, and stays when the shape is changed', () => {
    const room = story(3);
    const boss = actor('Cora', ['coordinator']);
    put(room, { type: 'project', vision: { statement: 'Nobody is saved by love.', tone: ['dry'], avoid: ['happily_ever_after'], emphasis: { humor: 0, tension: 2 } } });
    for (const who of [wendy, boss]) expect(() => room.call(who, 'put_records', { records: [{ type: 'project', vision: { statement: 'Love wins.' } }] })).toThrow(/author/);
    for (const who of [wendy, boss]) expect(() => room.call(who, 'put_records', { records: [{ id: 's1', intent: 'Make it nice.' }] })).toThrow(/author/);
    room.call(boss, 'put_records', { records: [{ type: 'project', scoring: { preset: 'romcom_path' } }] });
    expect(room.call(author, 'get_project', {}).project.vision).toMatchObject({ statement: 'Nobody is saved by love.', emphasis: { humor: 0, tension: 2 } });
    // One part is changed without touching the others.
    put(room, { type: 'project', vision: { tone: ['dry', 'tender'] } });
    expect(room.call(author, 'get_project', {}).project.vision.statement).toBe('Nobody is saved by love.');
    const row = room.call(author, 'get_points', {});
    expect(row.scenes.some((one: any) => one.want.humor)).toBe(false);
    expect(row.shapes[0].every.humor).toBeUndefined();
    // What is turned up still fits under the ceiling.
    for (const { want } of row.scenes) expect(want.total.max).toBeGreaterThanOrEqual(Object.entries(want).reduce((sum: number, [category, bound]: any) => sum + (category === 'total' ? 0 : bound.min ?? 0), 0));
    const text = room.call(wendy, 'get_context', { scene: 's1' }).sections.find((one: any) => one.id === 'vision').text;
    expect(text).toContain('Nobody is saved by love.');
    expect(text).toContain('None at all of: humor');
  });

  it('blocks what is ruled out, never suggests it, and suggests what is favored first', () => {
    const room = story(2, { curve: [{ at: 0, want: { emotion: { min: 9 } } }], every: {} });
    put(room, { type: 'project', vision: { avoid: ['sacrifice'], favor: ['silent_scene'], must: ['mercy'] } });
    const help = room.call(author, 'get_points', { scene: 's1' }).would_help.emotion;
    expect(help[0]).toBe('silent_scene');
    expect(help).not.toContain('sacrifice');
    expect(() => put(room, { id: 's1', techniques: ['sacrifice'] })).toThrow('wants none');
    expect(() => put(room, { type: 'project', vision: { favor: ['sacrifice'] } })).toThrow('both');
    room.call(author, 'import_text', { scene: 's1', text: 'She gave it up.' });
    room.call(author, 'add_links', { scene: 's1', links: [uses('sacrifice', 'gave it up')] });
    const found = () => room.call(author, 'validate', { rules: ['VISION-01'] }).findings;
    expect(found()).toMatchObject([{ scene: 's1', outcome: 'fail', severity: 'block', blocks: true }]);
    // What has to be there may still come until every scene is written.
    room.call(author, 'import_text', { scene: 's2', text: 'He let him go.' });
    expect(found()).toHaveLength(2);
    room.call(author, 'add_links', { scene: 's2', links: [uses('mercy', 'let him go')] });
    expect(found()).toHaveLength(1);
  });

  it('leaves a scene alone that the author wants as it is', () => {
    const room = story(2);
    put(room, { id: 's1', free: true, intent: 'Only rain.' });
    room.call(author, 'import_text', { scene: 's1', text: 'Rain.' });
    expect(pace(room, ['s1'])).toEqual([]);
    expect(room.call(wendy, 'get_context', { scene: 's1' }).sections.find((one: any) => one.id === 'vision').text).toContain('Only rain.');
    expect(() => room.call(wendy, 'put_records', { records: [{ id: 's2', free: true }] })).toThrow('Only the author');
  });

  it('does not send every scene with the same gap to the same trick', () => {
    const room = story(6, { curve: [{ at: 0, want: { tension: { min: 5 } } }], every: {} });
    const first = Array.from({ length: 6 }, (_, at) => room.call(author, 'get_points', { scene: `s${at + 1}` }).would_help.tension[0]);
    expect(new Set(first).size).toBeGreaterThan(2);
  });
});

describe('dialogue on its own', () => {
  const TEXT = [
    '\u201cYou came,\u201d said Cal. \u201cGood.\u201d',
    '\u201cOf course,\u201d Noah quietly replied.',
    'Cal looked at the floor. \u201cThe letter is gone.\u201d',
    '\u201cGone?\u201d',
    'Noah said, \u201cThen we wait.\u201d',
    '\u201cI told you,\u201d I said.',
    '\u201cAsk Noah,\u201d she said.',
  ].join('\n\n');
  const start = () => {
    const room = story(2, { on: false } as any);
    put(room, { type: 'object', id: 'jamie', kind: 'person', name: 'Jamie' }, { id: 's1', pov: 'jamie' });
    room.call(author, 'import_text', { scene: 's1', text: TEXT });
    room.call(author, 'import_text', { scene: 's2', text: '\u201cIt begins like this,\u201d said Cal. \u201cA long time ago there was a house.\n\n\u201cAnd in it lived a man.\u201d' });
    return room;
  };

  it('gives every line, with how its speaker is known', () => {
    const all = start().call(author, 'extract_dialogue', { scenes: ['s1'] });
    expect(all.lines.map((one: any) => [one.text, one.speaker, one.how])).toEqual([
      ['You came,', 'cal', 'tag'], ['Good.', 'cal', 'tag'], ['Of course,', 'noah', 'tag'], ['The letter is gone.', 'cal', 'beat'], ['Gone?', null, null], ['Then we wait.', 'noah', 'tag'], ['I told you,', 'jamie', 'tag'], ['Ask Noah,', null, null],
    ]);
    expect(all).toMatchObject({ total: 8, unattributed: 2, guessed: 6, speakers: [{ id: 'cal', lines: 3 }, { id: 'noah', lines: 2 }, { id: 'jamie', lines: 1 }] });
  });

  it('gives the lines of one character, follows a speech over paragraphs, and saves them as a file', () => {
    const room = start();
    const mine = room.call(author, 'extract_dialogue', { speakers: ['cal'] });
    expect(mine.lines.map((one: any) => one.text)).toEqual(['You came,', 'Good.', 'The letter is gone.', 'It begins like this,', 'A long time ago there was a house.', 'And in it lived a man.']);
    const { text } = room.call(author, 'extract_dialogue', { speakers: ['cal'], scenes: ['s1'], format: 'text' });
    expect(text).toBe('# Cal: dialogue\n\n## 1. Scene 1\n\nYou came,\n\nGood.\n\nThe letter is gone.\n');
    const saved = room.call(author, 'extract_dialogue', { to_folder: true });
    expect(fs.readFileSync(path.join(room.dir, 'export', path.basename(saved.file)), 'utf8')).toContain('Noah: Then we wait.');
  });

  it('lets a person settle who speaks, and never counts a guess as evidence', () => {
    const room = start();
    put(room, { type: 'contract', scene: 's1', requirements: [{ id: 'a', target: 'cal', predicate: 'dialogue_turns', min: 1 }] });
    expect(room.call(author, 'validate', { scenes: ['s1'], rules: ['DLG-01'] }).findings).toMatchObject([{ outcome: 'unknown' }]);
    expect(room.call(author, 'extract_dialogue', { sure: true, speakers: ['cal'] }).total).toBe(0);
    const { links } = room.call(author, 'add_links', { scene: 's1', links: [{ target: 'noah', relation: 'speaks', quote: 'Gone?' }] });
    expect(room.call(author, 'extract_dialogue', { sure: true }).lines.filter((one: any) => one.speaker)).toMatchObject([{ text: 'Gone?', speaker: 'noah', how: 'reviewed' }]);
    room.call(author, 'review_link', { links: [links[0].id], disposition: 'reject' });
    expect(room.call(author, 'extract_dialogue', { unknown: true, scenes: ['s1'] }).lines.map((one: any) => one.text)).toEqual(['Gone?', 'Ask Noah,']);
  });

  it('gives a limited agent only what it may read', () => {
    const room = start();
    const lee = actor('Lee', ['writer'], 'agent', { clearance: 'limited', through: 's1#p2' });
    expect(room.call(lee, 'extract_dialogue', {}).lines.map((one: any) => one.text)).toEqual(['You came,', 'Good.', 'Of course,']);
  });
});

const SCRIPT = `Title: _**The Blue Seal**_
Credit: written by
Author: Ann

FADE IN:

# Act One

INT. KITCHEN - NIGHT #1#

Rain. CAL (30s) stands at the sink.

CAL
(not turning)
You came.
I did not think you would.

NOAH (V.O.)
Noah would have told me.

CUT TO:

EXT. STATION - DAWN

[[A note that

runs on]]

@McKay
All aboard.

CAL (CONT'D)
Wait!

# Act Two

.THE ROOF

BANG!
`;

describe('scripts', () => {
  it('reads the lines of a script for what they are', () => {
    const kinds = (text: string) => scriptElements(scriptParagraphs(text)).flat().map((one) => one.kind);
    expect(kinds('CAL\n(low)\nNo.')).toEqual(['cue', 'parenthetical', 'dialogue']);
    expect(kinds('BANG!\n\nCAL\n\nCUT TO:\n\n> FADE OUT.\n\n>THE END<\n\n!CAL\nruns\n\n...and then\n\n= idea')).toEqual(['action', 'action', 'transition', 'transition', 'centered', 'action', 'action', 'action', 'synopsis']);
    // Two spaces on an empty line keep a speech together.
    expect(kinds('CAL\nOne.\n  \nTwo.')).toEqual(['cue', 'dialogue', 'dialogue']);
    const split = splitScript(SCRIPT);
    expect(split.title).toBe('The Blue Seal');
    expect(split.chapters.map((one) => [one.title, one.scenes.map((scene) => scene.title)])).toEqual([['Act One', ['INT. KITCHEN - NIGHT', 'EXT. STATION - DAWN']], ['Act Two', ['THE ROOF']]]);
    expect(split.chapters[0]!.scenes[0]!.blocks[0]!.text).toBe('FADE IN:');
    expect(splitScript('Just talk.\n\nMore.').chapters).toHaveLength(1);
  });

  const start = () => {
    const room = openRoom(tempDir());
    const made = room.call(author, 'import_text', { text: SCRIPT, format: 'fountain' });
    put(room, { type: 'object', id: 'cal', kind: 'person', name: 'Cal' }, { type: 'object', id: 'noah', kind: 'person', name: 'Noah' });
    return { room, ids: made.scenes.map((one: any) => one.id) as string[] };
  };

  it('comes in as Fountain and goes out as the same scenes', () => {
    const { room, ids } = start();
    expect(room.call(author, 'read_scene', { scene: ids[0] })).toMatchObject({ format: 'script', blocks: [{ text: 'FADE IN:' }, {}, {}, { text: 'CAL\n(not turning)\nYou came.\nI did not think you would.' }, {}, {}] });
    const out = room.call(author, 'export', {});
    expect(out.format).toBe('fountain');
    const again = splitScript(out.text);
    expect(again).toEqual(splitScript(SCRIPT));
    const saved = room.call(author, 'export', { to_folder: true });
    expect(saved.file).toMatch(/manuscript\.fountain$/);
    // The lines of a speech stay lines in Markdown too.
    expect(room.call(author, 'export', { format: 'markdown' }).text).toContain('CAL  \n(not turning)  \nYou came.');
  });

  it('knows who speaks from the cue, for dialogue, contracts and a character\'s voice', () => {
    const { room, ids } = start();
    expect(room.call(author, 'extract_dialogue', {}).lines).toMatchObject([
      { speaker: 'cal', how: 'cue', text: 'You came. I did not think you would.' }, { speaker: 'noah', extension: 'V.O.' }, { speaker: null, speaker_name: 'McKay' }, { speaker: 'cal', extension: 'CONT\'D', text: 'Wait!' },
    ]);
    put(room, { type: 'contract', scene: ids[0], requirements: [{ id: 'a', target: 'cal', predicate: 'dialogue_turns', min: 1, max: 1 }, { id: 'b', target: 'noah', predicate: 'dialogue_turns', channel: 'physical' }] });
    const findings = room.call(author, 'validate', { rules: ['DLG-01', 'SCRIPT-01'], include_passing: true }).findings;
    expect(findings).toMatchObject([{ rule: 'DLG-01', item: 'a', outcome: 'pass' }, { rule: 'DLG-01', item: 'b', outcome: 'fail' }, { rule: 'SCRIPT-01', scene: ids[1], observed: 'McKay', severity: 'info' }]);
    put(room, { type: 'contract', scene: ids[1], requirements: [{ id: 'a', target: 'cal', predicate: 'name_count' }] });
    const context = room.call(wendy, 'get_context', { scene: ids[1] });
    expect(context.sections.find((one: any) => one.id === 'format').text).toContain('INT. KITCHEN');
    expect(context.sections.find((one: any) => one.id === 'voice.cal').text).toContain('You came.');
  });

  it('lets one scene of a novel be a script, and says which scenes a script export leaves out', () => {
    const room = story(2, { on: false } as any);
    put(room, { id: 's2', format: 'script' });
    room.call(author, 'import_text', { scene: 's1', text: 'Prose here.' });
    const draft = room.call(wendy, 'submit_draft', { scene: 's2', text: 'CAL\nNo.' });
    expect(room.call(author, 'read_scene', { scene: 's2', revision: draft.revision })).toMatchObject({ format: 'script', blocks: [{ text: 'CAL\nNo.' }] });
    room.call(author, 'commit_change', { change: room.call(author, 'propose_change', { scene: 's2', revision: draft.revision }).change });
    const out = room.call(author, 'export', { format: 'fountain' });
    expect(out).toMatchObject({ skipped: ['s1'] });
    expect(out.text).toBe('Title: T\n\n.Scene 2\n\nCAL\nNo.\n');
    expect(room.call(author, 'export', {}).format).toBe('markdown');
    expect(() => put(room, { id: 's2', format: 'haiku' })).toThrow('one of');
  });
});

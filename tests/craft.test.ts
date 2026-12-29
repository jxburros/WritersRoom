import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { openRoom, type Room } from '../src/api/index.js';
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
  put(room, { type: 'project', title: 'T', scoring }, { type: 'object', id: 'cal', kind: 'person', name: 'Cal' }, { type: 'object', id: 'noah', kind: 'person', name: 'Noah' },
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
    put(room, { type: 'project', scoring: { categories: ['dread'], techniques: { ticking_clock: { points: { dread: 2 } }, empty_house: { name: 'the empty house', points: { dread: 5 } }, fight: false } } });
    const catalog = room.call(author, 'get_points', { catalog: true }).techniques as any[];
    expect(catalog.find((one) => one.id === 'ticking_clock').points).toEqual({ dread: 2 });
    expect(catalog.find((one) => one.id === 'empty_house')).toMatchObject({ name: 'the empty house', custom: true });
    expect(catalog.some((one) => one.id === 'fight')).toBe(false);
    // What was there before stays, and null puts a technique back.
    expect(room.call(author, 'get_points', {}).scenes[1].want).toEqual({ tension: { min: 7, max: 9 } });
    put(room, { type: 'project', scoring: { techniques: { ticking_clock: null } } });
    expect((room.call(author, 'get_points', { catalog: true }).techniques as any[]).find((one) => one.id === 'ticking_clock').points).toEqual({ tension: 4, momentum: 2 });
    for (const scoring of [{ preset: 'nope' }, { curve: [{ at: 2, want: {} }] }, { curve: [{ at: 0, want: { vibes: 2 } }] }, { techniques: { x: { points: { tension: 99 } } } }, { curve: [{ at: 0, want: { tension: [5, 2] } }] }]) expect(() => put(room, { type: 'project', scoring })).toThrow();
    put(room, { type: 'project', scoring: { preset: 'mystery' } });
    expect(room.call(author, 'get_points', {}).scenes[0].want.mystery).toEqual({ min: 3 });
    // Sent back as it is, in whatever order, a shape stays what it was.
    const { curve } = room.call(author, 'get_points', { catalog: true });
    put(room, { type: 'project', scoring: { curve: curve.map((one: any) => ({ want: Object.fromEntries(Object.entries(one.want).reverse()), at: one.at })) } });
    expect(room.call(author, 'get_points', { catalog: true }).preset).toBe('mystery');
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

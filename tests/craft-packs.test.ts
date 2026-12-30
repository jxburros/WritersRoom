import { afterEach, describe, expect, it } from 'vitest';
import { openRoom, type Room } from '../src/api/index.js';
import { CHECKS, PACKS } from '../src/core/craft/catalog.js';
import { agentActor, parseArgs } from '../src/cli.js';
import { GUIDE } from '../src/guide.js';
import { McpServer } from '../src/mcp.js';
import { actor, cleanUp, tempDir } from './helpers.js';

/** The craft checks as a catalogue: packs that switch them, and a project that says which. */

afterEach(cleanUp);
const author = actor('Ann');
const wendy = actor('Wendy', ['writer', 'planner']);
const put = (room: Room, ...records: Array<Record<string, unknown>>) => room.call(author, 'put_records', { records });
const craftFound = (room: Room) => (room.call(author, 'validate', { rules: ['CRAFT-01', 'CRAFT-02'], limit: 500 }).findings as any[]).filter((one) => !one.key.includes(':worn.'));
const subjects = (room: Room) => craftFound(room).map((one) => one.key.split(':').slice(2).join(':'));

function book(texts: string[], project: Record<string, unknown> = {}): Room {
  const room = openRoom(tempDir());
  put(room, { type: 'project', title: 'T', continuity: 'off', ...project }, { type: 'object', id: 'cal', kind: 'person', name: 'Cal' }, { type: 'object', id: 'noah', kind: 'person', name: 'Noah' }, ...texts.map((_, at) => ({ type: 'scene', id: `s${at + 1}` })));
  texts.forEach((text, at) => room.call(author, 'import_text', { scene: `s${at + 1}`, text }));
  return room;
}
const five = (make: (x: string) => string) => ['nine', 'ten', 'eleven', 'twelve', 'six'].map(make);
/** Varied, plain prose: nothing in it should be counted by anything. */
const clean = (x: string) => `Cal walked down to the harbour at ${x} o'clock. The boats were in, and the gulls had found the nets before the men of ${x} had. He bought bread.\n\nIt rained.\n\nNoah met him by the crane with a list of ${x} things to fix on the roof, most of them small. They argued about the gutter for a while, then about the chimney at ${x}, which leaned. In the end Noah won ${x} to one, as he usually did when the subject was money. Cal carried the ladder home on his shoulder and took the long road past the chapel of ${x}.`;
const ending = (x: string) => `Cal walked along wall number ${x} until there was no more of it to walk along, and then turned.\n\nHe left number ${x}.`;
const bookisms = (x: string) => `"Get out of ${x}," she hissed. "Make me," Cal purred. "Fine," Noah chortled. "Good," she snapped.`;
const scene = (x: string, body: string) => `INT. HARBOUR ${x.toUpperCase()} - DAY\n\n${body}`;
const cleanScript = (x: string) => scene(x, `Cal mends a net.\n\nCAL\nPass me the ${x} hook.\n\nNOAH\nThis one?`);

/** For each check, a book in which it should be found, and how its findings are known. */
const POSITIVE: Record<string, { texts: string[]; script?: true; subject?: string; params?: Record<string, number> }> = {
  'dialogue.bookisms': { texts: five(bookisms) },
  'dialogue.tag_adverbs': { texts: five((x) => `"Go to ${x}," she said softly. "No," Cal said quietly. "Please," Noah said gently.`) },
  'dialogue.said_never': { texts: five((x) => `"Go to ${x}," she whispered. "No," Cal replied. "Why," Noah answered. "Because," she added.`) },
  'dialogue.tag_every_line': { texts: five((x) => [`"Go to ${x}," Cal said.`, '"No," Noah said.', '"Why not," Cal asked.', '"Because," Noah said.'].join('\n\n')) },
  'dialogue.untagged_run': { texts: five((x) => ['"Go."', '"No."', '"Why?"', '"Because."', '"Of what?"', `"Of ${x}."`, '"Ah."', '"Yes."', 'Cal left.'].join('\n\n')), subject: 'untagged.p1' },
  'tight.filter_words': { texts: five((x) => `Cal saw the boat at ${x}. He heard the gulls. He felt the cold. He noticed the rope. He realized it was late. He watched the tide.`) },
  'tight.began_to': { texts: five((x) => `Cal began to run at ${x}. Noah started to shout. The rain began to fall.`) },
  'tight.suddenly': { texts: five((x) => `Suddenly the door at ${x} opened. Suddenly it shut.`) },
  'tight.adverbs': { texts: five((x) => `At ${x} Cal walked slowly and carefully, quietly, softly, gently, sadly, warmly and coldly.`) },
  'tight.passive': { texts: five((x) => `The door at ${x} was opened. The boat was taken. The nets were mended. The fish were sold.`) },
  'tight.nominalizations': { texts: five((x) => `The destruction of ${x} was total. The realization of it came late.`) },
  'rhythm.sentence_sameness': { texts: five((x) => Array.from({ length: 15 }, (_, n) => `Cal walked to ${x}${n}.`).join(' ')) },
  'rhythm.paragraph_sameness': { texts: five((x) => Array.from({ length: 8 }, (_, n) => `Cal walked to ${x} ${n} again. He came back soon.`).join('\n\n')) },
  'rhythm.one_line_paragraphs': { texts: five((x) => [`Cal went to ${x}.`, 'Noah stayed.', 'The tide came in.', 'Nobody minded.'].join('\n\n')) },
  'young.long_sentences': { texts: five((x) => `Cal walked down to the harbour at ${x} where the boats were in and the gulls had found the nets before the men had and there was shouting along the wall about who owned which fish.`) },
  'young.long_words': { texts: five((x) => `At ${x} the extraordinary administration communicated considerable responsibility, unbelievably and diplomatically.`) },
  'script.long_action': { script: true, texts: five((x) => scene(x, `Cal climbs over the side of the boat with a coil of rope on one shoulder and a lamp in the other hand, and makes his way down the slippery ladder towards the black water, where the ${x} boats knock together in the swell, and the gulls wheel overhead, crying, as the rain comes in hard from the sea.`)), subject: 'action.p2' },
  'script.parentheticals': { script: true, texts: five((x) => scene(x, `Cal mends a net.\n\nCAL\n(softly)\nPass me the ${x} hook.`)) },
  'script.camera': { script: true, texts: five((x) => scene(x, `We see the harbour at ${x}. Angle on the crane.`)) },
  'script.long_speech': { script: true, texts: five((x) => scene(x, `Cal mends a net.\n\nCAL\n${Array.from({ length: 14 }, (_, n) => `I went down at ${x} ${n}`).join(', ')}.`)) },
  'lyric.end_words': { texts: five((x) => `I walked down to the sea\nand ${x} gulls came to me\nand nothing was the sea\nbut more and more the sea`), subject: 'endword.sea' },
  'comedy.laughter': { texts: five((x) => `Cal laughed at ${x}. Noah chuckled.`) },
  'comedy.exclaims': { texts: five((x) => `The boat at ${x} sank! The fish fled!`) },
  'comedy.joke_explained': { texts: five((x) => `Cal said he would sell the boat at ${x}. It was a joke.`) },
  'literary.abstractions': { texts: five((x) => `At ${x} grief came, then hope, then memory, then silence.`) },
  'literary.triplets': { texts: five((x) => `Cal took the rope, the lamp, and the ${x} hooks. He wanted bread, salt and water.`) },
};

describe('craft checks in packs', () => {
  it('has a catalogue in which every check has a pack, and every pack checks', () => {
    for (const check of CHECKS) expect(check.fixed || check.packs.every((pack) => PACKS.some((one) => one.id === pack))).toBe(true);
    for (const pack of PACKS) expect(CHECKS.some((check) => check.packs.includes(pack.id))).toBe(true);
    expect(Object.keys(POSITIVE).sort()).toEqual(CHECKS.filter((check) => !['core', 'habits'].some((pack) => check.packs.includes(pack)) && !check.fixed).map((check) => check.id).sort());
    expect(GUIDE.craft).toContain('dialogue.bookisms');
  });

  it('runs core and habits for prose and nothing else, until a pack is switched on', () => {
    const room = book(five(bookisms));
    expect(room.call(author, 'get_project', {}).craft.packs).toMatchObject({ core: true, habits: true, dialogue: false, screenplay: false });
    expect(subjects(room)).not.toContain('dialogue.bookisms');
    put(room, { type: 'project', craft: { packs: { dialogue: true } } });
    expect(subjects(room)).toContain('dialogue.bookisms');
    expect(room.call(wendy, 'get_context', { scene: 's1' }).sections.find((one: any) => one.id === 'craft').text).toContain('packs core, habits, dialogue');
    // A pack switched off takes its checks with it.
    const ends = book(five(ending));
    expect(subjects(ends)).toContain('short_endings');
    put(ends, { type: 'project', craft: { packs: { habits: false } } });
    expect(subjects(ends)).not.toContain('short_endings');
  });

  it('lets a single check beat its pack, either way', () => {
    const room = book(five(bookisms), { craft: { packs: { dialogue: true }, checks: { 'dialogue.bookisms': false } } });
    expect(subjects(room)).not.toContain('dialogue.bookisms');
    expect(room.call(author, 'get_project', {}).craft.on).not.toContain('dialogue.bookisms');
    const ends = book(five(ending), { craft: { packs: { habits: false }, checks: { 'craft.short_endings': true } } });
    expect(subjects(ends)).toEqual(['short_endings']);
    // Settings are kept when more are given, and null takes one away.
    put(ends, { type: 'project', craft: { checks: { 'craft.hedges': true } } });
    expect(ends.call(author, 'get_project', {}).project.craft).toEqual({ packs: { habits: false }, checks: { 'craft.short_endings': true, 'craft.hedges': true } });
    put(ends, { type: 'project', craft: { checks: { 'craft.short_endings': null } } });
    expect(subjects(ends)).toEqual([]);
  });

  it('takes the author\'s severity and numbers for a check', () => {
    const room = book(five(ending));
    expect(craftFound(room).find((one) => one.key.endsWith(':short_endings')).severity).toBe('info');
    put(room, { type: 'project', craft: { checks: { 'craft.short_endings': { severity: 'block' } } } });
    expect(craftFound(room).find((one) => one.key.endsWith(':short_endings')).severity).toBe('block');
    put(room, { type: 'project', craft: { checks: { 'craft.short_endings': { threshold: 1 } } } });
    expect(subjects(room)).not.toContain('short_endings');
    // A slip can be made to block as well.
    const twice = book(['Cal put the the cup down.']);
    put(twice, { type: 'project', craft: { checks: { 'craft.word_twice': { severity: 'block' } } } });
    expect(craftFound(twice)).toMatchObject([{ severity: 'block', message: 'A word stands twice: "the the".' }]);
  });

  it('refuses what it does not know, and lets only the author or a coordinator change it', () => {
    const room = book(['Cal sat.']);
    expect(() => put(room, { type: 'project', craft: { packs: { thriller: true } } })).toThrow('There is no craft pack "thriller". These exist: core, habits');
    expect(() => put(room, { type: 'project', craft: { checks: { 'craft.stock.nodd': false } } })).toThrow(/There is no craft check "craft.stock.nodd". Near it: .*craft.stock.nod/);
    expect(() => put(room, { type: 'project', craft: { checks: { 'craft.hedges': { loudness: 3 } } } })).toThrow('craft.hedges takes on, severity, threshold, min; not loudness');
    expect(() => put(room, { type: 'project', craft: { checks: { 'craft.hedges': { severity: 'loud' } } } })).toThrow('block, warning or info');
    expect(() => put(room, { type: 'project', craft: { checks: { 'craft.hedges': { threshold: -1 } } } })).toThrow('a number, 0 or more');
    expect(() => put(room, { type: 'project', craft: { style: true } })).toThrow('not style');
    expect(() => put(room, { type: 'project', craft: { checks: { 'craft.worn': false } } })).toThrow('ban list');
    expect(() => room.call(wendy, 'put_records', { records: [{ type: 'project', craft: { packs: { habits: false } } }] })).toThrow('Only the author');
  });

  it('gives a script project the screenplay pack, and the prose packs off', () => {
    const room = book(five(cleanScript), { format: 'script' });
    expect(room.call(author, 'get_project', {}).craft.packs).toMatchObject({ core: false, habits: false, screenplay: true });
    expect(room.call(author, 'get_project', {}).craft.on).toEqual(expect.arrayContaining(['script.camera']));
    expect(book(['Cal sat.']).call(author, 'get_project', {}).craft.packs.screenplay).toBe(false);
    // The guide gives the catalogue, and what is on where it is asked.
    const mcp = new McpServer(tempDir(), agentActor(parseArgs(['mcp'])));
    const answer = JSON.parse((mcp.handle({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'guide', arguments: { topic: 'craft' } } }) as any).result.content[0].text);
    expect(answer.text).toContain('Pack screenplay');
    expect(answer.here.packs).toMatchObject({ core: true, screenplay: false });
  });

  it('lets a poetry pack switch off prose habits, and counts end words only if asked', () => {
    const lines = five((x) => `I walked down to the sea\nand ${x} gulls came to me\nand nothing was the sea\nbut more and more the sea`);
    const room = book(lines, { craft: { packs: { 'poetry-lyric': true } } });
    const on = room.call(author, 'get_project', {}).craft.on as string[];
    expect(on).not.toContain('craft.short_endings');
    expect(on).not.toContain('lyric.end_words');
    expect(on).toContain('craft.word_twice');
    put(room, { type: 'project', craft: { checks: { 'lyric.end_words': true } } });
    expect(subjects(room)).toContain('endword.sea');
  });

  for (const [id, { texts, script, subject }] of Object.entries(POSITIVE)) {
    it(`${id} finds what it counts, and nothing in plain text`, () => {
      const craft = { packs: { core: false, habits: false, screenplay: false }, checks: { [id]: true } };
      const room = book(texts, { craft, ...(script ? { format: 'script' } : {}) });
      const found = craftFound(room).filter((one) => one.key.split(':').slice(2).join(':').startsWith(subject ?? id));
      expect(found.length, JSON.stringify(craftFound(room).map((one) => one.key))).toBeGreaterThan(0);
      expect(found[0].evidence[0].quote).toBeTruthy();
      expect(subjects(book(script ? five(cleanScript) : five(clean), { craft, ...(script ? { format: 'script' } : {}) }))).toEqual([]);
    });
  }

  it('finds nothing in plain prose with every pack on', () => {
    const craft = { packs: Object.fromEntries(PACKS.map((pack) => [pack.id, pack.id !== 'poetry-lyric'])), checks: { 'lyric.end_words': true, 'rhythm.sentence_sameness': { least: 3 }, 'rhythm.paragraph_sameness': { least: 3 } } };
    expect(subjects(book(five(clean), { craft }))).toEqual([]);
  });
});

import type { Model } from '../model.js';
import type { Severity } from '../rules.js';
import { formatOf } from '../script.js';
import { wordsOf } from '../text.js';
import { RoomError, isObject } from '../util.js';
import { HABIT_RUNS, SLIP_RUNS, type Params, type Slip } from './counts.js';
import { habits, saidTwice, sayHabit, slipsOfProse, type Habit } from './habits.js';

/**
 * Every check of the prose as prose, by id, and the packs that switch them on.
 * A pack serves a kind of writing; a project switches packs on and off, and
 * single checks after them: defaults, then packs, then checks. Every check
 * counts something in the text and quotes it. A slip (CRAFT-01) is in one
 * place; a habit (CRAFT-02) is what the whole book does again and again, and is
 * reported once it passes the check's threshold. A habit is a reason to look,
 * and never a verdict on a sentence.
 */

export type CraftRule = 'CRAFT-01' | 'CRAFT-02';
/** How a habit is measured: a share of what was counted (0 to 1), times in 10,000 words, or a plain count. */
export type Measure = 'share' | 'per10k' | 'count';
export interface CraftCheck { id: string; title: string; looks: string; rule: CraftRule; packs: string[]; measure?: Measure; params: Record<string, { value: number; says: string }>; /** On only when a project names it. */ asked?: true; /** Not a craft setting at all: on wherever the prose is read. */ fixed?: true }
export interface CraftPack { id: string; title: string; serves: string; on: 'prose' | 'script' | 'off'; /** Checks of other packs that this one switches off. */ mutes?: string[] }
export interface CheckSetting { on?: boolean; severity?: Severity; [param: string]: number | boolean | string | undefined }
export interface CraftSettings { packs?: Record<string, boolean>; checks?: Record<string, boolean | CheckSetting> }

const p = (value: number, says: string) => ({ value, says });
const slip = (id: string, title: string, looks: string, packs: string[], params: CraftCheck['params'] = {}, more: Partial<CraftCheck> = {}): CraftCheck => ({ id, title, looks, rule: 'CRAFT-01', packs, params, ...more });
const habit = (id: string, title: string, looks: string, packs: string[], measure: Measure, threshold: number, min: number, more: CraftCheck['params'] = {}): CraftCheck => ({
  id, title, looks, rule: 'CRAFT-02', packs, measure,
  params: { threshold: p(threshold, measure === 'share' ? 'the share (0 to 1) above which it is reported' : measure === 'per10k' ? 'times in 10,000 words above which it is reported' : 'times at which it is reported'), ...(measure === 'count' ? {} : { min: p(min, 'the fewest times before it is reported at all') }), ...more },
});
const stock = (key: string, what: string) => habit(`craft.stock.${key}`, `Stock gesture: ${what}`, `In the narration, ${what}.`, ['habits'], 'per10k', 6, 6);
const frame = (key: string, what: string) => habit(`craft.frame.${key}`, `Comparisons built with ${what}`, `Comparisons and turns built with ${what}.`, ['habits'], 'per10k', 7, 6);

export const PACKS: CraftPack[] = [
  { id: 'core', title: 'Slips', serves: 'any prose: what is a slip in every style', on: 'prose' },
  { id: 'habits', title: 'Habits of the prose', serves: 'any prose: endings, openings, stock gestures, comparisons, hedges, sentence starts', on: 'prose' },
  { id: 'dialogue', title: 'Dialogue tags', serves: 'books that talk a lot: said-bookisms, adverbs on tags, said avoided, tags on every line, long untagged runs', on: 'off' },
  { id: 'tight-prose', title: 'Tight prose', serves: 'lean, close prose: filter words, began to, suddenly, adverbs, passives, nominalizations', on: 'off' },
  { id: 'rhythm', title: 'Rhythm', serves: 'any prose that wants its sentences and paragraphs to vary', on: 'off' },
  { id: 'young-readers', title: 'Young readers', serves: 'books for children and early readers: long sentences, long words', on: 'off' },
  { id: 'screenplay', title: 'Screenplay', serves: 'scenes written as a script: long action, parentheticals, camera directions, long speeches', on: 'script' },
  { id: 'poetry-lyric', title: 'Poetry and lyric', serves: 'verse and lyric prose: switches off prose habits that a poem uses on purpose; end words if asked', on: 'off', mutes: ['craft.echo', 'craft.said_twice', 'craft.short_endings', 'craft.spoken_endings', 'craft.opens.speech', 'craft.opens.weather', 'craft.opens.waking', 'craft.starts', 'rhythm.sentence_sameness', 'rhythm.paragraph_sameness', 'rhythm.one_line_paragraphs', 'dialogue.untagged_run', 'dialogue.tag_every_line', 'young.long_sentences'] },
  { id: 'comedy', title: 'Comedy', serves: 'comic writing: laughter on the page, narration that exclaims, jokes explained', on: 'off' },
  { id: 'literary', title: 'Literary', serves: 'literary prose: abstract nouns, lists of three', on: 'off' },
];

export const CHECKS: CraftCheck[] = [
  slip('craft.word_twice', 'A word twice', 'The same word twice in a row ("the the").', ['core']),
  slip('craft.echo', 'A word or phrase again and again in one paragraph', 'Three words together three times in a short paragraph (five in a long one), or one word four times in a short one.', ['core']),
  slip('craft.said_twice', 'A sentence that stands in the book twice', 'A sentence of the narration of nine words or more that stands somewhere else already.', ['core']),
  // Worn phrases are moving to the ban list (BAN-01), which only a person lifts. Until then they are read here, whatever the packs say.
  habit('craft.short_endings', 'Scenes that end short', 'Scenes that end on a sentence of nine words or fewer.', ['habits'], 'share', 0.6, 5),
  habit('craft.spoken_endings', 'Scenes that end on speech', 'Scenes that end on somebody\'s line.', ['habits'], 'share', 0.6, 5),
  habit('craft.opens.speech', 'Scenes that open on speech', 'Scenes whose first paragraph opens with a line of speech.', ['habits'], 'share', 0.4, 4),
  habit('craft.opens.weather', 'Scenes that open on the weather', 'Scenes whose first sentence is the weather or the hour.', ['habits'], 'share', 0.4, 4),
  habit('craft.opens.waking', 'Scenes that open on waking', 'Scenes whose first sentence is somebody waking.', ['habits'], 'share', 0.4, 4),
  stock('eyebrow', 'an eyebrow goes up'), stock('nod', 'somebody nods'), stock('shrug', 'somebody shrugs'), stock('sigh', 'somebody sighs'), stock('grin', 'somebody grins or smirks'), stock('jaw', 'a jaw is clenched'),
  stock('eyes', 'eyes roll or narrow'), stock('silence', 'nobody says anything'), stock('stopped', 'somebody or something "stopped"'), stock('mouth', 'a mouth opens, works or tightens'), stock('swallow', 'somebody swallows'), stock('breath', 'a breath is taken'),
  frame('you_would', '"as you would"'), frame('like_a_man_who', '"like a man who"'), frame('as_if', '"as if" and "as though"'), frame('not_x_but_y', '"it was not X, it was Y"'), frame('something_like', '"something like"'),
  habit('craft.hedges', 'Hedges', 'Words such as very, rather, quite, almost and just in the narration.', ['habits'], 'per10k', 90, 20),
  habit('craft.starts', 'Sentences that begin alike', 'The three most frequent two-word openings of sentences of the narration.', ['habits'], 'share', 0.05, 12),
  habit('dialogue.bookisms', 'Said-bookisms', 'Speech tags whose verb acts the line out: hissed, purred, chortled, laughed, smiled.', ['dialogue'], 'share', 0.2, 4),
  habit('dialogue.tag_adverbs', 'Adverbs on speech tags', 'Speech tags with an adverb in -ly: said softly, asked quietly.', ['dialogue'], 'share', 0.15, 5),
  habit('dialogue.said_never', 'Said avoided', 'Speech tags whose verb is anything but said or asked.', ['dialogue'], 'share', 0.9, 10),
  habit('dialogue.tag_every_line', 'A tag on every line', 'Paragraphs of speech that carry a tag, where the speakers might be plain without.', ['dialogue'], 'share', 0.85, 20),
  slip('dialogue.untagged_run', 'Long runs of bare speech', 'Paragraphs of nothing but speech in a row: no tag, no beat, no narration.', ['dialogue'], { threshold: p(8, 'paragraphs in a row at which it is reported') }),
  habit('tight.filter_words', 'Filter words', 'saw, heard, felt, noticed, realized, watched in the narration: a watcher between the reader and the thing.', ['tight-prose'], 'per10k', 40, 12),
  habit('tight.began_to', 'Began to, started to', '"began to" and "started to" before the action itself.', ['tight-prose'], 'per10k', 6, 5),
  habit('tight.suddenly', 'Suddenly', '"suddenly", "all of a sudden", "all at once".', ['tight-prose'], 'per10k', 3, 3),
  habit('tight.adverbs', 'Adverb density', 'Adverbs in -ly in the narration.', ['tight-prose'], 'per10k', 150, 30),
  habit('tight.passive', 'Passive density', 'Sentences with a form of "to be" and a past participle (was taken, were seen). It counts "was tired" too: look before you change.', ['tight-prose'], 'share', 0.25, 15),
  habit('tight.nominalizations', 'Nominalizations', 'An action made a noun: "the destruction of", "his realization of".', ['tight-prose'], 'per10k', 12, 6),
  habit('rhythm.sentence_sameness', 'Sentences of one length', 'Scenes whose sentences of narration hardly vary in length.', ['rhythm'], 'share', 0.5, 3, { spread: p(0.4, 'how far lengths spread around their average (standard deviation over mean) below which a scene is flat'), least: p(15, 'sentences a scene needs to be measured') }),
  habit('rhythm.paragraph_sameness', 'Paragraphs of one length', 'Scenes whose paragraphs hardly vary in length.', ['rhythm'], 'share', 0.5, 3, { spread: p(0.3, 'how far lengths spread around their average below which a scene is flat'), least: p(8, 'paragraphs a scene needs to be measured') }),
  habit('rhythm.one_line_paragraphs', 'One-sentence paragraphs', 'Paragraphs of narration that are a single sentence.', ['rhythm'], 'share', 0.45, 15),
  habit('young.long_sentences', 'Long sentences', 'Sentences longer than a young reader holds in one breath.', ['young-readers'], 'share', 0.05, 5, { words: p(25, 'words above which a sentence is long') }),
  habit('young.long_words', 'Long words', 'Words of four syllables or more in the narration (a countable stand-in for rare words).', ['young-readers'], 'per10k', 200, 20, { syllables: p(4, 'syllables from which a word is long') }),
  slip('script.long_action', 'Long action', 'A block of action longer than a reader of scripts takes in at a glance.', ['screenplay'], { threshold: p(4, 'lines on the page above which it is reported') }),
  habit('script.parentheticals', 'Parentheticals', 'Speeches that carry a parenthetical such as (beat) or (softly).', ['screenplay'], 'share', 0.25, 5),
  habit('script.camera', 'Camera directions', 'Action that directs the camera: we see, angle on, close on, pan to.', ['screenplay'], 'count', 3, 0),
  habit('script.long_speech', 'Long speeches', 'Speeches longer than a few lines.', ['screenplay'], 'share', 0.15, 3, { words: p(60, 'words above which a speech is long') }),
  slip('lyric.end_words', 'End words again', 'The same word at the end of more lines of one poem than the threshold. Only if asked: in a villanelle or a sestina it is the form.', ['poetry-lyric'], { threshold: p(2, 'lines of one poem a word may end') }, { asked: true }),
  habit('comedy.laughter', 'Laughter on the page', 'Somebody laughs in the narration: it tells the reader a line was funny instead of letting it be.', ['comedy'], 'per10k', 10, 6),
  habit('comedy.exclaims', 'Narration that exclaims', 'Exclamation marks outside speech.', ['comedy'], 'per10k', 8, 5),
  habit('comedy.joke_explained', 'Jokes explained', 'The narration says that something was a joke, or funny.', ['comedy'], 'count', 2, 0),
  habit('literary.abstractions', 'Abstract nouns', 'grief, hope, memory, silence, soul and the like: feelings and ideas named instead of things shown.', ['literary'], 'per10k', 30, 10),
  habit('literary.triplets', 'Lists of three', '"the rain, the cold, and the dark": the rule of three as a reflex.', ['literary'], 'per10k', 15, 8),
];
export const CHECK_IDS = new Map(CHECKS.map((one) => [one.id, one]));
const PACK_IDS = new Map(PACKS.map((one) => [one.id, one]));

// ---- settings ----

const bad = (message: string): never => { throw new RoomError('invalid', message); };
const near = (id: string): string[] => { const [head, ...rest] = id.split('.'); const tail = rest.join('.'); return CHECKS.map((one) => one.id).filter((one) => !CHECK_IDS.get(one)!.fixed && ((tail.length > 2 && one.includes(tail.slice(0, 4))) || one.startsWith(`${head}.`))).slice(0, 10); };

/** craft {packs, checks} as stored. A setting given again replaces the one before; null removes it. */
export function normalizeCraft(value: unknown, before?: CraftSettings): CraftSettings | undefined {
  if (value === undefined || value === before) return before;
  if (value === null) return undefined;
  if (!isObject(value)) bad('craft is {packs: {<pack>: true|false}, checks: {<check>: true|false|{severity, threshold, ...}}}. The guide, topic craft, lists both.');
  const given = value as Record<string, unknown>;
  for (const key of Object.keys(given)) if (key !== 'packs' && key !== 'checks') bad(`craft has packs and checks, not ${key}.`);
  const packs: Record<string, boolean> = { ...(before?.packs ?? {}) };
  if (given.packs !== undefined) {
    if (!isObject(given.packs)) bad('craft.packs is {<pack>: true|false}.');
    for (const [id, on] of Object.entries(given.packs as Record<string, unknown>)) {
      if (!PACK_IDS.has(id)) bad(`There is no craft pack "${id.slice(0, 40)}". These exist: ${PACKS.map((one) => one.id).join(', ')}.`);
      if (on === null) delete packs[id]; else if (typeof on === 'boolean') packs[id] = on; else bad(`craft.packs.${id} is true or false.`);
    }
  }
  const checks: Record<string, boolean | CheckSetting> = { ...(before?.checks ?? {}) };
  if (given.checks !== undefined) {
    if (!isObject(given.checks)) bad('craft.checks is {<check>: true|false|{on, severity, threshold, ...}}.');
    for (const [id, setting] of Object.entries(given.checks as Record<string, unknown>)) {
      const check = CHECK_IDS.get(id);
      if (id === 'craft.worn') bad('Worn phrases are not a craft setting: they are on the ban list (rule BAN-01), which only a person can lift, in the vision (phrases) or with an exception of kind "phrase".');
      if (!check) { const close = near(id); bad(`There is no craft check "${id.slice(0, 60)}".${close.length ? ` Near it: ${close.join(', ')}.` : ''} The guide, topic craft, lists them all.`); }
      if (check!.fixed) bad(`${id} is not switched in craft: worn phrases are for the ban list, which only a person can lift.`);
      if (setting === null) { delete checks[id]; continue; }
      if (typeof setting === 'boolean') { checks[id] = setting; continue; }
      if (!isObject(setting)) bad(`craft.checks.${id} is true, false, or {on, severity, ${Object.keys(check!.params).join(', ')}}.`);
      const out: CheckSetting = {};
      for (const [key, one] of Object.entries(setting as Record<string, unknown>)) {
        if (key === 'on') { if (typeof one !== 'boolean') bad(`craft.checks.${id}.on is true or false.`); out.on = one as boolean; } else if (key === 'severity') { if (!['block', 'warning', 'info'].includes(one as string)) bad(`craft.checks.${id}.severity is block, warning or info.`); out.severity = one as Severity; } else if (check!.params[key]) { const number = typeof one === 'string' && one.trim() ? Number(one) : one; if (typeof number !== 'number' || !Number.isFinite(number) || number < 0) bad(`craft.checks.${id}.${key} is a number, 0 or more: ${check!.params[key]!.says}.`); out[key] = number as number; } else bad(`${id} takes on, severity${Object.keys(check!.params).length ? `, ${Object.keys(check!.params).join(', ')}` : ''}; not ${key.slice(0, 40)}.`);
      }
      checks[id] = out;
    }
  }
  const out: CraftSettings = { ...(Object.keys(packs).length ? { packs } : {}), ...(Object.keys(checks).length ? { checks } : {}) };
  return Object.keys(out).length ? out : undefined;
}

export interface CheckOn { check: CraftCheck; params: Params; severity?: Severity; why: string }

/** Whether a pack is on: as the project says, else as its kind of writing has it. */
export function packsOn(model: Model): Record<string, boolean> {
  return model.memo('craft.packs', () => {
    const project = model.project();
    const script = project.format === 'script';
    const scripted = script || model.scenes().some((scene) => formatOf(model, scene.id) === 'script');
    const given = (project.craft as CraftSettings | undefined)?.packs ?? {};
    return Object.fromEntries(PACKS.map((pack) => [pack.id, given[pack.id] ?? (pack.on === 'prose' ? !script : pack.on === 'script' ? scripted : false)]));
  });
}

/** The checks that are on, with their numbers: defaults, then packs, then the checks the project names. */
export function checksOn(model: Model): Map<string, CheckOn> {
  return model.memo('craft.on', () => {
    const packs = packsOn(model);
    const on = PACKS.filter((pack) => packs[pack.id]);
    const given = (model.project().craft as CraftSettings | undefined)?.checks ?? {};
    const out = new Map<string, CheckOn>();
    for (const check of CHECKS) {
      const mine = given[check.id];
      const muted = on.find((pack) => pack.mutes?.includes(check.id));
      const by = check.fixed ? 'always' : !check.asked && !muted ? check.packs.find((pack) => packs[pack]) : undefined;
      const set = typeof mine === 'object' ? mine.on ?? true : mine;
      if (!(set ?? Boolean(by))) continue;
      const params = Object.fromEntries(Object.entries(check.params).map(([key, one]) => [key, typeof mine === 'object' && typeof mine[key] === 'number' ? mine[key] as number : one.value]));
      out.set(check.id, { check, params, ...(typeof mine === 'object' && mine.severity ? { severity: mine.severity } : {}), why: set !== undefined ? 'named by the project' : by === 'always' ? 'always' : `pack ${by}` });
    }
    return out;
  });
}

// ---- what the checks that are on find ----

const echoMessage = (kind: string, what: string): string => (kind === 'twice' ? `A word stands twice: "${what}".` : kind === 'echo' ? `"${what}" comes again and again in one paragraph. If it is meant as a refrain, record an exception of kind "refrain".` : '');
const SLIP_CHECK: Record<string, string> = { twice: 'craft.word_twice', echo: 'craft.echo' };

/** Slips in place from the checks that are on, each with the check that found it. */
export function craftSlips(model: Model): Array<Slip & { severity?: Severity }> {
  return model.memo('craft.slips', () => {
    const on = checksOn(model);
    const out: Array<Slip & { severity?: Severity }> = [];
    const put = (one: Slip) => { const mine = on.get(one.check); if (mine) out.push({ ...one, ...(mine.severity ? { severity: mine.severity } : {}) }); };
    for (const one of slipsOfProse(model)) put({ scene: one.scene, block: one.block, quote: one.quote, check: SLIP_CHECK[one.kind]!, subject: `${one.kind}.${one.block}.${wordsOf(one.what).slice(0, 6).join('_')}`, what: one.what, message: echoMessage(one.kind, one.what), excusable: one.kind === 'echo' });
    if (on.has('craft.said_twice')) for (const one of saidTwice(model)) put({ scene: one.scene, block: one.block, quote: one.quote, check: 'craft.said_twice', subject: `again.${one.block}`, what: one.quote, message: `This sentence stands in ${one.before.scene === one.scene ? 'this scene' : one.before.scene} already: "${one.quote}". If it comes back on purpose, record an exception of kind "refrain".`, evidence: [{ scene: one.scene, block: one.block, quote: one.quote }, { ...one.before, note: 'earlier' }], records: [one.before.scene], excusable: true });
    for (const [id, run] of Object.entries(SLIP_RUNS)) { const mine = on.get(id); if (mine) for (const one of run(model, mine.params)) put(one); }
    return out;
  });
}

export interface CraftHabit extends Habit { loud: boolean; measure: Measure; severity?: Severity; says_all: string }

/** Habits from the checks that are on, each with whether it passes its threshold. */
export function craftHabits(model: Model): CraftHabit[] {
  return model.memo('craft.habits', () => {
    const on = checksOn(model);
    const all = [...habits(model), ...Object.entries(HABIT_RUNS).flatMap(([id, run]) => { const mine = on.get(id); return mine ? run(model, mine.params) : []; })];
    return all.flatMap((one) => {
      const mine = on.get(one.check);
      if (!mine || !one.spots.length) return [];
      const measure = mine.check.measure ?? 'count';
      const n = one.spots.length;
      const value = measure === 'share' ? n / Math.max(1, one.of) : measure === 'per10k' ? (n * 10_000) / Math.max(1, one.of) : n;
      const loud = measure === 'count' ? n >= mine.params.threshold! : n >= (mine.params.min ?? 0) && value > mine.params.threshold!;
      return [{ ...one, loud, measure, ...(mine.severity ? { severity: mine.severity } : {}), says_all: sayHabit(one, measure !== 'share') }];
    });
  });
}

// ---- what an agent is told ----

const paramsLine = (check: CraftCheck): string => Object.entries(check.params).map(([key, one]) => `${key} ${one.value} (${one.says})`).join('; ');

/** The catalogue in words, for the guide. */
export function catalogText(): string {
  return PACKS.map((pack) => {
    const mine = CHECKS.filter((check) => check.packs.includes(pack.id));
    return [`Pack ${pack.id} (${pack.on === 'prose' ? 'on by default in prose' : pack.on === 'script' ? 'on by default where there is a script' : 'off by default'}): ${pack.serves}.${pack.mutes ? ` Switches off: ${pack.mutes.join(', ')}.` : ''}`,
      ...mine.map((check) => `- ${check.id} [${check.rule}${check.measure ? `, ${check.measure}` : ''}${check.asked ? ', only if named' : ''}]: ${check.looks}${Object.keys(check.params).length ? ` Numbers: ${paramsLine(check)}.` : ''}`)].join('\n');
  }).join('\n\n');
}

/** Which packs and checks are on in this project. */
export function craftView(model: Model): { packs: Record<string, boolean>; on: string[]; settings: CraftSettings | null } {
  return { packs: packsOn(model), on: [...checksOn(model).keys()], settings: (model.project().craft as CraftSettings | undefined) ?? null };
}

/** One line for whoever drafts. */
export function craftBrief(model: Model): string {
  const packs = packsOn(model);
  const on = PACKS.filter((pack) => packs[pack.id]).map((pack) => pack.id);
  const named = Object.keys((model.project().craft as CraftSettings | undefined)?.checks ?? {});
  return `Craft checks on: ${on.length ? `packs ${on.join(', ')}` : 'no packs'}${named.length ? `; set one by one: ${named.join(', ')}` : ''}. The guide, topic craft, says what each counts. A count is a reason to look again, not a rule to write to.`;
}

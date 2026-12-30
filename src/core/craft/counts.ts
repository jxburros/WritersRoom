import type { Model } from '../model.js';
import { formatOf, scriptElements, type Element } from '../script.js';
import { spoken, wordCount, wordsOf } from '../text.js';
import { around, sentences, told, type Habit, type Spot, type Told } from './habits.js';

/**
 * The checks of the packs that are not on by default: dialogue tags, tight
 * prose, rhythm, young readers, scripts, verse, comedy and the literary. Each
 * counts something in the text and quotes where it found it. None of them says
 * that a sentence is wrong. The catalogue (catalog.ts) says which are on, and
 * how much is enough to report.
 */

/** Something in one place, reported under CRAFT-01. */
export interface Slip extends Spot { check: string; subject: string; what: string; message: string; evidence?: Array<Spot & { note?: string }>; records?: string[]; excusable?: boolean }
export type Params = Record<string, number>;

const lines = (model: Model): Told[] => told(model).filter((one) => one.words > 0);
/** Of a handful of scenes, nothing is a habit. */
const enough = (all: unknown[]): boolean => all.length >= 5;
const words = (all: Told[]): number => all.reduce((sum, one) => sum + one.words, 0);
const inNarration = (all: Told[], pattern: RegExp): Spot[] => all.flatMap((one) => one.blocks.flatMap((block) => [...block.told.matchAll(pattern)].map((hit) => ({ scene: one.scene, block: block.id, quote: around(block.text, hit.index) }))));
const counted = (id: string, says: string, pattern: RegExp) => (model: Model): Habit[] => { const all = lines(model); return enough(all) ? [{ id, check: id, says, spots: inNarration(all, pattern), of: words(all) }] : []; };
const spread = (values: number[]): number => { const mean = values.reduce((a, b) => a + b, 0) / values.length; return mean ? Math.sqrt(values.reduce((sum, one) => sum + (one - mean) ** 2, 0) / values.length) / mean : 0; };
const narrationOnly = (block: { text: string }): boolean => !spoken(block.text).length;

// ---- dialogue ----

const PLAIN = new Set(['said', 'says', 'say', 'asked', 'asks', 'ask']);
/** Verbs that do the actor's work in a speech tag. Whispered, murmured, shouted, replied and the like say how it was said, and are not here. */
export const BOOKISMS = new Set('hissed purred chortled growled snarled barked spat sneered snapped quipped retorted exclaimed intoned gushed cooed drawled breathed chuckled laughed smiled grinned smirked giggled sighed snorted huffed groaned moaned squeaked squealed trilled rasped croaked bellowed roared shrieked ejaculated opined interjected mused countered declared proclaimed admonished chided scoffed mocked teased beamed simpered pouted whined blurted gasped wheezed crowed'.split(' '));
const WHO = String.raw`(?:he|she|they|I|we|you|it|\p{Lu}[\p{L}'\u2019-]+|(?:the|his|her|my|their|our) [\p{L}'\u2019-]+)`;
/** A tag after a speech that ends on a comma, a question, a cry or a dash: "Go," she said. "Go," said Cal. */
const TAG = new RegExp(String.raw`[,?!\u2014\u2013\u2026-]["\u201d\u2019]\s+(?:${WHO}\s+(\p{L}+)|(\p{L}+)\s+${WHO}\b)(\s+\p{L}+ly\b)?`, 'gu');
/** Words that end in -ly and are not adverbs of manner. */
const NOT_ADVERBS = new Set('only early family ugly lonely friendly holy lovely silly daily belly jelly rally reply supply apply fly ally lily bully curly chilly hilly oily woolly likely unlikely deadly elderly costly lively monthly weekly yearly nightly hourly sly july gully tally wily burly surly jolly smelly bubbly wobbly cuddly prickly wrinkly sparkly scaly steely measly beastly ghastly ghostly homely comely manly womanly motherly fatherly brotherly sisterly cowardly worldly heavenly earthly orderly leisurely timely bodily gangly gnarly pearly frilly rely imply comply multiply italy reply holly dolly folly sully assembly anomaly melancholy'.split(' '));

interface Tag extends Spot { verb: string; adverb?: string; speech: boolean }
function tagsOf(model: Model): Tag[] {
  return model.memo('craft.tags', () => lines(model).flatMap((one) => one.blocks.flatMap((block) => [...block.text.matchAll(TAG)].flatMap((hit) => {
    const verb = (hit[1] ?? hit[2] ?? '').toLowerCase();
    // "said Cal" names its verb first; anything else that stands there is not a tag.
    if (hit[2] && !PLAIN.has(verb) && !BOOKISMS.has(verb)) return [];
    const adverb = hit[3]?.trim().toLowerCase();
    return [{ scene: one.scene, block: block.id, quote: around(block.text, hit.index), verb, ...(adverb && !NOT_ADVERBS.has(adverb) ? { adverb } : {}), speech: true }];
  }))));
}
const speechBlocks = (all: Told[]) => all.flatMap((one) => one.blocks.filter((block) => spoken(block.text).length).map((block) => ({ scene: one.scene, block })));

const bookisms = (model: Model): Habit[] => { const tags = tagsOf(model); return enough(lines(model)) ? [{ id: 'dialogue.bookisms', check: 'dialogue.bookisms', says: 'speech tags use a verb that acts the line out (hissed, purred, chortled, laughed)', spots: tags.filter((one) => BOOKISMS.has(one.verb)), of: tags.length }] : []; };
const tagAdverbs = (model: Model): Habit[] => { const tags = tagsOf(model); return enough(lines(model)) ? [{ id: 'dialogue.tag_adverbs', check: 'dialogue.tag_adverbs', says: 'speech tags carry an adverb (said softly, asked quietly)', spots: tags.filter((one) => one.adverb), of: tags.length }] : []; };
const saidNever = (model: Model): Habit[] => { const tags = tagsOf(model); return enough(lines(model)) ? [{ id: 'dialogue.said_never', check: 'dialogue.said_never', says: 'speech tags use a verb other than said or asked', spots: tags.filter((one) => !PLAIN.has(one.verb)), of: tags.length }] : []; };
const tagEveryLine = (model: Model): Habit[] => {
  const all = lines(model);
  if (!enough(all)) return [];
  const speech = speechBlocks(all);
  const tagged = speech.filter(({ block }) => { TAG.lastIndex = 0; return TAG.test(block.text) || /\b(?:said|asked|says|asks)\b/i.test(block.told); });
  return [{ id: 'dialogue.tag_every_line', check: 'dialogue.tag_every_line', says: 'paragraphs of speech carry a tag', spots: tagged.map(({ scene, block }) => ({ scene, block: block.id, quote: block.text.slice(0, 160) })), of: speech.length }];
};
/** Nothing but speech, paragraph after paragraph: no tag, no beat, not a word of narration. */
const untaggedRuns = (model: Model, params: Params): Slip[] => lines(model).flatMap((one) => {
  const out: Slip[] = [];
  let run: typeof one.blocks = [];
  const close = () => { if (run.length >= params.threshold!) out.push({ scene: one.scene, block: run[0]!.id, quote: run[0]!.text.slice(0, 160), check: 'dialogue.untagged_run', subject: `untagged.${run[0]!.id}`, what: `${run.length} paragraphs`, message: `${run.length} paragraphs of speech in a row, from ${run[0]!.id} to ${run[run.length - 1]!.id}, with no tag, no beat and no word of narration. A reader who loses count loses who is speaking. If each voice is plain enough on its own, leave it.`, evidence: [run[0]!, run[run.length - 1]!].map((block) => ({ scene: one.scene, block: block.id, quote: block.text.slice(0, 160) })) }); run = []; };
  for (const block of one.blocks) { if (spoken(block.text).length && wordCount(block.told) === 0) run.push(block); else close(); }
  close();
  return out;
});

// ---- tight prose ----

const FILTERS = /\b(?:saw|sees|heard|hears|felt|feels|noticed|notices|realized|realised|realizes|realises|watched|watches)\b/gi;
const BEGAN = /\b(?:began|begins|begin|beginning|started|starts|start|starting) to\b/gi;
const SUDDENLY = /\b(?:suddenly|all of a sudden|all at once)\b/gi;
const NOMINAL = /\b(?:the|a|an|his|her|their|its|my|our|your) [\p{L}]+(?:tion|sion|ment|ness|ance|ence|ity) of\b/giu;
const PARTICIPLE = /\b(?:was|were|is|are|been|being|be)\s+(?:\p{L}+ly\s+)?(?:\p{L}+ed|given|taken|seen|made|known|done|found|told|held|kept|left|brought|thrown|shown|written|broken|chosen|driven|eaten|forgotten|hidden|stolen|sold|paid|sent|built|caught|bought|torn|worn|sworn|spoken|frozen|woken|beaten|bitten|drawn|grown|hung|led|lost|meant|put|read|set|shut|struck|taught|understood|won)\b/iu;
const adverbs = (model: Model): Habit[] => { const all = lines(model); return enough(all) ? [{ id: 'tight.adverbs', check: 'tight.adverbs', says: 'Adverbs in -ly come {n}', spots: all.flatMap((one) => one.blocks.flatMap((block) => [...block.told.matchAll(/\b[a-z]{3,}ly\b/g)].filter((hit) => !NOT_ADVERBS.has(hit[0])).map((hit) => ({ scene: one.scene, block: block.id, quote: around(block.text, hit.index) })))), of: words(all) }] : []; };
const passive = (model: Model): Habit[] => {
  const all = lines(model);
  if (!enough(all)) return [];
  const every = all.flatMap((one) => one.blocks.flatMap((block) => sentences(block.told).map((line) => ({ scene: one.scene, block: block.id, quote: line.trim().slice(0, 160) }))));
  return [{ id: 'tight.passive', check: 'tight.passive', says: 'sentences of the narration have a form of "to be" with a past participle (was taken, were seen)', spots: every.filter((one) => PARTICIPLE.test(one.quote)), of: every.length }];
};

// ---- rhythm ----

const flatScenes = (model: Model, params: Params, id: string, says: string, measure: (one: Told) => { values: number[]; spot: Spot } | null): Habit[] => {
  const all = lines(model);
  if (!enough(all)) return [];
  const measured = all.map(measure).filter((one): one is { values: number[]; spot: Spot } => Boolean(one) && one!.values.length >= params.least!);
  return [{ id, check: id, says, spots: measured.filter((one) => spread(one.values) < params.spread!).map((one) => one.spot), of: measured.length }];
};
const sentenceSameness = (model: Model, params: Params): Habit[] => flatScenes(model, params, 'rhythm.sentence_sameness', 'scenes measured have sentences of about one length', (one) => {
  const plain = one.blocks.filter(narrationOnly);
  const all = plain.flatMap((block) => sentences(block.text).map((line) => ({ block, line })));
  return all.length ? { values: all.map(({ line }) => wordCount(line)), spot: { scene: one.scene, block: all[0]!.block.id, quote: all.slice(0, 3).map(({ line }) => line.trim()).join(' ').slice(0, 160) } } : null;
});
const paragraphSameness = (model: Model, params: Params): Habit[] => flatScenes(model, params, 'rhythm.paragraph_sameness', 'scenes measured have paragraphs of about one length', (one) => ({ values: one.blocks.map((block) => wordCount(block.text)), spot: { scene: one.scene, block: one.blocks[0]!.id, quote: one.blocks[0]!.text.slice(0, 160) } }));
const oneLiners = (model: Model): Habit[] => {
  const all = lines(model);
  if (!enough(all)) return [];
  const plain = all.flatMap((one) => one.blocks.filter(narrationOnly).map((block) => ({ scene: one.scene, block: block.id, quote: block.text.slice(0, 160), one: sentences(block.text).length === 1 })));
  return [{ id: 'rhythm.one_line_paragraphs', check: 'rhythm.one_line_paragraphs', says: 'paragraphs of narration are a single sentence', spots: plain.filter((one) => one.one).map(({ one: _one, ...spot }) => spot), of: plain.length }];
};

// ---- young readers ----

export const syllables = (word: string): number => { const lower = word.toLowerCase().replace(/[^a-z]/g, ''); const groups = lower.match(/[aeiouy]+/g)?.length ?? 0; return Math.max(1, groups - (/[^l]e$/.test(lower) && groups > 1 ? 1 : 0)); };
const longSentences = (model: Model, params: Params): Habit[] => {
  const all = lines(model);
  if (!enough(all)) return [];
  const every = all.flatMap((one) => one.blocks.flatMap((block) => sentences(block.text).map((line) => ({ scene: one.scene, block: block.id, quote: line.trim().slice(0, 160), words: wordCount(line) }))));
  return [{ id: 'young.long_sentences', check: 'young.long_sentences', says: `sentences run to more than ${params.words} words`, spots: every.filter((one) => one.words > params.words!).map(({ words: _words, ...spot }) => spot), of: every.length }];
};
const longWords = (model: Model, params: Params): Habit[] => { const all = lines(model); return enough(all) ? [{ id: 'young.long_words', check: 'young.long_words', says: `Words of ${params.syllables} syllables or more come {n}`, spots: all.flatMap((one) => one.blocks.flatMap((block) => [...block.told.matchAll(/\b[a-z]{6,}\b/g)].filter((hit) => syllables(hit[0]) >= params.syllables!).map((hit) => ({ scene: one.scene, block: block.id, quote: around(block.text, hit.index) })))), of: words(all) }] : []; };

// ---- scripts ----

interface Scripted { scene: string; blocks: Array<{ id: string; text: string; lines: Element[] }> }
const scripts = (model: Model): Scripted[] => model.memo('craft.scripts', () => model.scenes().filter((scene) => model.published(scene.id) && formatOf(model, scene.id) === 'script').map((scene) => { const blocks = model.published(scene.id)!.blocks; const kinds = scriptElements(blocks); return { scene: scene.id, blocks: blocks.map((block, at) => ({ id: block.id, text: block.text, lines: kinds[at]! })) }; }));
const CAMERA = /\b(?:we see|we hear|we follow|the camera|camera (?:pans|moves|follows|tracks|holds)|pan(?:s)? (?:to|across|over|up|down)|close on|close-up|close up on|angle on|zoom(?:s)? (?:in|out|on)|tracking shot|dolly (?:in|out|shot)|crane shot|pull back to reveal)\b/i;
const longAction = (model: Model, params: Params): Slip[] => scripts(model).flatMap((one) => one.blocks.flatMap((block) => {
  const action = block.lines.filter((line) => line.kind === 'action');
  const count = action.reduce((sum, line) => sum + Math.max(1, Math.ceil(line.text.length / 60)), 0);
  return action.length && count > params.threshold! ? [{ scene: one.scene, block: block.id, quote: action.map((line) => line.text).join(' ').slice(0, 160), check: 'script.long_action', subject: `action.${block.id}`, what: `${count} lines`, message: `This action runs to about ${count} lines on the page. A reader of scripts skims a block longer than ${params.threshold}; break it where the picture changes.` }] : [];
}));
const speechesOf = (all: Scripted[]) => all.flatMap((one) => one.blocks.filter((block) => block.lines.some((line) => line.kind === 'cue')).map((block) => ({ scene: one.scene, block })));
const parentheticals = (model: Model): Habit[] => { const all = scripts(model); if (!enough(all)) return []; const speeches = speechesOf(all); return [{ id: 'script.parentheticals', check: 'script.parentheticals', says: 'speeches carry a parenthetical, such as (beat) or (softly)', spots: speeches.filter(({ block }) => block.lines.some((line) => line.kind === 'parenthetical')).map(({ scene, block }) => ({ scene, block: block.id, quote: block.lines.find((line) => line.kind === 'parenthetical')!.text })), of: speeches.length }]; };
const camera = (model: Model): Habit[] => { const all = scripts(model); if (!enough(all)) return []; const action = all.flatMap((one) => one.blocks.flatMap((block) => block.lines.filter((line) => line.kind === 'action').map((line) => ({ scene: one.scene, block: block.id, quote: line.text.slice(0, 160) })))); return [{ id: 'script.camera', check: 'script.camera', says: 'lines of action direct the camera (we see, angle on, close on)', spots: action.filter((one) => CAMERA.test(one.quote)), of: action.length }]; };
const longSpeech = (model: Model, params: Params): Habit[] => { const all = scripts(model); if (!enough(all)) return []; const speeches = speechesOf(all).map(({ scene, block }) => ({ scene, block: block.id, quote: block.lines.filter((line) => line.kind === 'dialogue').map((line) => line.text).join(' ') })); return [{ id: 'script.long_speech', check: 'script.long_speech', says: `speeches run to more than ${params.words} words`, spots: speeches.filter((one) => wordCount(one.quote) > params.words!).map((one) => ({ ...one, quote: one.quote.slice(0, 160) })), of: speeches.length }]; };

// ---- verse ----

/** The same word at the end of more lines of one poem than a form would ask. Counted only if the check is asked for: in a villanelle or a sestina it is the form. */
const endWords = (model: Model, params: Params): Slip[] => told(model).flatMap((one) => {
  const ends = new Map<string, Spot[]>();
  for (const block of one.blocks) for (const line of block.text.split('\n')) { const last = wordsOf(line).pop(); if (last && last.length > 2) ends.set(last, [...(ends.get(last) ?? []), { scene: one.scene, block: block.id, quote: line.trim().slice(0, 160) }]); }
  return [...ends].filter(([, spots]) => spots.length > params.threshold!).map(([word, spots]) => ({ ...spots[0]!, check: 'lyric.end_words', subject: `endword.${word}`, what: word, message: `${spots.length} lines of this poem end on "${word}". If the form asks for it, leave it.`, evidence: spots.slice(0, 6), excusable: true }));
});

// ---- comedy and the literary ----

const LAUGHS = /\b(?:laughed|laughs|laughing|chuckled|chuckles|giggled|giggles|snickered|guffawed|cackled|burst out laughing|howled with laughter)\b/gi;
const EXPLAINED = /\b(?:(?:it|that|this) was (?:a|only a|just a) joke|(?:he|she|they|I|we) (?:was|were|had been) (?:joking|kidding)|meant (?:it )?as a joke|(?:it|that) was funny|the joke was)\b/gi;
const ABSTRACT = /\b(?:love|grief|hope|fear|loss|longing|sorrow|despair|joy|truth|beauty|memory|memories|silence|darkness|emptiness|eternity|destiny|fate|soul|regret|yearning|solitude|innocence|nostalgia)\b/gi;
const TRIPLE = /\b[\p{L}'\u2019-]+(?: [\p{L}'\u2019-]+){0,2}, [\p{L}'\u2019-]+(?: [\p{L}'\u2019-]+){0,2},? (?:and|or) [\p{L}'\u2019-]+/gu;

export type HabitRun = (model: Model, params: Params) => Habit[];
export type SlipRun = (model: Model, params: Params) => Slip[];

/** What each check of the packs counts. The catalogue says what is on and what is loud. */
export const HABIT_RUNS: Record<string, HabitRun> = {
  'dialogue.bookisms': bookisms, 'dialogue.tag_adverbs': tagAdverbs, 'dialogue.said_never': saidNever, 'dialogue.tag_every_line': tagEveryLine,
  'tight.filter_words': counted('tight.filter_words', 'Words that put a watcher between the reader and the thing (saw, heard, felt, noticed, realized, watched) come {n}', FILTERS),
  'tight.began_to': counted('tight.began_to', '"Began to" and "started to" come {n}', BEGAN), 'tight.suddenly': counted('tight.suddenly', '"Suddenly" and "all at once" come {n}', SUDDENLY),
  'tight.adverbs': adverbs, 'tight.passive': passive, 'tight.nominalizations': counted('tight.nominalizations', 'An action made a noun ("the destruction of", "his realization of") comes {n}', NOMINAL),
  'rhythm.sentence_sameness': sentenceSameness, 'rhythm.paragraph_sameness': paragraphSameness, 'rhythm.one_line_paragraphs': oneLiners,
  'young.long_sentences': longSentences, 'young.long_words': longWords,
  'script.parentheticals': parentheticals, 'script.camera': camera, 'script.long_speech': longSpeech,
  'comedy.laughter': counted('comedy.laughter', 'Somebody laughs in the narration {n}', LAUGHS), 'comedy.exclaims': counted('comedy.exclaims', 'The narration exclaims (!) {n}', /!/g), 'comedy.joke_explained': counted('comedy.joke_explained', 'The narration says that something was a joke, or funny, {n}', EXPLAINED),
  'literary.abstractions': counted('literary.abstractions', 'Abstract nouns such as grief, hope, memory and silence come {n}', ABSTRACT), 'literary.triplets': counted('literary.triplets', 'Lists of three ("the rain, the cold, and the dark") come {n}', TRIPLE),
};
export const SLIP_RUNS: Record<string, SlipRun> = { 'dialogue.untagged_run': untaggedRuns, 'script.long_action': longAction, 'lyric.end_words': endWords };

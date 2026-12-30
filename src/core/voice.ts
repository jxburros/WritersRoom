import { certain, speeches, type Speech } from './dialogue.js';
import { apartAgreed, exceptionsOf } from './eyes.js';
import type { Model, SceneInfo } from './model.js';
import { viewOf } from './narrator.js';
import { formatOf } from './script.js';
import { spoken, wordCount, wordsOf } from './text.js';
import { asArray, compare, hashOf, isObject } from './util.js';

/**
 * Whether everybody still sounds like themselves. Two voices are looked at:
 * the narration, which is one voice however many hands wrote it, and each
 * character's, which is nobody else's. What can be counted is counted and set
 * against the rest of the book; what a character would never say is on their
 * sheet. Whether a line is right is for a reader to hear, and to sign for.
 */

export interface Sheet { manner?: string; /** Words and phrases that are typical of them. */ says?: string[]; /** Words they would not use. */ never?: string[]; /** Phrases that are theirs alone. */ own?: string[]; contractions?: 'always' | 'some' | 'never'; /** How many words a line of theirs usually has, on average over a scene. */ words?: { min?: number; max?: number } }

export const sheetOf = (model: Model, id: string): Sheet => (isObject(model.get(id)?.data.voice) ? model.get(id)!.data.voice as Sheet : {});
const hasSheet = (sheet: Sheet): boolean => Boolean(sheet.never?.length || sheet.says?.length || sheet.own?.length || sheet.contractions || sheet.words);

const CONTRACTION = /(?:\p{L}+n't|\p{L}+'(?:d|ll|ve|re|m)|\b(?:it|that|he|she|there|what|who|here|where|let|how)'s)(?!\p{L})/giu;
const straight = (text: string): string => text.replace(/[\u2018\u2019]/g, "'");
const within = (text: string, phrase: string): boolean => { const words = wordsOf(phrase).join(' '); return Boolean(words) && ` ${wordsOf(text).join(' ')} `.includes(` ${words} `); };

// ---- the narration ----

/** What is counted, with how it is said and how far off is too far: a difference smaller than this is nothing. */
export const TRAITS = {
  sentence: { says: 'words to a sentence', least: 3.5 }, long: { says: 'sentences in a hundred of over 30 words', least: 8 }, contractions: { says: 'contractions in a thousand words', least: 6 }, comparisons: { says: 'comparisons in a thousand words', least: 3 },
  adverbs: { says: 'words in -ly in a thousand', least: 7 }, semicolons: { says: 'semicolons in a thousand words', least: 4 }, dashes: { says: 'dashes in a thousand words', least: 3 }, asides: { says: 'questions and exclamations in a hundred sentences', least: 8 },
} as const;
export type Trait = keyof typeof TRAITS;
export type Measure = Record<Trait, number>;
/** Fewer narrated words than this say nothing about a voice. */
const ENOUGH = 350;
const round = (value: number): number => Math.round(value * 10) / 10;

export function narrationOf(model: Model, scene: string, chosen?: string): { words: number; measure: Measure } | null {
  const revision = chosen ?? model.get(scene)?.data.revision;
  if (!revision || formatOf(model, scene) === 'script') return null;
  return model.memo(`voice.narration.${scene}.${revision}`, () => {
    const text = straight(model.blocks(scene, revision).map((block) => { const chars = Array.from(block.text); for (const span of spoken(block.text)) chars.fill(' ', span.start, span.end); return chars.join(''); }).join('\n'));
    const words = wordCount(text);
    if (!words) return null;
    const sentences = text.split(/(?<=[.!?\u2026])["\u201d]?\s+|\n+/).map(wordCount).filter((count) => count > 1);
    const thousand = (pattern: RegExp): number => round(((text.match(pattern)?.length ?? 0) * 1000) / words);
    const count = Math.max(1, sentences.length);
    return { words, measure: {
      sentence: round(sentences.reduce((sum, one) => sum + one, 0) / count), long: round((100 * sentences.filter((one) => one > 30).length) / count), contractions: thousand(CONTRACTION), comparisons: thousand(/\b(?:as if|as though|like an?|the way (?:you|one|a))\b/gi),
      adverbs: thousand(/\b\p{L}{3,}ly\b/giu), semicolons: thousand(/;/g), dashes: thousand(/[\u2014\u2013]| - /g), asides: round((100 * (text.match(/[?!](?=\s|$|["\u201d])/g)?.length ?? 0)) / count),
    } };
  });
}

export interface Drift { trait: Trait; here: number; usual: number }
export interface Narration { scene: string; words: number; measure: Measure; /** Why it is meant to sound otherwise, if it is. */ apart: string | null; drifts: Drift[] }
const middle = (values: number[]): number => { const sorted = [...values].sort((a, b) => a - b); const half = sorted.length >> 1; return sorted.length % 2 ? sorted[half]! : round((sorted[half - 1]! + sorted[half]!) / 2); };

/** Whose voice the narration of a scene is: its teller's, or else that of whoever's point of view it has. */
export const tellerKey = (model: Model, scene: SceneInfo): string => viewOf(model, scene).teller?.id ?? String(scene.data.pov ?? '');

/** Every scene's narration against the other scenes with the same teller. The author can name scenes that have it right; else the middle of them all is taken. */
export function narration(model: Model): { scenes: Narration[]; usual: Map<string, Measure> } {
  return model.memo('voice.narration', () => {
    const named = new Set(asArray(model.project().voice?.sample as string[]));
    const rows = model.scenes().flatMap((scene): Array<{ scene: SceneInfo; words: number; measure: Measure; apart: string | null }> => { const found = narrationOf(model, scene.id); return found ? [{ scene, ...found, apart: typeof scene.data.apart === 'string' && apartAgreed(model, scene.id) ? scene.data.apart : null }] : []; });
    const teller = (scene: SceneInfo): string => tellerKey(model, scene);
    const usual = new Map<string, Measure>();
    // A voice chosen at an audition is the measure for its teller, whatever the scenes since sound like.
    const chosen = model.revision(model.project().voice?.chosen);
    const heard = chosen && model.scene(chosen.scene) ? narrationOf(model, chosen.scene, chosen.id) : null;
    if (chosen && heard && heard.words >= ENOUGH) usual.set(teller(model.scene(chosen.scene)!), heard.measure);
    for (const who of new Set(rows.map((row) => teller(row.scene)))) {
      if (usual.has(who)) continue;
      const mine = rows.filter((row) => teller(row.scene) === who && !row.apart && row.words >= ENOUGH);
      const sample = mine.filter((row) => named.has(row.scene.id));
      const from = sample.length ? sample : mine;
      // Of three scenes, none is the odd one out.
      if (from.length >= (sample.length ? 1 : 4)) usual.set(who, Object.fromEntries((Object.keys(TRAITS) as Trait[]).map((trait) => [trait, middle(from.map((row) => row.measure[trait]))])) as Measure);
    }
    return { usual, scenes: rows.map((row) => {
      const base = usual.get(teller(row.scene));
      const drifts = !base || row.apart || row.words < ENOUGH ? [] : (Object.keys(TRAITS) as Trait[]).flatMap((trait): Drift[] => {
        const [here, there] = [row.measure[trait], base[trait]];
        return Math.abs(here - there) >= TRAITS[trait].least && (here < there * 0.6 || here > there * 1.67) ? [{ trait, here, usual: there }] : [];
      });
      return { scene: row.scene.id, words: row.words, measure: row.measure, apart: row.apart, drifts };
    }) };
  });
}

// ---- the characters ----

export interface Said extends Speech { scene: string }
export function saidBy(model: Model, id?: string): Said[] {
  const all = model.memo('voice.said', () => model.scenes().filter((scene) => model.published(scene.id)).flatMap((scene) => speeches(model, scene.id).map((one): Said => ({ ...one, scene: scene.id }))));
  return id ? all.filter((one) => one.speaker === id) : all;
}

export interface Slip { scene: string; block: string; speaker: string; line: string; sure: boolean; kind: 'never' | 'borrowed' | 'contractions' | 'length'; what: string; whose?: string }

export function slips(model: Model): Slip[] {
  return model.memo('voice.slips', () => {
    const out: Slip[] = [];
    const people = model.all('object').filter((one) => ['person', 'group'].includes(one.data.kind));
    const owned = people.flatMap((one) => asArray(sheetOf(model, one.id).own).map((phrase) => ({ whose: one.id, phrase: String(phrase) })));
    const excused = exceptionsOf(model).filter((one) => one.data.kind === 'voice');
    const free = (scene: string, block: string, what: string) => excused.some((one) => one.data.scene === scene && one.data.block === block && (!one.data.text || within(what, String(one.data.text)) || within(String(one.data.text), what)));
    for (const line of saidBy(model)) {
      if (!line.speaker) continue;
      const sheet = sheetOf(model, line.speaker);
      const base = { scene: line.scene, block: line.block, speaker: line.speaker, line: line.text, sure: certain(line) };
      for (const word of asArray(sheet.never)) if (within(line.text, String(word)) && !free(line.scene, line.block, String(word))) out.push({ ...base, kind: 'never', what: String(word) });
      for (const { whose, phrase } of owned) if (whose !== line.speaker && within(line.text, phrase) && !free(line.scene, line.block, phrase)) out.push({ ...base, kind: 'borrowed', what: phrase, whose });
      const short = sheet.contractions === 'never' ? straight(line.text).match(CONTRACTION)?.[0] : undefined;
      if (short && !free(line.scene, line.block, short)) out.push({ ...base, kind: 'contractions', what: short });
    }
    for (const person of people) {
      const { words } = sheetOf(model, person.id);
      if (!words) continue;
      const mine = saidBy(model, person.id);
      for (const scene of new Set(mine.map((one) => one.scene))) {
        const here = mine.filter((one) => one.scene === scene);
        if (here.length < 5) continue;
        const mean = round(here.reduce((sum, one) => sum + wordCount(one.text), 0) / here.length);
        if ((words.min !== undefined && mean < words.min) || (words.max !== undefined && mean > words.max)) out.push({ scene, block: here[0]!.block, speaker: person.id, line: here[0]!.text, sure: here.every(certain), kind: 'length', what: `${mean} words a line on average, where ${words.min !== undefined && words.max !== undefined ? `${words.min} to ${words.max}` : words.min !== undefined ? `at least ${words.min}` : `at most ${words.max}`} is theirs` });
      }
    }
    return out;
  });
}

/** How everybody in a scene is meant to sound: what a signature for its voices was given for, besides the words. */
export const voicesPrint = (model: Model, scene: string): string => { const { teller, focus } = viewOf(model, model.needScene(scene)); const who = [...new Set(speeches(model, scene).map((one) => one.speaker).filter((one): one is string => Boolean(one)))].sort(compare); return hashOf([teller, focus, who.map((id) => [id, sheetOf(model, id)])]); };

/** Who speaks often enough to need a sheet, and has none. */
export const SPEAKS_OFTEN = 10;
export const unsheeted = (model: Model): Array<{ id: string; lines: number }> => model.all('object').filter((one) => one.data.kind === 'person' && !hasSheet(sheetOf(model, one.id))).map((one) => ({ id: one.id, lines: saidBy(model, one.id).length })).filter((one) => one.lines >= SPEAKS_OFTEN).sort((a, b) => b.lines - a.lines || compare(a.id, b.id));

/** Scenes in which it is not known who says a good part of the lines. Nobody's voice can be held to what nobody is known to say. */
export const unheard = (model: Model): Array<{ scene: string; unknown: number; of: number }> => model.scenes().filter((scene) => model.published(scene.id)).map((scene) => { const lines = saidBy(model).filter((one) => one.scene === scene.id && wordCount(one.text) >= 3); return { scene: scene.id, unknown: lines.filter((one) => !one.speaker).length, of: lines.length }; }).filter((one) => one.of >= 8 && one.unknown * 10 > one.of);

// ---- the blind test ----

export interface Card { line: string; text: string; scene: string; speaker: string; /** Four who could have said it, one of whom did. */ choices: string[] }
const cardId = (line: Said): string => `l${hashOf([line.scene, line.block, line.start, line.text]).slice(0, 10)}`;

/** Any line by its card, whether or not it would be drawn today: the plan may change while somebody listens. */
export const lineOf = (model: Model, id: string): Said | undefined => model.memo('voice.lines', () => new Map(saidBy(model).map((line) => [cardId(line), line]))).get(id);

/** Lines without names, a few for each speaker, in an order that tells nothing. The same seed gives the same cards. */
export function cards(model: Model, options: { speakers?: string[]; each?: number; seed?: string; scenes?: Set<string> } = {}): Card[] {
  const each = Math.min(10, Math.max(1, options.each ?? 4));
  const lot = (line: Said) => hashOf([options.seed ?? '', cardId(line)]);
  const usable = saidBy(model).filter((line) => line.speaker && line.how !== 'proposed' && wordCount(line.text) >= 7 && (!options.scenes || options.scenes.has(line.scene)) && (!options.speakers?.length || options.speakers.includes(line.speaker)));
  const by = new Map<string, Said[]>();
  for (const line of usable) by.set(line.speaker!, [...(by.get(line.speaker!) ?? []), line]);
  // Somebody with two lines cannot be recognized, or missed.
  const heard = [...by].filter(([, lines]) => lines.length >= 3);
  const others = (card: string, speaker: string) => [speaker, ...heard.map(([id]) => id).filter((id) => id !== speaker).sort((a, b) => compare(hashOf([card, a]), hashOf([card, b]))).slice(0, 3)].sort(compare);
  return heard.flatMap(([speaker, lines]) => [...lines].sort((a, b) => compare(lot(a), lot(b))).slice(0, each).map((line) => ({ line: cardId(line), text: line.text, scene: line.scene, speaker, choices: others(cardId(line), speaker), lot: lot(line) }))).sort((a, b) => compare(a.lot, b.lot)).map(({ lot: _lot, ...card }) => card);
}

export interface Heard { line: string; speaker: string; answer: string }
export interface Tested { id: string; by: string; heard: Heard[]; /** As it came out on the day. Lines that were misheard are often the ones rewritten since, so what still stands looks better than it was. */ taken: { right: number; of: number } }
/** What the last blind test found, for lines that still stand. */
export function lastTest(model: Model): Tested | null {
  const report = model.all('report').filter((one) => one.data.kind === 'voice_test').sort((a, b) => compare(a.ts, b.ts) || compare(a.id, b.id)).pop();
  if (!report) return null;
  const now = new Map(saidBy(model).filter((line) => line.speaker).map((line) => [cardId(line), line.speaker!]));
  const all = asArray(report.data.heard as Heard[]);
  return { id: report.id, by: report.actor.name, taken: { right: all.filter((one) => one.answer === one.speaker).length, of: all.length }, heard: all.filter((one) => now.get(one.line) === one.speaker) };
}
/** Speakers a blind listener took for somebody else more often than not. */
export function mistaken(test: Tested): Array<{ speaker: string; right: number; of: number; for: string[] }> {
  return [...new Set(test.heard.map((one) => one.speaker))].map((speaker) => {
    const mine = test.heard.filter((one) => one.speaker === speaker);
    const wrong = mine.filter((one) => one.answer !== speaker);
    return { speaker, right: mine.length - wrong.length, of: mine.length, for: [...new Set(wrong.map((one) => one.answer))] };
  }).filter((one) => one.of >= 3 && one.right * 2 < one.of);
}

import { ASKED, FOUND, ORDINARY, ORDINARY_PHRASES, type NameKind } from './craft/names.js';
import type { ActorRef } from './journal.js';
import type { Block, RevisionData } from './manuscript.js';
import type { Model } from './model.js';
import { pointOffset } from './text.js';
import { compare } from './util.js';

/**
 * The names no story gets by default. Left to itself a language model calls
 * everybody the same few things, and once those are forbidden it settles on the
 * next few. So the list is long, and a name on it is used only if the author
 * asked for it: in the vision, by naming a record, or by writing it themselves.
 */

export type { NameKind } from './craft/names.js';
export const NAME_KINDS: NameKind[] = ['people', 'places', 'things', 'concepts'];
/** The kinds of record that have a name in the story. A theme or a clue is named for the plan only. */
const NAMED = new Set(['person', 'place', 'item', 'group', 'other']);

export interface BannedName {
  name: string;
  kinds: NameKind[];
  /** Its words as they are compared, without an article before them. */
  words: string[];
  article: boolean;
  /** Which of the words are written with a capital. */
  capitals: boolean[];
  /** Also an ordinary word, or something in the real world. */
  ordinary: boolean;
  /** Written in capitals throughout, as the name of a machine. */
  shouted: boolean;
}

interface Word { text: string; key: string; start: number; end: number }

const wordsIn = (text: string): Word[] => [...text.matchAll(/[\p{L}\p{N}]+(?:['\u2019][\p{L}\p{N}]+)*/gu)].map((found) => ({ text: found[0], key: found[0].normalize('NFC').toLowerCase().replace(/\u2019/g, "'"), start: found.index, end: found.index + found[0].length }));
const ARTICLES = new Set(['the', 'a', 'an']);
const bare = (words: Word[]): Word[] => (words.length > 1 && ARTICLES.has(words[0]!.key) ? words.slice(1) : words);
const keyOf = (words: Word[]): string => bare(words).map((word) => word.key).join(' ');
const capital = (text: string): boolean => /^[\p{Lu}\p{N}]/u.test(text);
const loud = (text: string): boolean => text.length > 1 && text === text.toUpperCase() && text !== text.toLowerCase();

const BANNED: Map<string, BannedName> = (() => {
  const ordinary = new Set([...ORDINARY.split(' '), ...ORDINARY_PHRASES.split('|').map((one) => keyOf(wordsIn(one)))]);
  const out = new Map<string, BannedName>();
  for (const list of [...ASKED, ...FOUND]) {
    for (const kind of NAME_KINDS) {
      for (const name of (list[kind] ?? '').split('|')) {
        const all = wordsIn(name);
        const words = bare(all);
        if (!words.length) continue;
        const key = keyOf(all);
        const shouted = words.every((word) => loud(word.text));
        const known = out.get(key);
        if (known) {
          if (!known.kinds.includes(kind)) known.kinds.push(kind);
          known.article &&= words.length < all.length;
          if (known.shouted && !shouted) Object.assign(known, { shouted: false, name });
          continue;
        }
        out.set(key, { name, kinds: [kind], words: words.map((word) => word.key), article: words.length < all.length, capitals: words.map((word) => capital(word.text)), ordinary: ordinary.has(key), shouted });
      }
    }
  }
  return out;
})();

/** The same by their first word, the longest first, so that a full name is found before its parts. */
const BY_FIRST = new Map<string, BannedName[]>();
for (const one of BANNED.values()) BY_FIRST.set(one.words[0]!, [...(BY_FIRST.get(one.words[0]!) ?? []), one].sort((a, b) => b.words.length - a.words.length));

export const bannedNames = (kind?: NameKind): BannedName[] => [...BANNED.values()].filter((one) => !kind || one.kinds.includes(kind));

export interface NameHit { banned: BannedName; start: number; end: number; text: string }

/** Whether a word in the text is this one: itself, or itself with an ending such as "'s". */
const isWord = (word: Word | undefined, key: string): boolean => word !== undefined && (word.key === key || word.key.replace(/'(s|d|ll|ve|re|m)?$/, '') === key);
/** Two words of one name have next to nothing between them. */
const joined = (text: string, a: Word, b: Word): boolean => /^(?:\s|-|\s&\s)$/u.test(text.slice(a.end, b.start)) || (a.key === 'st' && /^\.\s$/.test(text.slice(a.end, b.start)));

/**
 * Banned names in a piece of prose. Only with their capitals: "the veil" over
 * her face is no name. A word that is also an ordinary one has to look like a
 * name where a capital is not due anyway.
 */
export function namesInText(text: string): NameHit[] {
  const words = wordsIn(text);
  const hits: NameHit[] = [];
  for (let at = 0; at < words.length; at += 1) {
    const word = words[at]!;
    if (!capital(word.text)) continue;
    const plain = word.key.replace(/'(s|d|ll|ve|re|m)$/, '');
    for (const banned of [...new Set([...(BY_FIRST.get(word.key) ?? []), ...(BY_FIRST.get(plain) ?? [])])].sort((a, b) => b.words.length - a.words.length)) {
      const mine = words.slice(at, at + banned.words.length);
      if (mine.length < banned.words.length || !banned.words.every((key, index) => (index === banned.words.length - 1 ? isWord(mine[index], key) : mine[index]!.key === key))) continue;
      if (!banned.capitals.every((wanted, index) => !wanted || capital(mine[index]!.text))) continue;
      if (mine.some((one, index) => index > 0 && !joined(text, mine[index - 1]!, one))) continue;
      // HELIX is a machine. Helix, if no list has it so, is something else.
      if (banned.shouted && !mine.every((one) => loud(one.text))) continue;
      if (banned.ordinary && banned.words.length === 1 && !namelike(text, words, at, banned)) continue;
      const end = mine[mine.length - 1]!;
      hits.push({ banned, start: word.start, end: end.end, text: text.slice(word.start, end.end) });
      at += banned.words.length - 1;
      break;
    }
  }
  return hits;
}

function namelike(text: string, words: Word[], at: number, banned: BannedName): boolean {
  const word = words[at]!;
  // MOTHER is a machine; Mother, and MOTHER as a heading or a cue, is somebody's mother. June is a month.
  if (banned.shouted || loud(word.text) || banned.words[0] === 'june') return false;
  const before = words[at - 1];
  if (banned.article) return before?.key === 'the' && /^\s$/.test(text.slice(before.end, word.start)) && !(words[at + 1] && capital(words[at + 1]!.text) && /^\s$/.test(text.slice(word.end, words[at + 1]!.start)));
  // At the start of a sentence, a line or a speech every word has a capital.
  return before !== undefined && /^[\s,;\u2014\u2013-]+$/.test(text.slice(before.end, word.start)) && !text.slice(before.end, word.start).includes('\n');
}

/** What in a name given to something is banned. Any part of a person's name counts; other names count whole, or for a banned name inside them. */
export function namesInName(name: string, kind?: string): BannedName[] {
  const all = wordsIn(name);
  // "The lighthouse" says what it is. "The Lighthouse" is what it is called.
  if (!all.length || !bare(all).some((word) => capital(word.text))) return [];
  const found = new Set<BannedName>();
  const whole = BANNED.get(keyOf(all));
  if (whole && (!whole.shouted || bare(all).every((word) => loud(word.text))) && whole.capitals.every((wanted, index) => !wanted || capital(bare(all)[index]!.text))) found.add(whole);
  if (whole && found.has(whole)) return [whole];
  if (kind === 'person') for (const word of all) { const one = BANNED.get(word.key); if (one?.kinds.includes('people') && !one.shouted && capital(word.text)) found.add(one); }
  for (const hit of namesInText(name)) if (!hit.banned.ordinary) found.add(hit.banned);
  return [...found];
}

const isAuthor = (actor: ActorRef): boolean => actor.kind === 'human' && actor.roles.includes('author');
const aliasesOf = (data: Record<string, any>): string[] => (Array.isArray(data.aliases) ? data.aliases : []).map((one: any) => (typeof one === 'string' ? one : one?.text)).filter((one: unknown): one is string => typeof one === 'string');

/** A text is the same for good, so it is looked through once. */
const LOOKED = new WeakMap<object, Array<NameHit & { block: string }>>();
export function hitsIn(revision: { blocks: Block[] }): Array<NameHit & { block: string }> {
  const known = LOOKED.get(revision.blocks);
  if (known) return known;
  const hits = revision.blocks.flatMap((block) => namesInText(block.text).map((hit) => ({ ...hit, block: block.id })));
  LOOKED.set(revision.blocks, hits);
  return hits;
}

/**
 * The names the author asked for, as they are compared: those in the vision,
 * those of what the author named, and those the author wrote into the prose.
 */
export function requestedNames(model: Model): Set<string> {
  return model.memo('names.requested', () => {
    const out = new Set<string>();
    const add = (name: string) => {
      const words = wordsIn(name);
      if (!words.length) return;
      out.add(keyOf(words));
      // Who asks for Elara Voss may have her called Elara.
      for (const word of bare(words)) if (BANNED.get(word.key)?.kinds.includes('people')) out.add(word.key);
    };
    for (const name of askedByPeople(model, 'names')) add(name);
    for (const object of model.all('object')) if (isAuthor(object.madeBy) || isAuthor(object.actor)) for (const name of [object.data.name, ...aliasesOf(object.data)]) if (typeof name === 'string') add(name);
    for (const revision of model.all('revision')) {
      if (!isAuthor(revision.madeBy)) continue;
      // Mending a comma in somebody's draft does not ask for the names in it.
      const parent = model.revision(revision.data.parent);
      const there = new Set(parent ? hitsIn(parent).map((hit) => hit.banned) : []);
      for (const hit of hitsIn(revision.data as RevisionData)) if (!there.has(hit.banned)) add(hit.banned.name);
    }
    return out;
  });
}

/**
 * What people put on a list of the vision, such as names or phrases. The ban
 * list gives way only to a person: an entry that an agent added counts for
 * nothing, even an agent that acts as the author, and even if the list still
 * holds it. Read along the project's versions, oldest first.
 */
export function askedByPeople(model: Model, field: 'names' | 'phrases'): string[] {
  return model.memo(`names.people.${field}`, () => {
    const chain: Array<{ list: string[]; human: boolean }> = [];
    for (let version = model.get('project'); version; version = model.state.versionAt('project', version.prev)) {
      const list = version.data.vision?.[field];
      chain.unshift({ list: Array.isArray(list) ? list.map(String) : [], human: version.actor.kind === 'human' });
    }
    let allowed = new Set<string>();
    let before: string[] = [];
    for (const { list, human } of chain) {
      const now = new Set<string>();
      for (const one of list) if (allowed.has(one) || (human && !before.includes(one))) now.add(one);
      allowed = now;
      before = list;
    }
    return [...allowed];
  });
}

const keyOfBanned = (one: BannedName): string => one.words.join(' ');
/** A name is free if the author asked for it, or, for a full name, for every part of it that is banned. */
export function isRequested(asked: Set<string>, one: BannedName): boolean {
  if (asked.has(keyOfBanned(one))) return true;
  return one.kinds.includes('people') && one.words.length > 1 && one.words.every((word) => asked.has(word));
}

/** Banned names in the prose of a revision that the author did not ask for, each with where it stands. */
export function unaskedIn(model: Model, revision: { blocks: Block[] }): Array<{ banned: BannedName; hits: Array<{ block: string; start: number; end: number; text: string }> }> {
  const asked = requestedNames(model);
  const found = new Map<BannedName, Array<{ block: string; start: number; end: number; text: string }>>();
  for (const hit of hitsIn(revision)) {
    if (isRequested(asked, hit.banned)) continue;
    const text = revision.blocks.find((block) => block.id === hit.block)!.text;
    found.set(hit.banned, [...(found.get(hit.banned) ?? []), { block: hit.block, start: pointOffset(text, hit.start), end: pointOffset(text, hit.end), text: hit.text }]);
  }
  return [...found].map(([banned, hits]) => ({ banned, hits })).sort((a, b) => compare(keyOfBanned(a.banned), keyOfBanned(b.banned)));
}

/** Banned names that a record is given and the author did not ask for. With `before`, only those that are new. */
export function unaskedFor(model: Model, data: Record<string, any>, before?: Record<string, any>): BannedName[] {
  if (!NAMED.has(String(data.kind ?? 'other'))) return [];
  const old = new Set(before ? [before.name, ...aliasesOf(before)] : []);
  const asked = requestedNames(model);
  return [...new Set([data.name, ...aliasesOf(data)].filter((name): name is string => typeof name === 'string' && !old.has(name)).flatMap((name) => (asked.has(keyOf(wordsIn(name))) ? [] : namesInName(name, data.kind))))].filter((one) => !isRequested(asked, one));
}

export const mayUseAnyName = isAuthor;
export const namesWords = (list: BannedName[]): string => list.map((one) => `"${one.name}"`).join(', ');

export const HOW_TO_NAME = 'A name comes from the story: who gave it, when, where, in which language, and what they hoped for. Do not take the next name that comes to mind instead, or one that sounds like the one that is banned; that is most likely on the list as well.';

/** What a writer is told about names before drafting. */
export function namesBrief(model: Model): string {
  const asked = askedByPeople(model, 'names');
  return `${BANNED.size} names that AI models fall back on are banned: people, places, things and concepts of a made-up world. ${HOW_TO_NAME} Give any new name to check_names before you use it.${asked.length ? ` The author asked for these, so they may be used: ${asked.join(', ')}.` : ''}`;
}

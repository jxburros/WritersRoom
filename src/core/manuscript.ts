import { hashOf, RoomError } from './util.js';
import { keptMap, likeness, normalize, pointLength, points, pointSlice, sentenceAround } from './text.js';

/**
 * The manuscript: scenes as ordered paragraphs with ids that stay the same from
 * one revision to the next, and the places in them that evidence points at.
 */

export interface Block {
  id: string;
  text: string;
  /** The part of the scene it belongs to: present action, a memory, a letter... */
  frame?: string;
  /** Paragraphs of the revision before that this one was split from or joined out of. */
  from?: string[];
}

export interface RevisionData {
  scene: string;
  parent: string | null;
  /** 1 for a scene's first revision. Shown as r1, r2... */
  number: number;
  blocks: Block[];
  /** The next paragraph of this scene is p<next>. */
  next: number;
  note?: string;
  origin?: 'draft' | 'edit' | 'import';
}

export interface Range {
  block: string;
  /** Code points in the paragraph, start included, end not. */
  start: number;
  end: number;
  quote: string;
  prefix?: string;
  suffix?: string;
}

export interface Incoming { id?: string; text: string; frame?: string }

/** Prose as it was typed, as paragraphs. A blank line parts two. */
export function paragraphs(text: string): Incoming[] {
  return text.replace(/\r\n?/g, '\n').split(/\n[ \t]*\n+/).map((part) => part.replace(/[ \t]+\n/g, '\n').trim()).filter(Boolean).map((part) => ({ text: part }));
}

/**
 * Give the paragraphs of a new revision their ids. One that was not changed
 * keeps its id, and so does one that was only edited. A paragraph that was
 * split keeps its id on the first part, and the others say where they came from.
 */
export function alignBlocks(parent: Block[], incoming: Incoming[], next: number): { blocks: Block[]; next: number } {
  const old = parent;
  const used = new Set<string>();
  const result: Array<Block | null> = incoming.map(() => null);
  const byId = new Map(old.map((block) => [block.id, block]));
  const fresh = () => { let id = `p${next}`; next += 1; while (byId.has(id) || used.has(id)) { id = `p${next}`; next += 1; } return id; };

  // Ids that were given are taken as they are.
  incoming.forEach((block, index) => {
    if (block.id === undefined) return;
    if (!/^[A-Za-z0-9][A-Za-z0-9_-]{0,39}$/.test(block.id)) throw new RoomError('invalid', `"${block.id}" cannot be the id of a paragraph.`);
    if (used.has(block.id)) throw new RoomError('invalid', `Two paragraphs have the id ${block.id}.`);
    used.add(block.id);
    const before = byId.get(block.id);
    result[index] = { id: block.id, text: block.text, ...(block.frame ?? before?.frame ? { frame: block.frame ?? before?.frame } : {}) };
  });

  const openOld = old.filter((block) => !used.has(block.id));
  const openNew = incoming.map((block, index) => ({ block, index })).filter(({ block }) => block.id === undefined);
  const keep = (at: number, from: Block, more: Partial<Block> = {}) => {
    const { block } = openNew[at]!;
    used.add(from.id);
    result[openNew[at]!.index] = { id: from.id, text: block.text, ...(block.frame ?? from.frame ? { frame: block.frame ?? from.frame } : {}), ...more };
  };
  const add = (at: number, from: string[] = [], frame?: string) => {
    const { block } = openNew[at]!;
    result[openNew[at]!.index] = { id: fresh(), text: block.text, ...(block.frame ?? frame ? { frame: block.frame ?? frame } : {}), ...(from.length ? { from } : {}) };
  };

  // The longest run of paragraphs that are word for word the same holds the rest in place.
  const n = openOld.length;
  const m = openNew.length;
  const table = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) for (let j = m - 1; j >= 0; j -= 1) table[i]![j] = openOld[i]!.text === openNew[j]!.block.text ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
  const pairs: Array<[number, number]> = [];
  for (let i = 0, j = 0; i < n && j < m;) {
    if (openOld[i]!.text === openNew[j]!.block.text) { pairs.push([i, j]); i += 1; j += 1; } else if (table[i + 1]![j]! >= table[i]![j + 1]!) i += 1;
    else j += 1;
  }
  pairs.push([n, m]);
  let fromOld = 0;
  let fromNew = 0;
  for (const [i, j] of pairs) {
    between(fromOld, i, fromNew, j);
    if (i < n) keep(j, openOld[i]!);
    fromOld = i + 1;
    fromNew = j + 1;
  }

  function between(oldFrom: number, oldTo: number, newFrom: number, newTo: number): void {
    const olds = openOld.slice(oldFrom, oldTo);
    const count = newTo - newFrom;
    if (!count) return;
    const text = (at: number) => openNew[newFrom + at]!.block.text;
    if (olds.length === 1 && count > 1 && likeness(olds[0]!.text, Array.from({ length: count }, (_, at) => text(at)).join(' ')) >= 0.75) {
      keep(newFrom, olds[0]!);
      for (let at = 1; at < count; at += 1) add(newFrom + at, [olds[0]!.id], olds[0]!.frame);
      return;
    }
    if (count === 1 && olds.length > 1 && likeness(olds.map((block) => block.text).join(' '), text(0)) >= 0.75) {
      keep(newFrom, olds[0]!, { from: olds.slice(1).map((block) => block.id) });
      return;
    }
    // As many new as old between two fixed points: each is the one in its place, rewritten.
    if (olds.length === count) {
      for (let at = 0; at < count; at += 1) keep(newFrom + at, olds[at]!);
      return;
    }
    // Otherwise each new paragraph takes the old one it is most like, in order.
    let cursor = 0;
    for (let at = 0; at < count; at += 1) {
      let best = -1;
      let score = 0.45;
      for (let other = cursor; other < olds.length; other += 1) {
        const alike = likeness(olds[other]!.text, text(at));
        if (alike > score) { best = other; score = alike; }
      }
      if (best >= 0) { keep(newFrom + at, olds[best]!); cursor = best + 1; } else {
        const inside = olds.find((block) => !used.has(block.id) && block.text.includes(text(at)) && text(at).length > 20) ?? old.find((block) => block.text.includes(text(at)) && text(at).length > 20 && block.text !== text(at));
        add(newFrom + at, inside ? [inside.id] : []);
      }
    }
  }
  return { blocks: result.map((block) => block!), next };
}

// ---- anchors ----

const CONTEXT = 24;

function allIndexes(hay: string[], needle: string[]): number[] {
  const found: number[] = [];
  if (!needle.length) return found;
  outer: for (let at = 0; at + needle.length <= hay.length; at += 1) {
    for (let k = 0; k < needle.length; k += 1) if (hay[at + k] !== needle[k]) continue outer;
    found.push(at);
  }
  return found;
}

function rangeAt(block: Block, start: number, end: number): Range {
  const chars = points(block.text);
  return {
    block: block.id, start, end, quote: chars.slice(start, end).join(''),
    ...(start > 0 ? { prefix: chars.slice(Math.max(0, start - CONTEXT), start).join('') } : {}),
    ...(end < chars.length ? { suffix: chars.slice(end, end + CONTEXT).join('') } : {}),
  };
}

/** Occurrences of a quote in a paragraph. Exact first; failing that, with quotes, spaces and case evened out. */
function occurrences(block: Block, quote: string): Array<{ start: number; end: number }> {
  const exact = allIndexes(points(block.text), points(quote));
  if (exact.length) return exact.map((start) => ({ start, end: start + pointLength(quote) }));
  const hay = normalize(block.text);
  const needle = normalize(quote.trim()).text;
  const found: Array<{ start: number; end: number }> = [];
  if (!needle) return found;
  for (let at = hay.text.indexOf(needle); at !== -1; at = hay.text.indexOf(needle, at + 1)) found.push({ start: hay.from[at]!, end: hay.to[at + needle.length - 1]! });
  return found;
}

const squash = (text: string): string => normalize(text).text.trim();

export interface AnchorInput { block?: string; quote?: string; start?: number; end?: number; prefix?: string; suffix?: string; before?: string; after?: string; occurrence?: number }

/**
 * Turn "this quote, in this paragraph, after these words" into exact offsets.
 * Throws if the quote is not there, or is there more than once with nothing to
 * tell the places apart.
 */
export function resolveAnchor(blocks: Block[], input: AnchorInput): Range {
  const within = input.block === undefined ? blocks : blocks.filter((block) => block.id === input.block);
  if (input.block !== undefined && !within.length) throw new RoomError('invalid_anchor', `There is no paragraph ${input.block} in this revision.`, { block: input.block });
  if (Number.isInteger(input.start) && Number.isInteger(input.end)) {
    const block = within[0];
    if (!block || input.block === undefined) throw new RoomError('invalid_anchor', 'Offsets need the paragraph they are in.');
    const length = pointLength(block.text);
    if (input.start! < 0 || input.end! <= input.start! || input.end! > length) throw new RoomError('invalid_anchor', `Offsets ${input.start}–${input.end} are not inside paragraph ${block.id}, which has ${length} characters.`, { block: block.id, length });
    const range = rangeAt(block, input.start!, input.end!);
    if (input.quote !== undefined && squash(input.quote) !== squash(range.quote)) throw new RoomError('invalid_anchor', `Paragraph ${block.id} has "${range.quote}" at ${input.start}–${input.end}, not "${input.quote}".`, { block: block.id, found: range.quote });
    return range;
  }
  const quote = input.quote ?? '';
  if (!quote.trim()) throw new RoomError('invalid_anchor', 'A passage needs a quote, or offsets in a paragraph.');
  const prefix = input.prefix ?? input.before;
  const suffix = input.suffix ?? input.after;
  let places = within.flatMap((block) => occurrences(block, quote).map((place) => ({ block, ...place })));
  if (!places.length) throw new RoomError('invalid_anchor', `"${quote.slice(0, 80)}" is not in ${input.block ? `paragraph ${input.block}` : 'this revision'}.`, { quote, ...(input.block ? { block: input.block } : {}) });
  if (places.length > 1 && (prefix || suffix)) {
    const fits = places.filter(({ block, start, end }) => {
      const chars = points(block.text);
      const left = squash(chars.slice(0, start).join(''));
      const right = squash(chars.slice(end).join(''));
      return (!prefix || left.endsWith(squash(prefix))) && (!suffix || right.startsWith(squash(suffix)));
    });
    if (fits.length) places = fits;
  }
  if (places.length > 1 && Number.isInteger(input.occurrence) && input.occurrence! >= 1 && input.occurrence! <= places.length) places = [places[input.occurrence! - 1]!];
  if (places.length > 1) {
    throw new RoomError('invalid_anchor', `"${quote.slice(0, 80)}" is there ${places.length} times. Say which: give the paragraph, the words before or after it, or which occurrence.`, {
      quote, places: places.slice(0, 10).map(({ block, start, end }) => rangeAt(block, start, end)),
    });
  }
  const { block, start, end } = places[0]!;
  return rangeAt(block, start, end);
}

/** A range as it must be to be stored: inside its paragraph, with the quote that is there. */
export function checkRange(blocks: Block[], range: Range): string | null {
  const block = blocks.find((one) => one.id === range.block);
  if (!block) return `There is no paragraph ${range.block}.`;
  if (!Number.isInteger(range.start) || !Number.isInteger(range.end) || range.start < 0 || range.end <= range.start || range.end > pointLength(block.text)) return `Offsets ${range.start}–${range.end} are not inside paragraph ${range.block}.`;
  if (pointSlice(block.text, range.start, range.end) !== range.quote) return `The quote does not match the text at ${range.block} ${range.start}–${range.end}.`;
  return null;
}

// ---- following a place from one revision to the next ----

export type Moved =
  /** Shown to be the same characters: untouched, or shifted by edits around them. */
  | { how: 'same' | 'moved'; range: Range }
  /** The old place is gone, but the quote stands in exactly one place. */
  | { how: 'relocated'; range: Range }
  /** Most of it is still there, in place, but the passage itself was changed. */
  | { how: 'edited'; range: Range }
  | { how: 'ambiguous'; candidates: Range[] }
  | { how: 'deleted' };

const JOIN = '\u0000';
/** How much of what stands on either side of a passage has to be unchanged for it to count as the same passage among several alike. */
const NEAR = 8;

/** Where a range of one revision is in the next. `to` may name paragraphs of `from` as what it was split from. */
export function mapRange(from: Block[], to: Block[], range: Range): Moved {
  const source = from.find((block) => block.id === range.block);
  const kin = to.filter((block) => block.id === range.block || block.from?.includes(range.block));
  if (source && kin.length) {
    if (kin.length === 1 && kin[0]!.text === source.text) return { how: 'same', range: rangeAt(kin[0]!, range.start, range.end) };
    const joined = kin.map((block) => block.text).join(JOIN);
    const kept = keptMap(source.text, joined);
    const first = kept[range.start] ?? -1;
    let whole = first >= 0;
    for (let at = range.start + 1; whole && at < range.end; at += 1) if (kept[at] !== first + (at - range.start)) whole = false;
    // Where the same words stand more than once, a match of the words alone shows nothing: what stands around them has to have been kept as well.
    if (whole && allIndexes(points(joined), points(range.quote)).length > 1) {
      const length = pointLength(source.text);
      for (let at = Math.max(0, range.start - NEAR); whole && at < Math.min(length, range.end + NEAR); at += 1) if (kept[at] !== first + (at - range.start)) whole = false;
    }
    if (whole) {
      let offset = 0;
      for (const block of kin) {
        const length = pointLength(block.text);
        if (first >= offset && first + (range.end - range.start) <= offset + length) {
          const moved = rangeAt(block, first - offset, first - offset + (range.end - range.start));
          return { how: block.id === range.block && moved.start === range.start && block.text === source.text ? 'same' : 'moved', range: moved };
        }
        offset += length + 1;
      }
    }
  }
  // Not shown to be the same characters. The quote may still stand in one place only.
  const edited = (): Moved | null => {
    if (!source || !kin.length) return null;
    const kept = keptMap(source.text, kin.map((block) => block.text).join(JOIN));
    const at: number[] = [];
    for (let index = range.start; index < range.end; index += 1) if (kept[index]! >= 0) at.push(kept[index]!);
    // A letter or two that happen to recur are not the passage.
    if (at.length < 4 || at.length * 5 < (range.end - range.start) * 3 || at[at.length - 1]! - at[0]! + 1 > (range.end - range.start) * 2) return null;
    let offset = 0;
    for (const block of kin) {
      const length = pointLength(block.text);
      if (at[0]! >= offset && at[at.length - 1]! < offset + length) return { how: 'edited', range: rangeAt(block, at[0]! - offset, at[at.length - 1]! - offset + 1) };
      offset += length + 1;
    }
    return null;
  };
  const places = (kin.length ? kin : to).flatMap((block) => allIndexes(points(block.text), points(range.quote)).map((start) => rangeAt(block, start, start + pointLength(range.quote))));
  if (!places.length) return edited() ?? { how: 'deleted' };
  if (places.length === 1) return { how: 'relocated', range: places[0]! };
  const fits = places.filter((place) => (range.prefix ?? '') === (place.prefix ?? '') && (range.suffix ?? '') === (place.suffix ?? ''));
  // Never the nearest of several by default.
  return fits.length === 1 ? { how: 'relocated', range: fits[0]! } : { how: 'ambiguous', candidates: places.slice(0, 10) };
}

const WORST = ['same', 'moved', 'relocated', 'edited', 'ambiguous', 'deleted'] as const;

/** Follow a range through a chain of revisions, oldest first. */
export function followRange(chain: Block[][], range: Range, from = 1): Moved {
  let now: Moved = { how: 'same', range };
  for (let step = from; step < chain.length; step += 1) {
    if (now.how === 'ambiguous' || now.how === 'deleted') return now;
    const next = mapRange(chain[step - 1]!, chain[step]!, now.range);
    if (next.how === 'deleted') return next;
    if (next.how === 'ambiguous') {
      // Nobody said which of them it was. If later none of them is left, it is gone.
      const left = next.candidates.map((candidate) => followRange(chain, candidate, step + 1)).flatMap((later) => (later.how === 'deleted' ? [] : later.how === 'ambiguous' ? later.candidates : [later.range]));
      return left.length ? { how: 'ambiguous', candidates: left.slice(0, 10) } : { how: 'deleted' };
    }
    now = { how: WORST[Math.max(WORST.indexOf(now.how), WORST.indexOf(next.how))] as 'same' | 'moved' | 'relocated' | 'edited', range: next.range };
  }
  return now;
}

/**
 * What the meaning of a passage rests on besides its own words: the sentences
 * around it. If this changes, what was said about the passage has to be looked
 * at again, even when the quoted words are still there.
 */
export function contextHash(blocks: Block[], ranges: Range[]): string {
  return hashOf(ranges.map((range) => {
    const block = blocks.find((one) => one.id === range.block);
    return block ? [sentenceAround(block.text, range), block.frame ?? ''] : null;
  }));
}

export const plainText = (blocks: Block[]): string => blocks.map((block) => block.text).join('\n\n');

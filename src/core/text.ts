/**
 * Text as the engine measures it. Every offset that leaves this file counts
 * Unicode code points in the original paragraph, start included and end not, so
 * an emoji is one character whatever an editor makes of it.
 */

export const NORMALIZATION = 'nfc-fold-v1';

export const points = (text: string): string[] => Array.from(text);
export const pointLength = (text: string): number => points(text).length;

export function pointSlice(text: string, start: number, end?: number): string {
  return points(text).slice(start, end).join('');
}

/** Where code point `index` begins in the string as JavaScript counts it. */
export function unitOffset(text: string, index: number): number {
  let units = 0;
  let count = 0;
  for (const char of text) {
    if (count === index) return units;
    units += char.length;
    count += 1;
  }
  return units;
}

/** The other way round. */
export function pointOffset(text: string, units: number): number {
  let seen = 0;
  let count = 0;
  for (const char of text) {
    if (seen >= units) return count;
    seen += char.length;
    count += 1;
  }
  return count;
}

const MARK = /^\p{M}$/u;
const SPACE = /^[\s\u00a0\u2000-\u200a\u202f\u205f\u3000]$/u;
const WORD = /^[\p{L}\p{N}\p{M}_]$/u;
const SAME: Record<string, string> = { '\u2019': "'", '\u2018': "'", '\u02bc': "'", '\u201c': '"', '\u201d': '"', '\u2010': '-', '\u2011': '-' };

export const isWordChar = (char: string | undefined): boolean => char !== undefined && WORD.test(char);

export interface Normalized {
  text: string;
  /** For each position in `text` as JavaScript counts it: the code points of the original it stands for. */
  from: number[];
  to: number[];
}

/**
 * The form in which names are compared: composed (NFC), with runs of white
 * space as one space, curly quotes as straight ones and, unless `exact`, in
 * lower case. Each character of the result remembers where it came from.
 */
export function normalize(text: string, exact = false): Normalized {
  const chars = points(text);
  let out = '';
  const from: number[] = [];
  const to: number[] = [];
  const push = (piece: string, start: number, end: number) => {
    for (let unit = 0; unit < piece.length; unit += 1) { from.push(start); to.push(end); }
    out += piece;
  };
  for (let index = 0; index < chars.length;) {
    let end = index + 1;
    if (SPACE.test(chars[index]!)) {
      while (end < chars.length && SPACE.test(chars[end]!)) end += 1;
      push(' ', index, end);
    } else {
      // A letter and the accents written after it are one letter.
      while (end < chars.length && MARK.test(chars[end]!)) end += 1;
      let piece = chars.slice(index, end).join('').normalize('NFC');
      piece = SAME[piece] ?? piece;
      push(exact ? piece : piece.toLowerCase(), index, end);
    }
    index = end;
  }
  return { text: out, from, to };
}

export const normalizeWords = (text: string, exact = false): string => normalize(text.trim(), exact).text;

export interface Span { start: number; end: number }

/**
 * Every place where `needle` stands in `hay` as a whole word or phrase. "Cal"
 * is found in "Cal's" and "Cal," and not in "Calvin" or "radical".
 */
export function findWhole(hay: Normalized, needle: string): Span[] {
  const found: Span[] = [];
  if (!needle) return found;
  for (let at = hay.text.indexOf(needle); at !== -1; at = hay.text.indexOf(needle, at + 1)) {
    const end = at + needle.length;
    const before = at > 0 ? lastChar(hay.text, at) : undefined;
    const after = end < hay.text.length ? firstChar(hay.text, end) : undefined;
    if (isWordChar(firstChar(needle, 0)) && isWordChar(before)) continue;
    if (isWordChar(lastChar(needle, needle.length)) && isWordChar(after)) continue;
    // "O'Brien" is not a mention of "O", but "Cal's" and "Cal'll" are mentions of "Cal".
    if (after === "'" && isWordChar(firstChar(hay.text, end + 1)) && !/^'(s|d|ll|ve|re|m)(?![\p{L}\p{N}])/iu.test(hay.text.slice(end, end + 4))) continue;
    if (before === "'" && at > 1 && isWordChar(lastChar(hay.text, at - 1))) continue;
    found.push({ start: hay.from[at]!, end: hay.to[end - 1]! });
  }
  return found;
}

function firstChar(text: string, at: number): string | undefined {
  const code = text.codePointAt(at);
  return code === undefined ? undefined : String.fromCodePoint(code);
}

function lastChar(text: string, end: number): string | undefined {
  if (end <= 0) return undefined;
  const low = text.charCodeAt(end - 1);
  return low >= 0xdc00 && low <= 0xdfff && end >= 2 ? text.slice(end - 2, end) : text[end - 1];
}

// ---- sentences, words and speech ----

/** The sentences of a paragraph, as code point spans that together cover all of it. */
export function sentences(text: string): Span[] {
  const chars = points(text);
  const spans: Span[] = [];
  let start = 0;
  for (let index = 0; index < chars.length; index += 1) {
    if (!/[.!?\u2026]/.test(chars[index]!)) continue;
    let end = index + 1;
    while (end < chars.length && /[.!?\u2026"'\u201d\u2019)\]]/.test(chars[end]!)) end += 1;
    if (end < chars.length && !SPACE.test(chars[end]!)) continue;
    // "Mr. Hale" and "J. R." go on.
    const word = chars.slice(Math.max(start, index - 4), index).join('').split(/\s/).pop() ?? '';
    if (chars[index] === '.' && (/^(Mr|Mrs|Ms|Dr|St|Sr|Jr|Prof|Capt|Lt|Col|Gen|vs|etc)$/i.test(word) || /^\p{Lu}$/u.test(word))) continue;
    while (end < chars.length && SPACE.test(chars[end]!)) end += 1;
    spans.push({ start, end });
    start = end;
    index = end - 1;
  }
  if (start < chars.length || !spans.length) spans.push({ start, end: chars.length });
  return spans;
}

/** The sentences that a span touches, as one piece of text. */
export function sentenceAround(text: string, span: Span): string {
  const all = sentences(text);
  const touched = all.filter((sentence) => sentence.start < Math.max(span.end, span.start + 1) && sentence.end > span.start);
  if (!touched.length) return text;
  return pointSlice(text, touched[0]!.start, touched[touched.length - 1]!.end).trim();
}

export function wordCount(text: string): number {
  return text.match(/[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*/gu)?.length ?? 0;
}

export function wordsOf(text: string): string[] {
  return normalize(text).text.match(/[\p{L}\p{N}]+(?:'[\p{L}\p{N}]+)*/gu) ?? [];
}

/** Marks that open and close speech, besides the ones used in English for double quotes. */
const OTHER_MARKS: Array<[string, string]> = [['\u201e', '\u201c\u201d'], ['\u00bb', '\u00ab'], ['\u300c', '\u300d'], ['\u300e', '\u300f']];

/** Speech between marks that are not the usual ones, or between single quotes, or after a dash. Only looked for where there are no double quotes. */
function otherwiseSpoken(chars: string[]): Array<Span & { text: string }> {
  const found: Array<Span & { text: string }> = [];
  const put = (start: number, end: number) => { if (end > start) found.push({ start, end, text: chars.slice(start, end).join('') }); };
  for (const [opens, closes] of OTHER_MARKS) {
    if (!chars.includes(opens)) continue;
    let open = -1;
    chars.forEach((char, index) => { if (open === -1 && char === opens) open = index + 1; else if (open !== -1 && closes.includes(char)) { put(open, index); open = -1; } });
    if (open !== -1) put(open, chars.length);
    return found;
  }
  // A single quote is an apostrophe as often as not. Speech opens before a word, and closes after a stop or a comma.
  let open = -1;
  let dangling = -1;
  chars.forEach((char, index) => {
    if (open === -1 && (char === '\u2018' || char === "'") && !isWordChar(chars[index - 1]) && chars[index + 1] !== undefined && !/\s/.test(chars[index + 1]!)) open = index + 1;
    else if (open !== -1 && (char === '\u2019' || char === "'") && !isWordChar(chars[index + 1]) && /[.,!?\u2026\u2014\u2013-]/.test(chars[index - 1] ?? '')) { put(open, index); open = -1; }
  });
  if (open !== -1 && chars[open - 1] === '\u2018' && open <= 2) dangling = open;
  if (dangling !== -1) put(dangling, chars.length);
  if (found.length) return found.sort((a, b) => a.start - b.start);
  // \u2014 I will not, said Cal. As in French or Spanish: the paragraph is what is said.
  if (/[\u2014\u2013\u2015]/.test(chars[0] ?? '')) {
    let from = 1;
    while (/\s/.test(chars[from] ?? '')) from += 1;
    const next = chars.findIndex((char, index) => index > from && /[\u2014\u2013\u2015]/.test(char));
    put(from, next === -1 ? chars.length : next);
  }
  return found;
}

/** What is said aloud in a paragraph: the text between quotation marks, without them. */
export function spoken(text: string): Array<Span & { text: string }> {
  const chars = points(text);
  if (chars.includes('\u201e') || chars.includes('\u300c') || chars.includes('\u300e') || (chars.includes('\u00bb') && chars.indexOf('\u00bb') < (chars.indexOf('\u00ab') + 1 || 1e9) - 1)) return otherwiseSpoken(chars);
  if (!chars.some((char) => char === '"' || char === '\u201c' || char === '\u201d' || char === '\u00ab' || char === '\u00bb')) return otherwiseSpoken(chars);
  const found: Array<Span & { text: string }> = [];
  let open = -1;
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index]!;
    if (open === -1) {
      if (char === '\u201c' || char === '\u00ab' || (char === '"' && !isWordChar(chars[index - 1]))) open = index + 1;
    } else if (char === '\u201d' || char === '\u00bb' || char === '"') {
      if (index > open) found.push({ start: open, end: index, text: chars.slice(open, index).join('') });
      open = -1;
    }
  }
  // Speech that runs on into the next paragraph has no closing mark.
  if (open !== -1 && open < chars.length) found.push({ start: open, end: chars.length, text: chars.slice(open).join('') });
  return found;
}

// ---- what stayed the same between two versions of a paragraph ----

/**
 * For each code point of `a`, where it is in `b`, or -1 if it was removed or
 * changed. Found with a shortest edit script, so a character counts as kept only
 * when the text around it shows that it is the same one.
 */
export function keptMap(a: string, b: string): Int32Array {
  const x = points(a);
  const y = points(b);
  const map = new Int32Array(x.length).fill(-1);
  let head = 0;
  while (head < x.length && head < y.length && x[head] === y[head]) { map[head] = head; head += 1; }
  let tail = 0;
  while (tail < x.length - head && tail < y.length - head && x[x.length - 1 - tail] === y[y.length - 1 - tail]) {
    map[x.length - 1 - tail] = y.length - 1 - tail;
    tail += 1;
  }
  const n = x.length - head - tail;
  const m = y.length - head - tail;
  if (n === 0 || m === 0) return map;
  // Too far apart to be worth it: nothing in the middle counts as kept.
  if (n * m > 25_000_000) return map;
  const max = n + m;
  const trace: Int32Array[] = [];
  let v = new Int32Array(2 * max + 2);
  let done = -1;
  for (let d = 0; d <= max && done < 0; d += 1) {
    trace.push(v.slice());
    for (let k = -d; k <= d; k += 2) {
      let i = k === -d || (k !== d && v[max + k - 1]! < v[max + k + 1]!) ? v[max + k + 1]! : v[max + k - 1]! + 1;
      let j = i - k;
      while (i < n && j < m && x[head + i] === y[head + j]) { i += 1; j += 1; }
      v[max + k] = i;
      if (i >= n && j >= m) { done = d; break; }
    }
    if (done < 0) v = v.slice();
  }
  let i = n;
  let j = m;
  for (let d = done; d > 0; d -= 1) {
    const before = trace[d]!;
    const k = i - j;
    const down = k === -d || (k !== d && before[max + k - 1]! < before[max + k + 1]!);
    const prevK = down ? k + 1 : k - 1;
    const prevI = before[max + prevK]!;
    const prevJ = prevI - prevK;
    while (i > prevI && j > prevJ) { i -= 1; j -= 1; map[head + i] = head + j; }
    i = prevI;
    j = prevJ;
  }
  while (i > 0 && j > 0) { i -= 1; j -= 1; map[head + i] = head + j; }
  return map;
}

/** How alike two paragraphs are, from 0 to 1. */
export function likeness(a: string, b: string): number {
  if (a === b) return 1;
  const length = Math.max(pointLength(a), pointLength(b));
  if (!length) return 1;
  let kept = 0;
  for (const at of keptMap(a, b)) if (at >= 0) kept += 1;
  return kept / length;
}

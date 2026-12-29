import crypto from 'node:crypto';

/** A problem with what was asked, as opposed to a fault in the engine. `code` is stable; `detail` is for the caller to act on. */
export class RoomError extends Error {
  constructor(readonly code: ErrorCode, message: string, readonly detail?: unknown) {
    super(message);
  }
}

export type ErrorCode =
  | 'invalid' | 'not_found' | 'forbidden' | 'conflict' | 'stale_input' | 'invalid_anchor' | 'missing_authority'
  | 'unresolved_gate' | 'budget_exhausted' | 'key_reuse' | 'leased' | 'sealed' | 'too_large';

const ALPHABET = 'abcdefghjkmnpqrstvwxyz0123456789';

export function randomWord(length = 8): string {
  const bytes = crypto.randomBytes(length);
  let word = '';
  for (let i = 0; i < length; i += 1) word += ALPHABET[bytes[i]! % ALPHABET.length];
  return word;
}

/** An opaque id that is stable for the life of a project. */
export const newId = (prefix: string): string => `${prefix}_${randomWord(8)}`;

const ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,79}$/;
export const isId = (value: unknown): value is string => typeof value === 'string' && ID.test(value);

/** JSON with keys in a fixed order, so that equal values give equal text. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map((entry) => canonical(entry)).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>).filter(([, entry]) => entry !== undefined).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${canonical(entry)}`).join(',')}}`;
}

export const hashOf = (value: unknown): string => crypto.createHash('sha256').update(typeof value === 'string' ? value : canonical(value)).digest('hex').slice(0, 16);

export const same = (a: unknown, b: unknown): boolean => a === b || canonical(a) === canonical(b);

export function clone<T>(value: T): T {
  return value === undefined ? value : (JSON.parse(JSON.stringify(value)) as T);
}

export const isObject = (value: unknown): value is Record<string, any> => typeof value === 'object' && value !== null && !Array.isArray(value);

export const asArray = <T>(value: T | T[] | undefined | null): T[] => (value === undefined || value === null ? [] : Array.isArray(value) ? value : [value]);

export function words(value: unknown, max = 4000): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

/** Roughly what a model counts. Used for budgets, and labelled as an estimate wherever it is shown. */
export const estimateTokens = (text: string): number => Math.ceil(text.length / 4);

export function groupBy<T>(items: Iterable<T>, key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const at = key(item);
    const group = groups.get(at);
    if (group) group.push(item);
    else groups.set(at, [item]);
  }
  return groups;
}

export const compare = (a: string | number, b: string | number): number => (a < b ? -1 : a > b ? 1 : 0);

/** Cuts a list for one answer. `cursor` is the offset to go on from. */
export function page<T>(items: T[], cursor: unknown, limit: unknown, most = 200): { items: T[]; next_cursor?: string; total: number } {
  const from = Math.max(0, Number.parseInt(String(cursor ?? '0'), 10) || 0);
  const size = Math.min(most, Math.max(1, Number(limit) || 50));
  const slice = items.slice(from, from + size);
  return { items: slice, total: items.length, ...(from + size < items.length ? { next_cursor: String(from + size) } : {}) };
}

export const plural = (count: number, word: string): string => `${count.toLocaleString('en')} ${word}${count === 1 ? '' : 's'}`;

import type { Anchor, Bounds, Points } from '../points.js';

/** The short notation that the libraries of techniques, shapes and genres are written in. */

export const CATEGORIES: Record<string, string> = {
  tension: 'something can go wrong, and the reader feels it', mystery: 'something the reader wants to know', emotion: 'something is felt', surprise: 'something the reader did not see coming',
  momentum: 'the story pulls forward', humor: 'something is funny', romance: 'attraction, and what stands in its way', wonder: 'something new, strange or beautiful',
  dread: 'something is wrong, and it is coming', warmth: 'comfort, kindness and belonging', insight: 'something true about people or the world',
  character: 'somebody becomes this person and no other: what they want, hide, choose, or are like when nobody looks', setting: 'the place is there: seen, heard, used, and like nowhere else',
  world: 'how this world works: its magic, law, money, faith, history or daily life, and what they cost',
};
const LETTER: Record<string, string> = { T: 'tension', M: 'mystery', E: 'emotion', S: 'surprise', P: 'momentum', H: 'humor', R: 'romance', W: 'wonder', D: 'dread', C: 'warmth', I: 'insight', K: 'character', L: 'setting', O: 'world', all: 'total' };

const parts = (text: string): Array<[string, string]> => text.trim().split(/\s+/).filter(Boolean).map((part) => {
  const found = /^(all|[A-Z])(-?\d.*)$/.exec(part);
  if (!found || !LETTER[found[1]!]) throw new Error(`"${part}" is not a category and an amount.`);
  return [LETTER[found[1]!]!, found[2]!];
});

/** "T3 M1": tension 3, mystery 1. */
export const points = (text: string): Points => Object.fromEntries(parts(text).map(([category, value]) => [category, Number(value)]));

const bounds = (text: string): Bounds => Object.fromEntries(parts(text).map(([category, value]) => { const [min, max] = value.split('-').map(Number); return [category, { min: min!, ...(max === undefined ? {} : { max }) }]; }));

/** "0: all5-14 M2 | 100: all5-14 E4": what is wanted at the beginning and at the end. */
export const curve = (text: string): Anchor[] => text.split('|').map((stage) => { const [at, want] = stage.split(':') as [string, string]; return { at: Number(at) / 100, want: bounds(want) }; });

export const slugOf = (name: string): string => name.normalize('NFKD').replace(/[\u0300-\u036f'\u2019]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

/** Two beats may share a name ("Now", and "Now" again). Their ids are kept apart by a number. */
export function unique<T extends { id: string }>(list: T[]): T[] {
  const taken = new Set<string>();
  return list.map((one) => { let id = one.id; for (let n = 2; taken.has(id); n += 1) id = `${one.id}_${n}`; taken.add(id); return { ...one, id }; });
}

export interface Beat { id: string; name: string; at: number; about: string; optional?: boolean }

/** One beat a line: "10 The call: what happens". A "?" after the number makes it one that may be left out. */
export const beats = (text: string): Beat[] => unique(text.trim().split('\n').map((line) => {
  const found = /^\s*(\d+)(\??)\s+([^:]+):\s*(.+)$/.exec(line);
  if (!found) throw new Error(`"${line}" is not a beat.`);
  return { id: slugOf(found[3]!), name: found[3]!.trim(), at: Number(found[1]) / 100, about: found[4]!.trim(), ...(found[2] ? { optional: true } : {}) };
}));

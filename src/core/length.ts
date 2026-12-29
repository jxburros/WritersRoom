import { GENRES } from './craft/genres.js';
import { SHAPES } from './craft/shapes.js';
import type { Model } from './model.js';
import { formatOf } from './script.js';
import { wordCount } from './text.js';
import { asArray, isObject, RoomError } from './util.js';

/**
 * How long the book means to be. An author who has not said is advised from
 * the genre: what novels for grown readers of it usually run to when they are
 * first published. It is a rough guide, from general knowledge of the trade,
 * and it is for the whole book only. How long a scene is, how many scenes a
 * chapter has and how many chapters there are is nobody's business but the
 * story's: nothing here asks for either.
 */

/** Thousands of words, from and to. */
const USUAL: Record<string, [number, number]> = {
  romance: [70, 90], romantasy: [100, 130], romcom: [75, 95], mystery: [70, 90], cozy_mystery: [60, 80], crime: [80, 100], thriller: [80, 100], psychological_thriller: [75, 95], horror: [75, 100], gothic: [80, 100],
  fantasy: [90, 120], cozy_fantasy: [70, 100], progression_fantasy: [100, 150], science_fiction: [90, 120], dystopian: [80, 100], adventure: [80, 100], historical: [90, 120], literary: [70, 100], young_adult: [60, 80], middle_grade: [35, 55],
  comedy: [70, 90], war: [80, 110], western: [60, 80], superhero: [75, 100], family_saga: [100, 140],
};
const NOVEL: [number, number] = [70, 100];
/** Forms that are not novels, by the path that was chosen. */
const FORMS: Record<string, [number, number]> = { flash: [0.3, 1], novella: [20, 40], short: [1, 7.5] };

export interface Goal { min: number; max: number; aim: number; from: 'author' | 'genre' | 'form' | 'usual'; genres?: string[] }

export function normalizeLength(input: unknown): Record<string, number> | undefined {
  if (input === undefined || input === null || input === '') return undefined;
  const given = isObject(input) ? input : { words: input };
  const read = (value: unknown): number | undefined => {
    if (value === undefined || value === null || value === '') return undefined;
    const number = Number(typeof value === 'string' ? value.replace(/[,\s]/g, '') : value);
    if (!Number.isFinite(number) || number < 1 || number > 5_000_000) throw new RoomError('invalid', 'length is how many words the book should have: a number, or {min, max}.');
    return Math.round(number);
  };
  const [words, min, max] = [read(given.words), read(given.min), read(given.max)];
  if (min !== undefined && max !== undefined && min > max) throw new RoomError('invalid', 'length: min is more than max.');
  const out = { ...(words !== undefined ? { words } : {}), ...(min !== undefined ? { min } : {}), ...(max !== undefined ? { max } : {}) };
  return Object.keys(out).length ? out : undefined;
}

/** What a book aims at: its own length, else the project's, else what is usual. Null for a script, which is counted in pages. */
export function goalOf(model: Model, book?: string | null): Goal | null {
  const project = model.project();
  const set = (book ? model.get(book)?.data.length : undefined) ?? project.length;
  if (set) {
    const min = set.min ?? Math.round((set.words ?? set.max) * 0.9);
    const max = set.max ?? Math.round((set.words ?? set.min) * 1.1);
    return { min, max, aim: set.words ?? Math.round((min + max) / 2), from: 'author' };
  }
  if (project.format === 'script') return null;
  const shape = String(model.get(book ?? undefined)?.data.shape ?? project.scoring?.preset);
  const form = FORMS[shape] ?? (shape === 'short' || SHAPES.get(shape)?.of === 'short' ? FORMS.short : undefined);
  const genres = asArray(project.scoring?.genres).map(String).filter((id) => USUAL[id]);
  // Nobody has turned the genres on, but the brief may name one.
  const named = genres.length ? genres : GENRES.filter((one) => USUAL[one.id] && typeof project.genre === 'string' && new RegExp(`\\b${one.name.toLowerCase()}\\b`).test(project.genre.toLowerCase())).map((one) => one.id);
  const ranges = form ? [form] : named.length ? named.map((id) => USUAL[id]!) : [NOVEL];
  const mean = (side: 0 | 1) => Math.round((ranges.reduce((sum, one) => sum + one[side], 0) / ranges.length) * 1000 / (form ? 100 : 5000)) * (form ? 100 : 5000);
  const [min, max] = [mean(0), mean(1)];
  return { min, max, aim: Math.round((min + max) / 2), from: form ? 'form' : named.length ? 'genre' : 'usual', ...(named.length && !form ? { genres: named } : {}) };
}

export const wordsIn = (model: Model, scene: string): number => (model.published(scene)?.blocks ?? []).reduce((sum, block) => sum + wordCount(block.text), 0);

export interface Length extends Goal { written: number; share: number; says: string }
export function lengthOf(model: Model, book?: string | null): Length | null {
  const goal = goalOf(model, book);
  if (!goal) return null;
  const written = model.scenes().filter((scene) => (book === undefined || scene.book === book) && formatOf(model, scene.id) !== 'script').reduce((sum, scene) => sum + wordsIn(model, scene.id), 0);
  const range = `${goal.min.toLocaleString('en')} to ${goal.max.toLocaleString('en')} words`;
  const why = goal.from === 'author' ? `The author wants ${range}.` : goal.from === 'genre' ? `Novels of this genre (${goal.genres!.map((id) => id.replace(/_/g, ' ')).join(', ')}) usually run to ${range}. This is advice until the author sets a length.` : `${goal.from === 'form' ? 'This form usually runs' : 'A novel usually runs'} to ${range}. This is advice until the author sets a length.`;
  return { ...goal, written, share: Math.round((written / goal.aim) * 100) / 100, says: why };
}

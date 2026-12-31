import { wordsIn } from './length.js';
import type { Model } from './model.js';
import { asArray, compare, hashOf } from './util.js';
import { changedShare, REREAD } from './reread.js';

/**
 * The book read from beginning to end by one pair of eyes. Every check looks at
 * a scene, a fact or a line. What tires a reader, or loses them, is only there
 * in the whole: the same scene again under another name, a letter nobody
 * mentions any more, somebody who should have known. A machine cannot see it and
 * can ask, always the same questions, so that none of them is forgotten.
 */

export const QUESTIONS = [
  { id: 'shapes', ask: 'For each scene: what turns in it, and what is its last beat? Which of them turn or end in the same way?' },
  { id: 'threads', ask: 'What was hidden, promised, lost or left open, and where was it last mentioned? Which of these would a reader have forgotten, or think forgotten?' },
  { id: 'things', ask: 'For each object and each body that matters: where was it last and in what condition? Is what happens to it next possible? Think of water, fire, weather, wounds and full hands.' },
  { id: 'absolutes', ask: 'List every "always", "never", "nobody can" and every rule of the world. Where is one broken, and does the story know?' },
  { id: 'knowing', ask: 'Who should have known something, or asked, and did not? Would a reader ask why?' },
  { id: 'shown', ask: 'What is taken for granted that was never shown: a payment, a journey, a meeting? Does the narrator say anything that they could not know, or know to be false by the time they tell it?' },
  { id: 'jokes', ask: 'Which joke, image or device comes back? Does it grow each time, or only return?' },
  { id: 'voices', ask: 'Whose lines could be given to somebody else? Does everybody share one wit?' },
  { id: 'weight', ask: 'Which moment that matters is over too soon, and which stretch could be cut without anybody missing it?' },
  { id: 'end', ask: 'What does the reader want to know at the end of each chapter? Is it a different thing each time?' },
] as const;

export interface Problem { question: string; scene: string; quote: string; what: string; weight: 'heavy' | 'light' }
export interface Whole { id: string; by: string; at: number; book: string | null; scenes: number; print: string; /** The text each scene had when it was read. Older readings do not say. */ seen: Record<string, string>; problems: Problem[]; answers: Array<{ question: string; answer: string }> }

export const bookPrint = (model: Model, book: string | null): string => hashOf(model.scenes().filter((scene) => (scene.book ?? null) === book && model.published(scene.id)).map((scene) => scene.data.revision));

/** The last time somebody read a book whole. */
export function lastRead(model: Model, book: string | null): Whole | null {
  const report = model.all('report').filter((one) => one.data.kind === 'whole_book' && (one.data.book ?? null) === book).sort((a, b) => compare(a.ts, b.ts) || compare(a.id, b.id)).pop();
  return report ? { id: report.id, by: report.actor.name, at: report.ts, book, scenes: report.data.scenes ?? 0, print: report.data.print, seen: report.data.seen && typeof report.data.seen === 'object' ? report.data.seen : {}, problems: asArray(report.data.problems as Problem[]), answers: asArray(report.data.answers as Whole['answers']) } : null;
}

/** Problems whose words are still in the text. */
export const standing = (model: Model, whole: Whole): Problem[] => whole.problems.filter((one) => model.published(one.scene) && model.blocks(one.scene).some((block) => block.text.includes(one.quote)));

/** Whether a book wants reading whole: it is long enough to have a shape, and much of it is new since the last time. */
export function wantsReading(model: Model, book: string | null): { written: number; fresh: number } | null {
  const scenes = model.scenes().filter((scene) => (scene.book ?? null) === book && model.published(scene.id));
  const words = scenes.reduce((sum, scene) => sum + wordsIn(model, scene.id), 0);
  const last = lastRead(model, book);
  // New scenes count, and so do scenes rewritten by more than a fifth of their words since the reading.
  const text = (blocks: Array<{ text: string }>) => blocks.map((block) => block.text).join('\n');
  const rewritten = last ? scenes.filter((scene) => { const was = last.seen[scene.id]; const now = model.published(scene.id); return was && now && now.id !== was && changedShare(text(model.revision(was)?.blocks ?? []), text(now.blocks)) > REREAD; }).length : 0;
  const fresh = scenes.length - (last?.scenes ?? 0) + rewritten;
  return scenes.length >= 8 && words >= 10_000 && (!last || fresh >= 8) ? { written: scenes.length, fresh } : null;
}

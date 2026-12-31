import { has } from './access.js';
import type { ActorRef, Role } from './journal.js';
import { aliasTable } from './links.js';
import type { Model, SceneInfo } from './model.js';
import { GENRES } from './craft/genres.js';
import { scoringOf, visionOf } from './points.js';
import type { Version } from './state.js';
import { normalizeWords } from './text.js';
import { asArray, compare, hashOf, isObject } from './util.js';
import { waiverStands } from './eyes.js';
import { wantsReading } from './wholebook.js';
import { changedShare, REREAD } from './reread.js';

export { changedShare, REREAD };
import { enforcedFor } from './continuity.js';

/**
 * What makes a book good and not only passable, held to as firmly as what makes
 * it agree with itself. Notes that a reviewer files stay open until they are
 * dealt with; a panel of blind readers says where they lost interest and what
 * they guessed; every planned trope says what is done with it; the voice of the
 * book is chosen before the first scene goes out; and a chapter is done only
 * when all of that is so. None of it calls a model: it is what people and agents
 * put on record, held against the text.
 */

// ---- settings ----

export const STANCES = ['lean', 'subvert', 'ignore', 'avoid'] as const;
export type Stance = typeof STANCES[number];
export const GRADES = ['must', 'should', 'author'] as const;
export type Grade = typeof GRADES[number];
export const CONFIDENCE = ['hunch', 'likely', 'sure'] as const;

export interface Quality {
  readers: { /** Distinct readers who have to report through a chapter before it is done. 0 turns the panel off. */ min: number; /** Share of readers sure and right that makes a reveal too easy. */ sure: number; /** How many scenes before the reveal counts as early. */ early: number; /** Share of readers who lost interest in a scene that makes a note of it. */ lost: number; /** How often the panel has to read before the book goes on: at the end of every act (chapters say act), every third of the planned book, or off. Without acts, act means third. */ every: 'act' | 'third' | 'off' };
  /** What a planned trope without a stance does to the scene it is planned for. */
  tropes: 'block' | 'warning' | 'off';
  /** What publishing without a chosen voice does. Only the author relaxes it. */
  voice: 'block' | 'warning';
  /** Who may choose the voice besides the author. */
  chooser: Role[];
}

export const DEFAULT_QUALITY: Quality = { readers: { min: 2, sure: 0.5, early: 3, lost: 0.5, every: 'act' }, tropes: 'block', voice: 'block', chooser: ['author'] };

const share = (value: unknown, fallback: number): number => (typeof value === 'number' && value >= 0 && value <= 1 ? value : fallback);
const count = (value: unknown, fallback: number): number => (Number.isInteger(value) && (value as number) >= 0 ? value as number : fallback);

export function normalizeQuality(input: unknown, bad: (message: string) => never): Record<string, unknown> | undefined {
  if (input === undefined || input === null) return undefined;
  if (!isObject(input)) return bad('quality is an object: readers {min, sure, early, lost, every}, tropes (block, warning, off), voice (block, warning), chooser [roles].');
  const out: Record<string, unknown> = {};
  if (input.readers !== undefined) {
    if (!isObject(input.readers)) bad('quality.readers is {min, sure, early, lost, every}.');
    const readers = input.readers as Record<string, unknown>;
    for (const key of ['sure', 'lost']) if (readers[key] !== undefined && share(readers[key], -1) < 0) bad(`quality.readers.${key} is a share, from 0 to 1.`);
    for (const key of ['min', 'early']) if (readers[key] !== undefined && count(readers[key], -1) < 0) bad(`quality.readers.${key} is a whole number, 0 or more.`);
    if (readers.every !== undefined && !['act', 'third', 'off'].includes(String(readers.every))) bad('quality.readers.every is act, third or off.');
    out.readers = Object.fromEntries(['min', 'sure', 'early', 'lost', 'every'].filter((key) => readers[key] !== undefined).map((key) => [key, readers[key]]));
  }
  if (input.tropes !== undefined) { if (!['block', 'warning', 'off'].includes(String(input.tropes))) bad('quality.tropes is block, warning or off.'); out.tropes = input.tropes; }
  if (input.voice !== undefined) { if (!['block', 'warning'].includes(String(input.voice))) bad('quality.voice is block or warning. A book always has a voice that was chosen.'); out.voice = input.voice; }
  if (input.chooser !== undefined) { const roles = asArray(input.chooser as string[]).map(String); if (roles.some((one) => !['author', 'coordinator'].includes(one))) bad('quality.chooser lists author and coordinator.'); out.chooser = [...new Set(['author', ...roles])]; }
  return Object.keys(out).length ? out : undefined;
}

export function qualityOf(model: Model): Quality {
  const given = model.project().quality ?? {};
  const readers = given.readers ?? {};
  return {
    readers: { min: count(readers.min, DEFAULT_QUALITY.readers.min), sure: share(readers.sure, DEFAULT_QUALITY.readers.sure), early: count(readers.early, DEFAULT_QUALITY.readers.early), lost: share(readers.lost, DEFAULT_QUALITY.readers.lost), every: ['act', 'third', 'off'].includes(readers.every) ? readers.every : DEFAULT_QUALITY.readers.every },
    tropes: ['block', 'warning', 'off'].includes(given.tropes) ? given.tropes : DEFAULT_QUALITY.tropes,
    voice: given.voice === 'warning' ? 'warning' : 'block',
    chooser: Array.isArray(given.chooser) ? given.chooser : DEFAULT_QUALITY.chooser,
  };
}

/** Somebody who only reads files reader reports, and nothing that settles the work. */
const onlyReads = (actor: ActorRef): boolean => actor.roles.length > 0 && actor.roles.every((role) => role === 'reader');
const inText = (blocks: Array<{ text: string }>, quote: string): boolean => blocks.some((block) => block.text.includes(quote));

// ---- editorial notes ----

export interface Note {
  id: string; scene: string; revision: string | null; grade: Grade; quote: string; block?: string; effect: string; by: ActorRef; at: number;
  /** open: nothing settles it yet. asked: somebody wants it declined, and nobody else has agreed. fixed or declined: it is settled. */
  state: 'open' | 'asked' | 'fixed' | 'declined';
  /** Whether its words still stand in the scene's text. */
  stands: boolean;
  /** What settled it, or what it waits for. */
  how?: string;
}

export function notesOf(model: Model): Note[] {
  return model.memo('quality.notes', () => {
    const reports = model.all('report');
    const verdicts = reports.filter((one) => one.data.kind === 'verdict' && !onlyReads(one.actor)).sort((a, b) => compare(a.ts, b.ts) || compare(a.id, b.id));
    return reports.filter((one) => one.data.kind === 'note' && !onlyReads(one.actor) && model.scene(one.data.scene)).map((one): Note => {
      const scene = String(one.data.scene);
      const grade = (GRADES as readonly string[]).includes(one.data.grade) ? one.data.grade as Grade : 'should';
      const quote = String(one.data.quote ?? '');
      const text = model.published(scene);
      const stands = !text || inText(text.blocks, quote);
      let mine = verdicts.filter((verdict) => verdict.data.note === one.id);
      const reopened = mine.map((verdict) => verdict.data.verdict).lastIndexOf('reopen');
      if (reopened >= 0) mine = mine.slice(reopened + 1);
      const author = (actor: ActorRef) => actor.kind === 'human' && has(actor, 'author');
      const base = { id: one.id, scene, revision: one.data.revision ?? null, grade, quote, ...(one.data.block ? { block: String(one.data.block) } : {}), effect: String(one.data.text ?? ''), by: one.actor, at: one.ts, stands };
      // Taste is the author's: what an agent says of it is advice.
      if (grade === 'author') {
        const settled = mine.filter((verdict) => has(verdict.actor, 'author') && ['fixed', 'decline'].includes(verdict.data.verdict)).pop();
        return settled ? { ...base, state: settled.data.verdict === 'fixed' ? 'fixed' : 'declined', how: `${settled.actor.name}: ${String(settled.data.text ?? settled.data.verdict)}` } : { ...base, state: 'open', how: 'for the author' };
      }
      const decline = mine.filter((verdict) => verdict.data.verdict === 'decline').pop();
      if (decline) {
        const agreed = author(decline.actor) ? decline : mine.find((verdict) => verdict.data.verdict === 'agree' && verdict.ts >= decline.ts && verdict.actor.id !== decline.actor.id);
        if (agreed) return { ...base, state: 'declined', how: `${decline.actor.name} declined it: ${String(decline.data.text ?? '')}${agreed !== decline ? ` ${agreed.actor.name} agreed.` : ''}` };
      }
      if (!stands) {
        // Somebody other than whoever wrote the text without those words says that it is mended.
        const fixed = mine.filter((verdict) => verdict.data.verdict === 'fixed').find((verdict) => {
          const revision = model.revision(verdict.data.revision);
          return revision && revision.scene === scene && !inText(revision.blocks, quote) && (author(verdict.actor) || revision.version.madeBy.id !== verdict.actor.id);
        });
        if (fixed) return { ...base, state: 'fixed', how: `${fixed.actor.name} agreed that it is mended${fixed.data.text ? `: ${String(fixed.data.text)}` : ''}.` };
      }
      if (decline) return { ...base, state: 'asked', how: `${decline.actor.name} wants it declined: ${String(decline.data.text ?? '')}. Somebody else agrees, or a person who is the author declines it.` };
      return { ...base, state: 'open', how: stands ? 'Its words are still in the text.' : 'Its words are gone from the text. Somebody who did not write that text reads it and agrees that it is mended.' };
    });
  });
}

export const openNote = (note: Note): boolean => note.state === 'open' || note.state === 'asked';

// ---- the reader panel ----

export interface Read { scene: string; lost?: { quote: string; note?: string }; confused?: Array<{ quote: string; note?: string }> }
export interface Suspicion { question: string; suspect: string; sure: typeof CONFIDENCE[number]; why?: string }
export interface ReaderReport { id: string; by: ActorRef; through: number; read: Read[]; suspicions: Suspicion[]; /** The text each scene had when it was read: scene to revision. Older reports do not say. */ seen: Record<string, string> }

/** Reader reports that say where they lost interest and what they suspect. A report in prose only is kept, and does not count here. */
export function readerReports(model: Model): ReaderReport[] {
  return model.memo('quality.readers', () => model.all('report').filter((one) => one.data.kind === 'reader' && (Array.isArray(one.data.read) || Array.isArray(one.data.suspicions))).flatMap((one): ReaderReport[] => {
    let through = -1;
    try { through = model.readingPosition(one.data.through ?? one.actor.through).reading; } catch { return []; }
    return [{ id: one.id, by: one.actor, through, read: asArray(one.data.read as Read[]).filter(isObject), suspicions: asArray(one.data.suspicions as Suspicion[]).filter(isObject), seen: isObject(one.data.seen) ? one.data.seen as Record<string, string> : {} }];
  }).sort((a, b) => compare(a.through, b.through) || compare(a.id, b.id)));
}

/** Scenes a reader read whose text has since changed by more than REREAD: their reading of them no longer counts. */
export function rewrittenSince(model: Model, report: ReaderReport, scenes: SceneInfo[]): string[] {
  return scenes.filter((scene) => {
    const was = report.seen[scene.id];
    const now = model.published(scene.id);
    if (!was || !now || now.id === was) return false;
    const text = (blocks: Array<{ text: string }>) => blocks.map((block) => block.text).join('\n');
    return changedShare(text(model.revision(was)?.blocks ?? []), text(now.blocks)) > REREAD;
  }).map((scene) => scene.id);
}

export interface Question { id: string; record: string; ask: string; /** The scene in which the reader is told. */ reveal: SceneInfo; /** Who or what the answer is, if the plan says. */ truth: string[] }

/** What the reader is meant to wonder about: what the plan keeps from them until a scene, with a question a reader can be asked. */
export function questionsOf(model: Model): Question[] {
  return model.memo('quality.questions', () => {
    const out: Question[] = [];
    for (const one of model.all('object')) {
      const reveal = model.scene(one.data.revealAfter);
      const ask = one.data.plot?.question;
      if (reveal && typeof ask === 'string') out.push({ id: `q${hashOf(one.id).slice(0, 8)}`, record: one.id, ask, reveal, truth: asArray(one.data.plot?.answer as string[]) });
    }
    for (const one of model.all('event')) {
      const reveal = model.scene(one.data.learned);
      if (reveal && typeof one.data.question === 'string') out.push({ id: `q${hashOf(one.id).slice(0, 8)}`, record: one.id, ask: one.data.question, reveal, truth: asArray(one.data.answer as string[]).length ? asArray(one.data.answer as string[]) : asArray(one.data.participants as Array<{ id: string }>).map((who) => who.id) });
    }
    return out.sort((a, b) => compare(a.reveal.index, b.reveal.index) || compare(a.record, b.record));
  });
}

/** Revelations that the plan keeps for a scene and gives readers no question to guess at. */
export const unasked = (model: Model): Version[] => [...model.all('object').filter((one) => model.scene(one.data.revealAfter) && typeof one.data.plot?.question !== 'string'), ...model.all('event').filter((one) => model.scene(one.data.learned) && typeof one.data.question !== 'string')];

/** Who or what a reader means by a name. */
function named(model: Model, said: string): Set<string> {
  const out = new Set<string>();
  if (model.get(said)) out.add(said);
  const table = aliasTable(model);
  const look = (text: string) => { for (const entry of table.folded.get(normalizeWords(text)) ?? []) out.add(entry.object); for (const entry of table.exact.get(normalizeWords(text, true)) ?? []) out.add(entry.object); };
  for (const part of said.split(/,|;|\band\b|\bor\b|&|\//i).map((one) => one.trim()).filter(Boolean)) {
    look(part);
    if (!out.size) for (const word of part.split(/\s+/)) look(word);
  }
  return out;
}

const about = (question: Question, suspicion: Suspicion): boolean => suspicion.question === question.id || suspicion.question === question.record;
const right = (model: Model, question: Question, suspicion: Suspicion): boolean | null => (question.truth.length ? [...named(model, String(suspicion.suspect ?? ''))].some((id) => question.truth.includes(id)) : null);

export interface Guessed { question: Question; /** Readers who were sure, and right, well before the reveal; and how many had read that far. */ early: { sure: string[]; of: number; by: number }; /** Whether readers had read up to the reveal, and whether any of them suspected the answer at all before it. */ reached: boolean; suspected: boolean }

export function guesses(model: Model): Guessed[] {
  return model.memo('quality.guesses', () => {
    const { early } = qualityOf(model).readers;
    const reports = readerReports(model);
    return questionsOf(model).map((question) => {
      const by = question.reveal.index - early;
      const soon = reports.filter((one) => one.through <= by);
      const sure = [...new Set(soon.filter((one) => one.suspicions.some((suspicion) => about(question, suspicion) && suspicion.sure === 'sure' && right(model, question, suspicion) === true)).map((one) => one.by.id))];
      const before = reports.filter((one) => one.through < question.reveal.index);
      const reached = before.some((one) => one.through >= question.reveal.index - 1);
      const suspected = before.some((one) => one.suspicions.some((suspicion) => about(question, suspicion) && right(model, question, suspicion) !== false));
      return { question, early: { sure, of: new Set(soon.map((one) => one.by.id)).size, by }, reached, suspected };
    });
  });
}

export interface Lost { scene: string; lost: string[]; of: number; quotes: string[]; /** Whether every quote they gave is still in the text. */ stands: boolean }

/** Scenes where most readers who read them lost interest. */
export function lostStretches(model: Model): Lost[] {
  return model.memo('quality.lost', () => {
    const { lost: most } = qualityOf(model).readers;
    const reports = readerReports(model);
    const out: Lost[] = [];
    for (const scene of model.scenes()) {
      const readers = new Set(reports.filter((one) => one.through >= scene.index).map((one) => one.by.id));
      const lost = new Map<string, string>();
      for (const one of reports) { const quote = one.read.find((two) => two.scene === scene.id)?.lost?.quote; if (quote && readers.has(one.by.id)) lost.set(one.by.id, String(quote)); }
      if (readers.size < 2 || lost.size / readers.size <= most) continue;
      const quotes = [...lost.values()];
      const blocks = model.blocks(scene.id);
      out.push({ scene: scene.id, lost: [...lost.keys()], of: readers.size, quotes, stands: quotes.some((quote) => inText(blocks, quote)) });
    }
    return out;
  });
}

/**
 * Where the panel has to have read before the book goes on: the last scene of every act
 * but the last (chapters say act), or of every third of the planned book. A panel read
 * only at the end finds the dull stretch and the solved mystery when they are hardest to mend.
 */
export interface Checkpoint { book: string | null; scene: SceneInfo; label: string; panel: string[]; due: boolean }

export function checkpointsOf(model: Model): Checkpoint[] {
  return model.memo('quality.checkpoints', () => {
    const quality = qualityOf(model);
    if (quality.readers.min <= 0 || quality.readers.every === 'off') return [];
    const out: Checkpoint[] = [];
    const reports = readerReports(model);
    for (const book of new Set(model.scenes().map((scene) => scene.book ?? null))) {
      const scenes = model.scenes().filter((scene) => (scene.book ?? null) === book);
      if (scenes.length < 3) continue;
      const actOf = (scene: SceneInfo): string | undefined => { const act = scene.chapter ? model.get(scene.chapter)?.data.act : undefined; return typeof act === 'string' && act.trim() ? act.trim() : undefined; };
      const byAct = quality.readers.every === 'act' && scenes.some((scene) => actOf(scene) !== undefined);
      const marks: Array<{ index: number; label: string }> = [];
      if (byAct) {
        for (let i = 0; i < scenes.length - 1; i += 1) { const here = actOf(scenes[i]!); if (here !== undefined && actOf(scenes[i + 1]!) !== here) marks.push({ index: i, label: `the end of act ${here}` }); }
      } else {
        // A third is worth a panel only when it is a stretch of chapters: a short piece is read when it is done.
        if (new Set(scenes.map((scene) => scene.chapter).filter(Boolean)).size < 9) continue;
        for (const [part, label] of [[1, 'the first third'], [2, 'the second third']] as const) marks.push({ index: Math.ceil((scenes.length * part) / 3) - 1, label: `${label} of the planned book` });
      }
      for (const { index, label } of marks) {
        const scene = scenes[index]!;
        const writers = new Set(scenes.slice(0, index + 1).flatMap((one) => { const text = model.published(one.id); return text ? [text.version.madeBy.id] : []; }));
        const panel = [...new Set(reports.filter((one) => one.through >= scene.index && !writers.has(one.by.id) && !rewrittenSince(model, one, scenes.slice(0, index + 1)).length).map((one) => one.by.id))];
        out.push({ book, scene, label, panel, due: panel.length < quality.readers.min });
      }
    }
    return out;
  });
}

/** Readers who have read a chapter through, and did not write any of it. */
export function panelOf(model: Model, chapter: string): string[] {
  const scenes = model.scenes().filter((scene) => scene.chapter === chapter);
  const last = scenes[scenes.length - 1];
  if (!last) return [];
  const writers = new Set(scenes.flatMap((scene) => { const text = model.published(scene.id); return text ? [text.version.madeBy.id] : []; }));
  return [...new Set(readerReports(model).filter((one) => one.through >= last.index && !writers.has(one.by.id) && !rewrittenSince(model, one, scenes).length).map((one) => one.by.id))];
}

// ---- tropes ----

export interface Stanced { stance: Stance | null; how?: string; why?: string }

/** What is done with a planned trope: played straight, turned over, or left out on purpose. inverted, and an expectation of the genre the author breaks, count as turned over. */
export function stanceOf(model: Model, planned: Record<string, any>): Stanced {
  if ((STANCES as readonly string[]).includes(planned.stance)) return { stance: planned.stance, ...(planned.how ? { how: String(planned.how) } : {}), ...(planned.why ? { why: String(planned.why) } : {}) };
  if (planned.inverted === true) return { stance: 'subvert', ...(planned.how ?? planned.note ? { how: String(planned.how ?? planned.note) } : {}) };
  const { genres } = scoringOf(model);
  const broken = visionOf(model).subverts.find((key) => { const [genre, id] = key.split('.'); return genres.includes(genre!) && GENRES.find((one) => one.id === genre)?.expects.find((one) => one.id === id)?.any.includes(planned.technique); });
  if (broken) return { stance: 'subvert', how: `The author breaks ${broken} on purpose.` };
  return { stance: null };
}

export interface Unstanced { level: 'scene' | 'chapter' | 'book'; of: string; technique: string; scenes: string[]; missing: 'stance' | 'how' | 'why' }

/** Planned tropes that do not say what is done with them, with the drafted scenes they stand over. */
export function unstanced(model: Model): Unstanced[] {
  return model.memo('quality.unstanced', () => {
    const drafted = new Set(model.all('revision').map((one) => String(one.data.scene)));
    const out: Unstanced[] = [];
    const check = (level: Unstanced['level'], record: Version, scenes: SceneInfo[]) => {
      for (const one of asArray(record.data.techniques as any[]).filter(isObject)) {
        if (one.dropped) continue;
        const { stance, how, why } = stanceOf(model, one);
        const missing = !stance ? 'stance' : stance === 'subvert' && !how ? 'how' : (stance === 'ignore' || stance === 'avoid') && !why ? 'why' : null;
        const mine = scenes.filter((scene) => drafted.has(scene.id)).map((scene) => scene.id);
        if (missing && mine.length) out.push({ level, of: record.id, technique: String(one.technique), scenes: mine, missing });
      }
    };
    const all = model.scenes();
    for (const scene of all) check('scene', scene.version, [scene]);
    for (const chapter of model.all('chapter')) check('chapter', chapter, all.filter((scene) => scene.chapter === chapter.id));
    for (const book of model.all('book')) check('book', book, all.filter((scene) => scene.book === book.id));
    return out;
  });
}

// ---- the voice ----

export type Baseline = { kind: 'chosen'; revision: string; scene: string; why: string } | { kind: 'sample'; scenes: string[] };

/** The voice the book is written in, as chosen: a draft picked from an audition, or scenes the author named. */
export function baselineOf(model: Model): Baseline | null {
  const voice = model.project().voice ?? {};
  const chosen = model.revision(voice.chosen);
  if (chosen) return { kind: 'chosen', revision: chosen.id, scene: chosen.scene, why: String(voice.why ?? '') };
  const scenes = asArray(voice.sample as string[]).filter((id) => model.scene(id));
  return scenes.length ? { kind: 'sample', scenes } : null;
}

/** Drafts put forward as the voice of the book. */
export const auditionOf = (model: Model): Array<{ revision: string; scene: string; by: string; note: string }> => model.all('report').filter((one) => one.data.kind === 'audition' && model.revision(one.data.revision)).map((one) => ({ revision: String(one.data.revision), scene: String(one.data.scene), by: model.revision(one.data.revision)!.version.madeBy.name, note: String(one.data.text ?? '') }));

// ---- done ----

/** Whether a chapter is held to the panel and to done: as continuity is, where agents wrote, or everywhere if the project says so. */
export const heldTo = (model: Model, scenes: SceneInfo[]): boolean => enforcedFor(model) === 'everyone' || scenes.some((scene) => model.published(scene.id)?.version.madeBy.kind === 'agent');

export interface ChapterDone { chapter: string; title: string | null; done: boolean; missing: string[] }

/** Whether each chapter is done: every scene out, no note open that has to be dealt with, read by the panel, and the book read whole when it is due. */
export function doneOf(model: Model): ChapterDone[] {
  return model.memo('quality.done', () => {
    const quality = qualityOf(model);
    const notes = notesOf(model).filter((one) => one.grade !== 'author' && openNote(one));
    const lost = lostStretches(model).filter((one) => one.stands && !model.all('waiver').some((waiver) => waiver.data.finding === `NOTE-01:${one.scene}:lost` && waiver.data.withdrawn !== true && waiverStands(model, waiver)));
    const all = model.scenes();
    return [...model.all('chapter')].sort((a, b) => compare(a.data.order ?? 0, b.data.order ?? 0)).flatMap((chapter): ChapterDone[] => {
      const scenes = all.filter((scene) => scene.chapter === chapter.id);
      if (!scenes.length || !heldTo(model, scenes)) return [];
      const missing: string[] = [];
      const unwritten = scenes.filter((scene) => !model.published(scene.id));
      if (unwritten.length) missing.push(`not published: ${unwritten.map((scene) => scene.id).join(', ')}`);
      const mine = new Set(scenes.map((scene) => scene.id));
      const open = notes.filter((one) => mine.has(one.scene));
      if (open.length) missing.push(`${open.length} note${open.length === 1 ? '' : 's'} open (${open.map((one) => `${one.grade} ${one.id}`).join(', ')})`);
      const bored = lost.filter((one) => mine.has(one.scene));
      if (bored.length) missing.push(`most readers lost interest in ${bored.map((one) => one.scene).join(', ')}`);
      if (quality.readers.min > 0) { const panel = panelOf(model, chapter.id); if (panel.length < quality.readers.min) missing.push(`${panel.length} of ${quality.readers.min} readers have reported through its last scene`); }
      const book = scenes[0]!.book;
      if (wantsReading(model, book)) missing.push('the book is due to be read whole (read_book)');
      return [{ chapter: chapter.id, title: chapter.data.title ?? null, done: !missing.length, missing }];
    });
  });
}

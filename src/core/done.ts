import { blockName, blocksAfter, blocksAround, causes, reviewed, reviewsOf } from './blocks.js';
import { enforcedFor } from './continuity.js';
import type { Model, SceneInfo } from './model.js';
import { heldTo, lostStretches, notesOf, openNote, panelOf, qualityOf } from './quality.js';
import type { Finding } from './rules.js';
import { asArray, compare } from './util.js';
import { bookPrint, lastRead, wantsReading } from './wholebook.js';

/**
 * Published, and done. A scene in the book is never locked: anybody may change
 * it, and any change brings its checks back. So "published" says one thing
 * only, that no check is open on it: facts, plan, voice, dialogue, repetition,
 * the way it joins its neighbours, notes, and whatever rippled to it from
 * somewhere else. The story is done when everything that was asked for is
 * written, no check is left anywhere, and somebody has read all of it blind as
 * it stands now. What that reading finds is mended, which brings checks back,
 * and then it is read again.
 */

export interface Check {
  /** The key of a finding, or of a block on the review board. */
  key: string;
  kind: 'finding' | 'review';
  rule?: string;
  what: string;
  /** Came from a distant change to the plan. */
  far?: boolean;
}
export type Standing = 'planned' | 'drafted' | 'checking' | 'published';
export interface Left { scenes: Map<string, Check[]>; /** On the story as a whole, and on no one scene. */ story: Check[] }

/** What is told elsewhere: open blocks one by one, and being done itself. */
const ELSEWHERE = new Set(['FLAG-01', 'DONE-01', 'READ-02']);
const unsettled = (one: Finding): boolean => (one.outcome === 'fail' || one.outcome === 'unknown') && (one.blocks || (one.severity === 'warning' && !one.waiver));

/** Every check that is open, by scene. */
export function checksLeft(model: Model, findings: Finding[]): Left {
  return model.memo('done.left', () => {
    const scenes = new Map<string, Check[]>();
    const story: Check[] = [];
    const held = new Set(model.scenes().filter((scene) => model.published(scene.id) && heldTo(model, [scene])).map((scene) => scene.id));
    for (const id of held) scenes.set(id, []);
    const told = new Set<string>();
    const note = (one: Finding) => { if (told.has(one.key)) return; told.add(one.key); const check: Check = { key: one.key, kind: 'finding', rule: one.rule, what: one.message }; if (one.scene) scenes.get(one.scene)?.push(check); else if (held.size) story.push(check); };
    for (const one of findings) if (!ELSEWHERE.has(one.rule) || (one.rule === 'READ-02' && one.severity !== 'info')) if (unsettled(one)) note(one);
    // A note that has to be dealt with is a check, whether or not it kept the scene out.
    const open = new Set(notesOf(model).filter((one) => one.grade !== 'author' && openNote(one)).map((one) => one.id));
    const lost = new Set(lostStretches(model).filter((one) => one.stands).map((one) => one.scene));
    for (const one of findings) if (one.rule === 'NOTE-01' && one.outcome === 'fail' && !one.waiver && (one.records.some((id) => open.has(id)) || (one.key.endsWith(':lost') && lost.has(one.scene!)))) note(one);
    // Where the author only wants to be told of reviews, nothing waits for them.
    if (reviewsOf(model) === 'block') {
      const all = reviewed(model);
      for (const id of held) for (const key of new Set([...blocksAround(model, id), ...blocksAfter(model, id)])) {
        const one = all.get(key)!;
        if (!one.open || key === 'whole_plan') continue;
        const why = one.last ? one.flags.slice(0, 3).map((flag) => flag.what).join('; ') : '';
        scenes.get(id)!.push({ key, kind: 'review', what: `${blockName(model, one.block)}${one.problems.length ? `: ${one.problems[one.problems.length - 1]!.note}` : why ? `, since this changed: ${why}` : ', not read yet'}`, ...(one.near ? {} : { far: true }) });
      }
      if (held.size) for (const key of ['whole_plan', 'story']) { const one = all.get(key); if (one?.open) story.push({ key, kind: 'review', what: `${blockName(model, one.block)}${causes(one).length ? `, changed by ${causes(one).map((by) => by.name).join(', ')}` : ''}` }); }
    }
    return { scenes, story };
  });
}

/** How a scene stands. Nothing here is for good. */
export function standingOf(model: Model, left: Left, scene: string): Standing {
  if (model.published(scene)) return left.scenes.get(scene)?.length ? 'checking' : 'published';
  return model.all('revision').some((one) => one.data.scene === scene) ? 'drafted' : 'planned';
}

export interface ChapterDone { chapter: string; title: string | null; done: boolean; missing: string[] }

/** Whether each chapter is done: every scene in the book with no check left on it, read by the panel, and the book read whole when it is due. */
export function doneOf(model: Model, left: Left): ChapterDone[] {
  return model.memo('done.chapters', () => {
    const quality = qualityOf(model);
    const notes = notesOf(model).filter((one) => one.grade !== 'author' && openNote(one));
    const all = model.scenes();
    return [...model.all('chapter')].sort((a, b) => compare(a.data.order ?? 0, b.data.order ?? 0)).flatMap((chapter): ChapterDone[] => {
      const scenes = all.filter((scene) => scene.chapter === chapter.id);
      if (!scenes.length || !heldTo(model, scenes)) return [];
      const missing: string[] = [];
      const unwritten = scenes.filter((scene) => !model.published(scene.id));
      if (unwritten.length) missing.push(`not written, or not in the book yet: ${unwritten.map((scene) => scene.id).join(', ')}`);
      const mine = new Set(scenes.map((scene) => scene.id));
      const open = notes.filter((one) => mine.has(one.scene));
      if (open.length) missing.push(`${open.length} note${open.length === 1 ? '' : 's'} open (${open.map((one) => `${one.grade} ${one.id}`).join(', ')})`);
      const mineLeft = scenes.flatMap((scene) => left.scenes.get(scene.id) ?? []);
      const bored = scenes.filter((scene) => (left.scenes.get(scene.id) ?? []).some((one) => one.key === `NOTE-01:${scene.id}:lost`));
      if (bored.length) missing.push(`most readers lost interest in ${bored.map((one) => one.id).join(', ')}`);
      const rest = new Map(mineLeft.filter((one) => one.rule !== 'NOTE-01').map((one) => [one.key, one]));
      if (rest.size) missing.push(`${rest.size} check${rest.size === 1 ? '' : 's'} left on ${scenes.filter((scene) => (left.scenes.get(scene.id) ?? []).some((one) => one.rule !== 'NOTE-01')).map((scene) => scene.id).join(', ')}`);
      if (quality.readers.min > 0) { const panel = panelOf(model, chapter.id); if (panel.length < quality.readers.min) missing.push(`${panel.length} of ${quality.readers.min} readers have reported through its last scene`); }
      if (wantsReading(model, scenes[0]!.book)) missing.push('the book is due to be read whole (read_book)');
      return [{ chapter: chapter.id, title: chapter.data.title ?? null, done: !missing.length, missing }];
    });
  });
}

/** The scenes that were asked for: those of the chapters, books and scenes the project names, or else all that are planned. */
export function requestedScenes(model: Model): SceneInfo[] {
  const wanted = new Set(asArray(model.project().requested as string[]));
  return model.scenes().filter((scene) => !wanted.size || [scene.id, scene.chapter, scene.book].some((id) => id !== null && wanted.has(id)));
}

export interface StoryDone { done: boolean; /** Of the scenes asked for. */ scenes: { asked: number; written: number; published: number }; checks: number; /** The blind reading of everything as it stands now: not yet due, due, or done for this very text. */ final_reading: 'later' | 'due' | 'done'; books_to_read: Array<string | null>; missing: string[] }

/** Whether the whole of what was asked for is done. Null where no agent writes: a person alone says so themselves. */
export function storyDone(model: Model, left: Left): StoryDone | null {
  return model.memo('done.story', () => {
    const asked = requestedScenes(model);
    const agents = enforcedFor(model) === 'everyone' || model.all('revision').some((one) => one.madeBy.kind === 'agent') || model.all('assignment').length > 0;
    if (!agents || !model.scenes().length) return null;
    const written = asked.filter((scene) => model.published(scene.id));
    const clear = written.filter((scene) => standingOf(model, left, scene.id) === 'published');
    const open = new Set([...[...left.scenes.values()].flat(), ...left.story].map((one) => one.key));
    const missing: string[] = [];
    if (!asked.length) missing.push('nothing that was asked for is planned yet');
    if (written.length < asked.length) missing.push(`${asked.length - written.length} of ${asked.length} scenes are not in the book yet`);
    if (open.size) missing.push(`${open.size} check${open.size === 1 ? '' : 's'} left`);
    for (const chapter of doneOf(model, left)) if (asked.some((scene) => scene.chapter === chapter.chapter)) for (const why of chapter.missing) if (/readers have reported/.test(why)) missing.push(`${chapter.title ?? chapter.chapter}: ${why}`);
    const books = [...new Set(model.scenes().filter((scene) => model.published(scene.id)).map((scene) => scene.book))].filter((book) => lastRead(model, book)?.print !== bookPrint(model, book));
    const ready = !missing.length;
    if (books.length) missing.push('everything written so far has not been read blind, from beginning to end, as it stands now (read_book)');
    return { done: !missing.length, scenes: { asked: asked.length, written: written.length, published: clear.length }, checks: open.size, final_reading: !written.length ? 'later' : !books.length ? 'done' : ready ? 'due' : 'later', books_to_read: books, missing };
  });
}

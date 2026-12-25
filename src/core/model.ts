import type { ActorRef } from './journal.js';
import type { Block, RevisionData } from './manuscript.js';
import type { BranchState, State, Version } from './state.js';
import { compare, hashOf, RoomError } from './util.js';

/**
 * A project on one branch, read with the words of the story: scenes in reading
 * order, their frames, where they fall in story time. Nothing here changes
 * anything, and nothing is hidden; what an actor may see is decided in view.ts.
 */

export type FrameMode = 'present' | 'memory' | 'flashback' | 'dream' | 'letter' | 'vision' | 'imagined' | 'report';

export interface Frame {
  id: string;
  label?: string;
  mode: FrameMode;
  location?: string;
  time?: TimeSpan;
}

export interface TimeSpan { start?: number | string; end?: number | string; at?: number | string }

export interface SceneInfo {
  id: string;
  data: Record<string, any>;
  version: Version;
  /** 0 for the first scene in reading order. */
  index: number;
  book: string | null;
  chapter: string | null;
  /** Whether it has a place in a chapter or book. */
  placed: boolean;
}

export interface Place {
  scene: string;
  /** Position among the scenes as read. */
  reading: number;
  /** Paragraph within the scene; -1 for its beginning, a large number for its end. */
  block: number;
  frame: string;
  mode: FrameMode;
  /** Position in the story's own time, or null if that is not known. */
  story: number | null;
}

export const MAIN_FRAME = 'main';
export const END = 1_000_000;

/** A number for a time that was given as one, or as a date. */
export function timeValue(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string' && value.trim()) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
    const date = Date.parse(value);
    if (Number.isFinite(date)) return date;
  }
  return null;
}

export function interval(time: TimeSpan | undefined): { start: number | null; end: number | null } {
  const start = timeValue(time?.start ?? time?.at);
  const end = timeValue(time?.end ?? time?.at);
  return { start, end: end ?? null };
}

export class Model {
  constructor(readonly state: State, readonly branch: BranchState) {}

  get(id: string | undefined | null): Version | undefined { return id ? this.branch.get(id) : undefined; }
  all(type: string): Version[] { return this.branch.all(type); }
  memo<T>(key: string, make: () => T): T { return this.branch.memo(key, make); }

  need(id: unknown, type?: string): Version {
    const version = typeof id === 'string' ? this.branch.get(id) : undefined;
    if (!version || (type && version.type !== type)) throw new RoomError('not_found', `There is no ${type ?? 'record'} with the id ${String(id).slice(0, 80)}.`);
    return version;
  }

  project(): Record<string, any> { return this.get('project')?.data ?? {}; }

  name(id: string | undefined | null): string {
    const data = this.get(id)?.data;
    return String(data?.name ?? data?.title ?? id ?? '');
  }

  // ---- reading order ----

  scenes(): SceneInfo[] {
    return this.memo('scenes', () => {
      const order = (version: Version | undefined) => (typeof version?.data.order === 'number' ? version.data.order : 1e9);
      const rows = this.all('scene').map((version) => {
        const chapter = this.get(version.data.chapter);
        const book = this.get(version.data.book ?? chapter?.data.book);
        const placed = Boolean(chapter || book);
        return { version, chapter, book, key: [placed ? 0 : 1, order(book), book?.id ?? '', chapter ? order(chapter) : 1e9, chapter?.id ?? '', order(version), version.madeAt, version.id] as Array<string | number> };
      });
      rows.sort((a, b) => { for (let at = 0; at < a.key.length; at += 1) { const by = compare(a.key[at]!, b.key[at]!); if (by) return by; } return 0; });
      return rows.map(({ version, chapter, book }, index): SceneInfo => ({ id: version.id, data: version.data, version, index, book: book?.id ?? null, chapter: chapter?.id ?? null, placed: Boolean(chapter || book) }));
    });
  }

  scene(id: string | undefined | null): SceneInfo | undefined {
    return id ? this.memo('scenes.by', () => new Map(this.scenes().map((scene) => [scene.id, scene]))).get(id) : undefined;
  }

  needScene(id: unknown): SceneInfo {
    const scene = this.scene(typeof id === 'string' ? id : '');
    if (!scene) throw new RoomError('not_found', `There is no scene with the id ${String(id).slice(0, 80)}.`);
    return scene;
  }

  // ---- text ----

  revision(id: string | undefined | null): (RevisionData & { id: string; version: Version }) | undefined {
    const version = this.get(id);
    return version?.type === 'revision' ? { ...(version.data as RevisionData), id: version.id, version } : undefined;
  }

  /** The text of a scene as readers have it: its published revision. */
  published(scene: string): (RevisionData & { id: string; version: Version }) | undefined {
    return this.revision(this.get(scene)?.data.revision);
  }

  blocks(scene: string, revision?: string): Block[] {
    return (revision ? this.revision(revision) : this.published(scene))?.blocks ?? [];
  }

  /** The revisions from `from` to `to`, oldest first, if `to` was made out of `from`; else just the two. */
  chain(from: string, to: string): Block[][] {
    if (from === to) return [this.revision(from)?.blocks ?? []];
    const path: Block[][] = [];
    for (let at = this.revision(to), hops = 0; at && hops < 500; at = this.revision(at.parent), hops += 1) {
      path.unshift(at.blocks);
      if (at.id === from) return path;
    }
    return [this.revision(from)?.blocks ?? [], this.revision(to)?.blocks ?? []];
  }

  /** Whether revision `older` is one that `newer` was made out of. */
  isAncestor(older: string, newer: string): boolean {
    for (let at = this.revision(newer), hops = 0; at && hops < 500; at = this.revision(at.parent), hops += 1) if (at.id === older) return true;
    return false;
  }

  // ---- frames and time ----

  frames(scene: string): Frame[] {
    const data = this.get(scene)?.data ?? {};
    const given: Frame[] = (Array.isArray(data.frames) ? data.frames : []).filter((frame: Frame) => frame && typeof frame.id === 'string').map((frame: Frame) => ({ ...frame, mode: frame.mode ?? 'present' }));
    if (!given.some((frame) => frame.id === MAIN_FRAME)) given.unshift({ id: MAIN_FRAME, mode: 'present', ...(data.location ? { location: data.location } : {}), ...(data.time ? { time: data.time } : {}) });
    return given.map((frame) => (frame.mode === 'present' ? { ...frame, location: frame.location ?? data.location, time: frame.time ?? data.time } : frame));
  }

  frame(scene: string, id: string | undefined): Frame {
    const frames = this.frames(scene);
    return frames.find((frame) => frame.id === (id ?? MAIN_FRAME)) ?? frames[0]!;
  }

  frameHash(scene: string, id: string | undefined): string {
    const frame = this.frame(scene, id);
    // When and where a scene is set can be corrected without changing what its passages mean. Who tells it, and whether it is now or remembered, cannot.
    return hashOf([frame.id, frame.mode, this.get(scene)?.data.pov ?? null]);
  }

  /**
   * Where each scene's present action falls in the story's own time, as a rank.
   * Scenes with a time are ordered by it among themselves; scenes without one
   * keep their place in reading order. A scene can also say which scenes it
   * comes after.
   */
  storyRanks(): Map<string, number> {
    return this.memo('story.ranks', () => {
      const scenes = this.scenes();
      const timed = scenes.filter((scene) => interval(scene.data.time).start !== null);
      const slots = timed.map((scene) => scene.index);
      const sorted = [...timed].sort((a, b) => compare(interval(a.data.time).start!, interval(b.data.time).start!) || compare(a.index, b.index));
      const ranks = new Map<string, number>(scenes.map((scene) => [scene.id, scene.index]));
      sorted.forEach((scene, at) => ranks.set(scene.id, slots[at]!));
      // "After" pushes a scene past the ones it names; a few rounds settle any chain.
      for (let round = 0; round < 4; round += 1) {
        for (const scene of scenes) {
          for (const other of Array.isArray(scene.data.after) ? scene.data.after : []) {
            const theirs = ranks.get(other);
            if (theirs !== undefined && ranks.get(scene.id)! <= theirs) ranks.set(scene.id, theirs + 0.5 / (round + 2));
          }
        }
      }
      return ranks;
    });
  }

  /** A paragraph of a scene as a place in reading order and in story time. */
  place(scene: string, block: number, frameId?: string): Place {
    const info = this.scene(scene);
    const frame = this.frame(scene, frameId);
    let story: number | null = null;
    if (frame.mode === 'present') story = this.storyRanks().get(scene) ?? null;
    else {
      // What a memory shows happened when the memory says it did, if it says.
      const start = interval(frame.time).start;
      if (start !== null) {
        const timed = this.scenes().filter((other) => interval(other.data.time).start !== null);
        const earlier = timed.filter((other) => interval(other.data.time).start! <= start);
        const ranks = this.storyRanks();
        if (timed.length) story = earlier.length ? Math.max(...earlier.map((other) => ranks.get(other.id)!)) + 0.25 : Math.min(...timed.map((other) => ranks.get(other.id)!)) - 0.75;
      }
    }
    return { scene, reading: info?.index ?? -1, block, frame: frame.id, mode: frame.mode, story };
  }

  /** "s14" means the end of scene s14; "s14#p2" means up to and with paragraph p2. */
  readingPosition(input: unknown): { reading: number; block: number; scene: string } {
    const text = String(input ?? '');
    const [sceneId, blockId] = text.split('#');
    const scene = this.needScene(sceneId);
    if (!blockId) return { reading: scene.index, block: END, scene: scene.id };
    const at = this.blocks(scene.id).findIndex((block) => block.id === blockId);
    if (at < 0) throw new RoomError('not_found', `Scene ${scene.id} has no paragraph ${blockId}.`);
    return { reading: scene.index, block: at, scene: scene.id };
  }
}

export const within = (place: { reading: number; block: number }, limit: { reading: number; block: number }): boolean => place.reading < limit.reading || (place.reading === limit.reading && place.block <= limit.block);

export const actorLabel = (actor: ActorRef): string => `${actor.name}${actor.kind === 'agent' ? ' (agent)' : ''}`;

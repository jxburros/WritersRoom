import { changedReads, type Read } from '../core/deps.js';
import type { Op } from '../core/journal.js';
import type { Model } from '../core/model.js';
import type { Version } from '../core/state.js';
import { asArray, compare, isObject, newId } from '../core/util.js';
import type { Ctx } from './room.js';

/** Changes on their way into the book: which one stands for a scene now, and how a mended text takes the place of the one before. */

const published = (change: Version, scene: string): string | undefined => ((change.data.ops ?? []) as Op[]).flatMap((op) => (op.op === 'patch' && op.id === scene && typeof op.set.revision === 'string' ? [op.set.revision as string] : []))[0];

/** The changes that wait, one for each scene and the newest of each: an older one for the same scene is not worked on any more. */
export function waitingChanges(model: Model): Version[] {
  const open = model.all('change').filter((one) => one.data.status === 'proposed').sort((a, b) => compare(b.madeAt, a.madeAt) || compare(b.id, a.id));
  const taken = new Set<string>();
  return open.filter((one) => { const scenes = asArray(one.data.scenes as string[]); if (scenes.length && scenes.every((scene) => taken.has(scene))) return false; for (const scene of scenes) taken.add(scene); return true; }).reverse();
}

export interface Latest { revision: string; change?: Version; /** In the book already. */ out: boolean }
/** The text of a scene that work goes on from: the draft that is put forward, or else the newest draft, or else what is in the book. */
export function latestText(model: Model, scene: string): Latest | null {
  const change = waitingChanges(model).filter((one) => published(one, scene)).pop();
  if (change) return { revision: published(change, scene)!, change, out: false };
  const out = model.published(scene);
  const drafts = model.all('revision').filter((one) => one.data.scene === scene && one.id !== out?.id && (!out || model.isAncestor(out.id, one.id))).sort((a, b) => compare(a.ts, b.ts) || compare(a.data.number, b.data.number));
  const draft = drafts[drafts.length - 1];
  return draft ? { revision: draft.id, out: false } : out ? { revision: out.id, out: true } : null;
}

/** Whether a draft was made from the text that is in the book now. */
export const fromTheBook = (model: Model, scene: string, revision: string): boolean => { const out = model.published(scene); return !out || model.isAncestor(out.id, revision); };

/** What a waiting change, or the work it came from, was written against and is not so any more. */
export const staleReads = (model: Model, change: Version): unknown[] => [...changedReads(model, change.data.reads as Read[]), ...changedReads(model, model.get(change.data.assignment)?.data.reads as Read[])];

/** Puts a text forward for a scene. What waited for that scene before is replaced, and whatever else it was to change goes on with this one. */
export function forwardOps(ctx: Ctx, scene: string, revision: string, more: { title: string; rationale?: string; assignment?: string; mends?: string }): { ops: Op[]; change: string } {
  const { model } = ctx;
  const old = model.all('change').filter((one) => one.data.status === 'proposed' && published(one, scene));
  const before = latestText(model, scene)?.change;
  // Only another text in the book is a conflict. That somebody began a draft meanwhile is not.
  const publish: Op[] = [{ op: 'patch', id: scene, set: { revision }, base: model.get(scene)!.rev }, { op: 'patch', id: scene, set: { state: 'accepted' } }];
  const rest = ((before?.data.ops ?? []) as Op[]).filter((op) => !(op.op === 'patch' && op.id === scene && Object.keys(op.set).every((key) => key === 'revision' || key === 'state')));
  const scenes = [...new Set([...asArray(before?.data.scenes as string[]), scene])];
  const from = before?.data.assignment ? model.get(before.data.assignment) : undefined;
  const assumptions = [...asArray(before?.data.assumptions as unknown[]), ...asArray(from?.data.assumptions as unknown[])].filter(isObject);
  const change = newId('chg');
  return {
    change,
    ops: [
      { op: 'create', type: 'change', id: change, data: { title: more.title.slice(0, 300), ...(more.rationale ? { rationale: more.rationale.slice(0, 4000) } : {}), base: ctx.snapshot, head: ctx.engine.branch(ctx.branch).head, ops: [...rest, ...publish], scenes, reads: [], preserved: before?.data.preserved ?? [], status: 'proposed', ...(more.assignment ? { assignment: more.assignment } : {}), ...(assumptions.length && !more.assignment ? { assumptions } : {}), ...(before ? { replaces: before.id } : {}), ...(more.mends ? { mends: more.mends } : {}) } },
      // Only what this one carries on is replaced. A change for several scenes that came after another goes on by itself.
      ...old.filter((one) => one.id === before?.id || asArray(one.data.scenes as string[]).length === 1).map((one): Op => ({ op: 'patch', id: one.id, set: { status: 'replaced', replacedBy: change } })),
    ],
  };
}

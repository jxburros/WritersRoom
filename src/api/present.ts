import type { ActorRef } from '../core/journal.js';
import type { LinkView } from '../core/links.js';
import type { Model } from '../core/model.js';
import type { Version } from '../core/state.js';

/** Records and links as they leave the engine. */

export const who = (actor: ActorRef | undefined): { id: string; name: string; kind: string } | undefined => (actor ? { id: actor.id, name: actor.name, kind: actor.kind } : undefined);

export function record(version: Version): Record<string, unknown> {
  return { id: version.id, type: version.type, rev: version.rev, version: version.number, by: version.actor.name, at: version.ts, ...(version.reason ? { reason: version.reason } : {}), data: version.data };
}

export function brief(version: Version): Record<string, unknown> {
  const data = version.data;
  return {
    id: version.id, type: version.type, rev: version.rev, ...(data.kind ? { kind: data.kind } : {}), ...(data.name ?? data.title ? { name: data.name ?? data.title } : {}), ...(data.status ? { status: data.status } : {}),
    ...(data.authority ? { authority: data.authority } : {}), ...(version.type === 'fact' ? { subject: data.subject, predicate: data.predicate, value: data.object ?? data.value } : {}),
  };
}

export function link(model: Model, view: LinkView): Record<string, unknown> {
  return {
    id: view.id, target: view.target, target_name: model.name(view.target), ...(view.item ? { item: view.item } : {}), relation: view.relation, scene: view.scene, frame: view.frame, revision: view.revision,
    ...(view.anchored !== view.revision ? { recorded_in: view.anchored } : {}), ranges: view.ranges.map(({ block, start, end, quote }) => ({ block, start, end, quote })),
    source: view.source, review: view.review, validity: view.validity, counts: view.qualifies, ...(view.moved ? { moved: view.moved } : {}), ...(view.why ? { why: view.why } : {}),
    ...(Object.keys(view.detail).length ? { detail: view.detail } : {}), ...(view.candidates ? { candidates: view.candidates.map((id) => ({ id, name: model.name(id) })) } : {}),
    ...(view.alias ? { alias: view.alias } : {}), ...(view.confidence !== undefined ? { confidence: view.confidence } : {}), ...(view.by ? { by: view.by.name } : {}), ...(view.reviewedBy ? { reviewed_by: view.reviewedBy.name } : {}), ...(view.note ? { note: view.note } : {}), ...(view.rev ? { rev: view.rev } : {}),
  };
}

/** A short piece of a paragraph around a passage, for lists of results. */
export function excerpt(text: string, start: number, end: number, around = 60): string {
  const chars = Array.from(text);
  const from = Math.max(0, start - around);
  const to = Math.min(chars.length, end + around);
  return `${from > 0 ? '…' : ''}${chars.slice(from, start).join('')}[${chars.slice(start, end).join('')}]${chars.slice(end, to).join('')}${to < chars.length ? '…' : ''}`;
}

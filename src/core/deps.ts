import type { Model } from './model.js';
import { presence, holderOf, knowledge, locationOf, momentPlace, type Moment } from './world.js';
import { hashOf, RoomError } from './util.js';

/**
 * Questions about the story whose answers work can depend on. An assignment
 * records the questions it asked and what it was told. Later the same question
 * is asked again: if the answer differs, the work has to be looked at, even when
 * no record it read has changed. A handover added to an earlier scene changes
 * who holds the letter without touching anything that was there before.
 */

export interface Query {
  q: 'holder' | 'location' | 'knows' | 'present' | 'record' | 'text' | 'contract';
  item?: string;
  who?: string;
  what?: string;
  scene?: string;
  id?: string;
  /** A scene, as "s15", "s15:entry" or "s15:exit". */
  at?: string;
}

export function moment(model: Model, at: unknown, fallback?: string): Moment {
  const text = String(at ?? fallback ?? '');
  const [scene, edge] = text.split(':');
  if (!scene || !model.scene(scene)) throw new RoomError('invalid', `"${text}" is not a point in the story. Give a scene, as "s15", "s15:entry" or "s15:exit".`);
  return { scene, edge: edge === 'entry' ? 'entry' : 'exit' };
}

/** The answer to a question, in a form that can be compared. */
export function runQuery(model: Model, query: Query): unknown {
  switch (query.q) {
    case 'holder': {
      const held = holderOf(model, String(query.item), moment(model, query.at));
      return held.certainty === 'known' ? held.holder : { unknown: true, certainty: held.certainty };
    }
    case 'location': {
      const located = locationOf(model, String(query.who), moment(model, query.at));
      return located.certainty === 'known' ? located.place : { unknown: true };
    }
    case 'knows':
      return knowledge(model, String(query.who), String(query.what), momentPlace(model, moment(model, query.at))).state;
    case 'present': {
      const there = presence(model, String(query.scene)).filter((one) => one.person === query.who);
      return there.some((one) => one.physical) ? 'physical' : there.length ? 'remote' : { unknown: true };
    }
    case 'record':
      return model.get(query.id)?.rev ?? null;
    case 'text':
      return model.get(query.scene)?.data.revision ?? null;
    case 'contract':
      return model.get(model.get(query.scene)?.data.contract)?.rev ?? null;
    default:
      throw new RoomError('invalid', `There is no question called "${String((query as Query).q)}". These exist: holder (item, at), location (who, at), knows (who, what, at), present (who, scene), record (id), text (scene), contract (scene).`);
  }
}

export interface Read { query: Query; hash: string }

export const readOf = (model: Model, query: Query): Read => ({ query, hash: hashOf(runQuery(model, query)) });

/** Of the questions an assignment asked, those whose answer is now different. */
export function changedReads(model: Model, reads: Read[] | undefined): Array<{ query: Query; now: unknown }> {
  const changed: Array<{ query: Query; now: unknown }> = [];
  for (const read of reads ?? []) {
    let now: unknown;
    try { now = runQuery(model, read.query); } catch { now = { gone: true }; }
    if (hashOf(now) !== read.hash) changed.push({ query: read.query, now });
  }
  return changed;
}

export interface Assumption extends Query { expected: unknown; note?: string }

/** Whether what a draft takes for granted is the case: yes, no, or not known yet. */
export function checkAssumption(model: Model, assumption: Assumption): { holds: boolean | null; now: unknown } {
  let now: unknown;
  try { now = runQuery(model, assumption); } catch { return { holds: null, now: { gone: true } }; }
  if (typeof now === 'object' && now !== null && (now as any).unknown) return { holds: null, now };
  return { holds: hashOf(now) === hashOf(assumption.expected), now };
}

/** The passages an answer rests on, for showing somebody why what they took for granted is not so. */
export function because(model: Model, query: Query): Array<{ scene: string; link?: string; record?: string; quote?: string }> {
  try {
    const effects = query.q === 'holder' ? holderOf(model, String(query.item), moment(model, query.at)).evidence : query.q === 'location' ? locationOf(model, String(query.who), moment(model, query.at)).evidence : [];
    return effects.slice(0, 3).map((effect) => {
      const link = effect.links[0] ? model.get(effect.links[0]) : undefined;
      return { scene: effect.place.scene, ...(effect.links[0] ? { link: effect.links[0] } : {}), ...(effect.record ? { record: effect.record } : {}), ...(link ? { quote: (link.data.ranges ?? []).map((range: { quote: string }) => range.quote).join(' … ') } : {}) };
    });
  } catch { return []; }
}

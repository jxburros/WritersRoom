import { policyOf } from './access.js';
import type { ActorRef } from './journal.js';
import { sceneLinks } from './links.js';
import type { Model, SceneInfo } from './model.js';
import type { Version } from './state.js';
import { asArray, compare, hashOf, isObject } from './util.js';

/**
 * A second pair of eyes. Texts, logs, connections and changes have always
 * needed somebody else to sign them. This is for the rest: once more than one
 * agent works on a project, what one of them puts in the plan is read by
 * another before a scene that rests on it is published; and what switches a
 * check off (a trope dropped, an exception, a scene that is meant to sound
 * otherwise, a waiver, a setting) does nothing until somebody else agrees.
 */

/** What is looked at this way. Pitches are left out: choosing among them is the second look. */
const LOOKED_AT = ['project', 'book', 'chapter', 'object', 'fact', 'event', 'relationship', 'scene', 'contract', 'exception'] as const;
/** How far the work is, which is not the plan. */
const PROGRESS = new Set(['revision', 'state', 'contract']);

const content = (data: Record<string, any>): Record<string, unknown> => Object.fromEntries(Object.entries(data).filter(([key]) => !PROGRESS.has(key)));
/** Taken out is another state than what was there: whoever agreed to a record has not agreed to its going. */
export const printOf = (record: Version): string => hashOf([record.id, content(record.data), ...(record.deleted ? ['deleted'] : [])]);
const partPrint = (id: string, part: unknown): string => hashOf([id, 'part', part]);

/** From the first version to the one that stands, on this branch. */
function versions(model: Model, record: Version): Version[] {
  const out: Version[] = [];
  for (let at: Version | undefined = record, hops = 0; at && hops < 10_000; hops += 1) { out.unshift(at); at = at.prev && at.prev !== at.rev ? model.state.versionAt(at.id, at.prev) : undefined; }
  return out;
}

/** A setting that loosens the checks on agents counts only as a person left it. */
function byPerson(model: Model, key: string): unknown {
  const record = model.get('project');
  if (!record) return undefined;
  let kept: unknown;
  for (const version of versions(model, record)) if (version.actor.kind === 'human') kept = version.data.policy?.[key];
  return kept;
}

export type SecondLook = 'when_shared' | 'always' | 'off';
export function secondLook(model: Model): boolean {
  return model.memo('eyes.wanted', () => {
    const asked = byPerson(model, 'secondLook');
    if (asked === 'off' || byPerson(model, 'selfReview') === true) return false;
    if (asked === 'always') return true;
    const agents = new Set<string>();
    for (const type of [...LOOKED_AT, 'revision', 'link', 'assertion', 'waiver', 'report', 'continuity', 'approval', 'change']) for (const record of model.all(type)) for (const actor of [record.madeBy, record.actor]) if (actor.kind === 'agent') { agents.add(actor.id); if (agents.size > 1) return true; }
    return false;
  });
}

interface Look { by: ActorRef; prints: Set<string> }
const looksAt = (model: Model, id: string): Look[] => model.memo('eyes.looks', () => {
  const by = new Map<string, Look[]>();
  for (const one of model.all('assertion')) if (one.data.kind === 'second_look' && one.data.withdrawn !== true) by.set(one.data.target, [...(by.get(one.data.target) ?? []), { by: one.madeBy, prints: new Set([one.data.print, ...asArray(one.data.parts as string[])]) }]);
  return by;
}).get(id) ?? [];

/** Who had a hand in what stands now, and nobody else has read it since. Empty: it has been seen. */
function unseenBy(model: Model, record: Version, print: (version: Version) => string | null): ActorRef[] { return trace(model, record, print).hands; }
/** The same, with the last version that somebody besides its maker had seen, or a person had made. */
function trace(model: Model, record: Version, print: (version: Version) => string | null): { hands: ActorRef[]; seen: Version | null } {
  const looks = looksAt(model, record.id);
  const hands = new Map<string, ActorRef>();
  let last: string | null = null;
  let before: Version | null = null;
  let seen: Version | null = null;
  for (const version of versions(model, record)) {
    const now = print(version);
    if (now !== last) {
      if (now === null) hands.clear();
      else if (version.actor.kind === 'human') hands.clear();
      else if (!approvedIn(model, version)) {
        // Whoever only says that it is so, of what another put forward, has looked at it.
        const verdict = before && hands.size > 0 && !hands.has(version.actor.id) && hashOf({ ...content(before.data), status: null, provenance: null }) === hashOf({ ...content(version.data), status: null, provenance: null });
        if (verdict) hands.clear();
        else hands.set(version.actor.id, version.actor);
      }
    }
    if (now !== null && looks.some((look) => look.prints.has(now) && !hands.has(look.by.id))) hands.clear();
    if (!hands.size) seen = version;
    last = now;
    before = version;
  }
  return { hands: [...hands.values()], seen };
}

/** Whether a version was made by a change that somebody else approved, or would be: nobody commits one without. */
function approvedIn(model: Model, version: Version): boolean {
  const changes = model.memo('eyes.changes', () => new Map(model.all('change').filter((one) => one.data.status === 'committed').map((one) => [one.rev, one])));
  const change = changes.get(version.rev);
  if (change) return asArray(change.data.approvedBy as string[]).length > 0;
  return !model.state.versionAt(version.id, version.rev) && policyOf(model.project()).approvals > 0;
}

/** Whether one decision on a record stands: a person made it, or somebody other than its maker has seen it. */
export function agreed(model: Model, id: string, part: (data: Record<string, any>) => unknown): boolean {
  const record = model.get(id);
  if (!record || !secondLook(model)) return true;
  return unseenBy(model, record, (version) => { const value = part(version.data); return value === undefined || value === null ? null : partPrint(id, value); }).length === 0;
}

const dropOf = (technique: string) => (data: Record<string, any>): unknown => { const one = asArray(data.techniques as any[]).find((two) => isObject(two) && two.technique === technique); return one?.dropped ? ['dropped', technique, one.dropped] : undefined; };
const ignoreOf = (technique: string) => (data: Record<string, any>): unknown => { const one = asArray(data.techniques as any[]).find((two) => isObject(two) && two.technique === technique); return one && !one.dropped && (one.stance === 'ignore' || one.stance === 'avoid') ? ['ignore', technique, one.why ?? null] : undefined; };
const apartOf = (data: Record<string, any>): unknown => (data.apart ? ['apart', data.apart] : undefined);
const offOf = (data: Record<string, any>): unknown => (data.continuity === 'off' ? ['continuity', 'off'] : undefined);

export const dropAgreed = (model: Model, id: string, technique: string): boolean => agreed(model, id, dropOf(technique));
/** A planned trope left out on purpose is a check switched off, like one dropped. */
export const ignoreAgreed = (model: Model, id: string, technique: string): boolean => agreed(model, id, ignoreOf(technique));
export const apartAgreed = (model: Model, scene: string): boolean => agreed(model, scene, apartOf);
export const offAgreed = (model: Model): boolean => agreed(model, 'project', offOf);

/** The parts of a record that a look at the whole of it agrees to, so that they stand when the rest changes. */
export const partsOf = (record: Version): string[] => [...asArray(record.data.techniques as any[]).filter((one) => isObject(one) && one.dropped).map((one) => dropOf(one.technique)(record.data)), ...asArray(record.data.techniques as any[]).filter(isObject).map((one) => ignoreOf(one.technique)(record.data)), apartOf(record.data), offOf(record.data)].filter((part) => part !== undefined).map((part) => partPrint(record.id, part));

/** Exceptions that stand. */
export const exceptionsOf = (model: Model): Version[] => model.memo('eyes.exceptions', () => model.all('exception').filter((one) => one.data.withdrawn !== true && (!secondLook(model) || !unseenBy(model, one, printOf).length)));

/** A waiver by whoever wrote the text is their own word for it. By anybody else, it is the second look. */
export function waiverStands(model: Model, waiver: Version): boolean {
  if (waiver.madeBy.kind === 'human' || !secondLook(model)) return true;
  const scene = waiver.data.scene as string | undefined;
  const text = scene ? model.published(scene) : undefined;
  if (text && text.version.madeBy.id !== waiver.madeBy.id) return true;
  return unseenBy(model, waiver, printOf).length === 0;
}

export interface Unseen { record: Version; by: ActorRef[]; /** As it was when somebody else last saw it. */ was?: Version; /** Taken out of the plan: deleted, or no longer valid. */ gone?: 'deleted' | 'superseded' | 'retired' }
const goneAs = (record: Version): Unseen['gone'] => (record.deleted ? 'deleted' : record.data.status === 'superseded' ? 'superseded' : record.data.lifecycle === 'retired' ? 'retired' : undefined);
/** Everything that waits for a second look. */
export function waiting(model: Model): Unseen[] {
  return model.memo('eyes.waiting', () => {
    if (!secondLook(model)) return [];
    const plan = new Set<string>(LOOKED_AT);
    return [
      ...[...model.branch.heads.values()].filter((record) => plan.has(record.type) && record.data.withdrawn !== true),
      ...model.all('waiver').filter((one) => one.data.withdrawn !== true && !waiverStands(model, one)),
    ].flatMap((record): Unseen[] => {
      const { hands, seen } = trace(model, record, printOf);
      const gone = goneAs(record);
      // What nobody else had seen, nobody else misses.
      if (!hands.length || (gone && !seen)) return [];
      return [{ record, by: hands, ...(seen ? { was: seen } : {}), ...(gone ? { gone } : {}) }];
    }).sort((a, b) => compare(a.record.type, b.record.type) || compare(a.record.id, b.record.id));
  });
}

/** The plan that a scene stands on: itself, what it is part of, who and what is in it, what happens in it. */
export function restsOn(model: Model, scene: SceneInfo): Set<string> {
  const { data } = scene;
  const ids = new Set<string>(['project', scene.id, data.contract, scene.chapter, scene.book, data.pov, data.focus, data.location, data.narrator ?? model.get(scene.book)?.data.narrator ?? model.project().narrator].filter((id): id is string => typeof id === 'string'));
  for (const link of sceneLinks(model, scene.id).links) if (link.stored && link.review !== 'rejected') ids.add(link.target);
  for (const event of model.all('event')) if (event.data.scene === scene.id || event.data.during === scene.id) { ids.add(event.id); for (const one of asArray(event.data.participants as any[])) if (one?.id) ids.add(one.id); }
  for (const fact of model.all('fact')) if (fact.data.from === scene.id || (fact.data.subject === scene.id)) ids.add(fact.id);
  for (const one of [...model.all('exception'), ...model.all('waiver')]) if (one.data.scene === scene.id) ids.add(one.id);
  // What was taken out of the plan and nobody has agreed to is missed by whatever it was about.
  for (const { record, gone } of waiting(model)) if (gone && [record.data.scene, record.data.during, record.data.from, record.data.subject, record.id].some((id) => typeof id === 'string' && ids.has(id))) ids.add(record.id);
  for (const one of model.all('relationship')) if (ids.has(one.data.from) && ids.has(one.data.to)) ids.add(one.id);
  return ids;
}

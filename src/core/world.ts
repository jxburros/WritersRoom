import { continuityPrint } from './continuity.js';
import { allLinks, sceneLinks, type LinkView } from './links.js';
import { END, MAIN_FRAME, type Model, type Place } from './model.js';
import { compare, hashOf } from './util.js';

/**
 * What is true in the story at a given point, worked out from accepted
 * evidence: who holds what, who is where, who knows what, what the reader has
 * been shown. A plan alone changes none of it. Something that is planned and
 * not yet on the page is reported as planned, never as the case.
 */

export type Standing = 'accepted' | 'planned' | 'unsupported';

export interface Effect {
  kind: 'holder' | 'location' | 'presence' | 'knows' | 'reader' | 'use';
  /** The item held, the person who is somewhere or knows something, or what the reader is shown. */
  subject: string;
  /** The holder, the place, or what is known or used. */
  value: string | null;
  /** For a handover: who gave it. */
  from?: string | null;
  /** How: learns, suspects, believes, told; a channel for presence; knowledge, guess, lie for a use. */
  mode?: string;
  place: Place;
  links: string[];
  record?: string;
  basis: 'link' | 'event' | 'fact';
  standing: Standing;
  /** For an effect that no longer counts: why. */
  why?: string;
}

const order = (a: Effect, b: Effect): number =>
  compare(a.place.story ?? 1e12, b.place.story ?? 1e12) || compare(a.place.reading, b.place.reading) || compare(a.place.block, b.place.block) || compare(a.links[0] ?? a.record ?? '', b.links[0] ?? b.record ?? '');

/** A link that was accepted as evidence and is not current any more still tells what the story used to rest on. */
const broken = (link: LinkView): boolean => link.stored && link.review === 'accepted' && (link.validity === 'stale' || link.validity === 'deleted' || link.validity === 'ambiguous');

function eventEffects(model: Model, event: string, place: Place, links: string[], standing: Standing, why?: string): Effect[] {
  const data = model.get(event)?.data;
  const found: Effect[] = [];
  for (const effect of Array.isArray(data?.effects) ? data!.effects : []) {
    const base = { place, links, record: event, basis: (links.length ? 'link' : 'event') as Effect['basis'], standing, ...(why ? { why } : {}) };
    if (effect.kind === 'transfer' && effect.item) found.push({ kind: 'holder', subject: effect.item, value: effect.to ?? null, from: effect.from ?? null, ...base });
    else if (effect.kind === 'move' && effect.who) found.push({ kind: 'location', subject: effect.who, value: effect.to ?? null, ...base });
    else if (effect.kind === 'learn' && effect.who && effect.what) found.push({ kind: effect.who === 'reader' ? 'reader' : 'knows', subject: effect.who === 'reader' ? effect.what : effect.who, value: effect.what, mode: effect.certainty ?? 'learns', ...base });
  }
  return found;
}

/** Everything that changes the state of the story, in the story's own order. */
export function effects(model: Model): Effect[] {
  return model.memo('effects', () => {
    const found: Effect[] = [];
    const depicted = new Set<string>();
    const blockIndex = new Map<string, Map<string, number>>();
    const indexOf = (scene: string, block: string | undefined): number => {
      let index = blockIndex.get(scene);
      if (!index) { index = new Map(model.blocks(scene).map((one, at) => [one.id, at])); blockIndex.set(scene, index); }
      return index.get(block ?? '') ?? END;
    };
    for (const link of allLinks(model)) {
      const lost = broken(link);
      if (!link.qualifies && !lost) continue;
      const standing: Standing = lost ? 'unsupported' : 'accepted';
      const why = lost ? link.why : undefined;
      // A passage that is gone is placed where its scene is.
      // Within a paragraph, in the order of the words.
      const place = model.place(link.scene, lost && link.validity !== 'stale' ? END : indexOf(link.scene, link.ranges[0]?.block) + Math.min(0.999, (link.ranges[0]?.start ?? 0) / 100_000), link.frame);
      const base = { place, links: [link.id], basis: 'link' as const, standing, ...(why ? { why } : {}) };
      const target = model.get(link.target);
      const detail = link.detail;
      switch (link.relation) {
        case 'depicts':
        case 'transfers':
          if (target?.type === 'event') {
            depicted.add(target.id);
            found.push(...eventEffects(model, target.id, place, [link.id], standing, why));
          } else if (link.relation === 'transfers' && target) {
            found.push({ kind: 'holder', subject: target.id, value: detail.to ?? null, from: detail.from ?? null, ...base });
          }
          break;
        case 'holds':
          if (detail.who) found.push({ kind: 'holder', subject: link.target, value: detail.who, mode: 'holds', ...base });
          break;
        case 'located_at':
          found.push({ kind: 'location', subject: link.target, value: detail.place ?? model.frame(link.scene, link.frame).location ?? null, ...base });
          break;
        case 'present': case 'enters': case 'exits': case 'acts': case 'speaks': case 'addressed':
          found.push({ kind: 'presence', subject: link.target, value: link.relation === 'exits' ? null : model.frame(link.scene, link.frame).location ?? null, mode: detail.channel ?? 'physical', ...base });
          break;
        case 'learns': case 'suspects': case 'believes':
          if (detail.who === 'reader') found.push({ kind: 'reader', subject: link.target, value: link.target, mode: link.relation, ...base });
          else if (detail.who) found.push({ kind: 'knows', subject: detail.who, value: link.target, mode: link.relation, ...base });
          break;
        case 'reports': case 'denies':
          // What somebody is told may become what they believe. It does not become true.
          if (detail.audience) found.push({ kind: 'knows', subject: detail.audience, value: link.target, mode: 'told', from: detail.who ?? null, ...base });
          break;
        case 'reveals_to_reader':
          found.push({ kind: 'reader', subject: link.target, value: link.target, mode: 'revealed', ...base });
          break;
        case 'uses':
          if (detail.who) found.push({ kind: 'use', subject: detail.who, value: link.target, mode: detail.mode ?? 'knowledge', ...base });
          break;
        default:
      }
    }
    // Events that are settled and happen off the page count where the plan puts them.
    for (const event of model.all('event')) {
      if (depicted.has(event.id)) continue;
      const data = event.data;
      const offPage = data.coverage === 'background' || data.onPage === false;
      const scene = typeof data.scene === 'string' && model.scene(data.scene) ? data.scene : null;
      const place: Place = scene ? model.place(scene, END) : { scene: '', reading: -1, block: END, frame: MAIN_FRAME, mode: 'present', story: null };
      if (data.status === 'accepted' && offPage) found.push(...eventEffects(model, event.id, place, [], 'accepted'));
      else if (data.status === 'accepted') found.push(...eventEffects(model, event.id, place, [], 'unsupported', 'It is accepted in the plan, but no passage shows it.'));
      else if (data.status === 'planned' || data.status === 'proposed' || data.status === undefined) found.push(...eventEffects(model, event.id, place, [], 'planned'));
    }
    // Facts that say how things stand from some point on.
    for (const fact of model.all('fact')) {
      const data = fact.data;
      if ((data.perspective ?? 'world') !== 'world' && data.predicate !== 'knows') continue;
      const kind = data.predicate === 'holder' ? 'holder' : data.predicate === 'location' ? 'location' : data.predicate === 'knows' ? 'knows' : null;
      if (!kind || typeof data.subject !== 'string') continue;
      const scene = typeof data.from === 'string' && model.scene(data.from) ? data.from : null;
      // With no scene to begin in, it holds from before the first page.
      const place: Place = scene ? model.place(scene, -1) : { scene: '', reading: -1, block: -1, frame: MAIN_FRAME, mode: 'present', story: -1 };
      found.push({ kind, subject: data.subject, value: data.object ?? data.value ?? null, ...(kind === 'knows' ? { mode: data.certainty ?? 'learns' } : {}), place, links: [], record: fact.id, basis: 'fact', standing: data.status === 'accepted' ? 'accepted' : 'planned' });
      // It may say until when. After that, nothing is known from it.
      if (kind !== 'knows' && typeof data.until === 'string' && model.scene(data.until)) found.push({ kind, subject: data.subject, value: null, mode: 'ends', place: model.place(data.until, END), links: [], record: fact.id, basis: 'fact', standing: data.status === 'accepted' ? 'accepted' : 'planned' });
    }
    return found.sort(order);
  });
}

export interface Moment { scene: string; edge: 'entry' | 'exit' | number }

export function momentPlace(model: Model, moment: Moment): Place {
  return model.place(moment.scene, moment.edge === 'entry' ? -1 : moment.edge === 'exit' ? END : moment.edge);
}

const upTo = (effect: Effect, at: Place): boolean => {
  if (effect.place.story === null || at.story === null) return false;
  return effect.place.story < at.story || (effect.place.story === at.story && (effect.place.reading < at.reading || (effect.place.reading === at.reading && effect.place.block <= at.block)));
};

export interface Held {
  holder: string | null;
  /** known: accepted evidence says so. unknown: nothing says, or what said so no longer holds. conflict: accepted evidence disagrees with itself. */
  certainty: 'known' | 'unknown' | 'conflict';
  /** What the answer rests on, latest first. */
  evidence: Effect[];
  /** What went wrong on the way, in words. */
  issues: string[];
  planned?: string | null;
}

/** Who holds an item at a point in the story. */
export function holderOf(model: Model, item: string, moment: Moment): Held {
  const at = momentPlace(model, moment);
  const all = effects(model).filter((effect) => effect.kind === 'holder' && effect.subject === item);
  let holder: string | null = null;
  let certainty: Held['certainty'] = 'unknown';
  const evidence: Effect[] = [];
  const issues: string[] = [];
  let planned: string | null | undefined;
  const unplaced = all.filter((effect) => effect.place.story === null && effect.standing === 'accepted');
  for (const effect of all) {
    if (!upTo(effect, at)) continue;
    if (effect.standing === 'planned') { planned = effect.value; continue; }
    if (effect.standing === 'unsupported') {
      certainty = 'unknown';
      issues.push(`${describe(model, effect)} is no longer supported${effect.why ? `: ${effect.why}` : '.'}`);
      evidence.unshift(effect);
      continue;
    }
    if (effect.mode === 'ends') {
      // Only what the fact itself established ends with it.
      if (evidence[0]?.record === effect.record) { holder = null; certainty = 'unknown'; issues.push(`${model.name(item)} was with ${model.name(evidence[0]!.value)} until ${effect.place.scene}. Nothing accepted says who has it after.`); }
      continue;
    }
    if (effect.mode === 'holds') {
      if (certainty === 'known' && holder !== effect.value) { certainty = 'conflict'; issues.push(`${model.name(effect.value)} is shown holding ${model.name(item)} in ${effect.place.scene}, but ${model.name(holder)} had it and no handover is recorded.`); } else certainty = 'known';
      holder = effect.value;
    } else {
      if (effect.from && certainty === 'known' && holder !== effect.from) { certainty = 'conflict'; issues.push(`${model.name(effect.from)} hands over ${model.name(item)} in ${effect.place.scene}, but ${model.name(holder)} had it.`); } else certainty = 'known';
      holder = effect.value;
    }
    evidence.unshift(effect);
  }
  if (certainty === 'unknown' && !evidence.length && unplaced.length) issues.push(`A change of hands is accepted in the plan with no scene or time, so when it happens is not known.`);
  return { holder: certainty === 'unknown' && issues.length ? holder : holder, certainty, evidence, issues, ...(planned !== undefined ? { planned } : {}) };
}

function describe(model: Model, effect: Effect): string {
  if (effect.kind === 'holder') return `The handover of ${model.name(effect.subject)}${effect.value ? ` to ${model.name(effect.value)}` : ''}${effect.place.scene ? ` in ${effect.place.scene}` : ''}`;
  return `What ${effect.place.scene || 'the plan'} says about ${model.name(effect.subject)}`;
}

// ---- who is in a scene ----

export interface Presence {
  person: string;
  frame: string;
  /** In the room, in the part of the scene that happens now. */
  physical: boolean;
  channels: string[];
  links: string[];
}

/** Who takes part in a revision of a scene, by frame, as far as accepted evidence shows. */
export function presence(model: Model, scene: string, revision?: string): Presence[] {
  const found = new Map<string, Presence>();
  for (const link of sceneLinks(model, scene, revision).links) {
    if (!link.qualifies || !['present', 'enters', 'exits', 'acts', 'speaks', 'addressed'].includes(link.relation)) continue;
    const key = `${link.frame}\n${link.target}`;
    const channel = String(link.detail.channel ?? 'physical');
    const mode = model.frame(scene, link.frame).mode;
    const entry = found.get(key) ?? { person: link.target, frame: link.frame, physical: false, channels: [], links: [] };
    // On the phone is taking part, not being there. Being remembered is neither.
    if (channel === 'physical' && mode === 'present') entry.physical = true;
    if (!entry.channels.includes(channel)) entry.channels.push(channel);
    entry.links.push(link.id);
    found.set(key, entry);
  }
  return [...found.values()];
}

/** What a signed "this is everyone" was signed for: the exact text of the frame. */
export function frameFingerprint(model: Model, scene: string, frame: string, revision?: string): string {
  return hashOf(model.blocks(scene, revision).filter((block) => (block.frame ?? MAIN_FRAME) === frame).map((block) => [block.id, block.text]));
}

export interface Assertion { id: string; kind: string; present: string[]; remote: string[]; by: string; frame: string }

/** A reviewer's signed statement about a frame that still holds: its text has not changed since. */
export type AssertionKind = 'complete_cast' | 'reader_review' | 'complete_review' | 'continuity_review' | 'voice_review';

export function assertion(model: Model, scene: string, kind: AssertionKind, frame: string, revision?: string): Assertion | null {
  const print = kind === 'continuity_review' ? continuityPrint(model, scene, revision) : kind === 'complete_cast' ? frameFingerprint(model, scene, frame, revision) : hashOf(model.blocks(scene, revision).map((block) => [block.id, block.text]));
  const signed = model.all('assertion').filter((one) => one.data.scene === scene && one.data.kind === kind && (kind !== 'complete_cast' || (one.data.frame ?? MAIN_FRAME) === frame) && one.data.fingerprint === print && one.data.withdrawn !== true);
  const last = signed.sort((a, b) => compare(a.ts, b.ts)).pop();
  return last ? { id: last.id, kind, present: last.data.present ?? [], remote: last.data.remote ?? [], by: last.actor.name, frame } : null;
}

// ---- who knows what ----

const STRENGTH: Record<string, number> = { told: 1, believes: 2, suspects: 2, learns: 3 };

export interface Known { state: 'learns' | 'suspects' | 'believes' | 'told' | 'none'; evidence: Effect[]; later: Effect[] }

/** What a character has come to know, suspect or been told about something, up to a point. */
export function knowledge(model: Model, person: string, proposition: string, at: Place): Known {
  const all = effects(model).filter((effect) => effect.kind === 'knows' && effect.subject === person && effect.value === proposition && effect.standing === 'accepted');
  const before = all.filter((effect) => upTo(effect, at));
  const best = before.reduce<Effect | null>((top, effect) => (!top || (STRENGTH[effect.mode ?? 'learns'] ?? 0) >= (STRENGTH[top.mode ?? 'learns'] ?? 0) ? effect : top), null);
  return { state: (best?.mode as Known['state']) ?? 'none', evidence: before, later: all.filter((effect) => !upTo(effect, at)) };
}

// ---- what the reader has been shown ----

export interface Exposure { subject: string; kind: 'revealed' | 'suspected' | 'clue' | 'named'; scene: string; reading: number; block: number; links: string[] }

/** What a reader has met, in the order of reading, up to a position. */
export function exposures(model: Model, limit?: { reading: number; block: number }): Exposure[] {
  const all = model.memo('exposures', () => {
    const found: Exposure[] = [];
    const first = new Map<string, Exposure>();
    const blockIndex = (scene: string, block: string | undefined) => model.blocks(scene).findIndex((one) => one.id === block);
    for (const scene of model.scenes()) {
      for (const link of sceneLinks(model, scene.id).links) {
        if (!link.qualifies) continue;
        const kind = link.relation === 'reveals_to_reader' || (link.relation === 'learns' && link.detail.who === 'reader') ? 'revealed'
          : link.relation === 'suspects' && link.detail.who === 'reader' ? 'suspected' : link.relation === 'sets_up' ? 'clue' : link.relation === 'named' ? 'named' : null;
        if (!kind) continue;
        const exposure: Exposure = { subject: link.target, kind, scene: scene.id, reading: scene.index, block: Math.max(0, blockIndex(scene.id, link.ranges[0]?.block)), links: [link.id] };
        if (kind === 'named') {
          // Only the first time something is named is news to the reader.
          const seen = first.get(link.target);
          if (seen && (seen.reading < exposure.reading || (seen.reading === exposure.reading && seen.block <= exposure.block))) continue;
          if (seen) found.splice(found.indexOf(seen), 1);
          first.set(link.target, exposure);
        }
        found.push(exposure);
      }
    }
    return found.sort((a, b) => compare(a.reading, b.reading) || compare(a.block, b.block) || compare(a.subject, b.subject) || compare(a.kind, b.kind));
  });
  return limit ? all.filter((exposure) => exposure.reading < limit.reading || (exposure.reading === limit.reading && exposure.block <= limit.block)) : all;
}

// ---- facts ----

export interface FactView { id: string; subject: string; predicate: string; value: unknown; perspective: string; status: string; authority?: string; from?: string; until?: string; provenance?: unknown; event?: string; applies: boolean; note?: string }

/**
 * The facts about something as one perspective has them at a point in the
 * story. Only accepted facts are the case; the others are listed with what they
 * are. The world, each character and the reader are kept apart: a lie that is
 * believed is a fact in the believer's perspective and no fact in the world's.
 */
export function factsAbout(model: Model, subject: string | undefined, perspective: string, moment?: Moment): FactView[] {
  const at = moment ? momentPlace(model, moment) : null;
  const ranks = model.storyRanks();
  const found: FactView[] = [];
  for (const fact of model.all('fact')) {
    const data = fact.data;
    if (subject && data.subject !== subject && data.object !== subject) continue;
    if ((data.perspective ?? 'world') !== perspective) continue;
    let applies = true;
    let note: string | undefined;
    if (at && typeof data.from === 'string' && model.scene(data.from) && at.story !== null && (ranks.get(data.from) ?? 0) > at.story) { applies = false; note = `Not yet: it holds from ${data.from}.`; }
    if (at && typeof data.until === 'string' && model.scene(data.until) && at.story !== null && (ranks.get(data.until) ?? 0) < at.story) { applies = false; note = `No longer: it held until ${data.until}.`; }
    if (data.status !== 'accepted') { applies = false; note = `It is ${data.status ?? 'proposed'}, not accepted.`; }
    found.push({
      id: fact.id, subject: data.subject, predicate: data.predicate, value: data.object ?? data.value ?? null, perspective: data.perspective ?? 'world', status: data.status ?? 'proposed',
      ...(data.authority ? { authority: data.authority } : {}), ...(data.from ? { from: data.from } : {}), ...(data.until ? { until: data.until } : {}), ...(data.provenance ? { provenance: data.provenance } : {}), ...(data.event ? { event: data.event } : {}), applies, ...(note ? { note } : {}),
    });
  }
  return found.sort((a, b) => compare(a.id, b.id));
}

/** Where somebody is at a point in the story, from accepted evidence. */
export function locationOf(model: Model, person: string, moment: Moment): { place: string | null; certainty: 'known' | 'unknown'; evidence: Effect[] } {
  const at = momentPlace(model, moment);
  const all = effects(model).filter((effect) => (effect.kind === 'location' || (effect.kind === 'presence' && effect.mode === 'physical' && effect.place.mode === 'present')) && effect.subject === person && effect.standing === 'accepted' && upTo(effect, at));
  // A fact that has run out ends only what it established itself.
  const standing = all.filter((effect, index) => effect.mode !== 'ends' || all[index - 1]?.record === effect.record || index === all.length - 1 && all.slice(0, index).reverse().find((one) => one.mode !== 'ends')?.record === effect.record);
  const last = standing[standing.length - 1];
  return { place: last?.value ?? null, certainty: last && last.value ? 'known' : 'unknown', evidence: standing.slice(-3).reverse() };
}

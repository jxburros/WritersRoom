import type { ActorRef } from './journal.js';
import { contextHash, followRange, type Block, type Range } from './manuscript.js';
import { MAIN_FRAME, type Model } from './model.js';
import type { Version } from './state.js';
import { findWhole, normalize, normalizeWords, NORMALIZATION, type Normalized } from './text.js';
import { hashOf } from './util.js';

/**
 * Connections between the plan and the page. Two kinds come together here:
 * links that somebody recorded, and name hits that the scanner finds by itself
 * in the text. Both are worked out against one revision of a scene, so the same
 * link can be current in one revision and stale in the next.
 */

export const RELATIONS: Record<string, 'surface' | 'participation' | 'physical' | 'representation' | 'knowledge' | 'narrative' | 'evidence' | 'craft'> = {
  named: 'surface', referred_to: 'surface',
  present: 'participation', enters: 'participation', exits: 'participation', acts: 'participation', speaks: 'participation', addressed: 'participation',
  located_at: 'physical', holds: 'physical', transfers: 'physical', uses: 'physical',
  depicts: 'representation', reports: 'representation', denies: 'representation', imagines: 'representation',
  learns: 'knowledge', suspects: 'knowledge', believes: 'knowledge', conceals: 'knowledge', reveals_to_reader: 'knowledge',
  sets_up: 'narrative', advances: 'narrative', complicates: 'narrative', pays_off: 'narrative', echoes: 'narrative',
  supports: 'evidence', contradicts: 'evidence',
  uses_technique: 'craft', lands_beat: 'craft',
};

export const SCAN_SOURCE = 'alias-scan-v1';
/** How the surroundings of a passage are fingerprinted. Changes when that does. */
export const CONTEXT_VERSION = 'c1';
export type Review = 'automatic' | 'proposed' | 'accepted' | 'rejected' | 'ambiguous';
export type Validity = 'current' | 'stale' | 'ambiguous' | 'deleted' | 'dangling' | 'pending';

export interface LinkView {
  id: string;
  /** False for a name hit found by the scanner, which is not kept anywhere. */
  stored: boolean;
  rev: string | null;
  target: string;
  /** For evidence of one requirement of a contract. */
  item?: string;
  relation: string;
  scene: string;
  frame: string;
  /** The revision its ranges were recorded in, and the one they are given for here. */
  anchored: string;
  revision: string;
  ranges: Range[];
  source: string;
  review: Review;
  validity: Validity;
  /** How the ranges got from the revision they were recorded in to this one. */
  moved?: 'moved' | 'relocated';
  /** Why it is not current. */
  why?: string;
  confidence?: number;
  detail: Record<string, any>;
  /** Whether it can be counted as evidence now. */
  qualifies: boolean;
  /** For a name hit that could be more than one thing: all of them. */
  candidates?: string[];
  alias?: string;
  by?: ActorRef;
  at?: number;
  reviewedBy?: ActorRef;
  note?: string;
}

// ---- the scanner ----

interface AliasEntry { object: string; text: string; exact: boolean; common: boolean }
interface AliasTable { hash: string; folded: Map<string, AliasEntry[]>; exact: Map<string, AliasEntry[]> }

/** The names things go by in the manuscript: each object's name and its approved aliases. */
export function aliasTable(model: Model): AliasTable {
  return model.memo('aliases', () => {
    const folded = new Map<string, AliasEntry[]>();
    const exact = new Map<string, AliasEntry[]>();
    const all: unknown[] = [];
    for (const version of model.all('object')) {
      if (version.data.lifecycle === 'draft') continue;
      const given: Array<{ text: string; exact?: boolean; common?: boolean; retired?: boolean }> = [
        ...(version.data.name && version.data.scanName !== false ? [{ text: String(version.data.name), exact: version.data.exactName === true, common: version.data.commonName === true }] : []),
        ...(Array.isArray(version.data.aliases) ? version.data.aliases.map((alias: any) => (typeof alias === 'string' ? { text: alias } : alias)) : []),
      ];
      const seen = new Set<string>();
      for (const alias of given) {
        if (!alias || typeof alias.text !== 'string' || alias.retired) continue;
        const text = normalizeWords(alias.text, alias.exact === true);
        if (!text || seen.has(`${alias.exact ? 'x' : 'f'}${text}`)) continue;
        seen.add(`${alias.exact ? 'x' : 'f'}${text}`);
        const into = alias.exact ? exact : folded;
        const entry = { object: version.id, text, exact: alias.exact === true, common: alias.common === true };
        const list = into.get(text);
        if (list) list.push(entry);
        else into.set(text, [entry]);
        all.push([version.id, text, entry.exact, entry.common]);
      }
    }
    return { hash: hashOf([NORMALIZATION, all]), folded, exact };
  });
}

export interface Hit { start: number; end: number; quote: string; alias: string; candidates: string[]; common: boolean }

const scanned = new Map<string, Hit[]>();

/** Every name in one paragraph. Where one name is part of a longer one ("Sam" in "Sam Hill"), only the longer counts. */
export function scanText(text: string, table: AliasTable): Hit[] {
  const key = `${table.hash}\n${text}`;
  const kept = scanned.get(key);
  if (kept) return kept;
  const hits: Hit[] = [];
  const chars = Array.from(text);
  const look = (hay: Normalized, aliases: Map<string, AliasEntry[]>) => {
    for (const [alias, entries] of aliases) {
      if (!hay.text.includes(alias)) continue;
      for (const span of findWhole(hay, alias)) {
        const same = hits.find((hit) => hit.start === span.start && hit.end === span.end);
        if (same) {
          for (const entry of entries) if (!same.candidates.includes(entry.object)) same.candidates.push(entry.object);
          same.common ||= entries.some((entry) => entry.common);
        } else hits.push({ start: span.start, end: span.end, quote: chars.slice(span.start, span.end).join(''), alias, candidates: [...new Set(entries.map((entry) => entry.object))], common: entries.some((entry) => entry.common) });
      }
    }
  };
  if (table.folded.size) look(normalize(text), table.folded);
  if (table.exact.size) look(normalize(text, true), table.exact);
  const outer = hits.filter((hit) => !hits.some((other) => other !== hit && other.start <= hit.start && other.end >= hit.end && other.end - other.start > hit.end - hit.start));
  outer.sort((a, b) => a.start - b.start || a.end - b.end);
  for (const hit of outer) hit.candidates.sort();
  if (scanned.size > 20_000) scanned.clear();
  scanned.set(key, outer);
  return outer;
}

// ---- recorded links ----

const mapped = new Map<string, ReturnType<typeof followRange>[]>();

/** What a passage's meaning rests on, as one value: the sentences around it and the part of the scene it is in. */
export function semanticContext(model: Model, scene: string, blocks: Block[], ranges: Range[]): string {
  const frames = [...new Set(ranges.map((range) => blocks.find((block) => block.id === range.block)?.frame ?? MAIN_FRAME))];
  return `${CONTEXT_VERSION}:${hashOf([contextHash(blocks, ranges), frames.map((frame) => model.frameHash(scene, frame))])}`;
}

/**
 * What a record says, as far as evidence for it depends on that: who an event
 * moves a thing to, what a fact claims. Whether it is accepted, and what it is
 * called, are not part of it.
 */
export function meaningOf(version: Version | undefined): string | null {
  if (!version) return null;
  const data = version.data;
  if (version.type === 'event') return hashOf([data.participants ?? null, data.effects ?? null, data.location ?? null]);
  if (version.type === 'fact') return hashOf([data.subject ?? null, data.predicate ?? null, data.object ?? null, data.value ?? null, data.perspective ?? null]);
  if (version.type === 'relationship') return hashOf([data.from ?? null, data.to ?? null, data.dimension ?? null, data.state ?? null]);
  return null;
}

/** What a link has to carry so that a later change to its surroundings can be noticed. */
export function linkContext(model: Model, scene: string, revision: string, ranges: Range[]): string {
  return semanticContext(model, scene, model.blocks(scene, revision), ranges);
}

/** A recorded link as it stands in one revision of its scene. */
export function evaluate(model: Model, version: Version, revision: string): LinkView {
  const data = version.data;
  const [target, item] = String(data.target ?? '').split('#') as [string, string | undefined];
  const base: LinkView = {
    id: version.id, stored: true, rev: version.rev, target, ...(item ? { item } : {}), relation: data.relation, scene: data.scene, frame: data.frame ?? MAIN_FRAME, anchored: data.revision, revision,
    ranges: data.ranges ?? [], source: data.source ?? 'writer', review: data.review ?? 'proposed', validity: 'current', detail: data.detail ?? {}, qualifies: false,
    ...(typeof data.confidence === 'number' ? { confidence: data.confidence } : {}), by: version.madeBy, at: version.madeAt, ...(data.reviewedBy ? { reviewedBy: data.reviewedBy } : {}), ...(data.note ? { note: data.note } : {}),
  };
  const finish = (view: LinkView): LinkView => {
    const lexical = view.relation === 'named' && view.source === SCAN_SOURCE;
    view.qualifies = view.validity === 'current' && (view.review === 'accepted' || (view.review === 'automatic' && lexical));
    return view;
  };
  if (!model.get(target)) return finish({ ...base, validity: 'dangling', why: `Its target ${target} is not there any more.` });
  const anchor = model.revision(data.revision);
  const now = model.revision(revision);
  if (!anchor || !now) return finish({ ...base, validity: 'dangling', why: 'The revision it was recorded in is not there.' });
  let ranges: Range[] = base.ranges;
  let moved: LinkView['moved'];
  if (data.revision !== revision) {
    // A link made on a draft says nothing about the text that was there before the draft.
    if (model.isAncestor(revision, data.revision)) return finish({ ...base, validity: 'pending', why: 'It was recorded on a later revision than this one.' });
    const key = `${version.id}\n${version.rev}\n${revision}`;
    let steps = mapped.get(key);
    if (!steps) {
      const chain = model.chain(data.revision, revision);
      steps = base.ranges.map((range) => followRange(chain, range));
      if (mapped.size > 100_000) mapped.clear();
      mapped.set(key, steps);
    }
    if (steps.some((step) => step.how === 'deleted')) return finish({ ...base, validity: 'deleted', why: 'The passage is not in this revision.' });
    if (steps.some((step) => step.how === 'ambiguous')) return finish({ ...base, validity: 'ambiguous', why: 'The passage was changed, and its words now stand in more than one place.' });
    ranges = steps.map((step) => (step as { range: Range }).range);
    if (steps.some((step) => step.how === 'edited')) return finish({ ...base, ranges, validity: 'stale', why: 'The passage itself was changed.' });
    if (steps.some((step) => step.how === 'relocated')) moved = 'relocated';
    else if (steps.some((step) => step.how === 'moved')) moved = 'moved';
  }
  const view: LinkView = { ...base, ranges, ...(moved ? { moved } : {}) };
  const frame = now.blocks.find((block) => block.id === ranges[0]?.block)?.frame ?? MAIN_FRAME;
  view.frame = frame;
  // What a passage means rests on what stands around it. A name is a name wherever it stands.
  if (view.relation !== 'named') {
    // A fingerprint made by another version of the engine cannot be compared. It is trusted for the text it was made on, and for no other.
    const comparable = typeof data.context === 'string' && data.context.startsWith(`${CONTEXT_VERSION}:`);
    if (typeof data.context === 'string' && (comparable ? data.context !== semanticContext(model, data.scene, now.blocks, ranges) : data.revision !== revision)) {
      return finish({ ...view, validity: 'stale', why: 'The sentence around it, or the part of the scene it is in, has changed since it was recorded.' });
    }
    // Accepted as showing one thing, it does not show another because the record was rewritten.
    if (typeof data.targetMeaning === 'string' && data.targetMeaning !== meaningOf(model.get(target))) return finish({ ...view, validity: 'stale', why: `${model.name(target) || target}, which it points at, says something else now than when this was recorded.` });
    for (const basis of Array.isArray(data.basis) ? data.basis : []) {
      if (model.get(basis.id)?.rev !== basis.rev) return finish({ ...view, validity: 'stale', why: `${model.name(basis.id) || basis.id}, which it rests on, has changed.` });
    }
  }
  return finish(view);
}

export interface SceneLinks { revision: string; links: LinkView[]; hits: Array<Hit & { block: string }> }

/** Everything connected to a scene in one of its revisions: recorded links and name hits. */
export function sceneLinks(model: Model, scene: string, revision?: string): SceneLinks {
  const at = revision ?? model.get(scene)?.data.revision;
  if (!at) return { revision: '', links: [], hits: [] };
  return model.memo(`links.scene.${scene}.${at}`, () => {
    const table = aliasTable(model);
    const blocksNow = new Map(model.blocks(scene, at).map((block) => [block.id, block]));
    const stored = (storedByScene(model).get(scene) ?? []).map((version) => {
      const link = evaluate(model, version, at);
      // Somebody's word on whose name it is holds for a name. If the text there is no longer that name ("Will" grown into "Willow"), it holds for nothing.
      if (link.relation === 'named' && link.source === SCAN_SOURCE && link.validity === 'current') {
        const range = link.ranges[0];
        const block = range ? blocksNow.get(range.block) : undefined;
        if (!block || !scanText(block.text, table).some((hit) => hit.start === range!.start && hit.end === range!.end && hit.candidates.includes(link.target))) return { ...link, validity: 'stale' as const, qualifies: false, why: 'The words there are no longer this name.' };
      }
      return link;
    });
    const hits: Array<Hit & { block: string }> = [];
    const links: LinkView[] = [...stored];
    const blocks = model.blocks(scene, at);
    for (const block of blocks) {
      for (const hit of scanText(block.text, table)) {
        hits.push({ ...hit, block: block.id });
        // Somebody may have said which of several it is, or that it is none of them.
        const on = stored.filter((link) => (link.relation === 'named' || link.relation === 'referred_to') && link.validity === 'current' && link.ranges.length === 1 && link.ranges[0]!.block === block.id && link.ranges[0]!.start === hit.start && link.ranges[0]!.end === hit.end);
        const chosen = on.find((link) => link.review === 'accepted');
        const not = new Set(on.filter((link) => link.review === 'rejected').map((link) => link.target));
        const candidates = chosen ? [chosen.target] : hit.candidates.filter((candidate) => !not.has(candidate));
        // Once somebody has said what it is, their record stands for the hit.
        if (chosen) continue;
        const sure = candidates.length === 1 && !hit.common;
        const chars = Array.from(block.text);
        for (const candidate of candidates) {
          links.push({
            id: `scan.${at}.${block.id}.${hit.start}.${candidate}`, stored: false, rev: null, target: candidate, relation: 'named', scene, frame: block.frame ?? MAIN_FRAME, anchored: at, revision: at,
            ranges: [{ block: block.id, start: hit.start, end: hit.end, quote: hit.quote, ...(hit.end < chars.length ? { suffix: chars.slice(hit.end, hit.end + 24).join('') } : {}), ...(hit.start > 0 ? { prefix: chars.slice(Math.max(0, hit.start - 24), hit.start).join('') } : {}) }],
            source: SCAN_SOURCE, review: sure ? 'automatic' : 'ambiguous', validity: sure ? 'current' : 'ambiguous', detail: {}, qualifies: sure, alias: hit.alias,
            ...(sure ? {} : { candidates, why: candidates.length > 1 ? 'More than one thing goes by this name.' : 'This name is also an ordinary word.' }),
          });
        }
      }
    }
    return { revision: at, links, hits };
  });
}

function storedByScene(model: Model): Map<string, Version[]> {
  return model.memo('links.stored', () => {
    const by = new Map<string, Version[]>();
    for (const version of model.all('link')) {
      const list = by.get(version.data.scene);
      if (list) list.push(version);
      else by.set(version.data.scene, [version]);
    }
    return by;
  });
}

/** Every link of the published manuscript. */
export function allLinks(model: Model): LinkView[] {
  return model.memo('links.all', () => model.scenes().flatMap((scene) => sceneLinks(model, scene.id).links));
}

export function linksByTarget(model: Model): Map<string, LinkView[]> {
  return model.memo('links.byTarget', () => {
    const by = new Map<string, LinkView[]>();
    for (const link of allLinks(model)) {
      const list = by.get(link.target);
      if (list) list.push(link);
      else by.set(link.target, [link]);
    }
    return by;
  });
}

/** A link by its id, recorded or found by the scanner. */
export function linkById(model: Model, id: string, revision?: string): LinkView | undefined {
  if (id.startsWith('scan.')) {
    const [, at] = id.split('.');
    const scene = model.revision(at)?.scene;
    return scene ? sceneLinks(model, scene, at).links.find((link) => link.id === id) : undefined;
  }
  const version = model.get(id);
  if (version?.type !== 'link') return undefined;
  const at = revision ?? model.get(version.data.scene)?.data.revision ?? version.data.revision;
  return evaluate(model, version, at);
}

// ---- what else a record is tied to ----

/** The other records a record names: an event its participants and what it moves, a fact its subject, and so on. */
export function mentions(version: Version): Array<{ id: string; role: string }> {
  const data = version.data;
  const found: Array<{ id: string; role: string }> = [];
  const add = (id: unknown, role: string) => { if (typeof id === 'string' && id) found.push({ id, role }); };
  if (version.type === 'event') {
    for (const participant of Array.isArray(data.participants) ? data.participants : []) add(typeof participant === 'string' ? participant : participant?.id, typeof participant === 'string' ? 'participant' : participant?.role ?? 'participant');
    add(data.location, 'location');
    for (const effect of Array.isArray(data.effects) ? data.effects : []) {
      add(effect.item, 'item');
      add(effect.from, 'from');
      add(effect.to, effect.kind === 'move' ? 'location' : 'to');
      add(effect.who, 'who');
      add(effect.what, 'what');
      add(effect.subject, 'subject');
    }
  } else if (version.type === 'fact') {
    add(data.subject, 'subject');
    add(data.object, 'object');
    add(data.event, 'event');
    if (data.perspective && data.perspective !== 'world' && data.perspective !== 'reader') add(data.perspective, 'perspective');
  } else if (version.type === 'relationship') {
    add(data.from, 'from');
    add(data.to, 'to');
    add(data.event, 'event');
  } else if (version.type === 'link') {
    add(String(data.target ?? '').split('#')[0], 'target');
    for (const key of ['who', 'from', 'to', 'item', 'place', 'audience']) add(data.detail?.[key], key);
  }
  return found;
}

export interface Passage { link: LinkView; path: 'direct' | 'indirect'; via?: Array<{ id: string; role: string }> }

/**
 * The passages connected to a record. Direct: a link points at it. Indirect:
 * a link points at something that names it, such as an event it takes part in.
 * An indirect connection is not a mention and never counts as one.
 */
export function passagesFor(model: Model, target: string): Passage[] {
  const by = linksByTarget(model);
  const found: Passage[] = (by.get(target) ?? []).map((link) => ({ link, path: 'direct' as const }));
  const seen = new Set(found.map((passage) => passage.link.id));
  const naming = model.memo('mentions.by', () => {
    const index = new Map<string, Array<{ record: Version; role: string }>>();
    for (const type of ['event', 'fact', 'relationship']) {
      for (const record of model.all(type)) {
        for (const { id, role } of mentions(record)) {
          const list = index.get(id);
          if (list) list.push({ record, role });
          else index.set(id, [{ record, role }]);
        }
      }
    }
    return index;
  });
  for (const { record, role } of naming.get(target) ?? []) {
    for (const link of by.get(record.id) ?? []) {
      if (seen.has(link.id)) continue;
      seen.add(link.id);
      found.push({ link, path: 'indirect', via: [{ id: record.id, role }] });
    }
  }
  for (const link of allLinks(model)) {
    if (seen.has(link.id) || !link.stored) continue;
    const role = ['who', 'from', 'to', 'item', 'place', 'audience'].find((key) => link.detail[key] === target);
    if (role) { seen.add(link.id); found.push({ link, path: 'indirect', via: [{ id: link.target, role }] }); }
  }
  return found;
}

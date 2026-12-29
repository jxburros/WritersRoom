import { useSyncExternalStore } from 'react';
import type { ContractItem, Link, Range } from './types';

// ---- text positions ----

/*
 * The engine counts Unicode code points; a JavaScript string counts UTF-16
 * units, so an emoji is two here and one there. Everything that crosses the
 * line goes through these.
 */

export const points = (text: string): string[] => Array.from(text);
export const pointLength = (text: string): number => points(text).length;
export const pointSlice = (text: string, start: number, end: number): string => points(text).slice(start, end).join('');
/** How many code points stand before UTF-16 unit `units` of `text`. */
export const unitsToPoints = (text: string, units: number): number => pointLength(text.slice(0, units));

export interface Segment { start: number; end: number; text: string; links: string[] }

/** A paragraph cut at every place a passage starts or ends, each piece with the passages that cover it. Passages may overlap. */
export function segments(text: string, ranges: Array<{ start: number; end: number; id: string }>): Segment[] {
  const chars = points(text);
  const cuts = new Set<number>([0, chars.length]);
  for (const range of ranges) {
    if (range.start < 0 || range.end > chars.length || range.end <= range.start) continue;
    cuts.add(range.start);
    cuts.add(range.end);
  }
  const sorted = [...cuts].sort((a, b) => a - b);
  const out: Segment[] = [];
  for (let at = 0; at + 1 < sorted.length; at += 1) {
    const [start, end] = [sorted[at]!, sorted[at + 1]!];
    out.push({ start, end, text: chars.slice(start, end).join(''), links: ranges.filter((range) => range.start <= start && range.end >= end && range.end > range.start).map((range) => range.id) });
  }
  return out;
}

/** Whether a range still says what stands at its place in this text. A link from another revision may not. */
export const rangeFits = (text: string, range: Range): boolean => pointSlice(text, range.start, range.end) === range.quote;

export const overlaps = (a: { block: string; start: number; end: number }, b: { block: string; start: number; end: number }): boolean => a.block === b.block && a.start < b.end && a.end > b.start;

// ---- addresses ----

/*
 * Every view and selection has an address after the #, so that it can be
 * reopened, sent to someone, or stepped back to.
 */

export interface Route { path: string[]; params: Record<string, string> }

export function parseHash(hash: string): Route {
  const [rawPath = '', rawQuery = ''] = hash.replace(/^#\/?/, '').split('?');
  const params: Record<string, string> = {};
  for (const [key, value] of new URLSearchParams(rawQuery)) params[key] = value;
  return { path: rawPath.split('/').filter(Boolean).map(decodeURIComponent), params };
}

export type Params = Record<string, string | number | undefined | null | false>;

/** An address. The branch in use is carried along unless another is given. */
export function href(path: string, params: Params = {}): string {
  const query = new URLSearchParams();
  const branch = parseHash(window.location.hash).params.b;
  const all: Params = { ...(branch ? { b: branch } : {}), ...params };
  for (const [key, value] of Object.entries(all)) if (value !== undefined && value !== null && value !== false && value !== '') query.set(key, String(value));
  const text = query.toString();
  return `#/${path.replace(/^\//, '')}${text ? `?${text}` : ''}`;
}

export function go(path: string, params: Params = {}, replace = false): void {
  const to = href(path, params);
  if (to === window.location.hash) return;
  if (replace) window.history.replaceState(null, '', to);
  else window.history.pushState(null, '', to);
  window.dispatchEvent(new HashChangeEvent('hashchange'));
}

const subscribeHash = (listener: () => void): (() => void) => {
  window.addEventListener('hashchange', listener);
  window.addEventListener('popstate', listener);
  return () => { window.removeEventListener('hashchange', listener); window.removeEventListener('popstate', listener); };
};
let lastHash = '';
let lastRoute: Route = { path: [], params: {} };
export function useRoute(): Route {
  return useSyncExternalStore(subscribeHash, () => {
    if (window.location.hash !== lastHash) { lastHash = window.location.hash; lastRoute = parseHash(lastHash); }
    return lastRoute;
  });
}

/** A passage as it stands in an address: p2:13-21. */
export const passageParam = (range: { block: string; start: number; end: number }): string => `${range.block}:${range.start}-${range.end}`;
export function parsePassage(value: string | undefined): { block: string; start: number; end: number } | null {
  const found = /^([^:]+):(\d+)-(\d+)$/.exec(value ?? '');
  return found ? { block: found[1]!, start: Number(found[2]), end: Number(found[3]) } : null;
}

// ---- words ----

export const when = (ts: number | null | undefined): string => {
  if (!ts) return '';
  const date = new Date(ts);
  const now = new Date();
  const sameDay = date.toDateString() === now.toDateString();
  return sameDay ? date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }) : date.toLocaleDateString(undefined, { year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric', month: 'short', day: 'numeric' }) + ', ' + date.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
};

export const plural = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
export const words = (value: string | undefined | null): string => String(value ?? '').replace(/_/g, ' ');
export const number = (n: number): string => n.toLocaleString();

export const RELATION_GROUPS: Array<{ label: string; relations: Array<{ id: string; says: string }> }> = [
  { label: 'Named or meant', relations: [{ id: 'referred_to', says: 'a pronoun or description that means it' }, { id: 'named', says: 'its name, to say which of several namesakes' }] },
  { label: 'Takes part', relations: [{ id: 'present', says: 'is there' }, { id: 'enters', says: 'comes in' }, { id: 'exits', says: 'leaves' }, { id: 'acts', says: 'does something' }, { id: 'speaks', says: 'says this' }, { id: 'addressed', says: 'is spoken to' }] },
  { label: 'Places and things', relations: [{ id: 'located_at', says: 'is at a place' }, { id: 'holds', says: 'someone has it' }, { id: 'transfers', says: 'it changes hands' }, { id: 'uses', says: 'someone uses it, or acts on it as known' }] },
  { label: 'How the prose shows it', relations: [{ id: 'depicts', says: 'shows the event' }, { id: 'reports', says: 'someone claims it' }, { id: 'denies', says: 'someone denies it' }, { id: 'imagines', says: 'it is only imagined' }] },
  { label: 'Who knows what', relations: [{ id: 'learns', says: 'someone comes to know it' }, { id: 'suspects', says: 'someone suspects it' }, { id: 'believes', says: 'someone believes it' }, { id: 'conceals', says: 'someone hides it' }, { id: 'reveals_to_reader', says: 'the reader is told' }] },
  { label: 'What it does for the story', relations: [{ id: 'sets_up', says: 'sets it up' }, { id: 'advances', says: 'moves it on' }, { id: 'complicates', says: 'makes it harder' }, { id: 'pays_off', says: 'pays it off' }, { id: 'echoes', says: 'echoes it' }] },
  { label: 'Craft', relations: [{ id: 'uses_technique', says: 'uses a trope or technique, for points' }, { id: 'lands_beat', says: 'is where a beat of the path happens' }] },
  { label: 'Evidence', relations: [{ id: 'supports', says: 'supports the fact' }, { id: 'contradicts', says: 'speaks against the fact' }] },
];

/** Which further details a relation takes, beyond target and passage. */
export function relationFields(relation: string): Array<'who' | 'from' | 'to' | 'place' | 'audience' | 'channel' | 'only' | 'mode'> {
  if (['present', 'enters', 'exits', 'acts', 'speaks', 'addressed'].includes(relation)) return ['channel', 'only'];
  if (relation === 'located_at') return ['place'];
  if (relation === 'holds') return ['who'];
  if (relation === 'transfers') return ['from', 'to'];
  if (relation === 'uses') return ['who', 'mode'];
  if (relation === 'reports' || relation === 'denies') return ['who', 'audience'];
  if (relation === 'learns' || relation === 'suspects' || relation === 'believes') return ['who'];
  if (relation === 'conceals') return ['who', 'from'];
  return [];
}

const SOURCES: Record<string, string> = { 'alias-scan-v1': 'the name scanner', writer: 'a writer', extractor: 'an extraction pass', reviewer: 'a reviewer' };
export const sourceWords = (source: string): string => SOURCES[source] ?? source;

/** One sentence on who made a connection and how it was checked. */
export function provenance(link: Link): string {
  const parts: string[] = [];
  if (link.source === 'alias-scan-v1') parts.push(`Found by the name scanner${link.alias ? ` as "${link.alias}"` : ''}. It reads every word; no model is called.`);
  else parts.push(`Recorded by ${link.by ?? 'someone'} as ${sourceWords(link.source)}.`);
  if (link.review === 'accepted') parts.push(`Accepted by ${link.reviewed_by ?? 'a reviewer'}.`);
  else if (link.review === 'rejected') parts.push(`Rejected by ${link.reviewed_by ?? 'a reviewer'}.`);
  else if (link.review === 'proposed') parts.push('Not reviewed yet, so it does not count as evidence.');
  else if (link.review === 'ambiguous') parts.push(link.candidates?.length ? `It could be ${link.candidates.map((one) => one.name).join(' or ')}. Until someone says which, it counts for neither.` : 'Marked as unclear.');
  if (typeof link.confidence === 'number') parts.push(`Its maker gave it a confidence of ${Math.round(link.confidence * 100)}%. That is not a review.`);
  return parts.join(' ');
}

const VALIDITY: Record<string, string> = {
  current: 'The passage stands as it was recorded.',
  stale: 'The words around it have changed since it was reviewed. It needs another look.',
  ambiguous: 'The quoted words now stand in more than one place.',
  deleted: 'The passage is no longer in the text.',
  dangling: 'What it pointed at is gone.',
  pending: 'It belongs to a revision that is not this one.',
};
export const validityWords = (link: Link): string => link.why ?? VALIDITY[link.validity] ?? link.validity;

const PREDICATES: Record<string, (item: ContractItem, name: (id?: string) => string) => string> = {
  name_count: (item, name) => `${name(item.target)} is named${item.min !== undefined ? ` at least ${item.min === 1 ? 'once' : `${item.min} times`}` : ''}${item.max !== undefined ? ` at most ${item.max} times` : ''}`,
  phrase_count: (item) => `"${item.phrase}" stands${item.min !== undefined ? ` at least ${item.min} times` : ''}${item.max !== undefined ? ` at most ${item.max} times` : ''}`,
  word_count: (item) => `The scene has${item.min !== undefined ? ` at least ${item.min}` : ''}${item.min !== undefined && item.max !== undefined ? ' and' : ''}${item.max !== undefined ? ` at most ${item.max}` : ''} words`,
  physically_present: (item, name) => `${name(item.target)} is in the room`,
  physically_absent: (item, name) => `${name(item.target)} is not in the room`,
  participates: (item, name) => `${name(item.target)} takes part${item.channel ? ` by ${item.channel}` : ''}`,
  dialogue_turns: (item, name) => `${name(item.target)} speaks${item.min !== undefined ? ` at least ${item.min} times` : ''}${item.max !== undefined ? ` at most ${item.max} times` : ''}`,
  holder_at_entry: (item, name) => `${name(item.equals)} holds ${name(item.target)} on entry`,
  holder_at_exit: (item, name) => `${name(item.equals)} holds ${name(item.target)} at the end`,
  location_at_entry: (item, name) => `${name(item.target)} is at ${name(item.equals)} on entry`,
  location_at_exit: (item, name) => `${name(item.target)} is at ${name(item.equals)} at the end`,
  knows_at_entry: (item, name) => `${name(item.target)} knows ${name(item.what)} on entry`,
  knows_at_exit: (item, name) => `${name(item.target)} knows ${name(item.what)} at the end`,
  reader_told: (item, name) => `The reader is told ${name(item.target)}`,
  reader_not_told: (item, name) => `The reader is not told ${name(item.target)}`,
  sets_up: (item, name) => `A passage sets up ${name(item.target)}`,
  plants: (item, name) => `A passage plants ${name(item.target)}`,
  advances: (item, name) => `A passage moves ${name(item.target)} on`,
  complicates: (item, name) => `A passage complicates ${name(item.target)}`,
  pays_off: (item, name) => `A passage pays off ${name(item.target)}`,
  echoes: (item, name) => `A passage echoes ${name(item.target)}`,
  event_occurs: (item, name) => `The scene shows: ${name(item.target)}`,
  fact_established: (item, name) => `A passage supports: ${name(item.target)}`,
  link_exists: (item, name) => `A reviewed "${words(item.relation)}" connection to ${name(item.target)}`,
  learns: (item, name) => `${name(item.who) || 'Someone'} learns ${name(item.target)}`,
  suspects: (item, name) => `${name(item.who) || 'Someone'} suspects ${name(item.target)}`,
  believes: (item, name) => `${name(item.who) || 'Someone'} believes ${name(item.target)}`,
  conceals: (item, name) => `${name(item.who) || 'Someone'} hides ${name(item.target)}`,
  editorial: (item) => item.text ?? 'An editorial intention',
};

/** A contract item as a sentence. */
export function itemWords(item: ContractItem | null | undefined, name: (id?: string) => string): string {
  if (!item) return '';
  const said = (PREDICATES[item.predicate] ?? ((one) => `${words(one.predicate)} ${name(one.target)}`))(item, name);
  const turned = item.negate || item.section === 'prohibited' ? `Not: ${said}` : said;
  return `${turned.replace(/[.\s]+$/, '')}${item.scope && item.scope !== 'scene' ? `, in ${item.scope}` : ''}.`;
}

export const SECTION_WORDS: Record<string, string> = { entry: 'On entry', required: 'Must happen', exit: 'At the end', prohibited: 'Must not happen' };

export const SEVERITY_WORDS: Record<string, string> = { block: 'blocks approval', warning: 'warning', info: 'for information' };
export const BASIS_WORDS: Record<string, string> = { text: 'the words themselves', structured: 'accepted connections and recorded state', editorial: 'a person\u2019s judgement' };

export const KIND_PLURAL: Record<string, string> = {
  person: 'People', place: 'Places', item: 'Items', group: 'Groups', rule: 'Rules', theme: 'Themes', clue: 'Clues', secret: 'Secrets', promise: 'Promises', arc: 'Arcs', thread: 'Threads', subplot: 'Subplots', system: 'How the world works', narrator: 'Narrators', motif: 'Motifs', other: 'Other things',
  fact: 'Facts', event: 'Events', relationship: 'Relationships',
};

export const isTyping = (target: EventTarget | null): boolean => {
  const element = target as HTMLElement | null;
  return Boolean(element && (element.tagName === 'INPUT' || element.tagName === 'TEXTAREA' || element.tagName === 'SELECT' || element.isContentEditable));
};

/** Save text as a file from the browser. */
export function saveFile(name: string, content: Blob | string, type = 'text/plain'): void {
  const blob = typeof content === 'string' ? new Blob([content], { type }) : content;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The words two texts share and where they part, for showing an edit. */
export function wordDiff(before: string, after: string): Array<{ kind: 'same' | 'gone' | 'new'; text: string }> {
  const split = (text: string): string[] => text.match(/\s+|[^\s]+/g) ?? [];
  const [a, b] = [split(before), split(after)];
  // Longest common subsequence; paragraphs are short enough for the plain table.
  if (a.length * b.length > 4_000_000) return [{ kind: 'gone', text: before }, { kind: 'new', text: after }];
  const table: Uint32Array[] = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i -= 1) for (let j = b.length - 1; j >= 0; j -= 1) table[i]![j] = a[i] === b[j] ? table[i + 1]![j + 1]! + 1 : Math.max(table[i + 1]![j]!, table[i]![j + 1]!);
  const out: Array<{ kind: 'same' | 'gone' | 'new'; text: string }> = [];
  const push = (kind: 'same' | 'gone' | 'new', text: string): void => { const last = out[out.length - 1]; if (last && last.kind === kind) last.text += text; else out.push({ kind, text }); };
  let [i, j] = [0, 0];
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { push('same', a[i]!); i += 1; j += 1; } else if (table[i + 1]![j]! >= table[i]![j + 1]!) { push('gone', a[i]!); i += 1; } else { push('new', b[j]!); j += 1; }
  }
  while (i < a.length) { push('gone', a[i]!); i += 1; }
  while (j < b.length) { push('new', b[j]!); j += 1; }
  return out;
}

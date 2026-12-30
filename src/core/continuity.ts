import { exceptionsOf, offAgreed } from './eyes.js';
import { linksByTarget, sceneLinks } from './links.js';
import { MAIN_FRAME, type Model, type SceneInfo } from './model.js';
import { wordsOf } from './text.js';
import { asArray, compare, hashOf, isObject, RoomError } from './util.js';

/**
 * Whether the story agrees with itself. A checker that knows only the words
 * cannot see that a hand unscrewed on one page picks something up on the next.
 * So whoever writes a scene also writes down what it makes the case, and what
 * it takes for granted, each with the words that do it. The rest is arithmetic:
 * the entries of all scenes are read in the order things happen, and whatever
 * takes for granted what is not so is reported and stands in the way.
 */

export const DOES = ['sets', 'changes', 'relies_on', 'uses', 'leaves'] as const;
/** Where a thing that is kept track of is: with somebody, or at a place. Both are ids, so that they can be reckoned with. */
export const WHERE_ITEMS = new Set(['with', 'place']);
const NOWHERE = new Set(['nobody', 'unknown', 'lost']);
export interface Entry {
  /** sets: this is how it is, said for the first time or again. changes: it was otherwise, and now it is this. relies_on: the scene only works if it is so. leaves: it stays as it was, and why the scene says nothing of it. uses: somebody (who) makes the thing do what it does. */
  does: typeof DOES[number];
  subject: string;
  about: string;
  value: string;
  quote?: string;
  /** Whoever writes the next scene with this subject in it has to deal with it. */
  carry?: boolean;
  why?: string;
  who?: string;
}
export interface Log { id: string; entries: Entry[]; nothing?: string; /** Words of the text that a later scene need not know, set aside by whoever wrote the log. */ asides?: string[]; by: string; /** Everybody who wrote any of it: carried forward from an earlier text, or amended. None of them signs it. */ hands: string[]; /** Entries whose words are not in the text any more. */ gone: Entry[] }
export interface Standing { subject: string; about: string; value: string; scene: string | null; source: string; carry: boolean }
export interface Clash { kind: 'contradicts' | 'unfounded' | 'gone' | 'dropped' | 'cannot_use' | 'lasting' | 'near'; /** For a use that is not possible: why. */ because?: string; scene: string; entry: Entry; stands?: Standing; block?: string }

export const aboutOf = (value: unknown): string => String(value ?? '').normalize('NFKC').trim().toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_+|_+$/g, '').slice(0, 60);
/** The same side of somebody, whatever it was called: a contradiction is only seen where both are filed in one place. */
const ONE_NAME: Record<string, string> = Object.fromEntries(Object.entries({
  eyes: ['eye', 'eye_colour', 'eye_color', 'eyes_colour', 'eyes_color', 'colour_of_eyes', 'color_of_eyes', 'colour_of_the_eyes'], hair: ['hair_colour', 'hair_color', 'colour_of_hair', 'color_of_hair', 'hair_is'], age: ['years_old', 'how_old', 'years'], height: ['tall', 'how_tall', 'stature'],
  whereabouts: ['where', 'location', 'where_is', 'is_at'], wearing: ['wears', 'clothes', 'outfit', 'dress', 'dressed_in'], alive: ['is_alive', 'dead', 'is_dead'], birthplace: ['born_in', 'place_of_birth', 'comes_from'], handedness: ['handed', 'writes_with'], occupation: ['job', 'profession', 'work', 'trade'],
}).flatMap(([name, others]) => others.map((other) => [other, name])));
export const canonical = (about: string): string => ONE_NAME[about] ?? about;
/** What does not change by itself. If it does, the log says how. */
/** Sides of a body, a name, an age: where two names for one thing would hide a contradiction. */
const BODILY = new Set(['eyes', 'eye', 'hair', 'height', 'name', 'beard', 'voice', 'hand', 'hands', 'arm', 'arms', 'legs', 'nose', 'teeth', 'face', 'scar', 'skin', 'build', 'birthday', 'mother', 'father', 'brother', 'sister', 'wife', 'husband']);
const LASTING = new Set(['eyes', 'hair', 'height', 'birthplace', 'handedness', 'name', 'parents', 'mother', 'father']);

/** Two values are the same if their words are. */
const said = (value: string): string => wordsOf(value).join(' ');
const slot = (one: { subject: string; about: string }): string => `${one.subject}\n${canonical(one.about)}`;

export type Enforced = 'agents' | 'everyone' | 'off';
/** Whose scenes need a log and a second reader. A person who is the author is asked for neither, unless they say so. */
export const enforcedFor = (model: Model): Enforced => { const asked = (['agents', 'everyone', 'off'] as const).find((one) => one === model.project().continuity) ?? 'agents'; return asked === 'off' && !offAgreed(model) ? 'agents' : asked; };

export function normalizeEntries(input: unknown, model: Model): Entry[] {
  const list = asArray(input as any[]);
  if (list.length > 200) throw new RoomError('invalid', 'A scene has at most 200 entries.');
  return list.map((one, index) => {
    const bad = (message: string): never => { throw new RoomError('invalid', `Entry ${index + 1} of the continuity log: ${message}`); };
    if (!isObject(one)) return bad('it is {does, subject, about, value, quote}.');
    const does = DOES.find((name) => name === one.does) ?? bad(`does is one of ${DOES.join(', ')}.`);
    const subject = String(one.subject ?? '');
    if (model.get(subject)?.type !== 'object') bad(`there is nobody and nothing in the plan with the id "${subject.slice(0, 60)}". Give subject the id of a record.`);
    const about = aboutOf(one.about) || (does === 'leaves' ? 'anything' : does === 'uses' ? 'use' : '') || bad('about says which side of the subject is meant, such as left_hand, whereabouts, knows_of_the_letter.');
    const value = String(one.value ?? '').trim().slice(0, 400);
    const tracked = model.get(subject)?.data.tracked === true;
    if (tracked && WHERE_ITEMS.has(about) && value && !NOWHERE.has(value) && model.get(value)?.type !== 'object') bad(`${subject} is kept track of, so "${about}" is the id of ${about === 'with' ? 'whoever has it' : 'a place'}, or nobody, unknown or lost. Got "${value.slice(0, 60)}".`);
    const who = typeof one.who === 'string' && one.who ? one.who : undefined;
    if (does === 'uses' && (!who || model.get(who)?.type !== 'object')) bad('"uses" needs who: the id of whoever uses it.');
    if (!value && does !== 'leaves') bad('it needs a value.');
    const quote = typeof one.quote === 'string' && one.quote.trim() ? one.quote.trim().slice(0, 600) : undefined;
    if (!quote && does !== 'leaves') bad('it needs the words of the scene that do it, as quote.');
    const why = typeof one.why === 'string' && one.why.trim() ? one.why.trim().slice(0, 600) : undefined;
    if (does === 'leaves' && !why) bad('"leaves" needs why.');
    return { does, subject, about, value, ...(quote ? { quote } : {}), ...(one.carry === true ? { carry: true } : {}), ...(why ? { why } : {}), ...(does === 'uses' ? { who } : {}) };
  });
}

/** The log that holds for a text: its own, or that of the text it came from as long as its words still stand. */
export function logOf(model: Model, scene: string, revisionId?: string): Log | null {
  const logs = model.all('continuity').filter((one) => one.data.scene === scene);
  if (!logs.length) return null;
  const now = revisionId ? model.revision(revisionId) : model.published(scene);
  if (!now) return null;
  const text = now.blocks.map((block) => block.text);
  for (let at: string | null = now.id; at;) {
    const mine = logs.filter((one) => one.data.revision === at).sort((a, b) => compare(a.ts, b.ts) || compare(a.id, b.id)).pop();
    if (mine) {
      const entries = mine.data.entries as Entry[];
      return { id: mine.id, entries, ...(mine.data.nothing ? { nothing: String(mine.data.nothing) } : {}), ...(asArray(mine.data.asides as string[]).length ? { asides: mine.data.asides as string[] } : {}), by: mine.actor.id, hands: [...new Set([...asArray(mine.data.hands as string[]), mine.actor.id])], gone: entries.filter((entry) => entry.quote && !text.some((one) => one.includes(entry.quote!))) };
    }
    at = model.revision(at)?.parent ?? null;
  }
  return null;
}

/** What a second reader signs for: these words with this log. */
export const continuityPrint = (model: Model, scene: string, revision?: string): string => { const log = logOf(model, scene, revision); return hashOf([model.blocks(scene, revision).map((block) => [block.id, block.text]), log?.entries ?? null, log?.nothing ?? null, ...(log?.asides ? [log.asides] : [])]); };

/** What a scene takes up from before it: how things stood, when its second reader signed, with everybody its log is about. */
export function standsPrint(model: Model, scene: string): string {
  const log = logOf(model, scene);
  const about = new Set((log?.entries ?? []).filter((entry) => entry.does !== 'leaves').map(slot));
  return hashOf((continuity(model).entry.get(scene) ?? []).filter((one) => about.has(slot(one))).map((one) => [slot(one), said(one.value)]).sort((a, b) => compare(a[0]!, b[0]!)));
}

/** A fact says it in words, or names a record. */
const factValue = (model: Model, data: Record<string, any>): string => (data.value !== undefined ? String(data.value) : model.name(data.object) || String(data.object));
/** Whether what a scene says is what the plan says, by its words or by the name of whom it means. */
const agreeing = (model: Model, plan: string, prose: string, object?: string): boolean => said(plan) === said(prose) || (object !== undefined && (prose === object || (model.get(object)?.data.aliases ?? []).some((alias: { text: string }) => said(alias.text) === said(prose)) || ` ${said(prose)} `.includes(` ${said(plan)} `)));

/** What is the case before the first scene: the plan's facts with a value, and what the backstory left behind. */
function given(model: Model): Standing[] {
  const facts = model.all('fact').filter((fact) => !['superseded', 'proposed', 'unknown'].includes(fact.data.status) && (fact.data.perspective ?? 'world') === 'world' && !fact.data.from && (fact.data.value !== undefined || fact.data.object !== undefined))
    .map((fact): Standing => ({ subject: fact.data.subject, about: aboutOf(fact.data.predicate), value: factValue(model, fact.data), scene: null, source: fact.id, carry: fact.data.carry === true }));
  const before = model.all('event').filter((event) => event.data.where === 'backstory' && event.data.status !== 'superseded').sort((a, b) => compare(a.data.time?.start ?? -1e12, b.data.time?.start ?? -1e12) || compare(a.id, b.id));
  return [...facts, ...before.flatMap((event) => leftBy(event))];
}
const leftBy = (event: { id: string; data: Record<string, any> }): Standing[] => asArray(event.data.leaves as any[]).map((one) => ({ subject: one.subject, about: one.about, value: one.value, scene: event.data.during ?? event.data.scene ?? null, source: event.id, carry: one.carry === true }));

/** One thing that befell something that is kept track of. */
export interface Turn { item: string; scene: string | null; event?: string; about: string; value: string; quote?: string; who?: string }
export interface Continuity { clashes: Clash[]; /** How things stand when a scene begins. */ entry: Map<string, Standing[]>; /** And after the last. */ now: Map<string, Standing>; turns: Turn[] }

/** Whether somebody takes part in a scene: a reviewed connection, or an entry in its log. */
function takesPart(model: Model, scene: string, subject: string, entries: Entry[]): boolean {
  return entries.some((entry) => entry.subject === subject && entry.does !== 'leaves') || (linksByTarget(model).get(subject) ?? []).some((link) => link.scene === scene && link.qualifies && link.frame === MAIN_FRAME && ['present', 'enters', 'acts', 'speaks'].includes(link.relation) && (link.detail.channel ?? 'physical') === 'physical');
}

/** Reads every scene's log in the order things happen. */
export function continuity(model: Model): Continuity {
  return model.memo('continuity', () => {
    const clashes: Clash[] = [];
    const entry = new Map<string, Standing[]>();
    const now = new Map<string, Standing>();
    const turns: Turn[] = [];
    const spent = new Map<string, number>();
    const kept = (id: string): boolean => model.get(id)?.data.tracked === true;
    const turn = (one: Standing) => { if (kept(one.subject)) turns.push({ item: one.subject, scene: one.scene, about: one.about, value: one.value, ...(model.get(one.source)?.type === 'event' ? { event: one.source } : {}) }); };
    for (const one of given(model)) { now.set(slot(one), one); turn(one); }
    /** What has to be dealt with the next time somebody is there. */
    const owed = new Map<string, Standing>();
    for (const one of now.values()) if (one.carry) owed.set(slot(one), one);
    const ranks = model.storyRanks();
    const meanwhile = model.all('event').filter((event) => event.data.where === 'offstage' && event.data.status !== 'superseded' && event.data.leaves).sort((a, b) => compare(a.id, b.id));
    const scenes = [...model.scenes()].sort((a, b) => compare(ranks.get(a.id) ?? a.index, ranks.get(b.id) ?? b.index) || compare(a.index, b.index));
    for (const scene of scenes) {
      entry.set(scene.id, [...now.values()]);
      const log = model.published(scene.id) ? logOf(model, scene.id) : null;
      if (log) read(scene, log);
      for (const event of meanwhile) if (event.data.during === scene.id) for (const one of leftBy(event)) { now.set(slot(one), one); turn(one); if (one.carry) owed.set(slot(one), one); else owed.delete(slot(one)); }
    }
    return { clashes, entry, now, turns };

    /** Why somebody cannot do with a thing what the scene has them do. */
    function hindered(scene: SceneInfo, item: string, who: string): string | null {
      const record = model.get(item)!;
      const power = record.data.power ?? {};
      const at = (subject: string, about: string) => now.get(`${subject}\n${about}`)?.value;
      const family = (id: string | undefined) => [id, model.get(id)?.data.parent].filter(Boolean);
      const [holder, place, state] = [at(item, 'with'), at(item, 'place'), at(item, 'state')];
      if (state && /\b(destroyed|gone|burned|burnt|broken|eaten|spent|dissolved)\b/.test(state.toLowerCase())) return `it is ${state}`;
      if (holder && !NOWHERE.has(holder) && !family(who).includes(holder) && model.get(holder)?.data.parent !== who) return `${model.name(holder) || holder} has it, and not ${model.name(who)}`;
      if ((!holder || NOWHERE.has(holder)) && place && !NOWHERE.has(place) && scene.data.location && place !== scene.data.location && model.get(scene.data.location)?.data.parent !== place) return `it is at ${model.name(place) || place}, and the scene is not`;
      if (!holder && !place) return 'nobody has put on record where it is';
      for (const need of asArray(power.needs as any[])) { const stands = at(need.subject ?? item, need.about); if (stands === undefined || said(stands) !== said(need.value)) return `it only works when ${need.subject ? `${model.name(need.subject)}, ` : ''}${need.about.replace(/_/g, ' ')} is "${need.value}", and that is ${stands === undefined ? 'not on record' : `"${stands}"`}`; }
      if (typeof power.uses === 'number' && (spent.get(item) ?? 0) >= power.uses) return `it can be used ${power.uses === 1 ? 'once' : `${power.uses} times`}, and has been`;
      return null;
    }

    function read(scene: SceneInfo, log: Log): void {
      const blocks = model.blocks(scene.id);
      const present = new Set(model.frames(scene.id).filter((frame) => frame.mode === 'present').map((frame) => frame.id));
      const placed = log.entries.map((one, order) => {
        const at = one.quote ? blocks.findIndex((block) => block.text.includes(one.quote!)) : -1;
        return { one, order, at, start: at < 0 ? -1 : blocks[at]!.text.indexOf(one.quote!), aside: at >= 0 && !present.has(blocks[at]!.frame ?? MAIN_FRAME) };
      }).sort((a, b) => compare(a.at < 0 ? 1e9 : a.at, b.at < 0 ? 1e9 : b.at) || compare(a.start, b.start) || compare(a.order, b.order));
      const fresh = new Map<string, Standing>();
      for (const { one, at, aside } of placed) {
        const block = blocks[at]?.id;
        if (one.quote && at < 0) { clashes.push({ kind: 'gone', scene: scene.id, entry: one }); continue; }
        // A memory or a dream does not change how things are.
        if (aside) continue;
        if (one.does === 'uses') {
          const because = hindered(scene, one.subject, one.who!);
          if (because) clashes.push({ kind: 'cannot_use', scene: scene.id, entry: one, block, because });
          spent.set(one.subject, (spent.get(one.subject) ?? 0) + 1);
          turns.push({ item: one.subject, scene: scene.id, about: 'use', value: one.value, ...(one.quote ? { quote: one.quote } : {}), who: one.who });
          continue;
        }
        const stands = now.get(slot(one));
        const same = stands !== undefined && (said(stands.value) === said(one.value) || (model.get(stands.source)?.type === 'fact' && agreeing(model, stands.value, one.value, model.get(stands.source)!.data.value === undefined ? model.get(stands.source)!.data.object : undefined)));
        if (one.does === 'leaves') continue;
        if (one.does === 'changes' && LASTING.has(canonical(one.about)) && !one.why && !same) clashes.push({ kind: 'lasting', scene: scene.id, entry: one, ...(stands ? { stands } : {}), block });
        if (one.does === 'sets' && !stands) {
          // The same thing under another name would never be compared.
          const words = new Set(canonical(one.about).split('_').filter((word) => BODILY.has(word)));
          const near = [...now.values()].find((other) => other.subject === one.subject && canonical(other.about) !== canonical(one.about) && said(other.value) !== said(one.value) && canonical(other.about).split('_').some((word) => words.has(word)) && canonical(other.about).split('_').length <= 3 && canonical(one.about).split('_').length <= 3 && !/left|right/.test(`${canonical(other.about)}${canonical(one.about)}`));
          if (near) clashes.push({ kind: 'near', scene: scene.id, entry: one, stands: near, block });
        }
        if (one.does === 'relies_on') { if (!stands) clashes.push({ kind: 'unfounded', scene: scene.id, entry: one, block }); else if (!same) clashes.push({ kind: 'contradicts', scene: scene.id, entry: one, stands, block }); continue; }
        if (one.does === 'sets' && stands && !same) clashes.push({ kind: 'contradicts', scene: scene.id, entry: one, stands, block });
        const next: Standing = { subject: one.subject, about: one.about, value: one.value, scene: scene.id, source: log.id, carry: one.carry === true };
        now.set(slot(one), next);
        fresh.set(slot(one), next);
        if (kept(one.subject) && !same) turns.push({ item: one.subject, scene: scene.id, about: one.about, value: one.value, ...(one.quote ? { quote: one.quote } : {}) });
      }
      const dealt = new Set(log.entries.map(slot));
      for (const [key, one] of owed) {
        if (dealt.has(key)) { owed.delete(key); continue; }
        if (takesPart(model, scene.id, one.subject, log.entries)) { clashes.push({ kind: 'dropped', scene: scene.id, entry: { does: 'relies_on', subject: one.subject, about: one.about, value: one.value }, stands: one }); owed.delete(key); }
      }
      for (const [key, one] of fresh) if (one.carry) owed.set(key, one); else owed.delete(key);
    }
  });
}

export interface Guarded { scene: string; block: string; phrase: string; fact: string; subject: string }

/** Words that cannot be said of somebody, found near their name. A fact says which: an arm of brass is never "freckled". */
export function guarded(model: Model): Guarded[] {
  return model.memo('continuity.guards', () => {
    const found: Guarded[] = [];
    const facts = model.all('fact').filter((fact) => asArray(fact.data.rulesOut).length && !['superseded', 'proposed'].includes(fact.data.status));
    if (!facts.length) return found;
    const excused = exceptionsOf(model).filter((one) => one.data.kind === 'trait');
    for (const fact of facts) {
      // What is true of a body is true of everybody in it.
      const whom = new Set([fact.data.subject, ...model.all('object').filter((one) => one.data.parent === fact.data.subject).map((one) => one.id)]);
      const phrases = asArray(fact.data.rulesOut).map(String).map((phrase) => ({ phrase, words: ` ${said(phrase)} ` })).filter((one) => one.words.trim());
      const [from, until] = [model.scene(fact.data.from)?.index ?? -1, model.scene(fact.data.until)?.index ?? 1e9];
      for (const scene of model.scenes()) {
        if (!model.published(scene.id) || scene.index < from || scene.index > until) continue;
        const near = new Set(sceneLinks(model, scene.id).links.filter((link) => whom.has(link.target) && link.review !== 'rejected').flatMap((link) => link.ranges.map((range) => range.block)));
        for (const block of model.blocks(scene.id)) {
          if (!near.has(block.id)) continue;
          const text = ` ${said(block.text)} `;
          for (const { phrase, words } of phrases) if (text.includes(words) && !excused.some((one) => one.data.scene === scene.id && one.data.block === block.id && said(String(one.data.text ?? '')) === words.trim())) found.push({ scene: scene.id, block: block.id, phrase, fact: fact.id, subject: fact.data.subject });
        }
      }
    }
    return found;
  });
}

const TAKES_PART = new Set(['present', 'enters', 'exits', 'acts', 'speaks']);
const MOVES = new Set(['sets_up', 'advances', 'complicates', 'pays_off']);

type As = 'person' | 'place' | 'world' | 'plot' | 'item';
/** Everybody and everything a scene has to do with: who is there, where it is, what of the world it shows, which lines of the plot it moves. */
export function concerns(model: Model, scene: string): Array<{ id: string; as: As }> {
  const out = new Map<string, As>();
  const kind = (id: string | undefined): string | undefined => { const record = model.get(id); return record?.type === 'object' ? record.data.kind : undefined; };
  const put = (id: string | undefined, as: As) => { if (id && kind(id) && !out.has(id)) out.set(id, as); };
  put(model.get(scene)?.data.location, 'place');
  for (const link of sceneLinks(model, scene).links) {
    // A thing that is kept track of cannot be so much as named without saying where it is.
    if (model.get(link.target)?.data.tracked === true && link.review !== 'rejected' && link.review !== 'proposed' && link.validity === 'current') put(link.target, 'item');
    if (!link.qualifies) continue;
    const what = kind(link.target);
    if (what === 'person' && TAKES_PART.has(link.relation)) put(link.target, 'person');
    if (link.relation === 'located_at' && link.detail.place) put(String(link.detail.place), 'place');
    if (link.stored && what === 'system') put(link.target, 'world');
    if (what === 'subplot' && MOVES.has(link.relation)) put(link.target, 'plot');
    if (link.relation === 'depicts') for (const thread of asArray(model.get(link.target)?.data.threads as string[])) put(thread, 'plot');
  }
  return [...out].map(([id, as]) => ({ id, as }));
}

/** What a scene has to do with and has filed nothing under. A fact of a body or a household is filed under it for everybody in it. */
export function unfiled(model: Model, scene: string, log: Log): Array<{ id: string; as: string }> {
  const filed = new Set(log.entries.map((entry) => entry.subject));
  return concerns(model, scene).filter(({ id }) => !filed.has(id) && !filed.has(model.get(id)?.data.parent));
}

export interface Filed extends Entry { scene: string; now: boolean }
/** Everything the published scenes have put on record about one person, place, part of the world or line of the plot, in the order of reading. */
export function filedUnder(model: Model, id: string): Filed[] {
  const all = model.scenes().filter((scene) => model.published(scene.id)).flatMap((scene) => (logOf(model, scene.id)?.entries ?? []).filter((entry) => entry.subject === id && entry.does !== 'leaves').map((entry) => ({ ...entry, scene: scene.id })));
  const last = new Map(all.map((entry) => [entry.about, said(entry.value)]));
  return all.map((entry) => ({ ...entry, now: last.get(entry.about) === said(entry.value) }));
}

export interface Tracked { id: string; with: string | null; place: string | null; state: string | null; used: number; left: number | null; turns: Turn[] }
/** Every thing that is kept track of: where it is after the last scene, what is left of it, and all that befell it from before the story on. */
export function trackedItems(model: Model): Tracked[] {
  const { now, turns } = continuity(model);
  return model.all('object').filter((one) => one.data.tracked === true).map((one) => {
    const at = (about: string) => now.get(`${one.id}\n${about}`)?.value ?? null;
    const mine = turns.filter((turn) => turn.item === one.id);
    const used = mine.filter((turn) => turn.about === 'use').length;
    return { id: one.id, with: at('with'), place: at('place'), state: at('state'), used, left: typeof one.data.power?.uses === 'number' ? Math.max(0, one.data.power.uses - used) : null, turns: mine };
  });
}

// ---- the plan against the prose ----

export type Verdict = 'agrees' | 'expands' | 'contradicts' | 'missing' | 'not_yet';
export interface Compared { subject: string; about: string; /** What the plan says, and where it says so. */ plan: string | null; source: string | null; /** What the prose says, and in which scene. */ prose: string | null; scene: string | null; quote?: string; block?: string; verdict: Verdict }

/**
 * Two ledgers side by side. A fact of the plan stands for good, or from and
 * until the scenes it names: the prose may add to it, and never go against it,
 * also not by "changes" unless the plan changes too. What an event leaves
 * behind is how things are at that moment, and life goes on from there. Where
 * the plan says nothing, the prose is free, and binds itself: that it agrees
 * with itself is for continuity to see.
 */
export function planAgainstProse(model: Model): Compared[] {
  return model.memo('continuity.compared', () => {
    const out: Compared[] = [];
    const facts = model.all('fact').filter((fact) => !['superseded', 'proposed', 'unknown', 'inferred'].includes(fact.data.status) && (fact.data.perspective ?? 'world') === 'world' && (fact.data.value !== undefined || fact.data.object !== undefined))
      .map((fact) => ({ id: fact.id, subject: String(fact.data.subject), about: aboutOf(fact.data.predicate), value: factValue(model, fact.data), object: fact.data.value === undefined ? String(fact.data.object) : undefined, from: model.scene(fact.data.from)?.index ?? -1, until: fact.data.until ? model.scene(fact.data.until)?.index ?? 1e9 : 1e9 }));
    const met = new Set<string>();
    const planned = (subject: string, about: string, index: number) => facts.filter((fact) => fact.subject === subject && canonical(fact.about) === canonical(about) && fact.from <= index && index <= fact.until).sort((a, b) => compare(b.from, a.from) || compare(a.id, b.id))[0];
    for (const scene of model.scenes()) {
      if (!model.published(scene.id)) continue;
      const log = logOf(model, scene.id);
      const blocks = model.blocks(scene.id);
      const filed = (log?.entries ?? []).filter((entry) => entry.does !== 'leaves' && entry.does !== 'uses' && !(entry.quote && !blocks.some((block) => block.text.includes(entry.quote!))));
      const last = new Map<string, Entry>();
      for (const entry of filed) {
        const block = blocks.find((one) => entry.quote && one.text.includes(entry.quote))?.id;
        const frame = blocks.find((one) => one.id === block)?.frame ?? MAIN_FRAME;
        if (model.frame(scene.id, frame).mode !== 'present') continue;
        last.set(slot(entry), entry);
        const plan = planned(entry.subject, entry.about, scene.index);
        if (plan) met.add(plan.id);
        out.push({ subject: entry.subject, about: entry.about, plan: plan?.value ?? null, source: plan?.id ?? null, prose: entry.value, scene: scene.id, ...(entry.quote ? { quote: entry.quote } : {}), ...(block ? { block } : {}), verdict: !plan ? 'expands' : agreeing(model, plan.value, entry.value, plan.object) ? 'agrees' : 'contradicts' });
      }
      // What a planned scene is to leave behind.
      for (const event of model.all('event')) {
        if ((event.data.where ?? 'page') !== 'page' || event.data.scene !== scene.id || ['superseded', 'proposed'].includes(event.data.status)) continue;
        for (const one of leftBy(event)) {
          const mine = last.get(slot(one));
          out.push({ subject: one.subject, about: one.about, plan: one.value, source: event.id, prose: mine?.value ?? null, scene: scene.id, ...(mine?.quote ? { quote: mine.quote } : {}), verdict: !mine ? 'missing' : said(mine.value) === said(one.value) ? 'agrees' : 'contradicts' });
        }
      }
    }
    for (const fact of facts) if (!met.has(fact.id)) out.push({ subject: fact.subject, about: fact.about, plan: fact.value, source: fact.id, prose: null, scene: null, verdict: 'not_yet' });
    return out;
  });
}

/** What the plan has happen in a scene that is written, and no accepted passage shows. */
export function notShown(model: Model): Array<{ event: string; scene: string; waiting: boolean }> {
  const links = linksByTarget(model);
  return model.all('event').filter((event) => (event.data.where ?? 'page') === 'page' && event.data.onPage !== false && event.data.scene && model.published(event.data.scene) && !['superseded', 'proposed', 'unknown', 'inferred'].includes(event.data.status) && !['optional', 'background', 'hidden', 'retired'].includes(event.data.coverage)).flatMap((event) => {
    const mine = (links.get(event.id) ?? []).filter((link) => link.scene === event.data.scene && ['depicts', 'transfers', 'reports', 'reveals_to_reader'].includes(link.relation) && link.validity === 'current');
    return mine.some((link) => link.qualifies) ? [] : [{ event: event.id, scene: String(event.data.scene), waiting: mine.some((link) => link.review === 'proposed') }];
  });
}

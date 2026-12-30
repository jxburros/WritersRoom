import { GENRES, type Expectation } from './craft/genres.js';
import { CATEGORIES, slugOf, unique, type Beat } from './craft/notation.js';
import { SHAPES } from './craft/shapes.js';
import { TECHNIQUES } from './craft/techniques.js';
import { sceneLinks, type LinkView } from './links.js';
import type { Model, SceneInfo } from './model.js';
import { wordCount } from './text.js';
import { asArray, compare, hashOf, isObject, RoomError, same } from './util.js';

/**
 * Points for interest. Tropes and techniques are worth points in categories
 * (tension, mystery, humor...). A passage that uses one is connected to the
 * scene like any other evidence, and counts once a reviewer has accepted it.
 * The project says how many points a scene should reach at each stage of the
 * story. All of it is arithmetic on reviewed connections; no model is called.
 *
 * It is off until a project turns it on. The values are a craft aid, not a law:
 * every one of them can be changed for a project.
 *
 * Three things decide what is wanted. The shape says how much, when, and may
 * name the beats of a path. Genres say what their readers come for. The
 * author's vision stands over both: what it rules out is not suggested, what
 * it turns up or down is, and only the author can change it.
 */

export { CATEGORIES, GENRES, SHAPES, TECHNIQUES };
export type { Beat };

export type Points = Record<string, number>;
export interface Bound { min?: number; max?: number }
export type Bounds = Record<string, Bound>;
export interface Technique { id: string; name: string; about: string; points: Points; group?: string; custom?: boolean }

export const TOTAL = 'total';
export interface Anchor { at: number; want: Bounds }
export interface Scoring {
  on: boolean;
  /** The shape or path it was taken from, and whether it was changed since. */
  preset?: string;
  adjusted: boolean;
  curve: Anchor[];
  beats: Beat[];
  /** guide: writers are told of the beats. follow: the manuscript is also checked for them. */
  path: Path;
  genres: string[];
  /** At most this many written scenes in a row without a point in the category. */
  every: Record<string, number>;
  categories: string[];
  techniques: Map<string, Technique>;
  repeat: { factor: number; window: number };
  scenes?: number;
  /** How much of what a shape asks for is really wanted. 1 is the shape as it is written down. */
  demand: number;
  /** What every scene should give of its people, its place and its world, whatever the shape says. */
  ground: Points;
  severity: 'block' | 'warning' | 'info';
}

export type Path = 'guide' | 'follow' | 'off';

/** A shape is a sketch of the least. A story is held to this much of it unless somebody says otherwise. */
export const DEMAND = 1.5;
/** People, place and world are owed everywhere, not at some stage of the story. */
export const GROUND: Points = { character: 2, setting: 2, world: 2 };
/** What a shape asks for is meant for a scene of about this many words. */
export const USUAL_SCENE = 2000;
/**
 * A scene is as long as it needs to be, and owes by its length: a page less
 * than a dozen pages do, though more to the page, since a short scene that is
 * worth having is dense.
 */
export const shareFor = (words: number): number => Math.min(2, Math.max(0.2, (words / USUAL_SCENE) ** 0.7));

export const WORLD_KINDS = ['modern', 'historical', 'future', 'altered', 'invented'] as const;
export type WorldKind = typeof WORLD_KINDS[number];
const WORLD_OF_GENRE: Record<string, WorldKind> = { fantasy: 'invented', cozy_fantasy: 'invented', progression_fantasy: 'invented', romantasy: 'invented', science_fiction: 'future', dystopian: 'future', historical: 'historical', western: 'historical', superhero: 'altered' };
/** What kind of world the story is set in: as the project says, or else as its genres make likely. Null if nobody has said. */
export function worldKind(model: Model): WorldKind | null {
  const project = model.project();
  if (project.world?.kind) return project.world.kind;
  for (const genre of asArray(project.scoring?.genres)) if (WORLD_OF_GENRE[String(genre)]) return WORLD_OF_GENRE[String(genre)]!;
  return null;
}
/** Only a world that is not the reader's own has to be explained to them. */
export const worldOwed = (model: Model): boolean => ![null, 'modern'].includes(worldKind(model));

const bad = (message: string): never => { throw new RoomError('invalid', message); };
const KEY = /^[a-z][a-z0-9_]{0,39}$/;
const key = (value: unknown, what: string): string => {
  const text = String(value ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
  return KEY.test(text) ? text : bad(`"${String(value).slice(0, 40)}" cannot be ${what}. Use letters, digits and _.`);
};
const amount = (value: unknown, what: string, most = 1000): number => {
  const number = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : NaN;
  return Number.isFinite(number) && Math.abs(number) <= most ? number : bad(`${what} is a number of at most ${most}.`);
};

/** What is wanted in each category: {tension: {min, max}}, or a number for the least, or [least, most]. */
export function normalizeBounds(input: unknown, categories: string[]): Bounds | undefined {
  if (input === undefined || input === null) return undefined;
  if (!isObject(input)) return bad('Points wanted are given by category, such as {"tension": {"min": 3, "max": 8}}.');
  const out: Bounds = {};
  for (const [name, given] of Object.entries(input)) {
    if (given === null || given === undefined) continue;
    const category = key(name, 'a category');
    if (category !== TOTAL && !categories.includes(category)) bad(`There is no category "${category}". These exist: ${categories.join(', ')}, and total for all of them together.`);
    const [min, max] = Array.isArray(given) ? given : isObject(given) ? [given.min, given.max] : [given, undefined];
    const bound: Bound = { ...(min === undefined || min === null ? {} : { min: amount(min, 'min') }), ...(max === undefined || max === null ? {} : { max: amount(max, 'max') }) };
    if (bound.min !== undefined && bound.max !== undefined && bound.min > bound.max) bad(`${category}: min is more than max.`);
    if (Object.keys(bound).length) out[category] = bound;
  }
  return Object.keys(out).length ? out : undefined;
}

/** The beats of a path: the whole list, or changes by id ({"midpoint": {"at": 0.45, "about": "..."}, "debate": false}). */
function normalizeBeats(input: unknown, old: Beat[]): Beat[] {
  const beat = (one: any, known?: Beat): Beat => {
    const name = typeof one?.name === 'string' && one.name.trim() ? one.name.trim().slice(0, 120) : known?.name ?? bad('A beat needs a name.');
    const place = one.at === undefined ? known?.at ?? bad(`The beat "${name}" needs at: where in the story it falls, from 0 to 1.`) : amount(one.at, `at of "${name}"`, 1);
    if (place < 0) bad('at runs from 0 to 1.');
    const about = typeof one.about === 'string' ? one.about.trim().slice(0, 1000) : known?.about ?? '';
    const optional = one.optional === undefined ? known?.optional : one.optional === true;
    return { id: known?.id ?? (one.id ? key(one.id, 'the id of a beat') : slugOf(name) || 'beat'), name, at: place, about, ...(optional ? { optional: true } : {}) };
  };
  let list: Beat[];
  if (Array.isArray(input)) list = input.map((one) => beat(one));
  else if (isObject(input)) {
    list = old.filter((one) => input[one.id] !== false && input[one.id] !== null).map((one) => (isObject(input[one.id]) ? beat(input[one.id], one) : one));
    for (const [id, one] of Object.entries(input)) if (isObject(one) && !old.some((known) => known.id === id)) list.push(beat({ ...one, id }));
  } else return bad('beats is a list of {name, at, about, optional}, or changes by id.');
  if (list.length > 60) bad('A path has at most 60 beats.');
  return unique(list.sort((a, b) => a.at - b.at));
}

/** The project's scoring as it is stored. What is not given stays; techniques are changed one by one. */
export function normalizeScoring(input: unknown, before?: unknown): Record<string, unknown> | undefined {
  if (input === undefined || input === null) return undefined;
  if (input === before) return before as Record<string, unknown>;
  const old: Record<string, any> = isObject(before) ? before : {};
  if (input === true || input === false) return normalizeScoring({ on: input }, before);
  const given: Record<string, any> = isObject(input) ? input : bad('Scoring is an object: preset, curve, beats, path, genres, every, techniques, categories, repeat, scenes, severity, on.');
  const custom = given.categories === undefined ? old.categories ?? [] : given.categories === null ? [] : Array.isArray(given.categories) ? [...new Set(given.categories.map((one: unknown) => key(one, 'a category')))].filter((one) => !CATEGORIES[one as string] && one !== TOTAL) : bad('categories is a list of names.');
  const categories = [...Object.keys(CATEGORIES), ...custom as string[]];
  let { curve, every, preset, beats, adjusted } = old;
  const three = SHAPES.get('three_act')!;
  if (given.preset !== undefined && given.preset !== null) {
    const found = SHAPES.get(String(given.preset));
    if (!found && given.preset !== 'custom') bad(`There is no shape "${String(given.preset).slice(0, 40)}". get_shapes lists them.`);
    // Naming the shape that is already in use does not undo what was changed in it. Asking for a reset does.
    if (found && (given.preset !== old.preset || given.reset === true)) ({ curve, every, beats } = found), adjusted = false;
    preset = given.preset;
  }
  if (!curve) ({ curve, every, beats } = { curve: three.curve, every: every ?? three.every, beats: given.curve === undefined ? three.beats : [] }), preset ??= given.curve === undefined ? 'three_act' : 'custom';
  const origin = SHAPES.get(String(preset));
  if (given.curve !== undefined) {
    if (!Array.isArray(given.curve)) bad('The curve is a list of places in the story: [{"at": 0, "want": {...}}, {"at": 1, "want": {...}}], where at runs from 0 (the first scene) to 1 (the last).');
    curve = given.curve.map((one: any) => { const place = amount(one?.at, 'at', 1); if (place < 0) bad('at runs from 0 to 1.'); return { at: place, want: normalizeBounds(one.want, categories) ?? {} }; }).sort((a: Anchor, b: Anchor) => a.at - b.at);
    if (new Set(curve.map((one: Anchor) => one.at)).size !== curve.length) bad('Two places on the curve have the same "at".');
  }
  if (given.beats !== undefined) beats = normalizeBeats(given.beats, beats ?? []);
  beats ??= origin?.beats ?? [];
  if (given.every !== undefined) {
    every = {};
    for (const [name, most] of Object.entries(given.every ?? {})) {
      const category = key(name, 'a category');
      if (!categories.includes(category)) bad(`There is no category "${category}".`);
      if (most !== null) every[category] = Math.max(1, Math.round(amount(most, `every.${category}`)));
    }
  }
  const techniques: Record<string, unknown> = { ...(old.techniques ?? {}) };
  if (given.techniques !== undefined) {
    if (!isObject(given.techniques)) bad('techniques are given by id: {"cliffhanger": {"points": {"tension": 4}}}. null puts one back as it was; false takes one out.');
    for (const [name, value] of Object.entries(given.techniques)) {
      const id = key(name, 'the id of a technique');
      if (value === null) { delete techniques[id]; continue; }
      if (value === false) { techniques[id] = { off: true }; continue; }
      const change: Record<string, any> = isObject(value) ? value : bad(`${id} needs its points, such as {"points": {"tension": 2}}.`);
      const known = isObject(techniques[id]) ? techniques[id] as Record<string, any> : {};
      if (change.off === true) { techniques[id] = { ...known, off: true }; continue; }
      const points: Points = {};
      for (const [category, value] of Object.entries(change.points ?? known.points ?? {})) {
        if (!categories.includes(category)) bad(`There is no category "${category.slice(0, 40)}". These exist: ${categories.join(', ')}. Add your own with categories.`);
        const worth = amount(value, `The points of ${id}`, 10);
        if (worth) points[category] = worth;
      }
      if (!Object.keys(points).length && !TECHNIQUES.some((one) => one.id === id)) bad(`${id} needs points in at least one category.`);
      const said = (value: unknown, most: number): string | undefined => (typeof value === 'string' && value.trim() ? value.trim().slice(0, most) : undefined);
      const label = said(change.name, 80) ?? known.name;
      const about = said(change.about, 300) ?? known.about;
      techniques[id] = { ...(label ? { name: label } : {}), ...(about ? { about } : {}), ...(change.points || known.points ? { points } : {}) };
    }
  }
  if (origin) adjusted = !same(curve, origin.curve) || !same(beats, origin.beats) || !same(every ?? {}, origin.every);
  const path = given.path ?? old.path ?? 'guide';
  if (!['guide', 'follow', 'off'].includes(path)) bad('path is guide (writers are told of the beats), follow (the manuscript is checked for them) or off.');
  const genres = given.genres === undefined ? old.genres ?? [] : [...new Set(asArray(given.genres).map((one) => key(one, 'a genre')))];
  for (const id of genres) if (!GENRES.some((one) => one.id === id)) bad(`There is no genre "${id}". These exist: ${GENRES.map((one) => one.id).join(', ')}.`);
  const repeat = given.repeat === undefined ? old.repeat : isObject(given.repeat) ? { factor: Math.min(1, Math.max(0, amount(given.repeat.factor ?? 0.5, 'repeat.factor'))), window: Math.max(0, Math.round(amount(given.repeat.window ?? 3, 'repeat.window'))) } : undefined;
  const scenes = given.scenes === undefined ? old.scenes : given.scenes ? Math.max(1, Math.round(amount(given.scenes, 'scenes', 10_000))) : undefined;
  const demand = given.demand === undefined ? old.demand : given.demand === null ? undefined : amount(given.demand, 'demand', 4);
  if (demand !== undefined && demand < 0.25) bad('demand is from 0.25 (a quarter of what the shape asks) to 4.');
  const ground = given.ground === undefined ? old.ground : given.ground === null ? undefined : Object.fromEntries(Object.entries(isObject(given.ground) ? given.ground : bad('ground is given by category, such as {"character": 3, "setting": 2, "world": 0}.')).map(([name, least]) => [categories.includes(name) ? name : bad(`There is no category "${name.slice(0, 40)}".`), Math.max(0, amount(least, `ground.${name}`))]));
  const severity = given.severity ?? old.severity;
  if (severity !== undefined && !['block', 'warning', 'info'].includes(severity)) bad('severity is block, warning or info.');
  return {
    on: given.on === undefined ? old.on ?? true : given.on === true, preset, ...(adjusted ? { adjusted: true } : {}), curve, beats, path, ...(genres.length ? { genres } : {}), every: every ?? {}, ...(custom.length ? { categories: custom } : {}), ...(Object.keys(techniques).length ? { techniques } : {}),
    ...(repeat ? { repeat } : {}), ...(scenes ? { scenes } : {}), ...(demand !== undefined ? { demand } : {}), ...(ground ? { ground } : {}), ...(severity ? { severity } : {}),
  };
}

export const categoriesOf = (project: Record<string, any>): string[] => [...new Set([...Object.keys(CATEGORIES), ...(Array.isArray(project.scoring?.categories) ? project.scoring.categories : [])])];

/** The library with a project's changes to it. */
export function techniquesIn(scoring: Record<string, any> | undefined): Map<string, Technique> {
  const techniques = new Map(TECHNIQUES.map((one) => [one.id, one]));
  for (const [id, change] of Object.entries((scoring?.techniques ?? {}) as Record<string, any>)) {
    if (change.off) { techniques.delete(id); continue; }
    const known = techniques.get(id);
    techniques.set(id, { id, name: change.name ?? known?.name ?? id.replace(/_/g, ' '), ...(known?.group ? { group: known.group } : { group: 'Your own' }), about: change.about ?? known?.about ?? '', points: change.points ?? known?.points ?? {}, custom: true });
  }
  return techniques;
}

// ---- what the author means ----

export interface Vision {
  statement?: string;
  tone: string[];
  /** Suggested first. */
  favor: string[];
  /** Never suggested, and reported if used. */
  avoid: string[];
  /** Has to be somewhere in the story by its end. */
  must: string[];
  /** Expectations of a genre that are broken on purpose, as "romance.together_at_the_end". */
  subverts: string[];
  /** Turns a category up or down against what the shape wants. 0: not at all in this story. */
  emphasis: Record<string, number>;
}

export function normalizeVision(input: unknown, before: unknown, scoring: Record<string, any> | undefined): Record<string, unknown> | undefined {
  if (input === undefined || input === null) return undefined;
  if (input === before) return before as Record<string, unknown>;
  const given: Record<string, any> = isObject(input) ? input : bad('The vision is an object: statement, tone, names, phrases, favor, avoid, must, subverts, emphasis.');
  const merged = { ...(isObject(before) ? before : {}), ...given };
  const known = techniquesIn(scoring);
  const list = (name: string): string[] => [...new Set(asArray(merged[name]).map((one) => {
    const id = key(one, 'a technique');
    // One that was taken out of the library since may stay where it was.
    return known.has(id) || !(name in given) ? id : bad(`${name}: there is no technique "${id}". get_points with catalog: true lists them.`);
  }))];
  const [favor, avoid, must] = [list('favor'), list('avoid'), list('must')];
  const both = avoid.find((id) => favor.includes(id) || must.includes(id));
  if (both) bad(`${both} cannot be both wanted and avoided.`);
  const subverts = [...new Set(asArray(merged.subverts).map(String))];
  for (const one of subverts) { const [genre, id] = one.split('.'); if (!GENRES.find((other) => other.id === genre)?.expects.some((other) => other.id === id)) bad(`There is no expectation "${one.slice(0, 80)}". get_shapes with a genre lists them.`); }
  const categories = [...new Set([...Object.keys(CATEGORIES), ...(scoring?.categories ?? [])])];
  const emphasis: Record<string, number> = {};
  for (const [category, times] of Object.entries(isObject(merged.emphasis) ? merged.emphasis : {})) {
    if (!categories.includes(category)) bad(`There is no category "${category.slice(0, 40)}".`);
    const value = times === null ? 1 : amount(times, `The emphasis on ${category}`, 3);
    if (value < 0) bad('An emphasis is from 0 (none of it) to 3 (three times as much).');
    if (value !== 1) emphasis[category] = value;
  }
  const statement = typeof merged.statement === 'string' && merged.statement.trim() ? merged.statement.trim().slice(0, 4000) : undefined;
  const tone = asArray(merged.tone).map((one) => String(one).trim().slice(0, 200)).filter(Boolean);
  const names = [...new Set(asArray(merged.names).map((one) => String(one).trim().slice(0, 200)).filter(Boolean))].slice(0, 1000);
  const phrases = [...new Set(asArray(merged.phrases).map((one) => String(one).trim().slice(0, 200)).filter(Boolean))].slice(0, 1000);
  const out = { ...(names.length ? { names } : {}), ...(phrases.length ? { phrases } : {}), ...(statement ? { statement } : {}), ...(tone.length ? { tone } : {}), ...(favor.length ? { favor } : {}), ...(avoid.length ? { avoid } : {}), ...(must.length ? { must } : {}), ...(subverts.length ? { subverts } : {}), ...(Object.keys(emphasis).length ? { emphasis } : {}) };
  return Object.keys(out).length ? out : undefined;
}

export const visionOf = (model: Model): Vision => ({ tone: [], favor: [], avoid: [], must: [], subverts: [], emphasis: {}, ...(model.project().vision ?? {}) });

/** The scoring in force. The catalogue is there also when no targets are set. */
export function scoringOf(model: Model): Scoring {
  return model.memo('points.scoring', () => {
    const data = model.project().scoring ?? {};
    const techniques = techniquesIn(data);
    return {
      on: data.on === true, adjusted: data.adjusted === true, beats: data.on === true ? data.beats ?? [] : [], path: data.path ?? 'guide', genres: data.on === true ? data.genres ?? [] : [], ...(data.preset ? { preset: data.preset } : {}), curve: data.on === true ? data.curve ?? [] : [], every: data.on === true ? data.every ?? {} : {}, categories: categoriesOf(model.project()), techniques,
      repeat: data.repeat ?? { factor: 0.5, window: 3 }, ...(data.scenes ? { scenes: data.scenes } : {}), severity: data.severity ?? 'warning',
      // A curve somebody wrote themselves already says what they want.
      demand: data.demand ?? (data.preset === 'custom' ? 1 : DEMAND), ground: data.on === true ? data.ground ?? (data.preset === 'custom' ? {} : GROUND) : {},
    };
  });
}

/** How far into its book a scene stands, from 0 to 1. A project that is not outlined to the end can say how many scenes it will have. */
export function positionOf(model: Model, scene: SceneInfo): number {
  const siblings = model.scenes().filter((one) => one.book === scene.book && one.placed === scene.placed);
  const count = Math.max(siblings.length, scoringOf(model).scenes ?? 0);
  return count > 1 ? siblings.indexOf(scene) / (count - 1) : 0;
}

/** The shape a book follows: its own, if it was given one, else the project's. */
export function shapeFor(model: Model, book: string | null): { name: string; curve: Anchor[]; beats: Beat[]; every: Record<string, number> } {
  const { on, preset, adjusted, curve, beats, every, path } = scoringOf(model);
  const own = on ? SHAPES.get(String(model.get(book)?.data.shape)) : undefined;
  const found = own ?? { curve, beats, every };
  const name = own?.name ?? `${SHAPES.get(String(preset))?.name ?? 'A shape of your own'}${adjusted ? ', adjusted' : ''}`;
  return { name, curve: found.curve, beats: path === 'off' ? [] : found.beats, every: found.every };
}

/** What a scene should reach: what the curve says for its place, and over that what is set for the scene itself. */
export function wantedFor(model: Model, scene: SceneInfo): Bounds {
  // A scene that the author wants as it is owes nobody any points.
  if (!scoringOf(model).on || scene.data.free === true) return {};
  const { curve } = shapeFor(model, scene.book);
  const { demand, ground } = scoringOf(model);
  const { emphasis } = visionOf(model);
  const text = model.published(scene.id);
  // Before there is text, what the planner thinks it will come to. A curve somebody wrote themselves is not touched.
  const words = text ? text.blocks.reduce((sum, block) => sum + wordCount(block.text), 0) : typeof scene.data.words === 'number' ? scene.data.words : USUAL_SCENE;
  const size = scoringOf(model).preset === 'custom' ? 1 : shareFor(words);
  const place = positionOf(model, scene);
  const out: Bounds = {};
  if (curve.length) {
    const after = curve.find((one) => one.at >= place) ?? curve[curve.length - 1]!;
    const before = [...curve].reverse().find((one) => one.at <= place) ?? curve[0]!;
    const way = after.at > before.at ? (place - before.at) / (after.at - before.at) : 0;
    const between = (a: number, b: number) => Math.round(a + (b - a) * way);
    for (const category of new Set([...Object.keys(before.want), ...Object.keys(after.want)])) {
      const [a, b] = [before.want[category] ?? {}, after.want[category] ?? {}];
      const min = between(a.min ?? 0, b.min ?? 0);
      // A ceiling that only one side has holds only at that side.
      const max = a.max !== undefined && b.max !== undefined ? between(a.max, b.max) : way === 0 ? a.max : way === 1 ? b.max : undefined;
      const bound: Bound = { ...(min > 0 ? { min } : {}), ...(max !== undefined ? { max } : {}) };
      const times = (emphasis[category] ?? 1) * demand;
      if (times === 0) continue;
      for (const edge of ['min', 'max'] as const) if (bound[edge] !== undefined) bound[edge] = Math.round(bound[edge]! * times);
      if (bound.min === 0) delete bound.min;
      if (Object.keys(bound).length) out[category] = bound;
    }
    for (const [category, amount] of Object.entries(ground)) {
      if (category === 'world' && !worldOwed(model)) continue;
      const least = Math.round(amount * demand * (emphasis[category] ?? 1));
      if (least <= (out[category]?.min ?? 0)) continue;
      const more = least - (out[category]?.min ?? 0);
      out[category] = { ...out[category], min: least };
      if (out[category].max !== undefined) out[category].max = Math.max(out[category].max!, least * 2);
      if (out[TOTAL]) out[TOTAL] = { ...(out[TOTAL].min !== undefined ? { min: out[TOTAL].min! + more } : {}), ...(out[TOTAL].max !== undefined ? { max: out[TOTAL].max! + more * 3 } : {}) };
    }
    if (size !== 1) for (const bound of Object.values(out)) { if (bound.min) bound.min = Math.max(1, Math.round(bound.min * size)); if (bound.max !== undefined) bound.max = Math.max(bound.min ?? 0, size > 1 ? Math.round(bound.max * size) : bound.max); }
    // What was turned up has to fit under the ceiling for everything together.
    const least = Object.entries(out).reduce((sum, [category, bound]) => sum + (category === TOTAL ? 0 : bound.min ?? 0), 0);
    if (out[TOTAL]?.max !== undefined && out[TOTAL].max < least * 1.25) out[TOTAL].max = Math.ceil(least * 1.25);
  }
  return { ...out, ...(scene.data.points ?? {}) };
}

export interface Use { technique: string; name: string; review: 'accepted' | 'proposed' | 'planned'; link?: LinkView; note?: string; block: number; start: number; end: number; factor: number; points: Points }
export interface ScenePoints {
  scene: string;
  position: number;
  written: boolean;
  want: Bounds;
  /** From accepted passages. This is what counts. */
  earned: Points;
  /** With what waits for a reviewer. */
  possible: Points;
  /** For a scene without text: what its planned techniques would bring. */
  planned: Points | null;
  uses: Use[];
  /** Planned for a scene that is written, and connected to no passage of it. */
  missing: string[];
}

const round = (value: number): number => Math.round(value * 10) / 10;

/**
 * Adds up a list of uses per scene in reading order. A technique used again
 * within the window is worth less each time, so that one trick cannot carry a
 * story. The same technique on overlapping words is one use, however often it
 * was recorded.
 */
function tally(scoring: Scoring, scenes: SceneInfo[], usesIn: (scene: string) => Use[]): Map<string, { sum: Points; uses: Use[] }> {
  const seen = new Map<string, number[]>();
  return new Map(scenes.map((scene) => {
    const uses: Use[] = [];
    const sum: Points = { [TOTAL]: 0 };
    for (const use of [...usesIn(scene.id)].sort((a, b) => compare(a.block, b.block) || compare(a.start, b.start) || compare(a.technique, b.technique) || compare(a.link?.id ?? '', b.link?.id ?? ''))) {
      if (uses.some((other) => other.link && use.link && other.technique === use.technique && other.block === use.block && other.start < use.end && use.start < other.end)) continue;
      const before = (seen.get(use.technique) ?? []).filter((index) => scene.index - index <= scoring.repeat.window).length;
      seen.set(use.technique, [...(seen.get(use.technique) ?? []), scene.index]);
      const factor = scoring.repeat.factor ** before;
      const points = Object.fromEntries(Object.entries(scoring.techniques.get(use.technique)?.points ?? {}).map(([category, worth]) => [category, round(worth * factor)]));
      for (const [category, worth] of Object.entries(points)) { sum[category] = round((sum[category] ?? 0) + worth); sum[TOTAL] = round(sum[TOTAL]! + worth); }
      uses.push({ ...use, factor, points });
    }
    return [scene.id, { sum, uses }];
  }));
}

/** The points of every scene. `sees` leaves out connections that the asker may not know of. */
export function storyPoints(model: Model, sees?: (link: LinkView) => boolean): Map<string, ScenePoints> {
  const build = (): Map<string, ScenePoints> => {
    const scoring = scoringOf(model);
    const scenes = model.scenes();
    const name = (id: string) => scoring.techniques.get(id)?.name ?? id.replace(/_/g, ' ');
    const found = new Map(scenes.map((scene) => {
      const order = new Map(model.blocks(scene.id).map((block, index) => [block.id, index]));
      return [scene.id, sceneLinks(model, scene.id).links.filter((link) => link.relation === 'uses_technique' && link.validity === 'current' && (link.qualifies || link.review === 'proposed') && (!sees || sees(link))).map((link): Use => ({
        technique: String(link.detail.technique), name: name(String(link.detail.technique)), review: link.qualifies ? 'accepted' : 'proposed', link, block: order.get(link.ranges[0]?.block ?? '') ?? 0, start: link.ranges[0]?.start ?? 0, end: link.ranges[0]?.end ?? 0, factor: 1, points: {},
      }))];
    }));
    const plannedIn = (scene: SceneInfo): Use[] => (Array.isArray(scene.data.techniques) ? scene.data.techniques : []).filter((one: { dropped?: string }) => !one.dropped).map((one: { technique: string; note?: string }, index: number): Use => ({ technique: one.technique, name: name(one.technique), review: 'planned', ...(one.note ? { note: one.note } : {}), block: index, start: 0, end: 0, factor: 1, points: {} }));
    const byId = new Map(scenes.map((scene) => [scene.id, scene]));
    const earned = tally(scoring, scenes, (id) => found.get(id)!.filter((use) => use.review === 'accepted'));
    const possible = tally(scoring, scenes, (id) => found.get(id)!);
    const planned = tally(scoring, scenes, (id) => (model.published(id) ? found.get(id)! : plannedIn(byId.get(id)!)));
    return new Map(scenes.map((scene) => {
      const written = Boolean(model.published(scene.id));
      const here = new Set(found.get(scene.id)!.map((use) => use.technique));
      return [scene.id, {
        scene: scene.id, position: positionOf(model, scene), written, want: wantedFor(model, scene), earned: earned.get(scene.id)!.sum, possible: possible.get(scene.id)!.sum, planned: written ? null : planned.get(scene.id)!.sum,
        uses: written ? possible.get(scene.id)!.uses : planned.get(scene.id)!.uses, missing: written ? [...new Set(plannedIn(scene).map((use) => use.technique))].filter((id) => !here.has(id)) : [],
      }];
    }));
  };
  return sees ? build() : model.memo('points.story', build);
}

export interface Gap { category: string; have: number; possible: number; min?: number; max?: number; state: 'short' | 'waiting' | 'over' }

/** Where a scene is outside what is wanted. "waiting": it would be enough if what is proposed were accepted. */
export function gapsOf(points: ScenePoints): Gap[] {
  const out: Gap[] = [];
  for (const [category, bound] of Object.entries(points.want)) {
    const have = (points.planned ?? points.earned)[category] ?? 0;
    const possible = (points.planned ?? points.possible)[category] ?? 0;
    const fits = (value: number) => (bound.min === undefined || value >= bound.min) && (bound.max === undefined || value <= bound.max);
    if (fits(have)) continue;
    out.push({ category, have, possible, ...bound, state: bound.max !== undefined && have > bound.max ? 'over' : fits(possible) ? 'waiting' : 'short' });
  }
  return out;
}

/** Techniques already used in or shortly before a scene, which bring less if used again. */
export function wornOut(model: Model, all: Map<string, ScenePoints>, scene: SceneInfo): string[] {
  const { window } = scoringOf(model).repeat;
  return [...new Set(model.scenes().filter((one) => one.index <= scene.index && scene.index - one.index <= window).flatMap((one) => all.get(one.id)?.uses.map((use) => use.technique) ?? []))];
}

/**
 * What would bring points where a scene is short. What the author favors comes
 * first and what the author rules out never comes. After that, what a genre of
 * this story still waits for, and what this story has used least: two scenes
 * with the same gap are not sent to the same trick.
 */
export function suggestionsFor(model: Model, all: Map<string, ScenePoints>, scene: SceneInfo, short: string[], most = 5): Record<string, string[]> {
  const worn = new Set(wornOut(model, all, scene));
  const { techniques } = scoringOf(model);
  const vision = visionOf(model);
  const none = Object.entries(vision.emphasis).filter(([, times]) => times === 0).map(([category]) => category);
  const used = new Map<string, number>();
  for (const one of all.values()) for (const use of one.uses) used.set(use.technique, (used.get(use.technique) ?? 0) + 1);
  const awaited = new Set(expectationsOf(model, all, scene.book).filter((one) => !one.met && !one.subverted && positionOf(model, scene) >= one.by - 0.25).flatMap((one) => one.any));
  const worth = (one: Technique, category: string) => one.points[category]! + (vision.favor.includes(one.id) ? 10 : 0) + (vision.must.includes(one.id) && !used.has(one.id) ? 5 : 0) + (awaited.has(one.id) ? 2 : 0) - Math.min(3, used.get(one.id) ?? 0);
  return Object.fromEntries(short.filter((category) => category !== TOTAL).map((category) => [category, [...techniques.values()]
    .filter((one) => (one.points[category] ?? 0) > 0 && !worn.has(one.id) && !vision.avoid.includes(one.id) && !none.some((other) => (one.points[other] ?? 0) > 0))
    .map((one) => ({ id: one.id, worth: worth(one, category), lot: hashOf([scene.id, category, one.id]) })).sort((a, b) => compare(b.worth, a.worth) || compare(a.lot, b.lot)).slice(0, most).map((one) => one.id)]));
}

// ---- the path, and what readers of the genre expect ----

export interface Landing { link: LinkView; accepted: boolean; scene: string; reading: number; block: number }
export interface BeatState extends Beat { book: string | null; /** The scene it is planned for, or falls to by its place. */ scene: string | null; planned: boolean; landings: Landing[]; state: 'landed' | 'waiting' | 'missing' | 'ahead' }

const booksOf = (model: Model): Array<string | null> => [...new Set(model.scenes().filter((scene) => scene.placed).map((scene) => scene.book))];
export const beatIds = (model: Model, book: string | null): string[] => shapeFor(model, book).beats.map((one) => one.id);

/** Every beat of every book: which scene it belongs to, and which passages land it. */
export function beatsOf(model: Model, sees?: (link: LinkView) => boolean): BeatState[] {
  const books = booksOf(model);
  return (books.length ? books : model.scenes().length ? [null] : []).flatMap((book) => {
    const scenes = model.scenes().filter((scene) => scene.book === book && (books.length ? scene.placed : true));
    const landed = scenes.flatMap((scene) => {
      const order = new Map(model.blocks(scene.id).map((block, index) => [block.id, index]));
      return sceneLinks(model, scene.id).links.filter((link) => link.relation === 'lands_beat' && link.validity === 'current' && (link.qualifies || link.review === 'proposed') && (!sees || sees(link)))
        .map((link): Landing => ({ link, accepted: link.qualifies, scene: scene.id, reading: scene.index, block: order.get(link.ranges[0]?.block ?? '') ?? 0 }));
    });
    return shapeFor(model, book).beats.map((beat): BeatState => {
      const planned = scenes.find((scene) => (scene.data.beats ?? []).includes(beat.id));
      const near = planned ?? [...scenes].sort((a, b) => compare(Math.abs(positionOf(model, a) - beat.at), Math.abs(positionOf(model, b) - beat.at)) || compare(a.index, b.index))[0];
      const landings = landed.filter((one) => one.link.detail.beat === beat.id).sort((a, b) => compare(a.reading, b.reading) || compare(a.block, b.block));
      return { ...beat, book, scene: near?.id ?? null, planned: Boolean(planned), landings, state: landings.some((one) => one.accepted) ? 'landed' : landings.length ? 'waiting' : near && model.published(near.id) ? 'missing' : 'ahead' };
    });
  });
}

export interface ExpectationState extends Expectation { genre: string; key: string; book: string | null; met: boolean; waiting: boolean; subverted: boolean; /** The scene by whose end it should have been met. */ scene: string | null; due: boolean }

export function expectationsOf(model: Model, all: Map<string, ScenePoints>, book?: string | null): ExpectationState[] {
  const { genres, on } = scoringOf(model);
  if (!on || !genres.length) return [];
  const { subverts } = visionOf(model);
  return booksOf(model).filter((one) => book === undefined || one === book).flatMap((one) => {
    const scenes = model.scenes().filter((scene) => scene.book === one && scene.placed);
    const uses = scenes.flatMap((scene) => (all.get(scene.id)?.uses ?? []).filter((use) => use.link).map((use) => ({ use, position: positionOf(model, scene) })));
    return genres.flatMap((genre) => GENRES.find((other) => other.id === genre)?.expects.map((expected): ExpectationState => {
      const mine = uses.filter(({ use, position }) => expected.any.includes(use.technique) && position >= expected.from - 0.001).map(({ use }) => use);
      const by = scenes.find((scene) => positionOf(model, scene) >= expected.by - 0.001);
      return { ...expected, genre, key: `${genre}.${expected.id}`, book: one, met: mine.some((use) => use.review === 'accepted'), waiting: mine.length > 0, subverted: subverts.includes(`${genre}.${expected.id}`), scene: by?.id ?? null, due: Boolean(by && model.published(by.id)) };
    }) ?? []);
  });
}

export interface Drought { category: string; scene: string; since: number; most: number; waiting: boolean }

/** How long each category may stay away: the shape's word and that of every genre, the stricter one, without what the author wants none of. */
export function everyFor(model: Model, book: string | null): Record<string, number> {
  const out = { ...shapeFor(model, book).every };
  for (const id of scoringOf(model).genres) for (const [category, most] of Object.entries(GENRES.find((one) => one.id === id)?.every ?? {})) out[category] = Math.min(out[category] ?? Infinity, most);
  for (const [category, times] of Object.entries(visionOf(model).emphasis)) if (times === 0) delete out[category];
  return out;
}

/** Runs of written scenes without a point in a category that is meant to come back every so often. One per run, at the scene where it became too long. */
export function droughts(model: Model, all: Map<string, ScenePoints>): Drought[] {
  const out: Drought[] = [];
  if (!scoringOf(model).on) return out;
  const books = [...new Set(model.scenes().map((scene) => scene.book))];
  for (const [book, category, most] of books.flatMap((book) => Object.entries(everyFor(model, book)).map(([category, most]) => [book, category, most] as const))) {
    let run: ScenePoints[] = [];
    for (const scene of model.scenes()) {
      const points = all.get(scene.id)!;
      if (scene.book !== book || !points.written) continue;
      // A scene that owes nothing breaks no run and adds to none.
      if (scene.data.free === true && !((points.earned[category] ?? 0) > 0)) continue;
      if ((points.earned[category] ?? 0) > 0) { run = []; continue; }
      run.push(points);
      if (run.length === most + 1) out.push({ category, scene: scene.id, since: run.length, most, waiting: run.some((one) => (one.possible[category] ?? 0) > 0) });
    }
  }
  return out;
}

export const boundWords = (bound: Bound): string => (bound.min !== undefined && bound.max !== undefined ? `${bound.min} to ${bound.max}` : bound.min !== undefined ? `at least ${bound.min}` : `at most ${bound.max}`);
export const pointsWords = (points: Points): string => Object.entries(points).filter(([, value]) => value).map(([category, value]) => `${category} ${value}`).join(', ');

/** What the author means with this story, for everybody who works on it. */
export function visionBrief(model: Model, scene?: SceneInfo): string {
  const vision = visionOf(model);
  const { techniques } = scoringOf(model);
  const named = (ids: string[]) => ids.map((id) => techniques.get(id)?.name ?? id.replace(/_/g, ' ')).join(', ');
  const [up, down, none] = [Object.entries(vision.emphasis).filter(([, times]) => times > 1), Object.entries(vision.emphasis).filter(([, times]) => times < 1 && times > 0), Object.entries(vision.emphasis).filter(([, times]) => times === 0)].map((list) => list.map(([category]) => category).join(', '));
  const broken = vision.subverts.map((one) => { const [genre, id] = one.split('.'); return `${GENRES.find((other) => other.id === genre)?.expects.find((other) => other.id === id)?.name ?? one} (${genre})`; });
  const lines = [
    vision.statement ?? '', vision.tone.length ? `Tone: ${vision.tone.join('; ')}.` : '', vision.favor.length ? `The author likes to use: ${named(vision.favor)}.` : '', vision.must.length ? `Has to be somewhere in the story: ${named(vision.must)}.` : '',
    vision.avoid.length ? `Never use: ${named(vision.avoid)}.` : '', up ? `More than usual of: ${up}.` : '', down ? `Less than usual of: ${down}.` : '', none ? `None at all of: ${none}.` : '',
    broken.length ? `What readers of the genre expect and this story breaks on purpose: ${broken.join('; ')}. Do not mend it.` : '', scene?.data.intent ? `What the author means with this scene: ${scene.data.intent}` : '', scene?.data.free === true ? 'The author wants this scene as it is meant and not measured. No points are asked of it.' : '',
  ].filter(Boolean);
  return lines.length ? `${lines.join('\n')}\nThis comes before any shape, genre or number. Where they disagree, follow this and say so as a deviation.` : '';
}

/** What a writer is told before drafting. */
export function pointsBrief(model: Model, all: Map<string, ScenePoints>, scene: SceneInfo): string {
  const points = all.get(scene.id);
  if (!points || !scoringOf(model).on) return '';
  const wanted = Object.entries(points.want).map(([category, bound]) => `${category} ${boundWords(bound)}`);
  const path = beatsOf(model).filter((one) => one.book === scene.book);
  const here = path.filter((one) => one.scene === scene.id);
  const next = path.find((one) => (model.scene(one.scene)?.index ?? 0) > scene.index);
  const last = [...path].reverse().find((one) => (model.scene(one.scene)?.index ?? 0) < scene.index);
  const waiting = expectationsOf(model, all, scene.book).filter((one) => !one.met && !one.subverted && points.position >= one.by - 0.2);
  if (!wanted.length && !points.uses.length && !here.length && !waiting.length) return '';
  const { techniques } = scoringOf(model);
  const planned = ((scene.data.techniques ?? []) as Array<{ technique: string; note?: string; dropped?: string }>).filter((one) => !one.dropped);
  const worn = wornOut(model, all, scene);
  const short = Object.entries(points.want).filter(([, bound]) => (bound.min ?? 0) > 0).map(([category]) => category);
  const ideas = Object.entries(suggestionsFor(model, all, scene, short));
  return [
    `This scene is ${Math.round(points.position * 100)}% of the way through the story. It is as long as it needs to be, and what is asked follows its length: ${points.written ? 'for the text it has' : `for ${typeof scene.data.words === 'number' ? scene.data.words : `about ${USUAL_SCENE}`} words`}, it should reach: ${wanted.join('; ') || 'nothing in particular'}.`,
    path.length ? `${here.length ? `On the path (${shapeFor(model, scene.book).name}) this scene is ${here.map((one) => `"${one.name}" [${one.id}]: ${one.about}`).join('; and ')}.` : `On the path (${shapeFor(model, scene.book).name}) no beat falls on this scene.`}${last ? ` Before it: "${last.name}".` : ''}${next ? ` After it: "${next.name}", ${next.about}.` : ''}${here.length ? ` Connect the passage that does it with relation "lands_beat" and beat.${scoringOf(model).path === 'follow' ? ' The author wants the path followed.' : ' The path is a guide.'}` : ''}` : '',
    waiting.length ? `Readers of the genre still wait for: ${waiting.map((one) => `${one.name} (${one.genre}, by about ${Math.round(one.by * 100)}%: one of ${one.any.join(', ')})`).join('; ')}.` : '',
    points.written ? `It has now: ${pointsWords(points.earned) || 'nothing'}${JSON.stringify(points.earned) === JSON.stringify(points.possible) ? '' : `; if what waits for review is accepted: ${pointsWords(points.possible)}`}.` : '',
    planned.length ? `Planned for it, and each has to be done by a passage that a reviewer accepts, or the scene is not published: ${planned.map((one) => `${one.technique} (${pointsWords(techniques.get(one.technique)?.points ?? {})})${one.note ? `, ${one.note}` : ''}`).join('; ')}.` : '',
    ideas.length ? `What would bring it, and was not used lately: ${ideas.map(([category, ids]) => `${category}: ${ids.map((id) => `${id} (${pointsWords(techniques.get(id)!.points)})`).join(', ')}`).join('; ')}.` : '',
    worn.length ? `Used here or just before, so worth less again: ${worn.join(', ')}.` : '',
    'Connect each passage that does one with relation "uses_technique" and technique. Use one because the scene wants it, never to fill a number; if the scene is right without it, say so as a deviation.',
  ].filter(Boolean).join('\n');
}

import { sceneLinks, type LinkView } from './links.js';
import type { Model, SceneInfo } from './model.js';
import { compare, isObject, RoomError, same } from './util.js';

/**
 * Points for interest. Tropes and techniques are worth points in categories
 * (tension, mystery, humor...). A passage that uses one is connected to the
 * scene like any other evidence, and counts once a reviewer has accepted it.
 * The project says how many points a scene should reach at each stage of the
 * story. All of it is arithmetic on reviewed connections; no model is called.
 *
 * It is off until a project turns it on. The values are a craft aid, not a law:
 * every one of them can be changed for a project.
 */

export type Points = Record<string, number>;
export interface Bound { min?: number; max?: number }
export type Bounds = Record<string, Bound>;
export interface Technique { id: string; name: string; about: string; points: Points; custom?: boolean }

export const TOTAL = 'total';
export const CATEGORIES: Record<string, string> = {
  tension: 'something can go wrong, and the reader feels it', mystery: 'something the reader wants to know', emotion: 'something is felt', surprise: 'something the reader did not see coming',
  momentum: 'the story pulls forward', humor: 'something is funny', romance: 'attraction, and what stands in its way', wonder: 'something new, strange or beautiful',
};

const T = (id: string, points: Points, about: string): Technique => ({ id, name: id.replace(/_/g, ' '), points, about });
export const TECHNIQUES: Technique[] = [
  T('ticking_clock', { tension: 4, momentum: 2 }, 'a deadline the characters may miss'),
  T('raised_stakes', { tension: 3, momentum: 2 }, 'there is suddenly more to lose'),
  T('setback', { tension: 3, momentum: 1 }, 'an attempt fails and leaves things worse'),
  T('confrontation', { tension: 3, emotion: 2 }, 'two people face what stands between them'),
  T('hard_choice', { tension: 3, emotion: 3 }, 'every option costs something that matters'),
  T('dramatic_irony', { tension: 3, humor: 1 }, 'the reader knows what a character does not'),
  T('narrow_escape', { tension: 3, momentum: 3 }, 'danger is avoided at the last moment'),
  T('subtext', { tension: 2, emotion: 1 }, 'what is said is not what is meant'),
  T('cliffhanger', { tension: 3, momentum: 3, mystery: 1 }, 'a break at the moment of greatest uncertainty'),
  T('chase', { momentum: 4, tension: 2 }, 'pursuit'),
  T('fight', { tension: 3, momentum: 3 }, 'open physical conflict'),
  T('in_medias_res', { momentum: 3, mystery: 1 }, 'the scene opens in the middle of things'),
  T('plan_goes_wrong', { surprise: 2, tension: 2, momentum: 2 }, 'the plan the reader knows about breaks'),
  T('open_question', { mystery: 3, momentum: 1 }, 'a question is raised and left open'),
  T('planted_clue', { mystery: 3 }, 'a detail that will matter, in plain sight'),
  T('red_herring', { mystery: 3, surprise: 1 }, 'a detail that points the wrong way'),
  T('foreshadowing', { mystery: 2, tension: 1 }, 'a hint of what is to come'),
  T('kept_secret', { mystery: 2, tension: 2 }, 'somebody visibly holds something back'),
  T('unreliable_narrator', { mystery: 3, surprise: 1 }, 'reason to doubt who is telling this'),
  T('prophecy', { mystery: 2, wonder: 2 }, 'a promise or warning about the future'),
  T('plot_twist', { surprise: 5, momentum: 1 }, 'what the reader took for granted turns out false'),
  T('reversal', { surprise: 3, momentum: 2 }, 'fortunes or power change hands'),
  T('reveal', { surprise: 3, emotion: 1 }, 'something hidden comes out'),
  T('false_victory', { surprise: 2, tension: 2 }, 'a win that is not one'),
  T('unexpected_ally', { surprise: 2, emotion: 1 }, 'help from where it was not looked for'),
  T('betrayal', { emotion: 3, surprise: 3, tension: 1 }, 'trust is broken'),
  T('payoff', { emotion: 2, surprise: 2 }, 'something set up earlier comes good'),
  T('callback', { emotion: 1, humor: 1 }, 'an earlier line or image returns with new meaning'),
  T('sacrifice', { emotion: 5 }, 'somebody gives up what they need for somebody else'),
  T('loss', { emotion: 4 }, 'somebody or something is gone'),
  T('confession', { emotion: 3, surprise: 1 }, 'somebody says what they have been hiding'),
  T('vulnerability', { emotion: 3 }, 'a guarded person lets it show'),
  T('reunion', { emotion: 3 }, 'people parted meet again'),
  T('reconciliation', { emotion: 3 }, 'a breach is mended'),
  T('quiet_moment', { emotion: 2, tension: -2 }, 'a breather that lets things sink in; it lowers tension'),
  T('comic_relief', { humor: 3, tension: -1 }, 'a laugh that lets the pressure out'),
  T('banter', { humor: 2, momentum: 1 }, 'quick talk with an edge of play'),
  T('running_gag', { humor: 2 }, 'a joke that comes back changed'),
  T('fish_out_of_water', { humor: 2, wonder: 1 }, 'somebody where they do not know the rules'),
  T('misunderstanding', { humor: 2, tension: 1 }, 'two people talk about different things'),
  T('slow_burn', { romance: 3, tension: 1 }, 'attraction that nobody acts on yet'),
  T('forced_proximity', { romance: 2, tension: 1 }, 'two people who cannot get away from each other'),
  T('enemies_to_lovers', { romance: 3, tension: 2 }, 'hostility that is turning into something else'),
  T('declaration', { romance: 4, emotion: 2 }, 'love is spoken or shown'),
  T('sense_of_wonder', { wonder: 4 }, 'the reader is shown something astonishing'),
  T('world_reveal', { wonder: 3, mystery: 1 }, 'the world turns out larger or stranger than it seemed'),
];

export interface Anchor { at: number; want: Bounds }
export interface Scoring {
  on: boolean;
  preset?: string;
  curve: Anchor[];
  /** At most this many written scenes in a row without a point in the category. */
  every: Record<string, number>;
  categories: string[];
  techniques: Map<string, Technique>;
  repeat: { factor: number; window: number };
  scenes?: number;
  severity: 'block' | 'warning' | 'info';
}

const at = (place: number, want: Record<string, [number, number?]>): Anchor => ({ at: place, want: Object.fromEntries(Object.entries(want).map(([key, [min, max]]) => [key, { min, ...(max === undefined ? {} : { max }) }])) });

/** Starting points, to be changed. Bounds between two places on the curve are drawn in a straight line. */
export const PRESETS: Record<string, { says: string; curve: Anchor[]; every: Record<string, number> }> = {
  three_act: {
    says: 'Rises to the middle, dips, peaks near the end and settles', every: { mystery: 4, humor: 6 },
    curve: [at(0, { total: [5, 14], mystery: [2], momentum: [1] }), at(0.25, { total: [7, 16], tension: [3] }), at(0.5, { total: [9, 18], tension: [3], surprise: [2] }), at(0.75, { total: [7, 16], tension: [3], emotion: [3] }), at(0.9, { total: [12, 24], tension: [5], momentum: [3], emotion: [2] }), at(1, { total: [5, 14], tension: [0, 5], emotion: [4] })],
  },
  page_turner: {
    says: 'High tension and momentum from the first scene on', every: { surprise: 3, mystery: 3, humor: 6 },
    curve: [at(0, { total: [8, 18], tension: [3], momentum: [2] }), at(0.5, { total: [10, 20], tension: [4], momentum: [2] }), at(0.9, { total: [14, 28], tension: [6], momentum: [4] }), at(1, { total: [6, 16], emotion: [3] })],
  },
  slow_burn: {
    says: 'Quiet at first, with pressure that never lets go', every: { tension: 3, mystery: 3 },
    curve: [at(0, { total: [3, 9], mystery: [2] }), at(0.5, { total: [5, 12], tension: [2], emotion: [1] }), at(0.85, { total: [10, 22], tension: [5], emotion: [3] }), at(1, { total: [4, 12], emotion: [3] })],
  },
  mystery: {
    says: 'A question always open, and an answer that surprises', every: { surprise: 4, humor: 6 },
    curve: [at(0, { total: [5, 14], mystery: [3] }), at(0.5, { total: [7, 16], mystery: [4], tension: [2] }), at(0.8, { total: [8, 18], mystery: [3], tension: [3] }), at(0.95, { total: [10, 24], surprise: [4], tension: [3] }), at(1, { total: [4, 12], emotion: [2] })],
  },
  romance: {
    says: 'Attraction builds, breaks and comes good', every: { romance: 2, humor: 3 },
    curve: [at(0, { total: [5, 14], romance: [1], humor: [1] }), at(0.5, { total: [7, 16], romance: [3], emotion: [2] }), at(0.8, { total: [8, 18], emotion: [5], tension: [3] }), at(1, { total: [7, 18], romance: [4], emotion: [3] })],
  },
  steady: {
    says: 'The same demand on every scene, for episodes and comedies', every: { surprise: 4, humor: 3, emotion: 3 },
    curve: [at(0, { total: [6, 16] }), at(1, { total: [6, 16] })],
  },
};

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

/** The project's scoring as it is stored. What is not given stays; techniques are changed one by one. */
export function normalizeScoring(input: unknown, before?: unknown): Record<string, unknown> | undefined {
  if (input === undefined || input === null) return undefined;
  if (input === before) return before as Record<string, unknown>;
  const old: Record<string, any> = isObject(before) ? before : {};
  if (input === true || input === false) return { ...(old.curve ? old : { ...old, preset: 'three_act', curve: PRESETS.three_act!.curve, every: PRESETS.three_act!.every }), on: input };
  const given: Record<string, any> = isObject(input) ? input : bad('Scoring is an object: preset, curve, every, techniques, categories, repeat, scenes, severity, on.');
  const custom = given.categories === undefined ? old.categories ?? [] : given.categories === null ? [] : Array.isArray(given.categories) ? [...new Set(given.categories.map((one: unknown) => key(one, 'a category')))].filter((one) => !CATEGORIES[one as string] && one !== TOTAL) : bad('categories is a list of names.');
  const categories = [...Object.keys(CATEGORIES), ...custom as string[]];
  let { curve, every, preset } = old;
  if (given.preset !== undefined && given.preset !== null && (given.preset !== old.preset || given.curve === undefined)) {
    const found = Object.hasOwn(PRESETS, String(given.preset)) ? PRESETS[String(given.preset)] : undefined;
    if (found) {
      // Naming the shape that is already in use does not undo what was changed in it.
      if (given.preset !== old.preset) ({ curve, every } = found);
      preset = given.preset;
    } else if (given.preset !== 'custom') bad(`There is no preset "${String(given.preset).slice(0, 40)}". These exist: ${Object.keys(PRESETS).join(', ')}.`);
  }
  if (given.curve !== undefined) {
    if (!Array.isArray(given.curve)) bad('The curve is a list of places in the story: [{"at": 0, "want": {...}}, {"at": 1, "want": {...}}], where at runs from 0 (the first scene) to 1 (the last).');
    curve = given.curve.map((one: any) => { const place = amount(one?.at, 'at', 1); if (place < 0) bad('at runs from 0 to 1.'); return { at: place, want: normalizeBounds(one.want, categories) ?? {} }; }).sort((a: Anchor, b: Anchor) => a.at - b.at);
    if (new Set(curve.map((one: Anchor) => one.at)).size !== curve.length) bad('Two places on the curve have the same "at".');
    if (!same(curve, PRESETS[String(preset)]?.curve)) preset = 'custom';
  }
  if (!curve) ({ curve, every } = { curve: PRESETS.three_act!.curve, every: every ?? PRESETS.three_act!.every }), preset = 'three_act';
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
  const repeat = given.repeat === undefined ? old.repeat : isObject(given.repeat) ? { factor: Math.min(1, Math.max(0, amount(given.repeat.factor ?? 0.5, 'repeat.factor'))), window: Math.max(0, Math.round(amount(given.repeat.window ?? 3, 'repeat.window'))) } : undefined;
  const scenes = given.scenes === undefined ? old.scenes : given.scenes ? Math.max(1, Math.round(amount(given.scenes, 'scenes', 10_000))) : undefined;
  const severity = given.severity ?? old.severity;
  if (severity !== undefined && !['block', 'warning', 'info'].includes(severity)) bad('severity is block, warning or info.');
  return {
    on: given.on === undefined ? old.on ?? true : given.on === true, preset, curve, every: every ?? {}, ...(custom.length ? { categories: custom } : {}), ...(Object.keys(techniques).length ? { techniques } : {}),
    ...(repeat ? { repeat } : {}), ...(scenes ? { scenes } : {}), ...(severity ? { severity } : {}),
  };
}

export const categoriesOf = (project: Record<string, any>): string[] => [...Object.keys(CATEGORIES), ...(Array.isArray(project.scoring?.categories) ? project.scoring.categories : [])];

/** The scoring in force. The catalogue is there also when no targets are set. */
export function scoringOf(model: Model): Scoring {
  return model.memo('points.scoring', () => {
    const data = model.project().scoring ?? {};
    const techniques = new Map(TECHNIQUES.map((one) => [one.id, one]));
    for (const [id, change] of Object.entries((data.techniques ?? {}) as Record<string, any>)) {
      if (change.off) { techniques.delete(id); continue; }
      const known = techniques.get(id);
      techniques.set(id, { id, name: change.name ?? known?.name ?? id.replace(/_/g, ' '), about: change.about ?? known?.about ?? '', points: change.points ?? known?.points ?? {}, custom: true });
    }
    return {
      on: data.on === true, ...(data.preset ? { preset: data.preset } : {}), curve: data.on === true ? data.curve ?? [] : [], every: data.on === true ? data.every ?? {} : {}, categories: categoriesOf(model.project()), techniques,
      repeat: data.repeat ?? { factor: 0.5, window: 3 }, ...(data.scenes ? { scenes: data.scenes } : {}), severity: data.severity ?? 'warning',
    };
  });
}

/** How far into its book a scene stands, from 0 to 1. A project that is not outlined to the end can say how many scenes it will have. */
export function positionOf(model: Model, scene: SceneInfo): number {
  const siblings = model.scenes().filter((one) => one.book === scene.book && one.placed === scene.placed);
  const count = Math.max(siblings.length, scoringOf(model).scenes ?? 0);
  return count > 1 ? siblings.indexOf(scene) / (count - 1) : 0;
}

/** What a scene should reach: what the curve says for its place, and over that what is set for the scene itself. */
export function wantedFor(model: Model, scene: SceneInfo): Bounds {
  const { on, curve } = scoringOf(model);
  if (!on) return {};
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
      if (Object.keys(bound).length) out[category] = bound;
    }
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
    const plannedIn = (scene: SceneInfo): Use[] => (Array.isArray(scene.data.techniques) ? scene.data.techniques : []).map((one: { technique: string; note?: string }, index: number): Use => ({ technique: one.technique, name: name(one.technique), review: 'planned', ...(one.note ? { note: one.note } : {}), block: index, start: 0, end: 0, factor: 1, points: {} }));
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

/** What would bring points where a scene is short, best first, leaving out what was used lately. */
export function suggestionsFor(model: Model, all: Map<string, ScenePoints>, scene: SceneInfo, short: string[], most = 4): Record<string, string[]> {
  const worn = new Set(wornOut(model, all, scene));
  const { techniques } = scoringOf(model);
  return Object.fromEntries(short.filter((category) => category !== TOTAL).map((category) => [category, [...techniques.values()].filter((one) => (one.points[category] ?? 0) > 0 && !worn.has(one.id)).sort((a, b) => compare(b.points[category]!, a.points[category]!) || compare(a.id, b.id)).slice(0, most).map((one) => one.id)]));
}

export interface Drought { category: string; scene: string; since: number; most: number; waiting: boolean }

/** Runs of written scenes without a point in a category that is meant to come back every so often. One per run, at the scene where it became too long. */
export function droughts(model: Model, all: Map<string, ScenePoints>): Drought[] {
  const out: Drought[] = [];
  for (const [category, most] of Object.entries(scoringOf(model).every)) {
    let run: ScenePoints[] = [];
    let book: string | null | undefined;
    for (const scene of model.scenes()) {
      const points = all.get(scene.id)!;
      if (!points.written) continue;
      if (scene.book !== book) { run = []; book = scene.book; }
      if ((points.earned[category] ?? 0) > 0) { run = []; continue; }
      run.push(points);
      if (run.length === most + 1) out.push({ category, scene: scene.id, since: run.length, most, waiting: run.some((one) => (one.possible[category] ?? 0) > 0) });
    }
  }
  return out;
}

export const boundWords = (bound: Bound): string => (bound.min !== undefined && bound.max !== undefined ? `${bound.min} to ${bound.max}` : bound.min !== undefined ? `at least ${bound.min}` : `at most ${bound.max}`);
export const pointsWords = (points: Points): string => Object.entries(points).filter(([, value]) => value).map(([category, value]) => `${category} ${value}`).join(', ');

/** What a writer is told before drafting. */
export function pointsBrief(model: Model, all: Map<string, ScenePoints>, scene: SceneInfo): string {
  const points = all.get(scene.id);
  if (!points || !scoringOf(model).on) return '';
  const wanted = Object.entries(points.want).map(([category, bound]) => `${category} ${boundWords(bound)}`);
  if (!wanted.length && !points.uses.length) return '';
  const { techniques } = scoringOf(model);
  const planned = (scene.data.techniques ?? []) as Array<{ technique: string; note?: string }>;
  const worn = wornOut(model, all, scene);
  const short = Object.entries(points.want).filter(([, bound]) => (bound.min ?? 0) > 0).map(([category]) => category);
  const ideas = Object.entries(suggestionsFor(model, all, scene, short));
  return [
    `This scene is ${Math.round(points.position * 100)}% of the way through the story. It should reach: ${wanted.join('; ') || 'nothing in particular'}.`,
    points.written ? `It has now: ${pointsWords(points.earned) || 'nothing'}${JSON.stringify(points.earned) === JSON.stringify(points.possible) ? '' : `; if what waits for review is accepted: ${pointsWords(points.possible)}`}.` : '',
    planned.length ? `Planned for it: ${planned.map((one) => `${one.technique} (${pointsWords(techniques.get(one.technique)?.points ?? {})})${one.note ? `, ${one.note}` : ''}`).join('; ')}.` : '',
    ideas.length ? `What would bring it, and was not used lately: ${ideas.map(([category, ids]) => `${category}: ${ids.map((id) => `${id} (${pointsWords(techniques.get(id)!.points)})`).join(', ')}`).join('; ')}.` : '',
    worn.length ? `Used here or just before, so worth less again: ${worn.join(', ')}.` : '',
    'Connect each passage that does one with relation "uses_technique" and technique. Use one because the scene wants it, never to fill a number; if the scene is right without it, say so as a deviation.',
  ].filter(Boolean).join('\n');
}

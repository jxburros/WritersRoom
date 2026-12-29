import { linksByTarget, type LinkView } from './links.js';
import type { Model } from './model.js';
import type { Version } from './state.js';
import { asArray, compare } from './util.js';

/**
 * What happens, whether or not anybody reads it. A story is larger than its
 * scenes: people act between them, and most of what matters was done before
 * the first one. An event says where it stands to the page (in a scene, out of
 * sight while the story runs, or before it began), which subplots it moves, and
 * when the reader is to learn of it. From that a subplot can be followed step
 * by step, and it shows when one has stood still.
 */

export const WHERE = ['page', 'offstage', 'backstory'] as const;
export type Where = typeof WHERE[number];
/** Besides a scene: the reader never learns of it, or will in a part that is not outlined yet. */
export const LEARNED = ['never', 'later'] as const;
export const DEFAULT_QUIET = 2;
const TELLS = new Set(['depicts', 'reports', 'reveals_to_reader', 'transfers']);
const MOVES = new Set(['sets_up', 'advances', 'complicates', 'pays_off']);
const CARRIERS = new Set(['subplot', 'thread', 'arc', 'promise']);

export const whereOf = (data: Record<string, any>): Where => data.where ?? (data.onPage === false ? 'offstage' : 'page');

export interface Step {
  id: string;
  where: Where;
  /** The scene it happens in, or during. */
  scene: string | null;
  /** Its place in the order things happen: backstory by its time, then scene by scene. */
  order: number[];
  threads: string[];
  learned: string | null;
  /** The first reviewed passage that lets the reader know. */
  told: { scene: string; link: string } | null;
  /** known: the reader knows. waiting: they will, and it is not time yet. overdue: they should by now. early: they were told too soon. open: nobody has said whether they ever do. */
  state: 'known' | 'waiting' | 'overdue' | 'early' | 'never' | 'open';
}

const numberOf = (time: any): number | null => { const at = time?.start ?? time?.at; return typeof at === 'number' ? at : null; };

/** Every event in the order it happens, seen and unseen. */
export function plotLine(model: Model, sees?: (link: LinkView) => boolean): Step[] {
  const build = (): Step[] => {
    const links = linksByTarget(model);
    const scenes = model.scenes();
    const written = scenes.filter((scene) => model.published(scene.id));
    const reached = written[written.length - 1]?.index ?? -1;
    return model.all('event').filter((event) => event.data.status !== 'superseded').map((event): Step => {
      const where = whereOf(event.data);
      const scene = event.data.scene ?? event.data.during ?? null;
      const index = model.scene(scene)?.index ?? null;
      const first = (links.get(event.id) ?? []).filter((link) => link.qualifies && TELLS.has(link.relation) && (!sees || sees(link))).map((link) => ({ link, index: model.scene(link.scene)?.index ?? 1e9 })).sort((a, b) => compare(a.index, b.index) || compare(a.link.id, b.link.id))[0];
      const learned = event.data.learned ?? (where === 'page' ? scene : null);
      const due = model.scene(learned)?.index ?? null;
      const told = first ? { scene: first.link.scene, link: first.link.id } : null;
      const state = learned === 'never' ? (told ? 'early' : 'never') : told ? (learned === 'later' || (due !== null && first!.index < due) ? 'early' : 'known') : learned === 'later' ? 'waiting' : due !== null ? (due <= reached && model.published(String(learned)) ? 'overdue' : 'waiting') : 'open';
      return { id: event.id, where, scene, order: where === 'backstory' ? [0, numberOf(event.data.time) ?? -1e9] : [1, index ?? 1e9, where === 'offstage' ? 1 : 0, numberOf(event.data.time) ?? 0], threads: asArray(event.data.threads).map(String), learned, told, state };
    }).sort((a, b) => a.order.reduce((found, value, at) => found || compare(value, b.order[at] ?? 0), 0) || compare(a.id, b.id));
  };
  return sees ? build() : model.memo('subplots.line', build);
}

export interface Subplot { id: string; record: Version; steps: Step[]; /** Scenes at which it moves: seen, unseen, or by a reviewed passage. */ moves: Map<string, Where>; most: number; /** Runs of written scenes in which it stood still for longer than it may. */ quiet: Array<{ scene: string; since: number }> }

/** What carries a line of the plot: every subplot, and any thread, arc or promise that events are said to move. */
export function subplotsOf(model: Model, sees?: (link: LinkView) => boolean): Subplot[] {
  const line = plotLine(model, sees);
  const links = linksByTarget(model);
  const scenes = model.scenes();
  return model.all('object').filter((one) => one.data.kind === 'subplot' || (CARRIERS.has(one.data.kind) && line.some((step) => step.threads.includes(one.id)))).map((record): Subplot => {
    const steps = line.filter((step) => step.threads.includes(record.id));
    const moves = new Map<string, Where>();
    for (const step of steps) if (step.scene && step.where !== 'backstory' && moves.get(step.scene) !== 'page') moves.set(step.scene, step.where);
    for (const link of links.get(record.id) ?? []) if (link.qualifies && MOVES.has(link.relation) && (!sees || sees(link))) moves.set(link.scene, 'page');
    const most = typeof record.data.plot?.maxGap === 'number' ? record.data.plot.maxGap : DEFAULT_QUIET;
    const quiet: Subplot['quiet'] = [];
    const [from, by] = [model.scene(record.data.plot?.from)?.index ?? 0, ['fulfilled', 'retired', 'subverted'].includes(record.data.plot?.state) ? Math.max(-1, ...[...moves.keys()].map((id) => model.scene(id)?.index ?? -1)) : Infinity];
    let run = 0;
    for (const scene of scenes) {
      if (scene.index < from || scene.index > by || !model.published(scene.id)) continue;
      if (moves.has(scene.id)) { run = 0; continue; }
      run += 1;
      if (run === most + 1) quiet.push({ scene: scene.id, since: run });
    }
    return { id: record.id, record, steps, moves, most, quiet };
  });
}

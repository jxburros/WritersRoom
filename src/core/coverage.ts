import { passagesFor, type LinkView } from './links.js';
import type { Model } from './model.js';
import { contractItems } from './rules.js';

/**
 * Where something from the plan is in the manuscript, set against where the plan
 * expects it. Every object has this view, also one that nothing points at yet.
 */

export interface SceneCoverage {
  scene: string;
  title?: string;
  reading: number;
  written: boolean;
  /** Why the plan expects it here: contract items, events placed here, point of view. */
  planned: string[];
  /** Qualifying connections by relation: how many. */
  observed: Record<string, number>;
  indirect: number;
  links: string[];
  /** Evidence that used to count and no longer does. */
  stale: string[];
  /** Proposed and not yet reviewed. */
  waiting: number;
  state: 'supported' | 'missing' | 'unexpected' | 'planned' | 'stale';
}

export interface Coverage {
  id: string;
  name: string;
  kind?: string;
  policy: string;
  scenes: SceneCoverage[];
  totals: { planned: number; supported: number; missing: number; unexpected: number; stale: number; mentions: number };
  /** In words, what stands out. */
  notes: string[];
}

export function coverage(model: Model, id: string): Coverage {
  const record = model.need(id);
  const policy: string = record.data.coverage ?? (record.data.lifecycle === 'retired' ? 'retired' : 'optional');
  const planned = new Map<string, string[]>();
  const plan = (scene: string | undefined, why: string) => { if (scene && model.scene(scene)) planned.set(scene, [...(planned.get(scene) ?? []), why]); };
  for (const contract of model.all('contract')) {
    for (const item of contractItems(contract.data)) {
      if (item.negate || item.section === 'prohibited' || item.predicate === 'physically_absent' || item.predicate === 'reader_not_told') continue;
      if (item.target === id || item.equals === id || item.who === id) plan(contract.data.scene, `contract item ${item.id} (${item.predicate})`);
    }
    if (contract.data.cast?.expected?.includes(id)) plan(contract.data.scene, 'expected in the cast');
  }
  for (const event of model.all('event')) {
    const names = [...(event.data.participants ?? []).map((one: any) => one.id), event.data.location, ...(event.data.effects ?? []).flatMap((effect: any) => [effect.item, effect.from, effect.to, effect.who, effect.what])];
    if (event.data.scene && (event.id === id || names.includes(id))) plan(event.data.scene, `event ${event.data.title ?? event.id}`);
  }
  for (const scene of model.scenes()) if (scene.data.pov === id) plan(scene.id, 'point of view');

  const byScene = new Map<string, Array<{ link: LinkView; path: string }>>();
  for (const passage of passagesFor(model, id)) byScene.set(passage.link.scene, [...(byScene.get(passage.link.scene) ?? []), passage]);
  const scenes: SceneCoverage[] = [];
  for (const scene of model.scenes()) {
    const passages = byScene.get(scene.id) ?? [];
    const why = planned.get(scene.id) ?? [];
    if (!passages.length && !why.length) continue;
    const observed: Record<string, number> = {};
    let indirect = 0;
    const stale: string[] = [];
    let waiting = 0;
    for (const { link, path } of passages) {
      if (link.qualifies) {
        if (path === 'direct') observed[link.relation] = (observed[link.relation] ?? 0) + 1;
        else indirect += 1;
      } else if (link.stored && link.review === 'accepted') stale.push(link.id);
      else if (link.stored && link.review === 'proposed') waiting += 1;
    }
    const written = Boolean(model.published(scene.id));
    const supported = Object.keys(observed).length > 0 || indirect > 0;
    const state: SceneCoverage['state'] = supported ? (why.length || !hasContract(model, scene.id) ? 'supported' : 'unexpected') : stale.length ? 'stale' : !written ? 'planned' : why.length ? 'missing' : 'supported';
    if (!supported && !stale.length && !why.length && !waiting) continue;
    scenes.push({ scene: scene.id, ...(scene.data.title ? { title: scene.data.title } : {}), reading: scene.index, written, planned: why, observed, indirect, links: passages.filter(({ link }) => link.qualifies).map(({ link }) => link.id), stale, waiting, state });
  }
  const totals = {
    planned: scenes.filter((scene) => scene.planned.length).length, supported: scenes.filter((scene) => scene.state === 'supported' || scene.state === 'unexpected').length, missing: scenes.filter((scene) => scene.state === 'missing').length,
    unexpected: scenes.filter((scene) => scene.state === 'unexpected').length, stale: scenes.filter((scene) => scene.stale.length).length, mentions: scenes.reduce((sum, scene) => sum + (scene.observed.named ?? 0), 0),
  };
  const notes: string[] = [];
  const anyText = model.scenes().some((scene) => model.published(scene.id));
  if (policy === 'background') notes.push('Background only: it does not have to appear, and nothing is reported when it does not.');
  else if (policy === 'retired') notes.push('Retired: no longer expected anywhere.');
  else if (policy === 'required' && anyText && !totals.supported) notes.push('Required on the page, and nothing in the manuscript is connected to it yet.');
  if (policy === 'hidden') notes.push(`Kept from the reader${record.data.revealAfter ? ` until ${record.data.revealAfter}` : ''}. Foreshadowing may point at it; a revelation before then is reported.`);
  if (totals.missing) notes.push(`Expected and without evidence in ${scenes.filter((scene) => scene.state === 'missing').map((scene) => scene.scene).join(', ')}.`);
  if (totals.unexpected) notes.push(`Appears where the contract does not plan it: ${scenes.filter((scene) => scene.state === 'unexpected').map((scene) => scene.scene).join(', ')}. Propose a change to the plan, or leave it as discovery.`);
  if (totals.stale) notes.push(`Evidence that no longer applies in ${scenes.filter((scene) => scene.stale.length).map((scene) => scene.scene).join(', ')}.`);
  if (!scenes.length) notes.push('Nothing in the manuscript or the plan points at it yet.');
  return { id, name: model.name(id), ...(record.data.kind ? { kind: record.data.kind } : {}), policy, scenes, totals, notes };
}

function hasContract(model: Model, scene: string): boolean {
  return Boolean(model.get(model.get(scene)?.data.contract)) || model.all('contract').some((contract) => contract.data.scene === scene);
}

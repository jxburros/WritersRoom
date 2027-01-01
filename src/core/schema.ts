import { AUTHORITY, TRUTH } from './access.js';
import { aboutOf } from './continuity.js';
import { normalizeCraft } from './craft/catalog.js';
import type { Model } from './model.js';
import { RELATIONS } from './links.js';
import { beatIds, categoriesOf, normalizeBounds, normalizeScoring, normalizeVision, scoringOf, SHAPES, visionOf, WORLD_KINDS } from './points.js';
import { normalizeLength } from './length.js';
import { MODES, UNRELIABLE } from './narrator.js';
import { eventOrderEdges, orderCycle } from './rules.js';
import { FORMATS } from './script.js';
import { normalizeQuality, STANCES } from './quality.js';
import { LEARNED, WHERE } from './subplots.js';
import { asArray, isId, isObject, RoomError } from './util.js';

/**
 * What each kind of record may hold. Input is read leniently (a string where a
 * list is expected, a name where an object is) and stored in one shape, so that
 * everything that reads records can rely on it.
 */

export const OBJECT_KINDS = ['person', 'place', 'item', 'group', 'rule', 'theme', 'clue', 'secret', 'promise', 'arc', 'thread', 'subplot', 'motif', 'system', 'narrator', 'other'] as const;
/** What a world runs on. A system of the plan belongs to one of these. */
export const DOMAINS = ['magic', 'technology', 'power', 'money', 'belief', 'everyday', 'history', 'nature', 'other'] as const;
export const COVERAGE = ['required', 'optional', 'background', 'hidden', 'retired'] as const;
export const FRAME_MODES = ['present', 'memory', 'flashback', 'dream', 'letter', 'vision', 'imagined', 'report'] as const;
export const PREDICATES = [
  'name_count', 'phrase_count', 'word_count', 'physically_present', 'physically_absent', 'participates', 'dialogue_turns', 'holder_at_entry', 'holder_at_exit', 'location_at_entry', 'location_at_exit',
  'knows_at_entry', 'knows_at_exit', 'reader_told', 'reader_not_told', 'sets_up', 'plants', 'advances', 'complicates', 'pays_off', 'echoes', 'event_occurs', 'fact_established', 'link_exists', 'learns', 'suspects', 'believes', 'conceals', 'editorial',
] as const;

const bad = (message: string, detail?: unknown): never => { throw new RoomError('invalid', message, detail); };
const text = (value: unknown, max = 20_000): string | undefined => (typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : undefined);
const oneOf = <T extends string>(value: unknown, allowed: readonly T[], what: string): T | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  if (!allowed.includes(value as T)) bad(`${what} is one of: ${allowed.join(', ')}. Got "${String(value).slice(0, 40)}".`);
  return value as T;
};
const ids = (value: unknown): string[] | undefined => {
  const list = asArray(value as string | string[]).map(String).filter(Boolean);
  return list.length ? [...new Set(list)] : undefined;
};
const number = (value: unknown): number | undefined => (typeof value === 'number' && Number.isFinite(value) ? value : typeof value === 'string' && value.trim() && Number.isFinite(Number(value)) ? Number(value) : undefined);
const time = (value: unknown): Record<string, unknown> | undefined => {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'number' || typeof value === 'string') return { start: value };
  if (!isObject(value)) return undefined;
  const out: Record<string, unknown> = {};
  for (const key of ['start', 'end', 'at']) if (typeof value[key] === 'number' || (typeof value[key] === 'string' && value[key])) out[key] = value[key];
  return Object.keys(out).length ? out : undefined;
};
const drop = <T extends Record<string, unknown>>(data: T): T => {
  for (const key of Object.keys(data)) if (data[key] === undefined) delete data[key];
  return data;
};

function common(input: Record<string, any>): Record<string, unknown> {
  let visibility: unknown;
  if (typeof input.visibility === 'string') visibility = { level: oneOf(input.visibility, ['open', 'restricted', 'secret'] as const, 'visibility') };
  else if (isObject(input.visibility)) visibility = drop({ level: oneOf(input.visibility.level, ['open', 'restricted', 'secret'] as const, 'visibility') ?? 'open', allow: ids(input.visibility.allow), until: text(input.visibility.until, 80) });
  return {
    status: oneOf(input.status, TRUTH, 'status'), authority: oneOf(input.authority, AUTHORITY, 'authority'), visibility,
    note: text(input.note), tags: ids(input.tags),
  };
}

function aliases(value: unknown): Array<Record<string, unknown>> | undefined {
  const list = asArray(value as any).map((alias) => (typeof alias === 'string' ? { text: alias } : alias)).filter((alias) => isObject(alias) && text(alias.text))
    .map((alias) => drop({ text: text(alias.text, 120)!, exact: alias.exact === true || alias.caseSensitive === true ? true : undefined, common: alias.common === true ? true : undefined, retired: alias.retired === true ? true : undefined, note: text(alias.note, 300), from: text(alias.from, 80), until: text(alias.until, 80) }));
  return list.length ? list : undefined;
}

function narratorId(model: Model, id: unknown): string | undefined {
  const found = exists(model, id, 'narrator', 'object');
  if (found && model.get(found)?.data.kind !== 'narrator') bad(`narrator: ${found} is a ${model.get(found)?.data.kind}. Make an object of kind narrator, with narrator {mode, who}.`);
  return found;
}
/** How much of the book is to be seen through whom. */
function perspectives(model: Model, value: unknown): Array<Record<string, unknown>> | undefined {
  const share = (one: unknown): number | undefined => { const found = number(one); if (found !== undefined && (found < 0 || found > 1)) bad('min and max of a perspective are shares of the book, from 0 to 1.'); return found; };
  const list = asArray(value as any[]).filter(isObject).map((one) => drop({ who: exists(model, one.who, 'perspectives.who', 'object') ?? bad('A perspective is somebody\'s: give who.'), min: share(one.min), max: share(one.max), every: number(one.every), why: text(one.why, 500) }));
  return list.length ? list : undefined;
}

/** How somebody speaks. Whatever else is written here is kept; these are what the checks read. */
function voiceSheet(input: Record<string, any>): Record<string, unknown> {
  const phrases = (value: unknown): string[] | undefined => { const list = asArray(value as string[]).map((one) => text(one, 200)).filter((one): one is string => Boolean(one)); return list.length ? [...new Set(list)] : undefined; };
  const words = isObject(input.words) ? drop({ min: number(input.words.min), max: number(input.words.max) }) : undefined;
  return drop({ ...input, says: phrases(input.says), never: phrases(input.never), own: phrases(input.own), contractions: oneOf(input.contractions, ['always', 'some', 'never'] as const, 'voice.contractions'), words: words && Object.keys(words).length ? words : undefined });
}

const PREFIX: Record<string, string> = { Entry: 'in', Requirement: 'r', Exit: 'out', Prohibited: 'no' };

function items(model: Model, value: unknown, where: string): Array<Record<string, unknown>> | undefined {
  const list = asArray(value as any).filter(isObject).map((item, index) => {
    const predicate = oneOf(item.predicate ?? (item.text && !item.target ? 'editorial' : undefined), PREDICATES, `The predicate of ${where} item ${item.id ?? index + 1}`) ?? bad(`${where} item ${item.id ?? index + 1} needs a predicate. These exist: ${PREDICATES.join(', ')}.`);
    if (predicate !== 'word_count' && predicate !== 'phrase_count' && predicate !== 'editorial' && !text(item.target, 80)) bad(`${where} item ${item.id ?? index + 1} (${predicate}) needs a target.`);
    if (predicate === 'phrase_count' && !text(item.phrase)) bad(`${where} item ${item.id ?? index + 1} needs the phrase to count.`);
    if ((predicate === 'holder_at_exit' || predicate === 'holder_at_entry' || predicate.startsWith('location_at')) && !text(item.equals, 80)) bad(`${where} item ${item.id ?? index + 1} (${predicate}) needs "equals": who or where it should be.`);
    return drop({
      id: text(item.id, 40) ?? `${PREFIX[where] ?? 'i'}${index + 1}`, target: text(item.target, 80), predicate, scope: text(item.scope, 80), min: number(item.min), max: number(item.max), equals: text(item.equals, 80), what: text(item.what, 80), who: text(item.who, 80),
      phrase: text(item.phrase, 300), relation: text(item.relation, 40), channel: text(item.channel, 40), negate: item.negate === true ? true : undefined, evidence: text(item.evidence, 80),
      severity: oneOf(item.severity === 'blocking' ? 'block' : item.severity, ['block', 'warning', 'info'] as const, 'severity'), owner: text(item.owner, 80), rationale: text(item.rationale, 1000), text: text(item.text, 1000),
      when: isObject(item.when) && text(item.when.record, 80) ? { record: item.when.record, ...(text(item.when.field, 40) ? { field: item.when.field } : {}), equals: item.when.equals } : undefined,
    });
  });
  const seen = new Set<string>();
  for (const item of list) {
    // A target that is not there would never be found, and a prohibition of it always kept.
    for (const id of [item.target, item.who, (item.when as { record?: string } | undefined)?.record]) if (typeof id === 'string' && !['reader', 'nobody'].includes(id) && !model.get(id)) bad(`${where} item ${String(item.id)}: there is no record with the id ${id.slice(0, 80)}.`, { missing: id });
    if (seen.has(item.id as string)) bad(`Two contract items have the id ${item.id}.`);
    seen.add(item.id as string);
  }
  return list.length ? list : undefined;
}

function contractData(input: Record<string, any>, model: Model, before?: Record<string, any>): Record<string, unknown> {
  return drop({
    scene: exists(model, input.scene ?? before?.scene, 'scene', 'scene') ?? bad('A contract is for a scene.'), revision: (before?.revision ?? 0) + 1,
    entry: items(model, input.entry, 'Entry'), requirements: items(model, input.requirements ?? input.required, 'Requirement'), exit: items(model, input.exit, 'Exit'), prohibited: items(model, input.prohibited, 'Prohibited'),
    editorial: asArray(input.editorial).map((one, index) => (typeof one === 'string' ? { id: `e${index + 1}`, text: one } : one)).filter((one) => isObject(one) && text(one.text)).map((one, index) => drop({ id: text(one.id, 40) ?? `e${index + 1}`, text: text(one.text, 1000), severity: oneOf(one.severity, ['block', 'warning', 'info'] as const, 'severity') })),
    freedoms: asArray(input.freedoms).map((one) => text(one, 2000)).filter(Boolean),
    cast: isObject(input.cast) ? drop({ expected: ids(input.cast.expected), forbidden: ids(input.cast.forbidden)?.map((id) => exists(model, id, 'cast.forbidden', 'object')!), closed: input.cast.closed === true ? true : undefined }) : undefined,
    strategies: asArray(input.strategies).filter(isObject).map((one) => drop({ who: exists(model, one.who, 'strategies.who', 'object') ?? bad('A strategy is somebody\'s: give who.'), goal: text(one.goal, 2000), withholds: text(one.withholds, 2000), fears: text(one.fears, 2000), concedes: text(one.concedes, 2000) })), ...common(input),
  });
}

/** The voice chosen for the book: a draft, with why it and not another. */
function chosenVoice(model: Model, voice: Record<string, any>): Record<string, unknown> {
  if (voice.chosen === undefined || voice.chosen === null || voice.chosen === '') return {};
  const revision = model.revision(String(voice.chosen));
  if (!revision) bad(`voice.chosen: there is no revision ${String(voice.chosen).slice(0, 80)}. Choose a draft of the audition.`);
  return { chosen: revision!.id, why: text(voice.why, 2000) ?? bad('Say why this voice and not another, in voice.why.') };
}

/** The techniques planned for a scene, a chapter or a book. A list as it stands is kept, also where one in it was taken out of the catalogue since. */
function plannedTechniques(model: Model, given: unknown, before: unknown, large: boolean): unknown[] | undefined {
  if (given === before) return given as unknown[] | undefined;
  return asArray(given as any[]).map((one) => {
    const id = String(isObject(one) ? one.technique : one).trim().toLowerCase().replace(/[\s-]+/g, '_');
    if (!scoringOf(model).techniques.has(id)) bad(`There is no technique "${id.slice(0, 40)}". get_points with catalog: true lists them.`);
    if (visionOf(model).avoid.includes(id)) bad(`${id} is among what the author wants none of in this story.`);
    const by = isObject(one) ? one.by : undefined;
    if (by !== undefined && by !== null && !large) bad('A technique planned for a scene lands in that scene. "by" is for those of a chapter or a book.');
    if (typeof by === 'number' && !(by >= 0 && by <= 1)) bad('by is a scene, or how far through the book from 0 to 1.');
    const stance = isObject(one) ? oneOf(one.stance, STANCES, 'stance') : undefined;
    const how = isObject(one) ? text(one.how, 500) : undefined;
    const why = isObject(one) ? text(one.why, 500) : undefined;
    if (stance === 'subvert' && !how && !(isObject(one) && text(one.note, 500))) bad(`${id}: say how it is turned over, in how.`);
    if ((stance === 'ignore' || stance === 'avoid') && !why) bad(`${id}: say why it is left out, in why.`);
    return drop({ technique: id, stance, how, why, note: isObject(one) ? text(one.note, 500) : undefined, dropped: isObject(one) ? text(one.dropped, 500) : undefined, inverted: isObject(one) && one.inverted === true ? true : undefined, by: typeof by === 'number' ? by : exists(model, by, 'by', 'scene') });
  });
}

type Normalizer = (input: Record<string, any>, model: Model, before?: Record<string, any>) => Record<string, unknown>;

const exists = (model: Model, id: unknown, what: string, type?: string): string | undefined => {
  if (id === undefined || id === null || id === '') return undefined;
  const record = model.get(String(id));
  if (!record || (type && record.type !== type)) bad(`${what}: there is no ${type ?? 'record'} with the id ${String(id).slice(0, 80)}.`, { missing: String(id) });
  return String(id);
};

const NORMALIZERS: Record<string, Normalizer> = {
  project: (input, model, before) => {
    const scoring = normalizeScoring(input.scoring, before?.scoring);
    return drop({
    title: text(input.title, 300), brief: text(input.brief), audience: text(input.audience, 2000), genre: text(input.genre, 500), pov: text(input.pov, 2000),
    style: asArray(input.style).map((one) => text(one, 4000)).filter(Boolean), protected: asArray(input.protected).map((one) => text(one, 2000)).filter(Boolean), questions: asArray(input.questions).map((one) => text(one, 2000)).filter(Boolean),
    freedoms: asArray(input.freedoms).map((one) => text(one, 2000)).filter(Boolean),
    policy: isObject(input.policy) ? input.policy : undefined, budget: isObject(input.budget) ? drop({ tokens: number(input.budget.tokens), cost: number(input.budget.cost), rounds: number(input.budget.rounds) }) : undefined,
    format: oneOf(input.format, FORMATS, 'format'), scoring, vision: normalizeVision(input.vision, before?.vision, scoring),
    voice: isObject(input.voice) ? drop({ sample: ids(input.voice.sample)?.map((id) => exists(model, id, 'voice.sample', 'scene')!), manner: text(input.voice.manner, 4000), ...chosenVoice(model, input.voice) }) : undefined,
    quality: normalizeQuality(input.quality, bad),
    requested: ((list) => (list.length ? list : undefined))([...new Set(asArray(input.requested as string[]).map(String))].map((id) => (['scene', 'chapter', 'book'].includes(model.get(id)?.type ?? '') ? id : bad(`requested lists scenes, chapters or books, and "${id.slice(0, 80)}" is none.`)))),
    narrator: narratorId(model, input.narrator), perspectives: perspectives(model, input.perspectives),
    length: normalizeLength(input.length), continuity: oneOf(input.continuity, ['agents', 'everyone', 'off'] as const, 'continuity'),
    world: isObject(input.world) || typeof input.world === 'string' ? ((world) => drop({ kind: oneOf(world.kind, WORLD_KINDS, 'world.kind'), about: text(world.about, 4000), without: asArray(world.without).map((one) => oneOf(one, DOMAINS, 'world.without')).filter(Boolean) as string[] | undefined }))(isObject(input.world) ? input.world : { kind: input.world }) : undefined,
    repetition: isObject(input.repetition) ? input.repetition : undefined, defaults: isObject(input.defaults) ? input.defaults : undefined,
    craft: normalizeCraft(input.craft, before?.craft),
    });
  },
  book: (input, model, before) => drop({ narrator: narratorId(model, input.narrator), perspectives: perspectives(model, input.perspectives), length: normalizeLength(input.length), techniques: ((list) => (list?.length ? list : undefined))(plannedTechniques(model, input.techniques, before?.techniques, true)), title: text(input.title, 300) ?? bad('A book needs a title.'), order: number(input.order), brief: text(input.brief), shape: input.shape ? (SHAPES.has(String(input.shape)) ? String(input.shape) : bad(`There is no shape "${String(input.shape).slice(0, 40)}". get_shapes lists them.`)) : undefined, ...common(input) }),
  chapter: (input, model, before) => drop({ techniques: ((list) => (list?.length ? list : undefined))(plannedTechniques(model, input.techniques, before?.techniques, true)), title: text(input.title, 300), book: exists(model, input.book, 'book', 'book'), order: number(input.order), summary: text(input.summary), ...common(input) }),
  object: (input, model) => {
    const kind = oneOf(input.kind, OBJECT_KINDS, 'kind') ?? 'other';
    const plot = isObject(input.plot) ? drop({
      question: text(input.plot.question, 2000), change: text(input.plot.change, 2000), stakes: text(input.plot.stakes, 2000), depends: ids(input.plot.depends),
      state: oneOf(input.plot.state, ['open', 'fulfilled', 'subverted', 'unresolved', 'retired'] as const, 'plot.state'), from: exists(model, input.plot.from, 'plot.from', 'scene'), by: exists(model, input.plot.by, 'plot.by', 'scene'),
      next: text(input.plot.next, 2000), answer: ids(input.plot.answer)?.map((id) => exists(model, id, 'plot.answer')!), maxGap: number(input.plot.maxGap), severity: oneOf(input.plot.severity, ['block', 'warning', 'info'] as const, 'plot.severity'),
    }) : undefined;
    return drop({
      kind, name: text(input.name, 200) ?? bad('It needs a name.'), aliases: aliases(input.aliases), description: text(input.description), lifecycle: oneOf(input.lifecycle, ['active', 'draft', 'retired'] as const, 'lifecycle'),
      parent: exists(model, input.parent, 'parent', 'object'), coverage: oneOf(input.coverage, COVERAGE, 'coverage'), unique: input.unique === false ? false : undefined,
      exactName: input.exactName === true ? true : undefined, commonName: input.commonName === true ? true : undefined, scanName: input.scanName === false ? false : undefined,
      revealAfter: exists(model, input.revealAfter, 'revealAfter', 'scene'), narrator: isObject(input.narrator) ? drop({ mode: oneOf(input.narrator.mode, MODES, 'narrator.mode') ?? bad(`A narrator needs a mode: ${MODES.join(', ')}.`), who: exists(model, input.narrator.who, 'narrator.who', 'object'), tense: text(input.narrator.tense, 40), knows: text(input.narrator.knows, 4000), never: ids(input.narrator.never)?.map((id) => exists(model, id, 'narrator.never')!), unreliable: input.narrator.unreliable === true ? 'mistaken' : input.narrator.unreliable === false ? undefined : oneOf(input.narrator.unreliable, UNRELIABLE, 'narrator.unreliable'), how: text(input.narrator.how, 4000) }) : undefined,
      travel: ((list) => (list.length ? list : undefined))(asArray(input.travel as any[]).filter(isObject).map((one) => drop({ to: exists(model, one.to, 'travel.to', 'object') ?? bad('A journey goes somewhere: give to.'), takes: number(one.takes) ?? bad('Say how long the journey takes, in the unit of the story\'s times.'), by: text(one.by, 200) }))),
      tracked: input.tracked === true ? true : undefined,
      power: isObject(input.power) ? drop({ does: text(input.power.does, 4000), cost: text(input.power.cost, 4000), limits: text(input.power.limits, 4000), uses: number(input.power.uses), needs: ((list) => (list.length ? list : undefined))(asArray(input.power.needs).filter(isObject).map((one) => drop({ subject: exists(model, one.subject, 'power.needs.subject', 'object'), about: aboutOf(one.about) || bad('What a power needs is {subject, about, value}: how something has to stand for it to work. Without subject it is the thing itself.'), value: text(one.value, 400) ?? bad('What a power needs has a value.') }))) }) : undefined,
      system: isObject(input.system) ? drop({ domain: oneOf(input.system.domain, DOMAINS, 'system.domain') ?? 'other', works: text(input.system.works, 4000), cost: text(input.system.cost, 4000), limits: text(input.system.limits, 4000), who: text(input.system.who, 4000), everyday: text(input.system.everyday, 4000), strain: text(input.system.strain, 4000), history: text(input.system.history, 4000) }) : undefined, profile: isObject(input.profile) ? input.profile : undefined, voice: isObject(input.voice) ? voiceSheet(input.voice) : undefined, plot, ...common(input),
    });
  },
  fact: (input, model) => drop({
    subject: exists(model, input.subject, 'subject') ?? bad('A fact needs a subject.'), predicate: text(input.predicate, 120) ?? bad('A fact needs a predicate, such as "holder", "location" or "is".'),
    object: exists(model, input.object, 'object'), value: input.object ? undefined : input.value, from: text(input.from, 80), until: text(input.until, 80),
    perspective: input.perspective === 'reader' || input.perspective === 'world' || input.perspective === undefined ? input.perspective : exists(model, input.perspective, 'perspective', 'object'),
    certainty: oneOf(input.certainty, ['learns', 'suspects', 'believes', 'told'] as const, 'certainty'), event: exists(model, input.event, 'event', 'event'), truth: text(input.truth, 2000), quote: text(input.quote, 600), learned: LEARNED.includes(input.learned) ? input.learned : exists(model, input.learned, 'learned', 'scene'), rulesOut: ids(input.rulesOut), carry: input.carry === true ? true : undefined,
    provenance: isObject(input.provenance) ? input.provenance : text(input.provenance, 500) ? { note: input.provenance } : undefined, ...common(input),
  }),
  event: (input, model, before) => {
    const participants = asArray(input.participants).map((one) => (typeof one === 'string' ? { id: one } : one)).filter(isObject).map((one) => drop({ id: exists(model, one.id, 'participant')!, role: text(one.role, 60) }));
    const effects = asArray(input.effects).filter(isObject).map((effect) => {
      const kind = oneOf(effect.kind, ['transfer', 'move', 'learn'] as const, 'The kind of an effect') ?? bad('An effect needs a kind: transfer, move or learn.');
      if (kind === 'transfer') return drop({ kind, item: exists(model, effect.item, 'effect.item', 'object') ?? bad('A transfer needs the item.'), from: exists(model, effect.from, 'effect.from'), to: exists(model, effect.to, 'effect.to') });
      if (kind === 'move') return drop({ kind, who: exists(model, effect.who, 'effect.who') ?? bad('A move needs who.'), to: exists(model, effect.to, 'effect.to') });
      return drop({ kind, who: effect.who === 'reader' ? 'reader' : exists(model, effect.who, 'effect.who') ?? bad('Learning needs who.'), what: exists(model, effect.what, 'effect.what') ?? bad('Learning needs what.'), certainty: oneOf(effect.certainty, ['learns', 'suspects', 'believes', 'told'] as const, 'certainty') });
    });
    const where = oneOf(input.where, WHERE, 'where');
    if (where === 'backstory' && input.scene) bad('What happened before the story began is not planned in a scene. Say with learned in which scene the reader finds out.');
    if (where === 'offstage' && input.scene) bad('What happens out of sight is not in a scene. Say with during while which scene it happens.');
    const data = drop({
      title: text(input.title ?? input.name, 300) ?? bad('An event needs a title.'), description: text(input.description), participants: participants.length ? participants : undefined, location: exists(model, input.location, 'location'),
      time: time(input.time), after: ids(input.after), before: ids(input.before), prerequisites: ids(input.prerequisites), causes: ids(input.causes), effects: effects.length ? effects : undefined,
      scene: exists(model, input.scene, 'scene', 'scene'), coverage: oneOf(input.coverage, COVERAGE, 'coverage'), onPage: (where ?? 'page') !== 'page' || (where === undefined && input.onPage === false) ? false : undefined,
      where, during: where === 'offstage' ? exists(model, input.during, 'during', 'scene') : undefined, when: text(input.when, 200), learned: LEARNED.includes(input.learned) ? input.learned : exists(model, input.learned, 'learned', 'scene'),
      leaves: ((list) => (list.length ? list : undefined))(asArray(input.leaves).filter(isObject).map((one) => drop({ subject: exists(model, one.subject, 'leaves.subject', 'object') ?? bad('What an event leaves behind needs a subject.'), about: aboutOf(one.about) || bad('What an event leaves behind needs about.'), value: text(one.value, 400) ?? bad('What an event leaves behind needs a value.'), carry: one.carry === true ? true : undefined }))),
      question: text(input.question, 1000), answer: ids(input.answer)?.map((id) => exists(model, id, 'answer')!),
      threads: ids(input.threads)?.map((id) => exists(model, id, 'threads', 'object')!), knownBy: ids(input.knownBy)?.map((id) => exists(model, id, 'knownBy', 'object')!), ...common(input),
    });
    // Strict order must not go in a circle.
    const others = model.all('event').filter((event) => event.id !== input.id).map((event) => ({ id: event.id, data: event.data }));
    const loop = orderCycle(eventOrderEdges([...others, { id: String(input.id ?? '(new)'), data }]));
    if (loop) bad(`That would put events in a circle, each before the next: ${[...loop, loop[0]].map((id) => model.name(id) || id).join(' → ')}.`, { cycle: loop });
    void before;
    return data;
  },
  relationship: (input, model) => drop({
    from: exists(model, input.from, 'from', 'object') ?? bad('A relationship needs "from".'), to: exists(model, input.to, 'to', 'object') ?? bad('A relationship needs "to".'), dimension: text(input.dimension, 80) ?? 'regard',
    state: text(input.state, 2000) ?? bad('Say how things stand, in words.'), reason: text(input.reason, 2000), event: exists(model, input.event, 'event', 'event'), scene: exists(model, input.scene, 'scene', 'scene'), ...common(input),
  }),
  scene: (input, model, before) => {
    const frames = asArray(input.frames).filter(isObject).map((frame) => drop({
      id: isId(frame.id) ? frame.id : bad('A frame needs an id, such as "memory-1".'), label: text(frame.label, 200), mode: oneOf(frame.mode, FRAME_MODES, 'The mode of a frame') ?? 'present', location: exists(model, frame.location, 'frame.location'), time: time(frame.time),
    }));
    // A list as it stands is kept, also where a technique in it was taken out of the catalogue since.
    const techniques = plannedTechniques(model, input.techniques, before?.techniques, false);
    const book = exists(model, input.book, 'book', 'book') ?? model.get(exists(model, input.chapter, 'chapter', 'chapter'))?.data.book ?? null;
    const beats = input.beats === before?.beats ? input.beats as string[] | undefined : ids(input.beats);
    if (beats && input.beats !== before?.beats) for (const id of beats) if (!beatIds(model, book).includes(id)) bad(`There is no beat "${id.slice(0, 40)}" on the path of this book.${beatIds(model, book).length ? ` These are: ${beatIds(model, book).join(', ')}.` : ' It has no path.'}`);
    return drop({
      intent: text(input.intent, 4000), free: input.free === true ? true : undefined, beats,
      format: oneOf(input.format, FORMATS, 'format'), techniques: techniques?.length ? techniques : undefined, points: input.points === before?.points ? input.points : normalizeBounds(input.points, categoriesOf(model.project())),
      title: text(input.title, 300), book: exists(model, input.book, 'book', 'book'), chapter: exists(model, input.chapter, 'chapter', 'chapter'), order: number(input.order), pov: exists(model, input.pov, 'pov'), location: exists(model, input.location, 'location'),
      narrator: narratorId(model, input.narrator), focus: exists(model, input.focus, 'focus', 'object'), apart: text(input.apart, 500), words: number(input.words), time: time(input.time), after: ids(input.after), frames: frames.length ? frames : undefined, summary: text(input.summary), state: oneOf(input.state, ['planned', 'drafting', 'in_review', 'accepted'] as const, 'state') ?? before?.state ?? 'planned',
      revision: before?.revision, contract: before?.contract, ...common(input),
    });
  },
  contract: (input, model, before) => {
    const data = contractData(input, model, before);
    // A finding is known by its item's id, so an id means one item in the whole contract.
    const seen = new Set<string>();
    for (const item of [...(data.entry as any[] ?? []), ...(data.requirements as any[] ?? []), ...(data.exit as any[] ?? []), ...(data.prohibited as any[] ?? []), ...(data.editorial as any[] ?? [])]) {
      if (seen.has(item.id)) bad(`Two items of the contract have the id ${item.id}. Give each its own.`);
      seen.add(item.id);
    }
    return data;
  },
  exception: (input, model) => drop({ kind: oneOf(input.kind, ['callback', 'refrain', 'trait', 'voice', 'phrase'] as const, 'kind') ?? 'callback', scene: exists(model, input.scene, 'scene', 'scene') ?? bad('An exception is for a passage in a scene.'), block: text(input.block, 40), text: text(input.text, 2000), reason: text(input.reason, 2000) ?? bad('Say why this repeat is meant.'), withdrawn: input.withdrawn === true ? true : undefined }),
  proposal: (input) => drop({ question: text(input.question, 4000) ?? bad('What is the question?'), state: oneOf(input.state, ['collecting', 'comparing', 'decided'] as const, 'state') ?? 'collecting', chosen: text(input.chosen, 80), reasons: isObject(input.reasons) ? input.reasons : undefined, protects: asArray(input.protects).map((one) => text(one, 2000)).filter(Boolean), ...common(input) }),
  alternative: (input, model) => drop({
    round: exists(model, input.round, 'round', 'proposal') ?? bad('An alternative answers a question that was opened.'), title: text(input.title, 300) ?? bad('Give it a title.'), summary: text(input.summary), motivation: text(input.motivation, 4000), support: text(input.support, 4000),
    surprise: text(input.surprise, 4000), cost: text(input.cost, 4000), compatible: text(input.compatible, 4000), breaks: ids(input.breaks), ...common(input),
  }),
};

/** A record's content in the shape it is stored in. For a change, what was there before is filled in first. */
export function normalizeRecord(type: string, input: Record<string, any>, model: Model, before?: Record<string, any>): Record<string, unknown> {
  const normalizer = NORMALIZERS[type];
  if (!normalizer) throw new RoomError('invalid', `Records of the kind ${type} are not made this way. These are: ${Object.keys(NORMALIZERS).join(', ')}.`);
  const merged = before ? { ...before, ...input } : input;
  return normalizer(merged, model, before);
}

export const PLAN_KINDS = Object.keys(NORMALIZERS);

export function checkRelation(relation: unknown): string {
  if (typeof relation !== 'string' || !RELATIONS[relation]) throw new RoomError('invalid', `There is no relation called "${String(relation).slice(0, 40)}". These exist: ${Object.keys(RELATIONS).join(', ')}.`);
  return relation;
}

export function slug(textValue: string): string {
  return textValue.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32);
}

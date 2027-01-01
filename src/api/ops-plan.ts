import { has, policyOf } from '../core/access.js';
import { coverage } from '../core/coverage.js';
import { craftView } from '../core/craft/catalog.js';
import type { Op } from '../core/journal.js';
import { allLinks } from '../core/links.js';
import { Model } from '../core/model.js';
import { logOf } from '../core/continuity.js';
import { restsOn } from '../core/eyes.js';
import { lengthOf } from '../core/length.js';
import { askedByPeople, bannedNames, HOW_TO_NAME, isRequested, mayUseAnyName, NAME_KINDS, namesWords, requestedNames, unaskedFor } from '../core/names.js';
import { gate, openChecks, validate } from '../core/rules.js';
import { BANNED_PHRASES, phraseAsked, phrasesIn } from '../core/craft/phrases.js';
import { doneOf, standingOf, storyDone } from '../core/done.js';
import { auditionOf, baselineOf, questionsOf } from '../core/quality.js';
import { normalizeRecord, PLAN_KINDS, slug } from '../core/schema.js';
import type { Version } from '../core/state.js';
import { wordCount } from '../core/text.js';
import { asArray, compare, hashOf, isId, isObject, newId, page, randomWord, RoomError, same } from '../core/util.js';
import { any, bool, list, object, PAGING, SNAPSHOT, str, strings, View, type Ctx, type Operation } from './room.js';
import { brief, record, who } from './present.js';

/** The plan: the project itself and everything in it that is not prose. */

function freeId(model: Model, taken: Set<string>, wanted: string, fallback: string): string {
  const base = isId(wanted) ? wanted : fallback;
  let id = base;
  for (let n = 2; model.state.history.has(id) || taken.has(id); n += 1) id = `${base}-${n}`;
  return id;
}

function nextNumbered(model: Model, taken: Set<string>, prefix: string): string {
  for (let n = model.all(prefix === 's' ? 'scene' : prefix === 'ch' ? 'chapter' : 'book').length + 1; ; n += 1) {
    const id = `${prefix}${n}`;
    if (!model.state.history.has(id) && !taken.has(id)) return id;
  }
}

/** The changes that put a list of records into the plan, each checked against the ones before it. */
export function planOps(ctx: Ctx, records: Array<Record<string, any>>): { ops: Op[]; ids: Array<{ id: string; type: string; made: boolean }> } {
  const ops: Op[] = [];
  const ids: Array<{ id: string; type: string; made: boolean }> = [];
  const taken = new Set<string>();
  const open = ctx.view.full;
  /** For somebody who may not see everything, what they may not see is not there: naming it fails as naming nothing does. */
  const visible = (full: Model): Model => {
    if (open) return full;
    const view = new View(full, ctx.actor);
    const shown = Object.create(full) as Model;
    shown.get = (id) => (id && view.sees(id) ? full.get(id) : undefined);
    return shown;
  };
  let model = ctx.model;
  // A record may name one that comes later in the same request. It then waits for that one.
  const queue = records.map((input, index) => ({ input, index }));
  const made = new Map<number, { id: string; type: string; made: boolean }>();
  let waited = 0;
  while (queue.length) {
    const { input, index } = queue.shift()!;
    const opsBefore = ops.length;
    const idsBefore = ids.length;
    try {
      one(input, index);
      waited = 0;
    } catch (error) {
      const missing = error instanceof RoomError && isObject(error.detail) ? error.detail.missing : undefined;
      if (typeof missing !== 'string' || waited >= queue.length || !queue.some((later) => isObject(later.input) && later.input.id === missing)) throw error;
      ops.length = opsBefore;
      ids.length = idsBefore;
      queue.push({ input, index });
      waited += 1;
      continue;
    }
    if (ids.length > idsBefore) made.set(index, ids[ids.length - 1]!);
    // Later records in the same request may name this one.
    if (queue.length && ops.length > opsBefore) model = ctx.preview(ops);
  }
  return { ops, ids: records.map((_record, index) => made.get(index)!).filter(Boolean) };

  function one(input: Record<string, any>, index: number): void {
    if (!isObject(input)) throw new RoomError('invalid', `Record ${index + 1} is not an object.`);
    const given = typeof input.id === 'string' && input.id ? input.id : undefined;
    const before = given ? model.get(given) : input.type === 'project' ? model.get('project') : undefined;
    if (before && !ctx.view.sees(before.id)) throw new RoomError('invalid', `The id ${given} cannot be used. Choose another.`);
    const type = before?.type ?? input.type;
    // Another kind under another name is another thing. Whoever sends that did not know that the id was in use, and would lose what it stood for.
    if (before?.type === 'object' && input.kind && before.data.kind && input.kind !== before.data.kind && typeof input.name === 'string' && input.name.trim() !== before.data.name) throw new RoomError('conflict', `The id ${given} already belongs to the ${before.data.kind} "${before.data.name}". For "${input.name.trim()}" choose another id, or leave the id out. To turn the ${before.data.kind} into a ${input.kind}, change the kind and the name one after the other.`);
    if (typeof type !== 'string' || !PLAN_KINDS.includes(type)) throw new RoomError('invalid', `Record ${index + 1} needs a type. These can be made here: ${PLAN_KINDS.join(', ')}.`);
    if (type === 'project' && input.policy !== undefined && ctx.actor.kind === 'agent' && !same(input.policy, before?.data.policy)) throw new RoomError('missing_authority', 'The policy says what is asked of agents, so only a person can change it. Ask the author.');
    if (type === 'exception' && input.kind === 'phrase' && ctx.actor.kind !== 'human') throw new RoomError('missing_authority', 'An exception for a banned phrase lifts the ban list in one passage, and only a person can do that. Change the words, or ask the human author.');
    // The ban list gives way only to a person. An agent, even one that acts as the author, cannot ask for a banned name or phrase.
    if (type === 'project' && ctx.actor.kind !== 'human' && input.vision && typeof input.vision === 'object') {
      for (const field of ['names', 'phrases'] as const) {
        if (!(field in input.vision)) continue;
        const had = new Set(asArray(before?.data.vision?.[field]).map(String));
        const added = asArray(input.vision[field]).map((one) => String(one).trim()).filter((one) => one && !had.has(one));
        if (added.length) throw new RoomError('missing_authority', `Only a person can lift the ban on ${field === 'names' ? 'a name' : 'a phrase'} that AI models fall back on (${added.slice(0, 5).join(', ')}). ${field === 'names' ? HOW_TO_NAME : 'Say what happens here in words of this story.'} If the human author wants it, they add it themselves.`, { field, added });
      }
    }
    if (input.type && before && input.type !== before.type) throw new RoomError('invalid', `${before.id} is a ${before.type}, not a ${input.type}.`);
    if (input.delete === true) {
      if (!before) throw new RoomError('not_found', `There is no record with the id ${given}.`);
      ops.push({ op: 'delete', id: before.id, base: before.rev });
      ids.push({ id: before.id, type, made: false });
    } else {
      const { id: _id, type: _type, delete: _delete, ...fields } = input;
      if (!before && !fields.status && (type === 'fact' || type === 'event' || type === 'relationship')) fields.status = has(ctx.actor, 'author') ? 'accepted' : has(ctx.actor, 'coordinator', 'planner') ? 'planned' : 'proposed';
      if (!before && !fields.status && !has(ctx.actor, 'author', 'coordinator', 'planner') && type !== 'contract') fields.status = 'proposed';
      const data = normalizeRecord(type, { ...fields, id: before?.id ?? given }, visible(model), before?.data);
      // Only a person who is the author names things as they like. An agent does not, not even one that acts as the author.
      if (type === 'object' && !mayUseAnyName(ctx.actor)) {
        const banned = unaskedFor(model, data, before?.data);
        if (banned.length) throw new RoomError('invalid', `"${String(data.name)}" cannot be used: ${namesWords(banned)} ${banned.length > 1 ? 'are names' : 'is a name'} that AI models fall back on. ${HOW_TO_NAME} Only if the author wants this very name: the author adds it to names in the vision.`, { banned: banned.map((one) => one.name) });
      }
      if (before) {
        // A former name stays an alias: the manuscript still uses it.
        if (type === 'object' && before.data.name && data.name !== before.data.name) {
          const aliases = (data.aliases as Array<{ text: string }> | undefined) ?? [];
          if (!aliases.some((alias) => alias.text === before.data.name)) data.aliases = [...aliases, { text: before.data.name, note: 'former name' }];
        }
        const set: Record<string, unknown> = {};
        for (const key of new Set([...Object.keys(before.data), ...Object.keys(data)])) if (!same(before.data[key], data[key])) set[key] = data[key] ?? null;
        if (type === 'contract' && Object.keys(set).length === 1 && 'revision' in set) delete set.revision;
        if (Object.keys(set).length) ops.push({ op: 'patch', id: before.id, set, base: before.rev });
        ids.push({ id: before.id, type, made: false });
      } else {
        const name = String(data.name ?? data.title ?? '');
        const id = type === 'project' ? 'project'
          : given ? (model.state.history.has(given) ? fail(open ? `The id ${given} was used before for something that is gone. Choose another.` : `The id ${given} cannot be used. Choose another.`) : isId(given) ? given : fail(`"${given}" cannot be an id. Use letters, digits, - and _.`))
            : type === 'scene' ? nextNumbered(model, taken, 's') : type === 'chapter' ? nextNumbered(model, taken, 'ch') : type === 'book' ? nextNumbered(model, taken, 'book')
              : type === 'contract' ? freeId(model, taken, `${data.scene}.contract`, newId('contract'))
                : type === 'object' ? (open ? freeId(model, taken, slug(name), newId('obj')) : freeId(model, taken, `${slug(name) || 'obj'}-${randomWord(4)}`, newId('obj'))) : type === 'event' ? freeId(model, taken, `ev-${slug(name)}`, newId('ev')) : newId(type === 'relationship' ? 'rel' : type);
        if (type === 'scene' && data.order === undefined) {
          const siblings = model.all('scene').filter((scene) => (scene.data.chapter ?? null) === (data.chapter ?? null) && (scene.data.book ?? null) === (data.book ?? null));
          data.order = siblings.reduce((most, scene) => Math.max(most, typeof scene.data.order === 'number' ? scene.data.order : 0), 0) + 1;
        }
        if ((type === 'chapter' || type === 'book') && data.order === undefined) data.order = model.all(type).reduce((most, one) => Math.max(most, typeof one.data.order === 'number' ? one.data.order : 0), 0) + 1;
        taken.add(id);
        ops.push({ op: 'create', type, id, data });
        if (type === 'contract') ops.push({ op: 'patch', id: String(data.scene), set: { contract: id } });
        ids.push({ id, type, made: true });
      }
    }
  }
}

function fail(message: string): never { throw new RoomError('invalid', message); }

// ---- what changes the plan once there is prose ----

/** Kinds of record that prose is written from. How a scene or a chapter is planned has a look of its own. */
const STANDS = new Set(['project', 'book', 'object', 'fact', 'event', 'relationship']);
/** Saying how sure something is, how somebody sounds or how the work is done does not change what is so. */
const HOW = new Set(['status', 'provenance', 'voice', 'quality', 'craft', 'scoring', 'requested', 'policy', 'budget', 'length', 'continuity']);

/** Of some changes to the plan, the records they alter or take out that written scenes rest on. Adding to the plan is free. */
function altered(ctx: Ctx, ops: Op[]): Version[] {
  const { model } = ctx;
  const rests = model.memo('plan.rests', () => new Set(model.scenes().filter((scene) => model.published(scene.id)).flatMap((scene) => [...restsOn(model, scene), ...(logOf(model, scene.id)?.entries ?? []).map((one) => one.subject)])));
  const empty = (value: unknown) => value === undefined || value === null || value === '' || (Array.isArray(value) && !value.length);
  const adds = (was: any, now: any): boolean => empty(was) || (Array.isArray(was) && Array.isArray(now) && was.every((one) => now.some((other) => same(one, other)))) || (isObject(was) && isObject(now) && Object.keys(was).every((key) => same(was[key], now[key]) || adds(was[key], now[key])));
  return ops.flatMap((op) => {
    if (op.op !== 'patch' && op.op !== 'delete') return [];
    const record = model.get(op.id);
    if (!record || !STANDS.has(record.type) || ['proposed', 'unknown', 'inferred'].includes(record.data.status)) return [];
    const { data } = record;
    if (![record.id, data.subject, data.object, data.from, data.to, data.scene, ...asArray(data.participants as any[]).map((one) => one?.id)].some((id) => typeof id === 'string' && rests.has(id))) return [];
    return op.op === 'delete' || Object.entries(op.set).some(([key, value]) => !HOW.has(key) && !adds(data[key], value)) ? [record] : [];
  });
}

/** What an agent says about changing the plan under scenes that are written: why, and not the same thing back and forth. */
export function guardPlan(ctx: Ctx, ops: Op[], why: unknown): void {
  if (ctx.actor.kind !== 'agent') return;
  const mine = altered(ctx, ops);
  if (!mine.length) return;
  if (!String(why ?? '').trim()) throw new RoomError('invalid', `Written scenes rest on ${mine.map((one) => ctx.model.name(one.id)).join(', ')}. Say in rationale why the plan has to change, and not the prose.`);
  for (const record of mine) {
    const op = ops.find((one) => (one.op === 'patch' || one.op === 'delete') && one.id === record.id)!;
    const next = op.op === 'patch' ? hashOf(Object.fromEntries(Object.entries({ ...record.data, ...op.set }).filter(([, value]) => value !== null && value !== undefined))) : '';
    const past: string[] = [];
    for (let at: Version | undefined = record, hops = 0; at && hops < 500 && at.actor.kind === 'agent'; hops += 1) { const print = hashOf(at.data); if (past[0] !== print) past.unshift(print); at = at.prev && at.prev !== at.rev ? ctx.model.state.versionAt(at.id, at.prev) : undefined; }
    if (past.length > new Set(past).size && past.includes(next)) throw new RoomError('missing_authority', `${ctx.model.name(record.id)} has been changed back and forth. It stays as it is until the author decides: ask with discuss, kind question.`, { waits_for: 'author', record: record.id });
  }
}

function outline(ctx: Ctx): unknown {
  const { model, view } = ctx;
  const findings = view.full ? validate(model, { includePassing: false }) : [];
  const left = openChecks(model);
  const done = doneOf(model, left);
  const scenes = model.scenes().filter((scene) => view.text(scene.id)).map((scene) => {
    const revision = model.published(scene.id);
    const mine = findings.filter((finding) => finding.scene === scene.id);
    const { blocking, undisposed } = gate(mine);
    return {
      id: scene.id, title: scene.data.title ?? null, book: scene.book, chapter: scene.chapter, order: scene.index + 1, ...(view.clearance === 'reader' ? {} : { state: scene.data.state ?? 'planned', standing: standingOf(model, left, scene.id) }),
      revision: revision ? `r${revision.number}` : null, words: revision ? revision.blocks.slice(0, view.blocksUpTo(scene.id)).reduce((sum, block) => sum + wordCount(block.text), 0) : 0,
      ...(view.full ? { blocking: blocking.length, warnings: undisposed.length, checks: left.scenes.get(scene.id)?.length ?? 0, has_contract: Boolean(model.get(scene.data.contract)) } : {}),
    };
  });
  const present = (version: Version) => ({ id: version.id, title: version.data.title ?? null, order: version.data.order ?? null });
  return {
    books: view.clearance === 'reader' ? [] : model.all('book').sort((a, b) => compare(a.data.order ?? 0, b.data.order ?? 0)).map(present),
    chapters: view.clearance === 'reader' ? [] : model.all('chapter').sort((a, b) => compare(a.data.order ?? 0, b.data.order ?? 0)).map((chapter) => { const mine = done.find((one) => one.chapter === chapter.id); return { ...present(chapter), book: chapter.data.book ?? null, ...(mine ? { done: mine.done, ...(mine.done ? {} : { not_done: mine.missing }) } : {}) }; }),
    ...(view.full ? { story: storyDone(model, left) } : {}),
    scenes,
    // What a reader is asked to guess at, as far as they have read. Nothing of the answer.
    questions: questionsOf(model).filter((one) => view.clearance !== 'reader' || !ctx.actor.through || (model.scene(ctx.actor.through.split('#')[0]!)?.index ?? -1) < one.reveal.index).map((one) => ({ id: one.id, ask: one.ask, ...(view.clearance === 'reader' ? {} : { record: one.record, revealed_in: one.reveal.id }) })),
  };
}

export const planOperations: Operation[] = [
  {
    name: 'get_project',
    description: 'The project: its brief and rules, who you are in it, the books, chapters and scenes in reading order with how far each is, the branches, and counts of what the plan holds.',
    input: object({ snapshot: SNAPSHOT }),
    reader: true,
    run: (ctx) => {
      const { model, view } = ctx;
      const project = model.get('project');
      const you = { ...who(ctx.actor), roles: ctx.actor.roles, clearance: view.clearance, ...(ctx.actor.through ? { reads_through: ctx.actor.through } : {}) };
      if (view.clearance === 'reader') return { title: project?.data.title ?? null, you, ...(outline(ctx) as object) };
      const counts: Record<string, number> = {};
      for (const object of model.all('object')) if (view.sees(object.id)) counts[object.data.kind ?? 'other'] = (counts[object.data.kind ?? 'other'] ?? 0) + 1;
      return {
        exists: Boolean(project), project: project ? { ...project.data, rev: project.rev } : null, policy: policyOf(project?.data), you, branch: ctx.branch, snapshot: ctx.snapshot,
        branches: [...ctx.engine.state.branches.values()].map((branch) => ({ name: branch.name, ...(branch.forked ? { from: branch.forked.from } : {}), changes: branch.log.length })),
        length: lengthOf(model), craft: craftView(model), ...(outline(ctx) as object), objects: counts, voice: { chosen: baselineOf(model), audition: auditionOf(model) },
        counts: { facts: model.all('fact').filter((one) => view.sees(one.id)).length, events: model.all('event').filter((one) => view.sees(one.id)).length, links: view.full ? allLinks(model).filter((link) => link.stored).length : undefined },
        journal: { sealed: ctx.engine.journal.sealed, writers: ctx.engine.journal.byWriter.size, problems: [...ctx.engine.journal.problems].map(([file, problem]) => ({ file, problem })) },
      };
    },
  },
  {
    name: 'put_records',
    description: `Makes or changes records of the plan, all or none: ${PLAN_KINDS.join(', ')}. With an id that exists, only the fields given are changed; without one, a record is made and its id returned. Later records in one call may name earlier ones by id. Give "delete": true with an id to remove a record. Object kinds: person, place, item, group, rule, theme, clue, secret, promise, arc, thread, subplot, motif, system (how one part of the world works). An event can happen out of sight (where: offstage, during: a scene) or before the story (where: backstory), move subplots (threads) and say when the reader learns of it (learned). status is how true something is (unknown, inferred, proposed, planned, accepted, superseded); authority is who may change it (fixed, protected, preferred, flexible, open). A contract belongs to a scene and lists requirements, each with id, target, predicate and what the predicate needs (min, max, equals, scope, severity block or warning). The guide lists the predicates.`,
    input: object({ records: list(any('A record: type, optionally id, and its fields.'), 'The records to make or change.'), reason: str('Why, for the history.') }, ['records']),
    writes: true,
    run: (ctx, input) => {
      const records = asArray(input.records);
      if (!records.length) throw new RoomError('invalid', 'Give at least one record.');
      const { ops, ids } = planOps(ctx, records);
      if (!ops.length) return { ok: true, unchanged: true, records: ids, snapshot: ctx.snapshot };
      // The prose follows the plan. To change the plan under it takes a reason and somebody else, since almost everything is then read again.
      const policy = policyOf(ctx.model.project());
      if (ctx.actor.kind === 'agent' && !policy.selfReview && policy.approvals > 0) {
        const mine = altered(ctx, ops);
        if (mine.length) throw new RoomError('unresolved_gate', `Written scenes rest on ${mine.slice(0, 6).map((one) => `${ctx.model.name(one.id)} [${one.id}]`).join(', ')}. First see whether the prose can be mended to fit the plan. If the plan has to change, put it forward with propose_change: records (all that belong together in one change), and rationale. Somebody else approves it, and every scene is then checked against it.`, { gate: 'plan', records: mine.map((one) => one.id) });
      }
      const written = ctx.write(ops, { reason: typeof input.reason === 'string' ? input.reason : undefined });
      const model = ctx.model;
      return { ok: true, tx: written.tx, snapshot: written.snapshot, records: ids.map((one) => ({ ...one, rev: model.get(one.id)?.rev ?? null })) };
    },
  },
  {
    name: 'check_names',
    description: 'The ban list: names and phrases AI models fall back on, banned unless a person asked for them. names: which are banned. text: banned phrases in it. Neither: the list, in pages.',
    input: object({ names: strings('Names to check.'), text: str('Prose to check for phrases.'), kind: str('What they are names of, or which list to give.', { enum: [...NAME_KINDS, 'phrases'] }), ...PAGING, snapshot: SNAPSHOT }),
    run: (ctx, input) => {
      if (input.kind && input.kind !== 'phrases' && !NAME_KINDS.includes(input.kind)) throw new RoomError('invalid', `The kind is one of ${NAME_KINDS.join(', ')}, phrases.`);
      const asked = requestedNames(ctx.model);
      const askedPhrases = askedByPeople(ctx.model, 'phrases');
      if (typeof input.text === 'string' && input.text.trim()) {
        const hits = phrasesIn([{ id: 'text', text: input.text.slice(0, 200_000) }]).filter((hit) => !phraseAsked(askedPhrases, hit));
        return { phrases: hits.map((hit) => ({ found: hit.text, id: hit.phrase.id, like: hit.phrase.example })), free: !hits.length, how: 'Say what happens here in words of this story. Only a person can allow a banned phrase.', snapshot: ctx.snapshot };
      }
      if (input.kind === 'phrases') return { phrases: BANNED_PHRASES.map((one) => ({ id: one.id, like: one.example, ...(askedPhrases.includes(one.id) ? { asked_for: true } : {}) })), snapshot: ctx.snapshot };
      const names = asArray(input.names).map(String).filter((name) => name.trim()).slice(0, 200);
      if (names.length) {
        return { names: names.map((name) => { const banned = unaskedFor(ctx.model, { kind: input.kind === 'people' ? 'person' : 'other', name }); return { name, free: !banned.length, ...(banned.length ? { banned: banned.map((one) => one.name) } : {}) }; }), how: HOW_TO_NAME, snapshot: ctx.snapshot };
      }
      const paged = page(bannedNames(input.kind), input.cursor, input.limit ?? 500, 5000);
      return { banned: paged.items.map((one) => ({ name: one.name, kinds: one.kinds, ...(one.ordinary ? { ordinary_word: true } : {}), ...(ctx.view.full && isRequested(asked, one) ? { asked_for: true } : {}) })), total: paged.total, ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}), snapshot: ctx.snapshot };
    },
  },
  {
    name: 'get_records',
    description: 'Records of the plan by id, or listed by type, kind or words in the name. A list gives each record in short; ask by id for all of one.',
    input: object({ ids: strings('Records to give in full.'), type: str('Only this type: object, fact, event, relationship, scene, contract, book, chapter, proposal, alternative, exception, assignment, change, comment, report, waiver, assertion.'), kind: str('For objects: only this kind.'), query: str('Only those whose name or title has these words.'), about: str('For facts, events and relationships: only those that name this record.'), ...PAGING, snapshot: SNAPSHOT }),
    run: (ctx, input) => {
      const { model, view } = ctx;
      if (Array.isArray(input.ids) && input.ids.length) {
        const found = input.ids.map(String).map((id: string) => model.get(id)).filter((version: Version | undefined): version is Version => Boolean(version) && view.sees(version!.id));
        return { records: found.slice(0, 50).map(record), missing: input.ids.filter((id: string) => !found.some((version: Version) => version.id === id)), snapshot: ctx.snapshot };
      }
      const types = typeof input.type === 'string' && input.type ? [input.type] : ['object', 'fact', 'event', 'relationship'];
      const words = typeof input.query === 'string' ? input.query.toLowerCase().trim() : '';
      let found = types.flatMap((type) => model.all(type)).filter((version) => view.sees(version.id));
      if (input.kind) found = found.filter((version) => version.data.kind === input.kind);
      if (words) found = found.filter((version) => [version.data.name, version.data.title, version.id, ...(version.data.aliases ?? []).map((alias: any) => alias.text)].some((text) => typeof text === 'string' && text.toLowerCase().includes(words)));
      if (input.about) found = found.filter((version) => JSON.stringify(version.data).includes(`"${input.about}"`));
      found.sort((a, b) => compare(a.type, b.type) || compare(String(a.data.name ?? a.data.title ?? a.id).toLowerCase(), String(b.data.name ?? b.data.title ?? b.id).toLowerCase()));
      const paged = page(found, input.cursor, input.limit, 200);
      return { records: paged.items.map(brief), total: paged.total, ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}), snapshot: ctx.snapshot };
    },
  },
  {
    name: 'get_history',
    description: 'Every version of a record: who changed what, when and why. For an object also where it is in the manuscript and where the plan expects it. With no id: the latest changes to the project, newest first.',
    input: object({ id: str('The record.'), connections: bool('For an object: include its manuscript connections by scene.'), ...PAGING }),
    run: (ctx, input) => {
      const { model, view } = ctx;
      if (!input.id) {
        if (!view.full) throw new RoomError('forbidden', 'The log of all changes is open only to those who may see everything.');
        const log = ctx.engine.log().reverse().map(({ tx, id, status }) => ({
          tx: id, at: tx.ts, by: tx.actor.name, branch: tx.branch, status: status.status, ...(status.code ? { code: status.code, message: status.message } : {}), ...(tx.reason ? { reason: tx.reason } : {}),
          changes: tx.ops.map((op) => ('id' in op ? `${op.op} ${op.op === 'create' ? `${op.type} ` : ''}${op.id}` : `${op.op} ${op.name}`)).slice(0, 12),
        }));
        const paged = page(log, input.cursor, input.limit, 100);
        return { changes: paged.items, total: paged.total, ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}) };
      }
      const now = ctx.need(input.id);
      const versions = ctx.engine.history(now.id).filter((version) => version.branch === ctx.branch || ctx.engine.branch(ctx.branch).heads.get(now.id) === version || isBefore(ctx, version));
      const rows = versions.map((version, index) => {
        const before = versions[index - 1];
        const changed = before ? [...new Set([...Object.keys(before.data), ...Object.keys(version.data)])].filter((key) => !same(before.data[key], version.data[key])) : [];
        return { rev: version.rev, version: version.number, branch: version.branch, by: version.actor.name, at: version.ts, ...(version.reason ? { reason: version.reason } : {}), ...(version.deleted ? { deleted: true } : {}), ...(before ? { changed: Object.fromEntries(changed.map((key) => [key, { from: before.data[key] ?? null, to: version.data[key] ?? null }])) } : { made: true }) };
      });
      const paged = page(rows.reverse(), input.cursor, input.limit, 100);
      return {
        record: record(now), versions: paged.items, total: paged.total, ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}),
        ...(now.type === 'object' && input.connections !== false ? { connections: coverageFor(ctx, now.id) } : {}),
      };
    },
  },
];

function isBefore(ctx: Ctx, version: Version): boolean {
  // Versions made on the branch this one was started from, before it was started.
  const head = ctx.engine.branch(ctx.branch).heads.get(version.id);
  for (let at = head, hops = 0; at && hops < 10_000; at = at.prev && at.prev !== at.rev ? ctx.engine.state.versionAt(version.id, at.prev) : undefined, hops += 1) if (at === version) return true;
  return false;
}

export function coverageFor(ctx: Ctx, id: string): unknown {
  const { model, view } = ctx;
  const found = coverage(model, id);
  const scenes = found.scenes.filter((scene) => view.text(scene.scene));
  return view.full ? found : { ...found, scenes: scenes.map((scene) => ({ ...scene, planned: scene.planned.map(() => 'planned') })), notes: [], totals: undefined };
}

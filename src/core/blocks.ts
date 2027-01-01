import { policyOf } from './access.js';
import { restsOn } from './eyes.js';
import { concerns, continuity, enforcedFor, logOf, type Entry, type Standing } from './continuity.js';
import { speeches } from './dialogue.js';
import type { ActorRef } from './journal.js';
import { sceneLinks } from './links.js';
import { MAIN_FRAME, type Model, type SceneInfo } from './model.js';
import type { Version } from './state.js';
import { asArray, compare, hashOf, isObject } from './util.js';
import { assertion } from './world.js';

/**
 * The review board. What has to be read again after a change is cut into small
 * blocks: one scene's facts, one person's facts, one person against the plan,
 * what one person says in one chapter. A block is made of pieces, and a review
 * is given for the pieces as they were read. Nothing is ever marked as due:
 * the flags of a block are the difference between how it stands and the nearest
 * state that somebody signed. So a review runs out by itself when something
 * under it changes, flags pile up until somebody reads the block, and putting
 * a thing back as it was takes its flag away.
 *
 * A change to the plan goes further than the records it touches. Every written
 * scene, and every person, place and thing, is measured against the plan as a
 * whole, so all of them come up again. Those that have to do with what changed
 * are near, and stand in the way of publishing; the rest are far, and are read
 * before anything is called done.
 */

export const BLOCK_KINDS = ['filed', 'scene', 'facts', 'ledger', 'plan', 'dialogue', 'seam', 'repeats', 'story', 'whole_plan'] as const;
export type BlockKind = typeof BLOCK_KINDS[number];

/** What a reviewer of each kind of block is asked. */
export const QUESTIONS: Record<BlockKind, { title: string; ask: string }> = {
  filed: { title: 'Are the facts of the scene on record as the scene has them?', ask: 'Read the scene beside its log. Is every fact that a later page could get wrong filed, under the right person, place or thing, with the value the words give it? Is anything filed that the scene does not say? Does it hold against how things stood before it?' },
  scene: { title: 'Does the scene do what was planned for it?', ask: 'Read the scene beside its record, what its chapter is for, its contract and the events planned for it. What was planned and is not there? What happens that the plan does not know, and should?' },
  facts: { title: 'Do the facts about this one agree with each other?', ask: 'Read everything on record about this one, in order. Could all of it be true of the same person, place or thing? Look at ages, dates, hours, places, what is known and when, what is in whose hands. Given what they know, why would they do what they do?' },
  ledger: { title: 'Do the facts of the chapter agree with each other, and with what came before?', ask: 'Read everything the chapter puts on record, about everybody, with what it takes over from earlier. Can all of it happen in this order, in this time, to these people? Look across people: who was where at the same hour, who could have known.' },
  plan: { title: 'Do the facts on record match the plan for this one?', ask: 'Read the plan for this one beside what the prose has put on record. What contradicts? What did the prose add that the plan should know? If the prose is right, the plan has to change.' },
  dialogue: { title: 'Does this one sound like themselves in this chapter?', ask: 'Read only their lines, beside their voice. Could somebody else have said any of them? Do age, place, time and schooling fit? Does anything they say go against what they know or have said?' },
  seam: { title: 'Do these two scenes join?', ask: 'Read the end of the one and the beginning of the other, as a reader turning the page. They may be by different hands. Is anything told twice, or any beat, image or gesture repeated? Does the tone or the voice jump? Does the reader know where, when and with whom they are? Does the second open as the first did?' },
  repeats: { title: 'Does the chapter repeat itself, or the book?', ask: 'Read the chapter for what comes back: a phrase, a comparison, a gesture, a joke, a way to open or close a scene, a point made twice, somebody introduced again. Look at read_book for what the checks counted. Keep what returns on purpose and grows. Mend the rest.' },
  story: { title: 'Do the facts of the whole story agree with each other?', ask: 'Read everything the prose has put on record, from the first scene to the last, about everybody and everything together. Does any scene take for granted what another makes impossible? Look across chapters: ages, dates, distances, seasons, who knew what when, rules of the world, promises and what became of them.' },
  whole_plan: { title: 'Does the whole plan still work?', ask: 'Read the plan from beginning to end as it is now, the changes last. Does every event still have its cause, every setup its payoff, every person a reason? Does the calendar hold? What did the change make impossible, pointless or too early?' },
};

export type Reviews = 'block' | 'note' | 'off';
/** Whether open blocks stand in the way of publishing, are only told, or are not kept. Part of the policy, which no agent sets. Where no facts are kept, they are only told unless the author wants more. */
export const reviewsOf = (model: Model): Reviews => (['block', 'note', 'off'] as const).find((one) => one === model.project().policy?.reviews) ?? (enforcedFor(model) === 'off' ? 'note' : 'block');

interface Piece { print: string; by: () => ActorRef[]; what: string; text: () => string }
export interface Block { key: string; kind: BlockKind; /** The person, place, scene or chapter it is about. */ about: string | null; chapter?: string | null; pieces: Map<string, Piece> }
export interface Flag { piece: string; change: 'new' | 'changed' | 'gone'; what: string; by: ActorRef[]; /** The plan changed somewhere that this has nothing directly to do with. */ far?: boolean; /** What of the plan changed. */ record?: string }
export interface Problem { id: string; by: string; at: number; note: string }
export interface Reviewed { block: Block; flags: Flag[]; /** What somebody found wrong, and nobody has signed off since. */ problems: Problem[]; /** The review it is measured against. */ last: Version | null; open: boolean; /** Open for more than a distant change to the plan. */ near: boolean }

const short = (value: unknown): string => hashOf(value).slice(0, 12);
export const blockPrint = (block: Block): string => hashOf([...block.pieces].map(([key, piece]) => [key, piece.print]).sort((a, b) => compare(a[0]!, b[0]!)));

// ---- who did what ----

const unique = (actors: Array<ActorRef | undefined>): ActorRef[] => [...new Map(actors.filter((one): one is ActorRef => Boolean(one)).map((one) => [one.id, one])).values()];

/** Everybody who made a record, or one part of it, what it is, since some moment. */
function handsOn(model: Model, record: Version, since: number, part: (data: Record<string, any>) => unknown): ActorRef[] {
  const hands: ActorRef[] = [];
  let later: Version = record;
  for (let hops = 0; hops < 10_000; hops += 1) {
    const before = later.prev && later.prev !== later.rev ? model.state.versionAt(later.id, later.prev) : undefined;
    if (!before || short(part(before.data)) !== short(part(later.data)) || Boolean(before.deleted) !== Boolean(later.deleted)) hands.push(later.actor);
    if (!before || (before.ts <= since && hands.length)) break;
    later = before;
  }
  return unique(hands.length ? hands : [record.actor]);
}

/** Who wrote a paragraph as it stands: the first revision that has it so. */
function writerOf(model: Model, scene: string, block: string, revision?: string): ActorRef | undefined {
  let at = revision ? model.revision(revision) : model.published(scene);
  const same = (revision: typeof at) => { const one = revision?.blocks.find((other) => other.id === block); return one ? short([one.text, one.frame ?? null]) : null; };
  const now = same(at);
  for (let hops = 0; at && hops < 500; hops += 1) {
    const parent = model.revision(at.parent);
    if (!parent || same(parent) !== now) return at.version.madeBy;
    at = parent;
  }
  return at?.version.madeBy;
}

/** Whether somebody wrote more than half of a text as it stands, whoever mended it last. Somebody else signs for it. */
export function wroteMost(model: Model, revision: string, actor: string): boolean {
  return model.memo(`blocks.most.${revision}.${actor}`, () => {
    const text = model.revision(revision);
    return Boolean(text) && text!.blocks.filter((block) => writerOf(model, text!.scene, block.id, revision)?.id === actor).length * 2 > text!.blocks.length;
  });
}

/** How long somebody counts as here after the last thing they did, measured against the last thing anybody did. */
const HERE = 2 * 3_600_000;
/** The agents at work who may review. */
export function roster(model: Model): ActorRef[] {
  return model.memo('blocks.roster', () => {
    const last = new Map<string, { actor: ActorRef; ts: number }>();
    for (const tx of model.state.txs.values()) if (tx.actor.kind === 'agent' && tx.actor.roles.some((role) => ['author', 'coordinator', 'reviewer'].includes(role)) && (tx.actor.clearance ?? 'full') === 'full' && tx.ts >= (last.get(tx.actor.id)?.ts ?? 0)) last.set(tx.actor.id, { actor: tx.actor, ts: tx.ts });
    const now = Math.max(0, ...[...last.values()].map((one) => one.ts));
    return [...last.values()].filter((one) => one.ts >= now - HERE).map((one) => one.actor).sort((a, b) => compare(a.id, b.id));
  });
}

// ---- the plan as a whole ----

/** What the story is made of. How a scene or a chapter is planned touches that scene, that chapter and the whole plan. */
const STORY = ['project', 'book', 'object', 'fact', 'event', 'relationship'] as const;
/** What says how the work is done, how sure something is, or how somebody sounds, which has checks of its own. */
const ASIDE = new Set(['quality', 'craft', 'scoring', 'requested', 'voice', 'length', 'shape', 'status', 'provenance', 'authority']);
const prints = new WeakMap<Version, string>();
function storyPrint(record: Version): string {
  let print = prints.get(record);
  if (!print) { print = short(Object.fromEntries(Object.entries(planned(record.data)).filter(([key]) => !ASIDE.has(key)))); prints.set(record, print); }
  return print;
}
const planNow = (model: Model): string => model.memo('blocks.plan', () => short(STORY.flatMap((type) => model.all(type).filter(stands).map((record) => [record.id, storyPrint(record)])).sort((a, b) => compare(a[0]!, b[0]!))));

/** Whether whoever made one change had the other before them. */
function knew(model: Model, later: string, earlier: string): boolean {
  const [a, b] = [model.state.txs.get(later), model.state.txs.get(earlier)];
  if (!b) return false;
  return !a || (a.writer === b.writer ? b.n < a.n : b.n <= (a.seen[b.writer] ?? 0));
}

/** What of the plan is not as it was when a review was signed. */
function planSince(model: Model, review: Version): Flag[] {
  return model.memo(`blocks.since.${review.id}`, () => {
    const out: Flag[] = [];
    for (const record of model.branch.heads.values()) {
      if (!(STORY as readonly string[]).includes(record.type)) continue;
      const hands: ActorRef[] = [];
      let was: Version | undefined = record;
      for (let hops = 0; was && !knew(model, review.rev, was.rev) && hops < 10_000; hops += 1) { hands.push(was.actor); was = was.prev && was.prev !== was.rev ? model.state.versionAt(was.id, was.prev) : undefined; }
      const [now, then] = [!record.deleted && stands(record), Boolean(was && !was.deleted && stands(was))];
      if (!hands.length || (!now && !then) || (now && then && storyPrint(record) === storyPrint(was!))) continue;
      out.push({ piece: WHOLE, change: !then ? 'new' : now ? 'changed' : 'gone', what: `the plan: ${called(model, record)}`, by: unique(hands), record: record.id });
    }
    return out;
  });
}

/** Everything in the plan that a scene has to do with. */
const around = (model: Model, scene: string): Set<string> => model.memo(`blocks.rests.${scene}`, () => new Set([...restsOn(model, model.scene(scene)!), ...(logOf(model, scene)?.entries ?? []).map((one) => one.subject)]));
function touches(model: Model, scene: string, id: string): boolean {
  const near = around(model, scene);
  const data = model.branch.heads.get(id)?.data ?? {};
  return id === 'project' || near.has(id) || [data.subject, data.object, data.from, data.to].some((one) => typeof one === 'string' && near.has(one)) || asArray(data.participants as any[]).some((one) => near.has(one?.id));
}

// ---- the pieces ----

/** The piece that stands for the plan as a whole. */
export const WHOLE = 'w';

const SETTINGS = new Set(['policy', 'budget', 'continuity', 'requested']);
const PROGRESS = new Set(['revision', 'state', 'contract']);
const planned = (data: Record<string, any>): Record<string, unknown> => Object.fromEntries(Object.entries(data).filter(([key]) => !PROGRESS.has(key) && !SETTINGS.has(key)));
const PLAN = ['project', 'book', 'chapter', 'object', 'fact', 'event', 'relationship', 'scene', 'contract'] as const;
/** What is only suggested is not the plan yet. */
const stands = (record: Version): boolean => !(['fact', 'event', 'relationship'].includes(record.type) && ['proposed', 'unknown', 'inferred'].includes(record.data.status));

const said = (model: Model, entry: Entry): string => `${model.name(entry.subject)}, ${entry.about.replace(/_/g, ' ')}: ${entry.does === 'leaves' ? `left as it was (${entry.why ?? ''})` : `${entry.does.replace(/_/g, ' ')} "${model.get(entry.value) ? model.name(entry.value) : entry.value}"`}`;
const called = (model: Model, record: Version): string => {
  const { data } = record;
  if (record.type === 'fact') return `the fact that ${model.name(data.subject)}, ${String(data.predicate).replace(/_/g, ' ')}, is ${data.value ?? model.name(data.object)}`;
  if (record.type === 'relationship') return `how ${model.name(data.from)} stands to ${model.name(data.to)}`;
  if (record.type === 'contract') return `the contract of ${model.name(data.scene)}`;
  return `${record.type === 'object' ? data.kind ?? 'record' : record.type} "${data.name ?? data.title ?? record.id}"`;
};

const planPiece = (model: Model, record: Version, since: number): Piece => ({ print: short(planned(record.data)), what: called(model, record), by: () => handsOn(model, record, since, planned), text: () => JSON.stringify({ id: record.id, type: record.type, ...planned(record.data) }) });

function entryPieces(model: Model, scene: string, keep: (entry: Entry) => boolean = () => true): Array<[string, Piece]> {
  const log = logOf(model, scene);
  if (!log) return [];
  const count = new Map<string, number>();
  const madeBy = model.get(log.id)?.madeBy;
  return log.entries.map((entry): [string, Piece] => {
    const slot = `${scene}|${entry.subject}|${entry.about}`;
    const at = count.get(slot) ?? 0;
    count.set(slot, at + 1);
    return [`e|${slot}|${at}`, { print: short([entry.does, entry.value, entry.who ?? null, entry.carry ?? false, entry.why ?? null]), what: `${model.name(scene)}: ${said(model, entry)}`, by: () => unique([madeBy]), text: () => `[${scene}] ${said(model, entry)}${entry.carry ? ' [to be carried on]' : ''}${entry.quote ? `  — "${entry.quote}"` : ''}` }];
  }).filter((_, index) => keep(log.entries[index]!));
}

const textPieces = (model: Model, scene: string): Array<[string, Piece]> => model.blocks(scene).map((block) => [`p|${scene}|${block.id}`, { print: short([block.text, block.frame ?? null]), what: `${model.name(scene)}, paragraph ${block.id}`, by: () => unique([writerOf(model, scene, block.id)]), text: () => `${block.id}: ${block.text}` }]);

// ---- the blocks ----

/** How much of each scene is read where two of them join. */
const SEAM = 6;
const seamKey = (before: string, after: string): string => `seam:${before}:${after}`;

/** Whether anybody but people works here. A person alone is asked for no reviews. */
const agentsHere = (model: Model): boolean => model.memo('blocks.agents', () => ['revision', 'continuity', ...PLAN].some((type) => model.all(type).some((record) => record.actor.kind === 'agent' || record.madeBy.kind === 'agent')));

const theirs = (model: Model, scene: SceneInfo): boolean => enforcedFor(model) === 'everyone' || model.published(scene.id)?.version.madeBy.kind === 'agent';
const chapterKey = (scene: SceneInfo): string => scene.chapter ?? '-';

/** Every block there is, with what it is made of. */
export function blocksOf(model: Model): Map<string, Block> {
  return model.memo('blocks.all', () => {
    const out = new Map<string, Block>();
    if (reviewsOf(model) === 'off' || !agentsHere(model)) return out;
    const since = (key: string): number => reviewsFor(model, key).filter((one) => one.data.verdict === 'holds').reduce((most, one) => Math.max(most, one.ts), 0);
    const add = (key: string, kind: BlockKind, about: string | null, pieces: Array<[string, Piece]>, more: Partial<Block> = {}): void => {
      const known = out.get(key);
      if (known) for (const [id, piece] of pieces) known.pieces.set(id, piece);
      else if (pieces.length) out.set(key, { key, kind, about, pieces: new Map(pieces), ...more });
    };
    const events = model.all('event').filter(stands);
    const facts = model.all('fact').filter(stands);
    const { entry } = continuity(model);
    const whole: Piece = { print: planNow(model), what: 'the plan as a whole', by: () => [], text: () => '' };
    const lines = new Map<string, number>();
    const about = new Set<string>();
    for (const scene of model.scenes()) {
      if (!model.published(scene.id)) continue;
      const chapter = chapterKey(scene);
      const log = logOf(model, scene.id);
      if (theirs(model, scene)) {
        if (enforcedFor(model) !== 'off') add(`filed:${scene.id}`, 'filed', scene.id, [...textPieces(model, scene.id), ...entryPieces(model, scene.id), ...(log?.asides || log?.nothing ? [['aside', { print: short([log.asides ?? null, log.nothing ?? null]), what: 'what the log sets aside', by: () => unique([model.get(log.id)?.madeBy]), text: () => `Set aside: ${[log.nothing ?? '', ...(log.asides ?? [])].filter(Boolean).join(' / ')}` }] as [string, Piece]] : [])]);
        const key = `scene:${scene.id}`;
        const contract = model.get(scene.data.contract);
        add(key, 'scene', scene.id, [
          ...[model.get(scene.id)!, ...(scene.chapter ? [model.get(scene.chapter)!] : []), ...(contract ? [contract] : []), ...events.filter((one) => one.data.scene === scene.id || one.data.during === scene.id), ...facts.filter((one) => one.data.from === scene.id)].map((record): [string, Piece] => [`r|${record.id}`, planPiece(model, record, since(key))]),
          ...textPieces(model, scene.id), [WHOLE, whole],
        ]);
      }
      const filed = (log?.entries ?? []).filter((one) => one.does !== 'leaves');
      if (filed.length) {
        const slots = new Set(filed.map((one) => `${one.subject}|${one.about}`));
        // What the chapter takes over from before it. If that changes, the chapter has to be read again.
        const over = (entry.get(scene.id) ?? []).filter((one) => slots.has(`${one.subject}|${one.about}`) && (!one.scene || chapterKey(model.scene(one.scene) ?? scene) !== chapter));
        add(`ledger:${chapter}`, 'ledger', scene.chapter, [...over.map((one): [string, Piece] => [`o|${scene.id}|${one.subject}|${one.about}`, { print: short(one.value), what: `what ${model.name(scene.id)} takes over: ${model.name(one.subject)}, ${one.about.replace(/_/g, ' ')}`, by: () => unique([sourceOf(model, one)]), text: () => `Taken over: ${model.name(one.subject)}, ${one.about.replace(/_/g, ' ')} is "${one.value}"${one.scene ? ` since ${model.name(one.scene)}` : ''}` }]), ...entryPieces(model, scene.id, (one) => one.does !== 'leaves')], { chapter: scene.chapter });
        for (const subject of new Set(filed.map((one) => one.subject))) { about.add(subject); add(`facts:${subject}`, 'facts', subject, entryPieces(model, scene.id, (one) => one.subject === subject && one.does !== 'leaves')); }
      }
      for (const speech of speeches(model, scene.id)) {
        if (!speech.speaker) continue;
        const key = `dialogue:${speech.speaker}:${chapter}`;
        const place = `${speech.speaker}|${scene.id}|${speech.block}`;
        const at = lines.get(place) ?? 0;
        lines.set(place, at + 1);
        const { speaker, block, start, end, text } = speech;
        add(key, 'dialogue', speaker, [[`d|${scene.id}|${block}|${at}`, {
          print: short(text), what: `${model.name(scene.id)}, ${block}: "${text.slice(0, 80)}"`, text: () => `${model.name(scene.id)}, ${block}: "${text}"`,
          // Whoever says whose line it is has as much to do with it as whoever wrote it.
          by: () => unique([writerOf(model, scene.id, block), ...sceneLinks(model, scene.id).links.filter((link) => link.stored && link.relation === 'speaks' && link.target === speaker && link.ranges.some((range) => range.block === block && range.start < end && range.end > start)).map((link) => model.get(link.id)?.madeBy)]),
        }]], { chapter: scene.chapter });
      }
    }
    for (const block of [...out.values()]) {
      if (block.kind !== 'dialogue') continue;
      const person = model.get(block.about);
      if (person && isObject(person.data.voice)) block.pieces.set('voice', { print: short(person.data.voice), what: `the voice of ${model.name(person.id)}`, by: () => handsOn(model, person, since(block.key), (data) => data.voice ?? null), text: () => `Voice: ${JSON.stringify(person.data.voice)}` });
    }
    for (const id of about) {
      const key = `plan:${id}`;
      const records = [model.get(id)!, ...facts.filter((one) => one.data.subject === id || one.data.object === id), ...events.filter((one) => asArray(one.data.participants as any[]).some((two) => two?.id === id) || asArray(one.data.leaves as any[]).some((two) => two?.subject === id)), ...model.all('relationship').filter((one) => stands(one) && (one.data.from === id || one.data.to === id))].filter(Boolean);
      add(key, 'plan', id, [...records.map((record): [string, Piece] => [`r|${record.id}`, planPiece(model, record, since(key))]), ...out.get(`facts:${id}`)!.pieces, [WHOLE, whole]]);
    }
    const written = model.scenes().filter((scene) => model.published(scene.id));
    written.forEach((scene, at) => {
      const before = written[at - 1];
      if (theirs(model, scene)) add(`repeats:${chapterKey(scene)}`, 'repeats', scene.chapter, textPieces(model, scene.id), { chapter: scene.chapter });
      // Two scenes join where nothing unwritten stands between them.
      if (!before || before.book !== scene.book || before.index !== scene.index - 1 || !(theirs(model, scene) || theirs(model, before))) return;
      add(seamKey(before.id, scene.id), 'seam', scene.id, [...textPieces(model, before.id).slice(-SEAM), ...textPieces(model, scene.id).slice(0, SEAM)]);
    });
    const logged = written.filter((scene) => logOf(model, scene.id)?.entries.length);
    // Within one chapter, the chapter's ledger is the whole story.
    if (new Set(logged.map(chapterKey)).size > 1) add('story', 'story', null, logged.map((scene): [string, Piece] => {
      const mine = entryPieces(model, scene.id, (one) => one.does !== 'leaves');
      return [`s|${scene.id}`, { print: short(mine.map(([key, piece]) => [key, piece.print])), what: `the facts of ${model.name(scene.id)}`, by: () => unique([model.get(logOf(model, scene.id)!.id)?.madeBy]), text: () => mine.map(([, piece]) => piece.text()).join('\n') }];
    }));
    const plan = PLAN.flatMap((type) => model.all(type).filter(stands));
    if (plan.some((record) => record.type !== 'project')) add('whole_plan', 'whole_plan', null, plan.map((record): [string, Piece] => [`r|${record.id}`, planPiece(model, record, since('whole_plan'))]));
    return out;
  });
}

const sourceOf = (model: Model, one: Standing): ActorRef | undefined => { const record = model.get(one.source); return record?.type === 'continuity' ? record.madeBy : record?.actor; };

// ---- reviews ----

const reviewsFor = (model: Model, key: string): Version[] => model.memo('blocks.reviews', () => {
  const by = new Map<string, Version[]>();
  for (const one of model.all('assertion')) if (one.data.kind === 'block_review' && one.data.withdrawn !== true) by.set(one.data.block, [...(by.get(one.data.block) ?? []), one]);
  for (const list of by.values()) list.sort((a, b) => compare(a.ts, b.ts) || compare(a.id, b.id));
  return by;
}).get(key) ?? [];

/** The pieces a review was given for. Each keeps only what was different from the one it was measured against. */
function signedPieces(model: Model, review: Version, depth = 0): Map<string, string> {
  return model.memo(`blocks.signed.${review.id}`, () => {
    const on = review.data.on && depth < 2000 ? model.get(review.data.on) : undefined;
    const pieces = new Map(on ? signedPieces(model, on, depth + 1) : []);
    for (const key of asArray(review.data.gone as string[])) pieces.delete(key);
    for (const [key, print] of Object.entries((review.data.set ?? {}) as Record<string, string>)) pieces.set(key, print);
    return pieces;
  });
}

function difference(block: Block, signed: Map<string, string>): { set: Record<string, string>; gone: string[] } {
  return { set: Object.fromEntries([...block.pieces].filter(([key, piece]) => signed.get(key) !== piece.print).map(([key, piece]) => [key, piece.print])), gone: [...signed.keys()].filter((key) => !block.pieces.has(key)) };
}

/** Of a piece that is not there any more: what it was, and who took it out. */
function gone(model: Model, key: string): { what: string; by: ActorRef[] } {
  const [kind, first, ...rest] = key.split('|');
  if (kind === 'r') { const record = model.branch.heads.get(first!); return { what: record ? called(model, record) : first!, by: unique([record?.actor]) }; }
  if (kind === 's') return { what: `the facts of ${model.name(first)}`, by: unique([model.branch.heads.get(first!)?.actor]) };
  if (kind === 'voice') return { what: 'the voice sheet', by: [] };
  const text = model.published(first!);
  const log = text ? logOf(model, first!) : null;
  const what = kind === 'e' || kind === 'o' ? `${model.name(rest[0])}, ${String(rest[1] ?? '').replace(/_/g, ' ')}, in ${model.name(first)}` : `${kind === 'd' ? 'a line' : 'a paragraph'} of ${model.name(first)} (${rest[0]})`;
  return { what, by: unique([(kind === 'e' || kind === 'o') && log ? model.get(log.id)?.madeBy : text?.version.madeBy ?? model.branch.heads.get(first!)?.actor]) };
}

/** How every block stands: what changed in it since the nearest state somebody signed, and what was found wrong. */
export function reviewed(model: Model): Map<string, Reviewed> {
  return model.memo('blocks.reviewed', () => new Map([...blocksOf(model)].map(([key, block]) => {
    const all = reviewsFor(model, key);
    let last: Version | null = null;
    let nearest: ReturnType<typeof difference> | null = null;
    for (const review of all) {
      if (review.data.verdict !== 'holds') continue;
      const off = difference(block, signedPieces(model, review));
      // The nearest state counts, and of two as near the later. A review of a draft does not disturb the text that is out.
      if (!nearest || Object.keys(off.set).length + off.gone.length <= Object.keys(nearest.set).length + nearest.gone.length) { nearest = off; last = review; }
    }
    // A second reader's signature under the scene and its log says the same thing.
    const text = block.kind === 'filed' ? model.published(block.about!) : undefined;
    const read = Boolean(text && assertion(model, block.about!, 'continuity_review', MAIN_FRAME, text.id));
    const off = read ? { set: {}, gone: [] } : nearest ?? difference(block, new Map());
    const before = last ? signedPieces(model, last) : new Map<string, string>();
    const flags: Flag[] = [
      ...Object.keys(off.set).map((piece): Flag => { const one = block.pieces.get(piece)!; return { piece, change: before.has(piece) ? 'changed' : 'new', what: one.what, by: one.by() }; }),
      ...off.gone.map((piece): Flag => ({ piece, change: 'gone', ...gone(model, piece) })),
    ];
    // A change somewhere in the plan is told record by record, and how near each is to this block.
    const at = flags.findIndex((flag) => flag.piece === WHOLE);
    if (at >= 0) {
      const since = last ? planSince(model, last) : [];
      // Signed before the plan as a whole was part of it: it holds for the plan as it was then.
      const nothing = !last || (!before.has(WHOLE) && !since.length);
      const mine = new Set(flags.map((flag) => flag.piece));
      const told = since.filter((flag) => !mine.has(`r|${flag.record}`)).map((flag): Flag => ({ ...flag, far: !(block.kind === 'scene' && touches(model, block.about!, flag.record!)) }));
      flags.splice(at, 1, ...(nothing ? [] : told.length || since.length ? told : [{ piece: WHOLE, change: 'changed' as const, what: 'the plan', by: [], far: true }]));
    }
    const cleared = all.map((one) => one.data.verdict).lastIndexOf('holds');
    const problems = all.slice(cleared + 1).map((one): Problem => ({ id: one.id, by: one.madeBy.name, at: one.ts, note: String(one.data.note ?? '') }));
    return [key, { block, flags, problems, last, open: flags.length > 0 || problems.length > 0, near: problems.length > 0 || flags.some((flag) => !flag.far) }];
  })));
}

/** What a review adds to the record: only what differs from the one it is measured against. */
export function signing(model: Model, key: string): Record<string, unknown> {
  const { block, last } = reviewed(model).get(key)!;
  const { set, gone: out } = difference(block, last ? signedPieces(model, last) : new Map());
  return { ...(last ? { on: last.id } : {}), set, ...(out.length ? { gone: out } : {}) };
}

/**
 * Whose changes put a block on the board. The first time a block is read, the
 * plan that was there before it caused nothing: what brought it up is the prose.
 */
export function causes(one: Reviewed): ActorRef[] {
  const prose = one.last ? [] : one.flags.filter((flag) => !flag.piece.startsWith('r|') && flag.piece !== 'voice');
  return unique((prose.length ? prose : one.flags).flatMap((flag) => flag.by));
}

/**
 * Whether somebody may review a block. Nobody reads their own work, and whoever
 * mended something is not the one to say that it is mended, as long as somebody
 * is at work who had no hand in what changed. Where everybody had one, as in
 * the plan of a whole team, those who did not write the text last may read it.
 */
export function mayReview(model: Model, one: Reviewed, actor: ActorRef): boolean {
  if (actor.kind === 'human' || policyOf(model.project()).selfReview) return true;
  const agents = causes(one).filter((hand) => hand.kind !== 'human');
  if (!agents.some((hand) => hand.id === actor.id)) return true;
  if (agents.length === 1 || roster(model).some((other) => !agents.some((hand) => hand.id === other.id))) return false;
  return !['filed', 'scene', 'seam'].includes(one.block.kind) || model.published(one.block.about!)?.version.madeBy.id !== actor.id;
}

/** The blocks that have to do with a scene. The whole plan is one of them where a chapter begins. */
export function blocksAround(model: Model, scene: string): string[] {
  const info = model.scene(scene)!;
  const chapter = chapterKey(info);
  const subjects = new Set([...concerns(model, scene).map((one) => one.id), ...(logOf(model, scene)?.entries ?? []).filter((one) => one.does !== 'leaves').map((one) => one.subject)]);
  const speakers = new Set(speeches(model, scene).map((one) => one.speaker).filter((one): one is string => Boolean(one)));
  const first = !info.chapter || !model.scenes().some((other) => other.chapter === info.chapter && other.id !== scene && model.published(other.id));
  const all = blocksOf(model);
  return [`filed:${scene}`, `scene:${scene}`, `ledger:${chapter}`, ...[...subjects].flatMap((id) => [`facts:${id}`, `plan:${id}`]), ...[...speakers].map((id) => `dialogue:${id}:${chapter}`), ...(first ? ['whole_plan'] : [])].filter((key) => all.has(key));
}

/** What is read about a scene once it is in the book: how it joins the scenes around it, and what its chapter repeats. It does not keep the scene out, and the scene is not finished without it. */
export function blocksAfter(model: Model, scene: string): string[] {
  const info = model.scene(scene)!;
  const [before, after] = [model.scenes()[info.index - 1], model.scenes()[info.index + 1]];
  const all = blocksOf(model);
  return [...(before ? [seamKey(before.id, scene)] : []), ...(after ? [seamKey(scene, after.id)] : []), `repeats:${chapterKey(info)}`].filter((key) => all.has(key));
}

/** What a block is called in a list. */
export function blockName(model: Model, block: Block): string {
  const name = model.name(block.about);
  const where = block.chapter ? model.name(block.chapter) : 'scenes outside a chapter';
  switch (block.kind) {
    case 'filed': return `${name}: its facts on record`;
    case 'scene': return `${name}: the scene against its plan`;
    case 'facts': return `${name}: facts against each other`;
    case 'ledger': return `${where}: the general ledger`;
    case 'plan': return `${name}: facts against the plan`;
    case 'dialogue': return `${name}: dialogue in ${where}`;
    case 'seam': return `${model.name(block.key.split(':')[1])} into ${name}: where they join`;
    case 'repeats': return `${where}: what it repeats`;
    case 'story': return 'The whole story: its facts against each other';
    default: return 'The whole plan';
  }
}

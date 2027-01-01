import { wroteMost } from '../core/blocks.js';
import { forwardOps } from './forward.js';
import { partsOf, printOf, restsOn, secondLook, waiting } from '../core/eyes.js';
import { continuity, continuityPrint, filedUnder, logOf, normalizeEntries, planAgainstProse, standsPrint, unfiled, type Entry } from '../core/continuity.js';
import { notLogged, sayDetail } from '../core/details.js';
import { voicesPrint } from '../core/voice.js';
import fs from 'node:fs';
import path from 'node:path';
import { has, policyOf } from '../core/access.js';
import type { Op } from '../core/journal.js';
import { aliasTable, linkById, meaningOf, passagesFor, RELATIONS, SCAN_SOURCE, sceneLinks, semanticContext, type LinkView } from '../core/links.js';
import { alignBlocks, paragraphs, plainText, resolveAnchor, type Block, type Incoming, type Range, type RevisionData } from '../core/manuscript.js';
import { interval, MAIN_FRAME, type Model } from '../core/model.js';
import { contractItems, validate, type Finding } from '../core/rules.js';
import { beatIds, scoringOf } from '../core/points.js';
import { checkRelation } from '../core/schema.js';
import { STAGES } from '../core/tropes.js';
import { formatOf, pageCount, scriptElements, scriptParagraphs, scriptText, splitScript, type Format } from '../core/script.js';
import { normalize, normalizeWords, wordCount } from '../core/text.js';
import { asArray, compare, estimateTokens, isObject, newId, page, RoomError } from '../core/util.js';
import { effects, frameFingerprint } from '../core/world.js';
import { hashOf, plural, same } from '../core/util.js';
import { ensureBudget, usageOp } from './budget.js';
import { coverageFor, planOps } from './ops-plan.js';
import { pointsView } from './ops-points.js';
import { excerpt, link as wholeLink, record } from './present.js';
import { any, bool, int, list, num, object, PAGING, SNAPSHOT, str, strings, View, type Ctx, type Operation } from './room.js';
import type { Version } from '../core/state.js';

/** The manuscript and what is connected to it. */

const DETAIL = ['who', 'from', 'to', 'item', 'place', 'audience', 'channel', 'mode', 'technique', 'beat', 'stage'] as const;

export const LINK_INPUT = any('A connection: target (a record id), relation, and the passage as quote with optionally block, before, after or occurrence to say which of several. Depending on the relation also who, from, to, place, audience, channel (physical, phone, letter, memory...), only (true: takes part in no other way), item (the contract item it is evidence for), technique (for uses_technique, with stage setup, build or payoff if the trope is larger than the scene) or beat (for lands_beat), with the scene as target if none is given, confidence (0 to 1), note.');

export interface LinkDraft { ops: Op[]; made: Array<{ index: number; id: string; review: string }>; unresolved: Array<{ index: number; error: string; detail?: unknown }>; skipped: Array<{ index: number; why: string; id?: string }> }

/** Turn what a writer sent as connections into records, each with exact offsets. One that cannot be placed is reported and holds nothing else up. */
export function linkOps(ctx: Ctx, model: Model, scene: string, revision: string, blocks: Block[], inputs: unknown[]): LinkDraft {
  const out: LinkDraft = { ops: [], made: [], unresolved: [], skipped: [] };
  const existing = model.all('link').filter((one) => one.data.scene === scene && one.data.revision === revision);
  const table = aliasTable(model);
  // Looked up in the model given, which may hold records that the same request proposes.
  const view = new View(model, ctx.actor);
  const need = (id: unknown): Version => {
    const version = typeof id === 'string' ? model.get(id) : undefined;
    if (!version || !view.sees(version.id)) throw new RoomError('not_found', `There is no record with the id ${String(id).slice(0, 80)}.`);
    return version;
  };
  for (const [index, input] of inputs.entries()) {
    try {
      if (!isObject(input)) throw new RoomError('invalid', 'A connection is an object.');
      const relation = checkRelation(input.relation);
      const wanted = String(input.target ?? (RELATIONS[relation] === 'craft' ? scene : ''));
      const [targetId, item] = wanted.split('#');
      const target = need(targetId);
      const anchors = Array.isArray(input.ranges) && input.ranges.length ? input.ranges : [input];
      const ranges: Range[] = anchors.map((anchor: any) => resolveAnchor(blocks, anchor));
      const detail: Record<string, unknown> = {};
      for (const key of DETAIL) {
        if (typeof input[key] !== 'string' || !input[key]) continue;
        if (key !== 'channel' && key !== 'mode' && key !== 'technique' && key !== 'beat' && key !== 'stage' && input[key] !== 'reader') need(input[key]);
        detail[key] = input[key];
      }
      if (input.only === true) detail.only = true;
      if (RELATIONS[relation] === 'knowledge' && relation !== 'reveals_to_reader' && relation !== 'conceals' && !detail.who) throw new RoomError('invalid', `"${relation}" needs who: the character, or "reader".`);
      if ((relation === 'holds' || relation === 'uses') && !detail.who) throw new RoomError('invalid', `"${relation}" needs who.`);
      if (relation === 'uses_technique') {
        const technique = String(input.technique ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');
        if (!scoringOf(model).techniques.has(technique)) throw new RoomError('invalid', technique ? `There is no technique "${technique.slice(0, 40)}". get_points with catalog: true lists them.` : '"uses_technique" needs technique: which one.');
        detail.technique = technique;
        if (detail.stage !== undefined && !(STAGES as readonly unknown[]).includes(detail.stage)) throw new RoomError('invalid', `stage is one of ${STAGES.join(', ')}.`);
      } else { delete detail.technique; delete detail.stage; }
      if (relation === 'lands_beat') {
        const known = beatIds(model, model.scene(scene)?.book ?? null);
        if (!known.includes(String(input.beat))) throw new RoomError('invalid', known.length ? `"lands_beat" needs beat, one of: ${known.join(', ')}.` : 'This book has no path with beats.');
      } else delete detail.beat;
      if (relation === 'transfers' && target.type !== 'event' && !detail.to) throw new RoomError('invalid', '"transfers" needs to (and from, if known), or an event as its target.');
      if (relation === 'named') {
        // A name is found by the scanner. Recording it again is only needed to say which of several it is.
        const quote = normalizeWords(ranges[0]!.quote);
        const known = [...(table.folded.get(quote) ?? []), ...(table.exact.get(normalizeWords(ranges[0]!.quote, true)) ?? [])];
        if (!known.some((entry) => entry.object === target.id)) throw new RoomError('invalid_anchor', `"${ranges[0]!.quote}" is not a name or approved alias of ${model.name(target.id)}. Add the alias to the record, or use referred_to for a pronoun or description.`);
        if (known.length === 1 && !known[0]!.common) { out.skipped.push({ index, why: 'The scanner finds this name by itself.' }); continue; }
      }
      const same = existing.find((one) => one.data.target === wanted && one.data.relation === relation && one.data.detail?.technique === detail.technique && one.data.detail?.beat === detail.beat && JSON.stringify(one.data.ranges.map((range: Range) => [range.block, range.start, range.end])) === JSON.stringify(ranges.map((range) => [range.block, range.start, range.end])));
      if (same) { out.skipped.push({ index, why: 'The same connection is already recorded.', id: same.id }); continue; }
      const human = ctx.actor.kind === 'human' && has(ctx.actor, 'author', 'coordinator', 'reviewer');
      const review = relation === 'named' || human ? 'accepted' : 'proposed';
      const id = newId('link');
      const frame = blocks.find((block) => block.id === ranges[0]!.block)?.frame ?? MAIN_FRAME;
      out.ops.push({
        op: 'create', type: 'link', id, data: {
          target: item ? `${target.id}#${item}` : target.id, targetRev: target.rev, ...(meaningOf(target) ? { targetMeaning: meaningOf(target) } : {}), relation, scene, revision, frame, ranges,
          source: relation === 'named' ? SCAN_SOURCE : input.source === 'extractor' ? 'extractor' : human || has(ctx.actor, 'reviewer') && !has(ctx.actor, 'writer') ? 'reviewer' : 'writer',
          review, ...(review === 'accepted' ? { reviewedBy: ctx.actor, reviewedAt: ctx.now } : {}), ...(Object.keys(detail).length ? { detail } : {}),
          ...(typeof input.confidence === 'number' ? { confidence: Math.max(0, Math.min(1, input.confidence)) } : {}), ...(typeof input.note === 'string' && input.note ? { note: input.note.slice(0, 2000) } : {}),
          ...(typeof input.item === 'string' && !item ? { target: `${target.id}#${input.item}` } : {}),
          context: semanticContext(model, scene, blocks, ranges),
          ...(Array.isArray(input.basis) ? { basis: input.basis.map(String).map((basis: string) => ({ id: basis, rev: need(basis).rev })) } : {}),
        },
      });
      out.made.push({ index, id, review });
    } catch (error) {
      if (!(error instanceof RoomError)) throw error;
      out.unresolved.push({ index, error: error.message, ...(error.detail === undefined ? {} : { detail: error.detail }) });
    }
  }
  return out;
}

/** A link as one actor may see it: of the things a name could be, only those the actor may know of. */
let showing: Ctx | null = null;
function presentLink(model: Model, link: LinkView): Record<string, unknown> {
  const shown = wholeLink(model, link);
  if (!showing || showing.view.full || !link.candidates) return shown;
  const view = showing.view;
  return { ...shown, candidates: link.candidates.filter((id) => view.sees(id)).map((id) => ({ id, name: model.name(id) })) };
}

export function summary(findings: Finding[]): Record<string, number> {
  const count = (test: (finding: Finding) => boolean) => findings.filter(test).length;
  return { pass: count((one) => one.outcome === 'pass'), fail: count((one) => one.outcome === 'fail'), unknown: count((one) => one.outcome === 'unknown'), not_applicable: count((one) => one.outcome === 'not_applicable'), blocking: count((one) => one.blocks) };
}


const CONTINUITY = 'Each fact of the scene, filed under the person, place, system or subplot it belongs to, and what the scene takes for granted: [{does, subject, about, value, quote, carry}]. does: sets, changes, relies_on, uses (with who) or leaves (with why). subject: a record id; about: which side of it (whereabouts, left_hand; for a tracked thing with, place or state); value: how it stands, in the same words each time; quote: the words that do it; carry: true if the next scene with this subject must deal with it. Left out: the log of the text before is kept. Guide topic continuity.';

/** The log of a scene, against the text it is of. */
export function continuityOp(model: Model, scene: string, revision: string, blocks: Block[], given: unknown, nothing: unknown, asides: unknown = undefined): Op {
  const entries = normalizeEntries(given ?? [], model);
  const why = typeof nothing === 'string' && nothing.trim() ? nothing.trim().slice(0, 1000) : undefined;
  const set = [...new Set(asArray(asides as string[]).map((one) => String(one).trim().slice(0, 400)).filter(Boolean))].slice(0, 100);
  const strange = set.find((one) => !blocks.some((block) => block.text.includes(one)));
  if (strange) throw new RoomError('invalid_anchor', `These words are set aside and are not in one paragraph of the text: "${strange.slice(0, 120)}".`);
  if (!entries.length && !why) throw new RoomError('invalid', 'The continuity log is empty. Give entries, or say why there is nothing to log.');
  const lost = entries.find((one) => one.quote && !blocks.some((block) => block.text.includes(one.quote!)));
  if (lost) throw new RoomError('invalid_anchor', `These words of the continuity log are not in one paragraph of the text: "${lost.quote!.slice(0, 120)}".`);
  return { op: 'create', type: 'continuity', id: newId('log'), data: { scene, revision, entries, ...(why ? { nothing: why } : {}), ...(set.length ? { asides: set } : {}) } };
}

/** The log of the text before, carried to a new one: entries whose words still stand go on as they were; the rest are kept, and wait for new words. */
export function carriedLog(ctx: Ctx, model: Model, scene: string, parent: string, revision: string, blocks: Block[]): { op: Op; carried: number; needs_quote: Entry[] } | null {
  const log = logOf(model, scene, parent);
  if (!log) return null;
  const stands = (quote: string) => blocks.some((block) => block.text.includes(quote));
  const needs = log.entries.filter((one) => one.quote && !stands(one.quote));
  const asides = (log.asides ?? []).filter(stands);
  return { op: { op: 'create', type: 'continuity', id: newId('log'), data: { scene, revision, entries: log.entries, ...(log.nothing ? { nothing: log.nothing } : {}), ...(asides.length ? { asides } : {}), carried: log.id, hands: [...new Set([...log.hands, ctx.actor.id])] } }, carried: log.entries.length - needs.length, needs_quote: needs };
}

export const openFindings = (ctx: Ctx, findings: Finding[]): Finding[] => findings.filter((one) => one.outcome !== 'pass' && one.outcome !== 'not_applicable' && ctx.view.finding(one));

/** What became of the recorded connections of a scene between two of its revisions. */
export function connectionsAcross(model: Model, scene: string, from: string | undefined, to: string): { kept: number; moved: number; stale: string[]; lost: string[]; ambiguous: string[] } {
  const out = { kept: 0, moved: 0, stale: [] as string[], lost: [] as string[], ambiguous: [] as string[] };
  if (!from) return out;
  const before = new Map(sceneLinks(model, scene, from).links.filter((link) => link.stored && link.validity === 'current').map((link) => [link.id, link]));
  for (const link of sceneLinks(model, scene, to).links) {
    if (!link.stored || !before.has(link.id)) continue;
    if (link.validity === 'current') { if (link.moved) out.moved += 1; else out.kept += 1; } else if (link.validity === 'stale') out.stale.push(link.id);
    else if (link.validity === 'ambiguous') out.ambiguous.push(link.id);
    else out.lost.push(link.id);
  }
  return out;
}

function sceneView(ctx: Ctx, id: string, revisionId?: string, options: { links?: boolean; layout?: boolean; contract?: boolean; after?: string; maxChars?: number } = {}): Record<string, unknown> {
  const { model, view } = ctx;
  const scene = model.scene(id);
  if (!scene || !view.text(id)) throw new RoomError('not_found', `There is no scene with the id ${String(id).slice(0, 80)}.`);
  const reader = view.clearance === 'reader';
  const revision = revisionId && !reader ? model.revision(revisionId) : model.published(id);
  if (revisionId && !reader && (!revision || revision.scene !== id)) throw new RoomError('not_found', `Scene ${id} has no revision ${revisionId}.`);
  const upTo = view.blocksUpTo(id);
  const allowed = (revision?.blocks ?? []).slice(0, upTo);
  // A long scene comes in parts, each ending on a whole paragraph.
  const from = options.after ? allowed.findIndex((block) => block.id === options.after) + 1 : 0;
  if (options.after && from === 0) throw new RoomError('not_found', `Scene ${id} has no paragraph ${options.after}.`);
  let blocks = allowed.slice(from);
  if (options.maxChars) {
    let size = 0;
    const fits = blocks.findIndex((block) => { size += block.text.length + 40; return size > options.maxChars!; });
    if (fits > 0) blocks = blocks.slice(0, fits); else if (fits === 0) blocks = blocks.slice(0, 1);
  }
  const more = from + blocks.length < allowed.length;
  const out: Record<string, unknown> = {
    scene: reader ? { id, title: scene.data.title ?? null } : { id, title: scene.data.title ?? null, book: scene.book, chapter: scene.chapter, pov: scene.data.pov ?? null, location: scene.data.location ?? null, time: scene.data.time ?? null, frames: model.frames(id), state: scene.data.state ?? 'planned', summary: scene.data.summary ?? null, rev: scene.version.rev },
    revision: revision ? { id: revision.id, number: revision.number, label: `r${revision.number}`, ...(reader ? {} : { parent: revision.parent, by: revision.version.actor.name, at: revision.version.ts, published: scene.data.revision === revision.id }) } : null,
    blocks: blocks.map((block) => ({ id: block.id, text: block.text, ...(block.frame && !reader ? { frame: block.frame } : {}) })),
    words: allowed.reduce((sum, block) => sum + wordCount(block.text), 0), format: formatOf(model, id), ...(formatOf(model, id) === 'script' ? { pages: pageCount(allowed) } : {}),
    ...(more ? { next_after: blocks[blocks.length - 1]!.id, note: 'The scene goes on. Ask again with after set to next_after.' } : {}),
  };
  if (options.layout && out.format === 'script') {
    const kinds = scriptElements(allowed);
    out.layout = Object.fromEntries(allowed.map((block, index) => [block.id, kinds[index]!.map(({ kind, start }) => ({ kind, start }))]));
  }
  const shown = new Set(blocks.map((block) => block.id));
  if (reader) return out;
  if (options.links && revision) out.links = sceneLinks(model, id, revision.id).links.filter((link) => view.link(link) && (!(from || more) || link.ranges.some((range) => shown.has(range.block)))).map((link) => presentLink(model, link));
  if (options.contract !== false) {
    const contract = model.get(scene.data.contract);
    if (contract) {
      const seen = (ids: unknown): string[] => (Array.isArray(ids) ? ids.filter((one) => view.sees(one)) : []);
      const cast = contract.data.cast;
      out.contract = {
        id: contract.id, revision: contract.data.revision, rev: contract.rev, items: contractItems(contract.data).filter((item) => [item.target, item.equals, item.who, item.what].every((one) => !one || view.sees(one))), freedoms: contract.data.freedoms ?? [],
        // A cast that leaves somebody out for the asker is not said to be complete.
        cast: cast ? { expected: seen(cast.expected), forbidden: seen(cast.forbidden), ...(cast.closed && seen(cast.expected).length === (cast.expected ?? []).length ? { closed: true } : {}) } : null,
        ...(Array.isArray(contract.data.strategies) ? { strategies: contract.data.strategies.filter((one: { who: string }) => view.sees(one.who)) } : {}),
      };
    }
  }
  out.revisions = model.all('revision').filter((one) => one.data.scene === id).sort((a, b) => compare(b.data.number, a.data.number) || compare(b.ts, a.ts)).slice(0, 60)
    .map((one) => ({ id: one.id, label: `r${one.data.number}`, parent: one.data.parent, by: one.actor.name, at: one.ts, published: one.id === scene.data.revision, earlier: Boolean(scene.data.revision) && one.id !== scene.data.revision && model.isAncestor(one.id, scene.data.revision) }));
  out.drafts = model.all('revision').filter((one) => one.data.scene === id && one.id !== scene.data.revision && (!scene.data.revision || !model.isAncestor(one.id, scene.data.revision)))
    .sort((a, b) => compare(b.ts, a.ts)).slice(0, 10).map((one) => ({ id: one.id, label: `r${one.data.number}`, parent: one.data.parent, by: one.actor.name, at: one.ts }));
  return out;
}

function findText(blocks: Block[], query: string, exact: boolean): Array<{ block: string; start: number; end: number; text: string }> {
  const needle = normalize(query.trim(), exact).text;
  const found: Array<{ block: string; start: number; end: number; text: string }> = [];
  if (!needle) return found;
  for (const block of blocks) {
    const hay = normalize(block.text, exact);
    for (let at = hay.text.indexOf(needle); at !== -1; at = hay.text.indexOf(needle, at + needle.length)) found.push({ block: block.id, start: hay.from[at]!, end: hay.to[at + needle.length - 1]!, text: block.text });
  }
  return found;
}

/** Markdown as chapters and scenes. A heading starts a chapter; a line of *** or --- or a third-level heading starts a scene. */
export function splitManuscript(text: string): { title?: string; chapters: Array<{ title?: string; scenes: Array<{ title?: string; text: string }> }> } {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const tops = lines.filter((line) => /^#\s+\S/.test(line)).length;
  const seconds = lines.filter((line) => /^##\s+\S/.test(line)).length;
  const bookTitle = tops === 1 && seconds > 0;
  const out: ReturnType<typeof splitManuscript> = { chapters: [] };
  let chapter: { title?: string; scenes: Array<{ title?: string; text: string }> } | null = null;
  let scene: { title?: string; text: string } | null = null;
  const startChapter = (title?: string) => { chapter = { ...(title ? { title } : {}), scenes: [] }; out.chapters.push(chapter); scene = null; };
  const startScene = (title?: string) => { if (!chapter) startChapter(); scene = { ...(title ? { title } : {}), text: '' }; chapter!.scenes.push(scene); };
  for (const line of lines) {
    const heading = /^(#{1,3})\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      if (heading[1] === '#' && bookTitle) { out.title = heading[2]!; continue; }
      if (heading[1] === '###') startScene(heading[2]!);
      else startChapter(heading[2]!);
      continue;
    }
    if (/^\s*(\*\s*\*\s*\*|-{3,}|_{3,}|#|\u2042)\s*$/.test(line)) { scene = null; continue; }
    if (!scene) { if (!line.trim()) continue; startScene(); }
    (scene as unknown as { text: string }).text += `${line}\n`;
  }
  out.chapters = out.chapters.map((one) => ({ ...one, scenes: one.scenes.filter((part) => part.text.trim()) })).filter((one) => one.scenes.length);
  return out;
}

/** The manuscript as clean Markdown: prose and headings, and nothing the engine added. */
export function manuscriptMarkdown(ctx: Ctx, book?: string): string {
  const { model, view } = ctx;
  const parts: string[] = [];
  const title = model.project().title;
  let lastBook: string | null | undefined;
  let lastChapter: string | null | undefined;
  let first = true;
  if (title && !book) parts.push(`# ${title}`);
  for (const scene of model.scenes()) {
    if ((book && scene.book !== book) || !view.text(scene.id)) continue;
    const revision = model.published(scene.id);
    if (!revision) continue;
    if (scene.book !== lastBook && scene.book && model.all('book').length > 1) parts.push(`# ${model.name(scene.book)}`);
    if (scene.chapter !== lastChapter || scene.book !== lastBook) {
      if (scene.chapter) parts.push(`## ${model.name(scene.chapter) || scene.chapter}`);
      first = true;
    }
    if (!first) parts.push('* * *');
    const prose = plainText(revision.blocks.slice(0, view.blocksUpTo(scene.id)));
    // The lines of a script are lines. Two spaces at the end keep them so in Markdown.
    parts.push(formatOf(model, scene.id) === 'script' ? prose.replace(/(\S)\n(?=\S)/g, '$1  \n') : prose);
    lastBook = scene.book;
    lastChapter = scene.chapter;
    first = false;
  }
  return `${parts.join('\n\n')}\n`;
}

/** The scenes that are scripts, as one Fountain file. Prose is no script, so scenes in prose are left out and named. */
export function manuscriptFountain(ctx: Ctx, book?: string): { text: string; skipped: string[] } {
  const { model, view } = ctx;
  const title = model.project().title;
  const parts: string[] = title ? [`Title: ${title}`] : [];
  const skipped: string[] = [];
  let last: string | null | undefined;
  for (const scene of model.scenes()) {
    if ((book && scene.book !== book) || !view.text(scene.id)) continue;
    const revision = model.published(scene.id);
    if (!revision) continue;
    if (formatOf(model, scene.id) !== 'script') { skipped.push(scene.id); continue; }
    if (scene.chapter && scene.chapter !== last) parts.push(`# ${model.name(scene.chapter)}`);
    last = scene.chapter;
    parts.push(scriptText(revision.blocks.slice(0, view.blocksUpTo(scene.id)), String(scene.data.title ?? scene.id)));
  }
  return { text: `${parts.join('\n\n')}\n`, skipped };
}

/** What a second reader asks of a scene before signing. No machine can answer these, and each has let a mistake through. */
const SIGNING = ['Is anybody here, or doing something, who cannot be: dead, elsewhere, asleep, not met yet?', 'For each body and each thing: where was it last, in what condition, in whose hands? Can it be what it is here? Think of water, fire, weather, wounds and full hands.', 'Does anybody know, or guess, what they have not been told?', 'Is a rule of this world broken, or an "always" or "never" about somebody?', 'Do hours, distances, ages, sums and the weather fit what came before?', 'Does the text say anything that a later scene could get wrong and the log leaves out?'];

/** What a signature was given for besides the words: how things stood before the scene, or how its people are meant to sound. */
const signedFor = (kind: string, scene: string, model: Model): Record<string, string> => (kind === 'continuity_review' ? { stood: standsPrint(model, scene) } : kind === 'voice_review' ? { voices: voicesPrint(model, scene) } : {});

/** Scenes that are out and do not hold any more, mostly since something before them changed. */
const rereads = (ctx: Ctx): Array<{ scene: string; title: string | null; because: string[] }> => {
  const open = validate(ctx.model, { includePassing: false }).filter((finding) => finding.scene && finding.rule !== 'FLAG-01' && (finding.blocks || finding.key.endsWith(':reread')) && ctx.view.finding(finding) && ctx.view.text(finding.scene));
  return [...new Set(open.map((finding) => finding.scene!))].map((scene) => ({ scene, title: ctx.model.scene(scene)?.data.title ?? null, because: open.filter((finding) => finding.scene === scene).slice(0, 5).map((finding) => finding.message) }));
};

/** What an agent brings in goes the way of every draft: it is put forward, and published once the checks and a reviewer let it. */
const asChange = (ctx: Ctx, id: string, title: string, ops: Op[], scenes: string[]): Op => ({ op: 'create', type: 'change', id, data: { title, base: ctx.snapshot, head: ctx.engine.branch(ctx.branch).head, ops, scenes, reads: [], preserved: [], status: 'proposed' } });
const WAITS = 'Nothing is published yet. An agent brings text in as a draft: it needs its log, its reviews and an approval like any other, and then commit_change.';

const operations: Operation[] = [
  {
    name: 'read_scene',
    description: 'The text of a scene as paragraphs with their ids, with the scene\'s point of view, place, frames and contract. Gives the published revision unless another is named. With links: everything connected to its passages, recorded or found by the name scanner.',
    input: object({ scene: str('The scene.'), revision: str('A revision of it, such as a draft. Default: the published one.'), links: bool('Include the connections.'), layout: bool('For a script: what each line is.'), after: str('For a long scene: go on after this paragraph, from next_after of the answer before.'), max_chars: int('Give at most about this much text, ending on a whole paragraph.'), snapshot: SNAPSHOT }, ['scene']),
    reader: true,
    run: (ctx, input) => ({ ...sceneView(ctx, String(input.scene), typeof input.revision === 'string' && input.revision ? input.revision : undefined, { links: input.links === true, layout: input.layout === true, ...(typeof input.after === 'string' && input.after ? { after: input.after } : {}), ...(Number(input.max_chars) > 0 ? { maxChars: Number(input.max_chars) } : {}) }), snapshot: ctx.snapshot }),
  },
  {
    name: 'submit_draft',
    description: 'Saves a new revision of a scene as a draft, together with the connections, proposed records, questions and deviations that go with it. Nothing is published. Paragraphs keep their ids where the text is the same or only edited. Each connection names its passage by quote; the offsets are worked out here, and one that cannot be placed is returned as unresolved without holding up the rest. Returns the revision, what became of earlier connections, and the result of every check as if the draft were published.',
    input: object({
      scene: str('The scene.'), text: str('The prose, or for a scene that is a script its Fountain text. A blank line parts two paragraphs.'), blocks: list(object({ id: str('The id of the paragraph this replaces, if any.'), text: str('The paragraph.'), frame: str('The frame it belongs to, if not the main one.') }, ['text']), 'Instead of text: the paragraphs one by one.'),
      base: str('The revision this was written from. Default: your last draft of the scene, or the published revision.'), assignment: str('The assignment this is for.'), links: list(LINK_INPUT, 'Connections between passages of this draft and the plan.'),
      records: list(any('A record for the plan, as in put_records.'), 'What the draft adds to or changes in the story: events, facts, objects. A writer\'s are saved as proposals.'),
      questions: strings('Open questions for whoever reviews.'), deviations: strings('Where the draft departs from its contract or the plan, and why.'),
      continuity: list(any('An entry.'), CONTINUITY), nothing_to_log: str('Instead of continuity: why this scene sets nothing and takes nothing for granted.'), asides: strings('Words of the scene, quoted, that no later scene need know: a number or a passer-by said once. What the text says and the log does not is asked about otherwise.'), partial: bool('True if the draft is not finished.'), note: str('A note on this revision.'), propose: bool('Put it forward at once, so that others can check it, in place of an earlier draft that waits.'),
    }, ['scene']),
    writes: true,
    run: (ctx, input) => {
      const { model } = ctx;
      const scene = ctx.need(input.scene, 'scene');
      const assignment = input.assignment ? ctx.need(input.assignment, 'assignment') : undefined;
      if (assignment && assignment.data.actor?.id !== ctx.actor.id) throw new RoomError('forbidden', `That assignment is ${assignment.data.actor?.name}'s.`);
      if (assignment && !(assignment.data.scope ?? []).includes(scene.id)) throw new RoomError('invalid', `That assignment does not cover ${scene.id}.`);
      // A cap on rounds of revision ends an argument that is going nowhere.
      if (assignment) ensureBudget(model, assignment);
      const mine = assignment?.data.drafts?.[scene.id];
      const parentId: string | null = typeof input.base === 'string' && input.base ? input.base : mine ?? scene.data.revision ?? null;
      const parent = parentId ? model.revision(parentId) : undefined;
      if (parentId && (!parent || parent.scene !== scene.id)) throw new RoomError('stale_input', `Scene ${scene.id} has no revision ${parentId} to base this on.`);
      const incoming: Incoming[] | null = Array.isArray(input.blocks) && input.blocks.length ? input.blocks.filter(isObject).map((block: any) => ({ ...(typeof block.id === 'string' && block.id ? { id: block.id } : {}), text: String(block.text ?? '').trim(), ...(typeof block.frame === 'string' && block.frame ? { frame: block.frame } : {}) })).filter((block: Incoming) => block.text)
        : typeof input.text === 'string' ? (formatOf(model, scene.id) === 'script' ? scriptParagraphs : paragraphs)(input.text) : null;
      if (incoming && !incoming.length) throw new RoomError('invalid', 'The draft has no text.');
      for (const block of incoming ?? []) if (block.frame && !model.frames(scene.id).some((frame) => frame.id === block.frame)) throw new RoomError('invalid', `Scene ${scene.id} has no frame "${block.frame}". Its frames: ${model.frames(scene.id).map((frame) => frame.id).join(', ')}.`);
      const aligned = incoming ? alignBlocks(parent?.blocks ?? [], incoming, parent?.next ?? 1) : null;
      const changed = aligned !== null && (!parent || JSON.stringify(aligned.blocks.map((block) => [block.id, block.text, block.frame ?? null])) !== JSON.stringify(parent.blocks.map((block) => [block.id, block.text, block.frame ?? null])));
      if (!changed && !parent) throw new RoomError('invalid', 'Send the text of the draft.');
      const ops: Op[] = [];
      const revisionId = changed ? newId('rev') : parent!.id;
      const blocks = changed ? aligned!.blocks : parent!.blocks;
      if (changed) {
        const data: RevisionData = { scene: scene.id, parent: parent?.id ?? null, number: (parent?.number ?? 0) + 1, blocks, next: aligned!.next, origin: 'draft', ...(typeof input.note === 'string' && input.note ? { note: input.note.slice(0, 2000) } : {}) };
        ops.push({ op: 'create', type: 'revision', id: revisionId, data });
        if ((scene.data.state ?? 'planned') === 'planned') ops.push({ op: 'patch', id: scene.id, set: { state: 'drafting' } });
      }
      const plan = asArray(input.records).length ? planOps(ctx, asArray(input.records)) : { ops: [], ids: [] };
      ops.push(...plan.ops);
      // Connections may point at records proposed in the same request.
      const withPlan = plan.ops.length ? ctx.preview(plan.ops) : model;
      const links = linkOps(ctx, withPlan, scene.id, revisionId, blocks, asArray(input.links));
      ops.push(...links.ops);
      for (const [kind, texts] of [['question', asArray(input.questions)], ['deviation', asArray(input.deviations)]] as const) {
        for (const text of texts) if (typeof text === 'string' && text.trim()) ops.push({ op: 'create', type: 'comment', id: newId('note'), data: { about: scene.id, scene: scene.id, revision: revisionId, kind, text: text.trim().slice(0, 4000), open: true } });
      }
      // A small mend of the prose does not ask for the whole log again. A second reader still signs the new text.
      const carry = changed && parent && (input.continuity === 'carry' || (input.continuity === undefined && !input.nothing_to_log)) ? carriedLog(ctx, withPlan, scene.id, parent.id, revisionId, blocks) : null;
      if (carry) ops.push(carry.op);
      else if ((input.continuity !== undefined && input.continuity !== 'carry') || input.nothing_to_log) ops.push(continuityOp(withPlan, scene.id, revisionId, blocks, input.continuity, input.nothing_to_log, input.asides));
      if (changed) ops.push(usageOp(assignment?.id, { output: estimateTokens(blocks.map((block) => block.text).join('\n\n')) }, `Draft of ${scene.id}`));
      if (assignment) ops.push({ op: 'patch', id: assignment.id, set: { drafts: { ...(assignment.data.drafts ?? {}), [scene.id]: revisionId }, status: input.partial === true ? 'active' : 'submitted', rounds: (assignment.data.rounds ?? 0) + (changed ? 1 : 0) } });
      // A finished draft is everybody's to read and to mend, so nobody keeps it.
      const lease = input.partial === true ? undefined : ctx.engine.state.leases.get(String(assignment?.data.lease ?? ''));
      if (lease && lease.released === undefined) ops.push({ op: 'release', id: lease.id });
      const forward = input.propose === true && input.partial !== true ? forwardOps(ctx, scene.id, revisionId, { title: `Publish ${scene.id}`, ...(assignment ? { assignment: assignment.id } : {}) }) : null;
      if (forward) ops.push(...forward.ops, ...(assignment ? [{ op: 'patch' as const, id: assignment.id, set: { change: forward.change } }] : []));
      if (!ops.length) return { ok: true, unchanged: true, revision: revisionId, unresolved: links.unresolved, skipped: links.skipped, snapshot: ctx.snapshot };
      const written = ctx.write(ops, { reason: typeof input.note === 'string' ? input.note : `Draft of ${scene.id}` });
      // The checks, as they would come out if this draft were the published text.
      const after = ctx.preview([{ op: 'patch', id: scene.id, set: { revision: revisionId } }]);
      const findings = validate(after, { scenes: [scene.id] });
      return {
        ok: true, tx: written.tx, snapshot: written.snapshot, revision: revisionId, label: `r${changed ? (parent?.number ?? 0) + 1 : parent!.number}`, ...(forward ? { change: forward.change } : {}), parent: changed ? parent?.id ?? null : parent!.parent, published: false,
        blocks: blocks.map((block) => ({ id: block.id, words: wordCount(block.text), ...(parent && !parent.blocks.some((old) => old.id === block.id && old.text === block.text) ? { changed: true } : {}), ...(block.from ? { from: block.from } : {}) })),
        links: links.made, unresolved: links.unresolved, skipped: links.skipped, records: plan.ids,
        connections: connectionsAcross(after, scene.id, scene.data.revision, revisionId),
        ...(carry ? { continuity: { carried: carry.carried, ...(carry.needs_quote.length ? { needs_quote: carry.needs_quote, how: 'These entries\' words are gone. Send them again with new quotes: log_continuity with merge: true and only those entries.' } : {}), signature: 'A second reader signs the new text again.' } } : {}),
        checks: { ...summary(findings), findings: openFindings(ctx, findings) }, ...(scoringOf(after).on ? { points: pointsView(after, new View(after, ctx.actor), scene.id) } : {}),
      };
    },
  },
  {
    name: 'add_links',
    description: 'Records connections between passages of a revision that already exists and the plan. Each names its passage by quote; offsets are worked out here. A reviewer\'s or author\'s own connection counts at once if they are a person; anyone else\'s waits for review.',
    input: object({ scene: str('The scene.'), revision: str('The revision. Default: the published one.'), links: list(LINK_INPUT, 'The connections.') }, ['scene', 'links']),
    writes: true,
    run: (ctx, input) => {
      const scene = ctx.need(input.scene, 'scene');
      const revision = ctx.model.revision(typeof input.revision === 'string' && input.revision ? input.revision : scene.data.revision);
      if (!revision || revision.scene !== scene.id) throw new RoomError('not_found', `Scene ${scene.id} has no ${input.revision ? `revision ${input.revision}` : 'text yet'}.`);
      const links = linkOps(ctx, ctx.model, scene.id, revision.id, revision.blocks, asArray(input.links));
      const written = links.ops.length ? ctx.write(links.ops, { reason: `Connections in ${scene.id}` }) : null;
      return { ok: true, ...(written ? { tx: written.tx } : {}), snapshot: ctx.snapshot, revision: revision.id, links: links.made, unresolved: links.unresolved, skipped: links.skipped };
    },
  },
  {
    name: 'review_link',
    description: 'Accepts or rejects connections as evidence, or marks them as unclear. Accepting one whose passage has moved fixes it to where the passage is now. For a name that could be several things, give the scanner\'s link id for the one it is. Returns the connections as they now stand and every check of their scenes whose result changed.',
    input: object({ links: strings('The connections, by id.'), disposition: str('What to do with them.', { enum: ['accept', 'reject', 'ambiguous'] }), reason: str('Why.'), change: str('A proposed change: judge the connections as they are in its text.'), except: strings('Ids among them to leave as they are.') }, ['links', 'disposition']),
    writes: true,
    run: (ctx, input) => {
      // In a change, a passage is judged where the new text has it, so that sound evidence need not wait for publication.
      const model = input.change ? ctx.after(input.change) : ctx.model;
      const skip = new Set(asArray(input.except).map(String));
      const wanted = asArray(input.links).map(String).filter((id) => !skip.has(id));
      if (!wanted.length) throw new RoomError('invalid', 'Name at least one connection.');
      const verdict = input.disposition === 'accept' ? 'accepted' : input.disposition === 'reject' ? 'rejected' : input.disposition === 'ambiguous' ? 'ambiguous' : null;
      if (!verdict) throw new RoomError('invalid', 'The disposition is accept, reject or ambiguous.');
      const ops: Op[] = [];
      const scenes = new Set<string>();
      const ids: string[] = [];
      for (const id of wanted) {
        const view = linkById(model, id);
        if (!view || !ctx.view.link(view)) throw new RoomError('not_found', `There is no connection with the id ${id}.`);
        scenes.add(view.scene);
        const judged = { review: verdict, reviewedBy: ctx.actor, reviewedAt: ctx.now, ...(typeof input.reason === 'string' && input.reason ? { reviewReason: input.reason.slice(0, 2000) } : {}) };
        if (!view.stored) {
          // The scanner's find is not a record. Saying what it is, or is not, makes one.
          const made = newId('link');
          ops.push({ op: 'create', type: 'link', id: made, data: { target: view.target, targetRev: model.get(view.target)?.rev, relation: 'named', scene: view.scene, revision: view.revision, frame: view.frame, ranges: view.ranges, source: SCAN_SOURCE, ...judged } });
          ids.push(made);
          continue;
        }
        if (verdict === 'accepted' && (view.validity === 'deleted' || view.validity === 'ambiguous' || view.validity === 'dangling')) throw new RoomError('invalid_anchor', `${id} cannot be accepted as it is: ${view.why} Record the connection again on the passage it belongs to.`, { link: id, validity: view.validity });
        const set: Record<string, unknown> = { ...judged };
        // Accepted, it is accepted for what its target says now.
        if (verdict === 'accepted' && meaningOf(model.get(view.target))) Object.assign(set, { targetRev: model.get(view.target)!.rev, targetMeaning: meaningOf(model.get(view.target)) });
        if (verdict === 'accepted' && view.validity !== 'pending' && (view.anchored !== view.revision || view.validity === 'stale')) {
          Object.assign(set, { revision: view.revision, ranges: view.ranges, frame: view.frame, context: semanticContext(model, view.scene, model.blocks(view.scene, view.revision), view.ranges) });
          const basis = model.get(id)?.data.basis;
          if (Array.isArray(basis)) set.basis = basis.map((one: { id: string }) => ({ id: one.id, rev: model.get(one.id)?.rev ?? null }));
        }
        ops.push({ op: 'patch', id, set, base: view.rev });
        ids.push(id);
      }
      const before = new Map(validate(model, { scenes: [...scenes] }).map((finding) => [finding.key, finding.outcome]));
      const written = ctx.write(ops, { reason: typeof input.reason === 'string' ? input.reason : `Review: ${input.disposition}` });
      const after = input.change ? ctx.after(input.change) : ctx.model;
      const findings = validate(after, { scenes: [...scenes] });
      return {
        ok: true, tx: written.tx, snapshot: written.snapshot, links: ids.map((id) => linkById(after, id)).filter((view): view is LinkView => Boolean(view)).map((view) => presentLink(after, view)),
        checks_changed: findings.filter((finding) => before.get(finding.key) !== finding.outcome && ctx.view.finding(finding)).map((finding) => ({ key: finding.key, rule: finding.rule, scene: finding.scene, item: finding.item, was: before.get(finding.key) ?? null, now: finding.outcome, message: finding.message })),
      };
    },
  },
  {
    name: 'log_continuity',
    description: 'Writes down what a scene makes the case and what it takes for granted, for a text that is already there. It replaces the log of that text. See continuity in submit_draft for the entries.',
    input: object({ scene: str('The scene.'), revision: str('The revision. Default: the published one.'), entries: list(any('An entry.'), CONTINUITY), nothing: str('Instead of entries: why this scene sets nothing and takes nothing for granted.'), asides: strings('Words of the scene that no later scene need know.'), merge: bool('Keep the log, and replace only entries with the same subject, about and does.') }, ['scene']),
    writes: true,
    run: (ctx, input) => {
      const scene = ctx.need(input.scene, 'scene');
      const revision = typeof input.revision === 'string' && input.revision ? ctx.model.revision(input.revision) : ctx.model.published(scene.id);
      if (!revision || revision.scene !== scene.id) throw new RoomError('not_found', `Scene ${scene.id} has no such text.`);
      const before = input.merge === true ? logOf(ctx.model, scene.id, revision.id) : null;
      let entries = input.entries;
      if (before) {
        const given = normalizeEntries(input.entries ?? [], ctx.model);
        const key = (one: Entry) => `${one.does}\n${one.subject}\n${one.about}`;
        const replaced = new Set(given.map(key));
        entries = [...before.entries.filter((one) => !replaced.has(key(one))), ...given];
      }
      const op = continuityOp(ctx.model, scene.id, revision.id, revision.blocks, entries, input.nothing ?? before?.nothing, input.asides ?? before?.asides?.filter((one) => revision.blocks.some((block) => block.text.includes(one))));
      // Whoever had a hand in the log does not sign it, also when somebody else mended part of it.
      if (before && op.op === 'create') op.data.hands = [...new Set([...before.hands, ctx.actor.id])];
      const written = ctx.write([op], { reason: `Continuity of ${scene.id}` });
      const after = ctx.preview([{ op: 'patch', id: scene.id, set: { revision: revision.id } }]);
      return { ok: true, tx: written.tx, snapshot: written.snapshot, revision: revision.id, clashes: openFindings(ctx, validate(after, { rules: ['CONT-01', 'CONT-02', 'CONT-03', 'CONT-04', 'CONT-05', 'ITEM-02'], scenes: [scene.id] })) };
    },
  },
  {
    name: 'get_continuity',
    description: 'With neither scene nor subject: the plan against the prose, fact by fact: agrees, expands (the plan says nothing of it, and later scenes are bound by it), contradicts, missing, not_yet. With subject and no scene: every fact that the scenes have filed under it, with quotes, and which still hold. With scene: How things stand when a scene begins, for everybody and everything the logs of earlier scenes, the plan and what happened out of sight say something about: With the entries of the scene itself, what was marked to be carried on and is not dealt with yet, words that cannot be said of somebody, and what clashes. With revision or change: as if that were published.',
    input: object({ scene: str('The scene.'), revision: str('A draft of it.'), change: str('As it would be after this proposed change.'), subject: str('Only this record.'), ...PAGING, snapshot: SNAPSHOT }),
    run: (ctx, input) => {
      if (!input.scene && !input.subject) {
        const at = input.change ? ctx.after(input.change) : ctx.model;
        const rows = planAgainstProse(at).filter((one) => ctx.view.sees(one.subject) && (!one.source || ctx.view.sees(one.source)) && (!one.scene || ctx.view.text(one.scene)));
        const counts = Object.fromEntries(['agrees', 'expands', 'contradicts', 'missing', 'not_yet'].map((verdict) => [verdict, rows.filter((one) => one.verdict === verdict).length]));
        const paged = page(rows, input.cursor, input.limit, 200);
        return { counts, compared: paged.items.map((one) => ({ ...one, name: at.name(one.subject) })), total: paged.total, ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}), snapshot: ctx.snapshot };
      }
      if (!input.scene) {
        const subject = ctx.need(input.subject, 'object');
        const at = input.change ? ctx.after(input.change) : ctx.model;
        const known = filedUnder(at, subject.id).filter((one) => ctx.view.text(one.scene));
        return { subject: subject.id, name: at.name(subject.id), facts: known.map(({ subject: _subject, ...one }) => one), given: at.all('fact').filter((fact) => fact.data.subject === subject.id && ctx.view.sees(fact.id)).map((fact) => ({ about: fact.data.predicate, value: fact.data.value ?? at.name(fact.data.object), ...(fact.data.rulesOut ? { cannot_be_said: fact.data.rulesOut } : {}) })), snapshot: ctx.snapshot };
      }
      const scene = ctx.need(input.scene, 'scene');
      let model = input.change ? ctx.after(input.change) : ctx.model;
      if (input.revision) {
        if (model.revision(input.revision)?.scene !== scene.id) throw new RoomError('not_found', `Scene ${scene.id} has no revision ${input.revision}.`);
        model = ctx.preview([...(input.change ? ctx.need(input.change, 'change').data.ops : []), { op: 'patch', id: scene.id, set: { revision: input.revision } }]);
      }
      const { view } = ctx;
      const log = logOf(model, scene.id);
      const mine = (id: string) => view.sees(id) && (!input.subject || id === input.subject);
      return {
        scene: scene.id, on_entry: (continuity(model).entry.get(scene.id) ?? []).filter((one) => mine(one.subject) && (!one.scene || view.text(one.scene))).map((one) => ({ subject: one.subject, name: model.name(one.subject), about: one.about, value: one.value, since: one.scene, ...(one.carry ? { carry: true } : {}) })),
        log: log ? { entries: log.entries.filter((one) => mine(one.subject)), ...(log.asides ? { asides: log.asides } : {}), ...(log.nothing ? { nothing: log.nothing } : {}), words_gone: log.gone.length } : null,
        cannot_be_said: model.all('fact').filter((fact) => asArray(fact.data.rulesOut).length && view.sees(fact.id) && mine(fact.data.subject)).map((fact) => ({ of: fact.data.subject, because: `${fact.data.predicate}: ${String(fact.data.value ?? model.name(fact.data.object))}`, words: fact.data.rulesOut })),
        not_logged: notLogged(model, scene.id).filter((one) => !one.whom || view.sees(one.whom)).map((one) => ({ ...one, says: sayDetail(model, one) })), ask: SIGNING, changes_here: (log?.entries ?? []).filter((one) => one.does === 'changes' && view.sees(one.subject)).map((one) => ({ subject: one.subject, about: one.about, from: (continuity(model).entry.get(scene.id) ?? []).find((other) => other.subject === one.subject && other.about === one.about)?.value ?? null, to: one.value, quote: one.quote ?? null, why: one.why ?? null })), nothing_filed_under: log ? unfiled(model, scene.id, log).filter((one) => view.sees(one.id)) : [],
        open: openFindings(ctx, validate(model, { rules: ['CONT-01', 'CONT-02', 'CONT-03', 'CONT-04', 'CONT-05', 'ITEM-02'], scenes: [scene.id] })), snapshot: ctx.snapshot,
      };
    },
  },
  {
    name: 'sign_review',
    description: 'Signs that a review of a scene is complete, for the exact text it has now. complete_cast: the people named as present are everyone who is physically there in that frame, and those named as remote take part only from afar. reader_review: read as a reader would, the scene gives away nothing it should not. complete_review: every passage that matters is connected, so what is not recorded is not there. continuity_review: read against get_continuity, the scene agrees with how things stand and with itself, and its log leaves out nothing that a later scene could get wrong. voice_review: whoever narrates sounds like themselves throughout, and no line could be given to somebody else. Any later change to that text makes the signature void.',
    input: object({ scene: str('The scene.'), kind: str('What is signed.', { enum: ['complete_cast', 'reader_review', 'complete_review', 'continuity_review', 'voice_review'] }), revision: str('The revision that was read. Default: the published one.'), change: str('The proposed change it was read in, if other scenes change with it.'), frame: str('For complete_cast: the frame. Default: the main one.'), present: strings('For complete_cast: everyone physically present.'), remote: strings('For complete_cast: those who take part only from afar.'), note: str('A note.'), withdraw: str('Instead: the id of a signature to take back.') }, ['scene', 'kind']),
    writes: true,
    run: (ctx, input) => {
      const scene = ctx.need(input.scene, 'scene');
      if (typeof input.withdraw === 'string' && input.withdraw) {
        const signed = ctx.need(input.withdraw, 'assertion');
        const written = ctx.write([{ op: 'patch', id: signed.id, set: { withdrawn: true }, base: signed.rev }]);
        return { ok: true, tx: written.tx, snapshot: written.snapshot };
      }
      const kind = String(input.kind);
      if (!['complete_cast', 'reader_review', 'complete_review', 'continuity_review', 'voice_review'].includes(kind)) throw new RoomError('invalid', 'The kind is complete_cast, reader_review, complete_review, continuity_review or voice_review.');
      const revision = typeof input.revision === 'string' && input.revision ? ctx.model.revision(input.revision) : ctx.model.published(scene.id);
      if (!revision || revision.scene !== scene.id) throw new RoomError(input.revision ? 'not_found' : 'invalid', input.revision ? `Scene ${scene.id} has no revision ${input.revision}.` : `${scene.id} has no published text to sign for. Name the draft that was read.`);
      // A review of one's own text is no review.
      if (ctx.actor.kind === 'agent' && !policyOf(ctx.model.project()).selfReview && revision.version.madeBy.id === ctx.actor.id) throw new RoomError('missing_authority', 'You wrote this text, so someone else has to sign its review.');
      if (ctx.actor.kind === 'agent' && !policyOf(ctx.model.project()).selfReview && wroteMost(ctx.model, revision.id, ctx.actor.id)) throw new RoomError('missing_authority', 'Most of this text is yours, whoever mended it last, so someone else has to sign its review.');
      const frame = typeof input.frame === 'string' && input.frame ? input.frame : MAIN_FRAME;
      if (!ctx.model.frames(scene.id).some((one) => one.id === frame)) throw new RoomError('not_found', `Scene ${scene.id} has no frame ${frame}.`);
      const people = (value: unknown) => asArray(value as string[]).map((id) => ctx.need(id).id);
      if (kind === 'continuity_review') {
        const log = logOf(ctx.model, scene.id, revision.id);
        if (!log) throw new RoomError('invalid', `Nobody has written a continuity log for this text of ${scene.id} yet, so there is nothing to read it against.`);
        if (ctx.actor.kind === 'agent' && !policyOf(ctx.model.project()).selfReview && (log.by === ctx.actor.id || log.hands.includes(ctx.actor.id))) throw new RoomError('missing_authority', 'You had a hand in this continuity log, so someone else has to sign it.');
      }
      const fingerprint = kind === 'continuity_review' ? continuityPrint(ctx.model, scene.id, revision.id) : kind === 'complete_cast' ? frameFingerprint(ctx.model, scene.id, frame, revision.id) : hashOf(revision.blocks.map((block) => [block.id, block.text]));
      const id = newId('sign');
      const written = ctx.write([{ op: 'create', type: 'assertion', id, data: { kind, scene: scene.id, revision: revision.id, fingerprint, ...signedFor(kind, scene.id, input.change ? ctx.after(input.change) : revision.id === scene.data.revision ? ctx.model : ctx.preview([{ op: 'patch', id: scene.id, set: { revision: revision.id } }])), ...(kind === 'complete_cast' ? { frame, present: people(input.present), remote: people(input.remote) } : {}), ...(typeof input.note === 'string' && input.note ? { note: input.note.slice(0, 2000) } : {}) } }]);
      return { ok: true, id, tx: written.tx, snapshot: written.snapshot, signed_for: { scene: scene.id, revision: revision.id, label: `r${revision.number}` } };
    },
  },
  {
    name: 'second_look',
    description: 'A second pair of eyes on the plan. Once more than one agent works on a project, what one puts in the plan (records, dropped tropes, exceptions, scenes meant to sound otherwise, waivers of their own) is read by another before a scene resting on it is published. Without records: lists what waits, in full, with who made it, what it was when it was last seen (was), and what was taken out of the plan (gone). With records: agrees to them, exactly as they were read. To disagree, leave them out and say why in a comment or a change.',
    input: object({ scenes: strings('Only what these scenes rest on.'), records: list(object({ id: str('The record.'), print: str('Its print, from the list: what was read is what is agreed to.') }, ['id', 'print']), 'What you have read and agree with.'), note: str('What you checked.'), withdraw: str('Instead: the id of a look of yours to take back.'), ...PAGING }),
    writes: true,
    run: (ctx, input) => {
      const { model, view } = ctx;
      if (typeof input.withdraw === 'string' && input.withdraw) {
        const signed = ctx.need(input.withdraw, 'assertion');
        const written = ctx.write([{ op: 'patch', id: signed.id, set: { withdrawn: true }, base: signed.rev }]);
        return { ok: true, tx: written.tx, snapshot: written.snapshot };
      }
      const all = waiting(model).filter((one) => view.sees(one.record.id));
      if (asArray(input.records).length) {
        const given = asArray(input.records).filter(isObject);
        if (given.length > 200) throw new RoomError('invalid', 'At most 200 at once.');
        const ops = [...new Map(given.map((one) => [String(one.id), one])).values()].map((one) => {
          const open = all.find((other) => other.record.id === String(one.id));
          const record = open?.record ?? ctx.need(one.id);
          if (printOf(record) !== one.print) throw new RoomError('stale_input', `${record.id} is not as you read it. Read it again.`, { changed: [{ id: record.id, by: record.actor.name }] });
          if (!open) return null;
          if (ctx.actor.kind === 'agent' && open.by.some((maker) => maker.id === ctx.actor.id)) throw new RoomError('missing_authority', `You had a hand in ${record.id} yourself, so someone else has to look at it.`);
          return { op: 'create' as const, type: 'assertion', id: newId('sign'), data: { kind: 'second_look', target: record.id, print: one.print, parts: partsOf(record), ...(typeof input.note === 'string' && input.note ? { note: input.note.slice(0, 2000) } : {}) } };
        }).filter((op) => op !== null);
        if (!ops.length) return { ok: true, unchanged: true, note: 'None of these waits for a second look.', snapshot: ctx.snapshot };
        const written = ctx.write(ops);
        return { ok: true, tx: written.tx, snapshot: written.snapshot, agreed: ops.length, still_waiting: waiting(ctx.model).filter((one) => ctx.view.sees(one.record.id)).length };
      }
      const only = asArray(input.scenes).map((id) => ctx.need(id, 'scene').id);
      const wanted = only.length ? new Set(only.flatMap((id) => [...restsOn(model, model.scene(id)!)])) : null;
      const paged = page(all.filter((one) => !wanted || wanted.has(one.record.id)), input.cursor, input.limit ?? 50, 200);
      return {
        wanted: secondLook(model), total: all.filter((one) => !wanted || wanted.has(one.record.id)).length,
        waiting: paged.items.map(({ record, by, was, gone }) => ({ id: record.id, type: record.type, name: model.name(record.id) || (record.data.name ?? record.data.title ?? null), ...(gone ? { gone } : {}), by: by.map((one) => one.name), yours: by.some((one) => one.id === ctx.actor.id), print: printOf(record), ...(record.reason ? { reason: record.reason } : {}), data: record.data, ...(was ? { was: Object.fromEntries([...new Set([...Object.keys(was.data), ...Object.keys(record.data)])].filter((key) => !same(was.data[key], record.data[key])).map((key) => [key, was.data[key] ?? null])) } : {}) })),
        ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}), snapshot: ctx.snapshot,
      };
    },
  },
  {
    name: 'compare_revisions',
    description: 'Two revisions of a scene side by side: each paragraph as kept, changed, added or removed, and what became of every connection: kept, moved with its words, needing another look because its surroundings changed, in more than one place, or gone. Also whose work in progress read the scene.',
    input: object({ scene: str('The scene.'), from: str('The earlier revision. Default: the one before `to`.'), to: str('The later revision. Default: the published one.') }, ['scene']),
    run: (ctx, input) => {
      const { model, view } = ctx;
      const scene = ctx.need(input.scene, 'scene');
      const to = model.revision(typeof input.to === 'string' && input.to ? input.to : scene.data.revision);
      if (!to || to.scene !== scene.id) throw new RoomError('not_found', `Scene ${scene.id} has no such revision.`);
      const from = model.revision(typeof input.from === 'string' && input.from ? input.from : to.parent);
      if (!from || from.scene !== scene.id) throw new RoomError('not_found', input.from ? `Scene ${scene.id} has no revision ${input.from}.` : `${scene.id} r${to.number} is its first revision; there is nothing before it.`);
      const old = new Map(from.blocks.map((block) => [block.id, block]));
      const now = new Set(to.blocks.map((block) => block.id));
      const blocks = [
        ...to.blocks.map((block) => {
          const before = old.get(block.id);
          return { id: block.id, state: !before ? 'added' : before.text === block.text && (before.frame ?? null) === (block.frame ?? null) ? 'kept' : 'changed', text: block.text, ...(before && before.text !== block.text ? { before: before.text } : {}), ...(block.frame ? { frame: block.frame } : {}), ...(before && (before.frame ?? null) !== (block.frame ?? null) ? { frame_before: before.frame ?? 'main' } : {}), ...(block.from ? { from: block.from } : {}) };
        }),
        ...from.blocks.filter((block) => !now.has(block.id)).map((block) => ({ id: block.id, state: 'removed', before: block.text })),
      ];
      const was = new Map(sceneLinks(model, scene.id, from.id).links.filter((link) => link.stored && view.link(link)).map((link) => [link.id, link]));
      const links = sceneLinks(model, scene.id, to.id).links.filter((link) => link.stored && view.link(link)).map((link) => {
        const before = was.get(link.id);
        const fate = !before || before.validity === 'pending' ? 'new' : link.validity === 'current' ? (link.moved ? 'moved' : 'kept') : link.validity === 'stale' ? 'changed_meaning' : link.validity === 'ambiguous' ? 'ambiguous' : link.validity === 'deleted' ? 'gone' : link.validity;
        return { ...presentLink(model, link), fate, ...(before && fate !== 'new' && fate !== 'kept' ? { before: before.ranges.map(({ block, start, end, quote }) => ({ block, start, end, quote })) } : {}) };
      });
      const count = (fate: string) => links.filter((link) => link.fate === fate).length;
      return {
        scene: scene.id, from: { id: from.id, label: `r${from.number}`, by: from.version.actor.name, at: from.version.ts }, to: { id: to.id, label: `r${to.number}`, by: to.version.actor.name, at: to.version.ts, published: scene.data.revision === to.id },
        blocks, links, summary: { kept: count('kept'), moved: count('moved'), changed_meaning: count('changed_meaning'), ambiguous: count('ambiguous'), gone: count('gone'), new: count('new') },
        to_revisit: model.all('assignment').filter((one) => !['committed', 'released'].includes(one.data.status) && ((one.data.reads ?? []) as Array<{ query: { q: string; scene?: string } }>).some((read) => read.query.q === 'text' && read.query.scene === scene.id) && !(one.data.scope ?? []).includes(scene.id)).map((one) => ({ assignment: one.id, actor: one.data.actor?.name, scope: one.data.scope })),
        snapshot: ctx.snapshot,
      };
    },
  },
  {
    name: 'review_queue',
    description: 'What waits for a reviewer: connections that were proposed, with those that say the same thing about the same passage grouped; names that could be several things; accepted connections whose surroundings have changed; editorial intentions without a verdict; notes, reader findings and chapters not done; and proposed changes that need approval.',
    input: object({ scenes: strings('Only these scenes.'), ...PAGING }),
    run: (ctx, input) => {
      const { model, view } = ctx;
      const only = asArray(input.scenes).map(String);
      const items: Array<Record<string, unknown>> = [];
      for (const scene of model.scenes()) {
        if ((only.length && !only.includes(scene.id)) || !view.text(scene.id)) continue;
        const revisions = [scene.data.revision, ...model.all('revision').filter((one) => one.data.scene === scene.id && one.id !== scene.data.revision && (!scene.data.revision || !model.isAncestor(one.id, scene.data.revision))).map((one) => one.id)].filter((id): id is string => typeof id === 'string');
        const seen = new Set<string>();
        for (const revision of revisions) {
          const groups = new Map<string, LinkView[]>();
          for (const link of sceneLinks(model, scene.id, revision).links) {
            if (!view.link(link) || link.validity === 'pending' || seen.has(link.id)) continue;
            const kind = link.stored && link.review === 'proposed' ? 'proposed' : !link.stored && link.review === 'ambiguous' ? 'name' : link.stored && link.review === 'accepted' && !link.qualifies ? 'recheck' : null;
            if (!kind) continue;
            seen.add(link.id);
            const key = kind === 'name' ? `name ${link.ranges[0]!.block} ${link.ranges[0]!.start}` : `${kind} ${link.target} ${link.relation} ${link.ranges.map((range) => `${range.block}.${range.start}.${range.end}`).join(',')}`;
            groups.set(key, [...(groups.get(key) ?? []), link]);
          }
          for (const [key, links] of groups) {
            const block = links[0]!.validity === 'current' || links[0]!.validity === 'stale' ? model.blocks(scene.id, revision).find((one) => one.id === links[0]!.ranges[0]?.block) : undefined;
            items.push({ kind: key.split(' ')[0], scene: scene.id, scene_title: scene.data.title ?? null, revision, draft: revision !== scene.data.revision, links: links.map((link) => presentLink(model, link)), excerpt: block && links[0]!.ranges[0] ? excerpt(block.text, links[0]!.ranges[0].start, links[0]!.ranges[0].end) : links[0]!.ranges.map((range) => range.quote).join(' … ') });
          }
        }
        for (const finding of validate(model, { scenes: [scene.id], rules: ['EDIT-01', 'NOTE-01', 'READ-02', 'DONE-01'] })) if ((finding.rule === 'EDIT-01' ? finding.outcome === 'unknown' : finding.outcome !== 'pass') && view.finding(finding)) items.push({ kind: finding.rule === 'EDIT-01' ? 'editorial' : finding.rule === 'NOTE-01' ? 'note' : finding.rule === 'DONE-01' ? 'done' : 'readers', scene: scene.id, scene_title: scene.data.title ?? null, finding });
      }
      const paged = page(items, input.cursor, input.limit, 200);
      const changes = model.all('change').filter((one) => one.data.status === 'proposed' && view.sees(one.id)).map((one) => ({ id: one.id, title: one.data.title, by: one.madeBy.name, at: one.madeAt, scenes: one.data.scenes ?? [], impact: one.data.impact ?? null, approvals: model.all('approval').filter((approval) => approval.data.change === one.id).map((approval) => ({ by: approval.actor.name, verdict: approval.data.verdict, note: approval.data.note ?? null })) }));
      return { items: paged.items, total: paged.total, ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}), changes, reread: rereads(ctx), second_look: waiting(model).filter((one) => view.sees(one.record.id) && !one.by.some((maker) => maker.id === ctx.actor.id)).length, snapshot: ctx.snapshot };
    },
  },
  {
    name: 'find_passages',
    description: 'The passages of the manuscript connected to a record, in reading order, each with a short excerpt and where exactly it is. A direct connection points at the record; an indirect one points at something that names it, such as an event it takes part in, and is marked as such.',
    input: object({
      target: str('The record.'), relations: strings('Only these relations.'), scenes: strings('Only these scenes.'), book: str('Only this book.'), from: str('From this scene on, in reading order.'), to: str('Up to this scene.'),
      time_from: num('Only passages whose scene or frame is set at or after this story time.'), time_to: num('And at or before this one.'), frame: str('Only passages in frames of this mode: present, memory, flashback, dream, letter...'), min_confidence: num('Only connections whose author was at least this sure, 0 to 1.'), validity: str('Only connections that are: current, stale, ambiguous, deleted, dangling.'), review: str('Only those that are: automatic, proposed, accepted, rejected, ambiguous.'), path: str('direct, indirect or all. Default: all.'), ...PAGING, snapshot: SNAPSHOT,
    }, ['target']),
    run: (ctx, input) => {
      const { model, view } = ctx;
      const target = ctx.need(input.target);
      const from = input.from ? model.needScene(input.from).index : -1;
      const to = input.to ? model.needScene(input.to).index : 1e9;
      const relations = asArray(input.relations).map(String);
      const only = asArray(input.scenes).map(String);
      const found = passagesFor(model, target.id).filter(({ link, path: way }) => {
        const scene = model.scene(link.scene);
        if (!scene || !view.link(link)) return false;
        if (scene.index < from || scene.index > to || (only.length && !only.includes(scene.id)) || (input.book && scene.book !== input.book)) return false;
        if (relations.length && !relations.includes(link.relation)) return false;
        if (input.validity && link.validity !== input.validity) return false;
        if (input.review && link.review !== input.review) return false;
        if (typeof input.min_confidence === 'number' && (link.confidence ?? 1) < input.min_confidence) return false;
        const frame = model.frame(link.scene, link.frame);
        if (input.frame && frame.mode !== input.frame) return false;
        if (typeof input.time_from === 'number' || typeof input.time_to === 'number') {
          const { start, end } = interval(frame.time ?? scene.data.time);
          if (start === null || (typeof input.time_from === 'number' && (end ?? start) < input.time_from) || (typeof input.time_to === 'number' && start > input.time_to)) return false;
        }
        return !input.path || input.path === 'all' || input.path === way;
      });
      const position = (link: LinkView) => [model.scene(link.scene)!.index, model.blocks(link.scene, link.revision).findIndex((block) => block.id === link.ranges[0]?.block), link.ranges[0]?.start ?? 0] as const;
      found.sort((a, b) => { const [x, y] = [position(a.link), position(b.link)]; return compare(x[0], y[0]) || compare(x[1], y[1]) || compare(x[2], y[2]) || compare(a.link.id, b.link.id); });
      const paged = page(found, input.cursor, input.limit, 100);
      return {
        target: { id: target.id, name: model.name(target.id), type: target.type },
        passages: paged.items.map(({ link, path: way, via }) => {
          const placed = link.validity === 'current' || link.validity === 'stale';
          const block = placed ? model.blocks(link.scene, link.revision).find((one) => one.id === link.ranges[0]?.block) : undefined;
          return { ...presentLink(model, link), path: way, ...(via ? { via: via.map((one) => ({ ...one, name: model.name(one.id) })) } : {}), scene_title: model.scene(link.scene)?.data.title ?? null, excerpt: block && link.ranges[0] ? excerpt(block.text, link.ranges[0].start, link.ranges[0].end) : link.ranges.map((range) => range.quote).join(' … ') };
        }),
        total: paged.total, ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}), snapshot: ctx.snapshot,
      };
    },
  },
  {
    name: 'inspect_passage',
    description: 'Everything that rests on a passage: the connections that overlap it, the contract items and plan records they concern, what they change in the state of the story, the findings that cite them, and the notes on it.',
    input: object({ scene: str('The scene.'), revision: str('The revision. Default: the published one.'), block: str('The paragraph.'), quote: str('The words, if not the whole paragraph.'), start: int('Instead of quote: the first character.'), end: int('And the one after the last.'), snapshot: SNAPSHOT }, ['scene', 'block']),
    run: (ctx, input) => {
      const { model, view } = ctx;
      const scene = ctx.need(input.scene, 'scene');
      const revision = model.revision(typeof input.revision === 'string' && input.revision ? input.revision : scene.data.revision);
      if (!revision || revision.scene !== scene.id) throw new RoomError('not_found', `Scene ${scene.id} has no such text.`);
      const block = revision.blocks.find((one) => one.id === input.block);
      if (!block) throw new RoomError('invalid_anchor', `Scene ${scene.id} ${`r${revision.number}`} has no paragraph ${input.block}.`);
      const range = input.quote || Number.isInteger(input.start) ? resolveAnchor(revision.blocks, { block: block.id, quote: input.quote, start: input.start, end: input.end, before: input.before, after: input.after, occurrence: input.occurrence }) : { block: block.id, start: 0, end: Array.from(block.text).length, quote: block.text };
      const touching = sceneLinks(model, scene.id, revision.id).links.filter((link) => view.link(link) && link.ranges.some((one) => one.block === range.block && one.start < range.end && one.end > range.start));
      // A connection whose passage is gone still has its old offsets. They say where it was, not what is here.
      const links = touching.filter((link) => link.validity === 'current' || link.validity === 'stale' || link.validity === 'pending' || link.validity === 'dangling');
      const formerly = touching.filter((link) => !links.includes(link));
      const ids = new Set(links.map((link) => link.id));
      const targets = new Set(links.map((link) => link.target));
      const contract = model.get(scene.data.contract);
      const published = scene.data.revision === revision.id;
      const findings = published ? validate(model, { scenes: [scene.id] }).filter((finding) => view.finding(finding) && (finding.evidence.some((one) => (one.link && ids.has(one.link)) || (one.scene === scene.id && one.block === block.id)))) : [];
      return {
        passage: { scene: scene.id, revision: revision.id, label: `r${revision.number}`, ...range }, links: links.map((link) => presentLink(model, link)), formerly: formerly.map((link) => presentLink(model, link)),
        plan: [...targets].map((id) => model.get(id)).filter((version) => version && view.sees(version.id)).map((version) => ({ id: version!.id, type: version!.type, name: model.name(version!.id), ...(version!.data.kind ? { kind: version!.data.kind } : {}), ...(version!.data.status ? { status: version!.data.status } : {}) })),
        contract_items: contract ? contractItems(contract.data).filter((item) => item.target && targets.has(item.target) && [item.target, item.equals, item.who, item.what].every((one) => !one || view.sees(one))) : [],
        state_effects: published ? effects(model).filter((effect) => effect.links.some((link) => ids.has(link))).map((effect) => ({ kind: effect.kind, subject: effect.subject, subject_name: model.name(effect.subject), value: effect.value, value_name: model.name(effect.value), ...(effect.from ? { from: effect.from } : {}), ...(effect.mode ? { mode: effect.mode } : {}), standing: effect.standing, links: effect.links })) : [],
        findings, notes: model.all('comment').filter((note) => note.data.scene === scene.id && (!note.data.block || note.data.block === block.id) && view.sees(note.id)).map(record), snapshot: ctx.snapshot,
      };
    },
  },
  {
    name: 'get_coverage',
    description: 'For an object: every scene where the plan expects it or the manuscript has it, with what is planned, what is supported by evidence, what is missing, what appears unplanned and what evidence no longer applies. For a scene: each item of its contract with the evidence for it and the result. Objects that nothing points at are answered too.',
    input: object({ object: str('An object of the plan.'), scene: str('Or a scene, for its contract.'), revision: str('With a scene: as if this revision, such as a draft, were its published text.'), snapshot: SNAPSHOT }),
    run: (ctx, input) => {
      if (input.object) return { coverage: coverageFor(ctx, ctx.need(input.object).id), snapshot: ctx.snapshot };
      const scene = ctx.need(input.scene, 'scene');
      let model = ctx.model;
      if (typeof input.revision === 'string' && input.revision && scene.data.revision !== input.revision) {
        if (model.revision(input.revision)?.scene !== scene.id) throw new RoomError('not_found', `Scene ${scene.id} has no revision ${input.revision}.`);
        model = ctx.preview([{ op: 'patch', id: scene.id, set: { revision: input.revision } }]);
      }
      const contract = model.get(scene.data.contract);
      const order = contractItems(contract?.data).map((item) => item.id);
      const defined = new Map(contractItems(contract?.data).map((item) => [item.id, item]));
      const all = validate(model, { scenes: [scene.id] }).filter((finding) => ctx.view.finding(finding));
      const findings = all.filter((finding) => finding.contract).sort((a, b) => order.indexOf(a.item ?? '') - order.indexOf(b.item ?? ''));
      return {
        scene: scene.id, contract: scene.data.contract ?? null, revision: model.get(scene.id)?.data.revision ?? null,
        items: findings.map((finding) => ({ ...finding, target_name: model.name(finding.target), definition: defined.get(finding.item ?? '') ?? null })),
        // What no item of the contract asks for and the scene is still held to.
        other: all.filter((finding) => !finding.contract && finding.outcome !== 'pass' && finding.outcome !== 'not_applicable'), ...summary(all), snapshot: ctx.snapshot,
      };
    },
  },
  {
    name: 'search',
    description: 'Words in the published manuscript, as whole text and not by meaning: every place they stand, with an excerpt. Notes, contracts and drafts are not searched.',
    input: object({ query: str('The words.'), exact: bool('Match upper and lower case exactly.'), scenes: strings('Only these scenes.'), book: str('Only this book.'), ...PAGING, snapshot: SNAPSHOT }, ['query']),
    reader: true,
    run: (ctx, input) => {
      const { model, view } = ctx;
      const only = asArray(input.scenes).map(String);
      const found: Array<Record<string, unknown>> = [];
      for (const scene of model.scenes()) {
        if (!view.text(scene.id) || (only.length && !only.includes(scene.id)) || (input.book && scene.book !== input.book)) continue;
        const revision = model.published(scene.id);
        if (!revision) continue;
        for (const hit of findText(revision.blocks.slice(0, view.blocksUpTo(scene.id)), String(input.query ?? ''), input.exact === true)) found.push({ scene: scene.id, scene_title: scene.data.title ?? null, revision: revision.id, block: hit.block, start: hit.start, end: hit.end, excerpt: excerpt(hit.text, hit.start, hit.end) });
      }
      const paged = page(found, input.cursor, input.limit, 100);
      return { hits: paged.items, total: paged.total, ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}), snapshot: ctx.snapshot };
    },
  },
  {
    name: 'import_text',
    description: 'Brings prose in as published scenes. In Markdown a first- or second-level heading starts a chapter, and a third-level heading or a line of *** or --- starts a scene. A script comes in as Fountain, scene by scene heading. Given a scene, the text becomes that scene\'s next published revision instead. For the author or a coordinator. What an agent brings in is a draft with a proposed change, checked like any other; a book that is finished is best brought in by the author.',
    input: object({ text: str('The prose, as Markdown or plain text.'), book: str('The book to add to. Default: the first, or a new one.'), scene: str('Instead: replace the text of this one scene.'), title: str('A title for the book, if one is made.'), format: str('What the text is. Default: what the project is written as.', { enum: ['markdown', 'fountain'] }), reason: str('Why, for the history.') }, ['text']),
    writes: true,
    run: (ctx, input) => {
      if (!has(ctx.actor, 'author', 'coordinator')) throw new RoomError('forbidden', 'Only the author or a coordinator can bring in prose as published. Anyone else submits a draft.');
      const { model } = ctx;
      if (input.format && !['markdown', 'fountain'].includes(input.format)) throw new RoomError('invalid', 'The format is markdown or fountain.');
      const asked: Format | undefined = input.format === 'fountain' ? 'script' : input.format === 'markdown' ? 'prose' : undefined;
      const theProject: Format = model.project().format ?? 'prose';
      if (input.scene) {
        const scene = ctx.need(input.scene, 'scene');
        const parent = model.published(scene.id);
        const format = asked ?? formatOf(model, scene.id);
        const aligned = alignBlocks(parent?.blocks ?? [], (format === 'script' ? scriptParagraphs : paragraphs)(String(input.text)), parent?.next ?? 1);
        const id = newId('rev');
        if (ctx.actor.kind === 'agent') {
          const change = newId('chg');
          const written = ctx.write([{ op: 'create', type: 'revision', id, data: { scene: scene.id, parent: parent?.id ?? null, number: (parent?.number ?? 0) + 1, blocks: aligned.blocks, next: aligned.next, origin: 'import' } }, asChange(ctx, change, `Imported text for ${scene.id}`, [{ op: 'patch', id: scene.id, set: { revision: id, state: 'accepted', ...(format === formatOf(model, scene.id) ? {} : { format }) } }], [scene.id])], { reason: input.reason ?? 'Imported text' });
          return { ok: true, tx: written.tx, snapshot: written.snapshot, scenes: [{ id: scene.id, revision: id }], change, waits: WAITS };
        }
        const written = ctx.write([{ op: 'create', type: 'revision', id, data: { scene: scene.id, parent: parent?.id ?? null, number: (parent?.number ?? 0) + 1, blocks: aligned.blocks, next: aligned.next, origin: 'import' } }, { op: 'patch', id: scene.id, set: { revision: id, state: 'accepted', ...(format === formatOf(model, scene.id) ? {} : { format }) } }], { reason: input.reason ?? 'Imported text' });
        return { ok: true, tx: written.tx, snapshot: written.snapshot, scenes: [{ id: scene.id, revision: id }], connections: connectionsAcross(ctx.model, scene.id, parent?.id, id) };
      }
      const format = asked ?? theProject;
      const split = format === 'script' ? null : splitManuscript(String(input.text));
      const parsed = split ? { title: split.title, chapters: split.chapters.map((chapter) => ({ title: chapter.title, scenes: chapter.scenes.map((part) => ({ title: part.title, blocks: paragraphs(part.text) })) })) } : splitScript(String(input.text));
      if (!parsed.chapters.length) throw new RoomError('invalid', 'There is no prose in that.');
      const made: Array<{ id: string; revision: string; chapter: string; title: string | null }> = [];
      let book = input.book ? ctx.need(input.book, 'book').id : model.all('book')[0]?.id;
      const first: Op[] = [];
      if (!model.get('project')) first.push({ op: 'create', type: 'project', id: 'project', data: { title: parsed.title ?? input.title ?? 'Untitled', ...(format === 'script' ? { format } : {}) } });
      if (!book) { book = 'book1'; first.push({ op: 'create', type: 'book', id: book, data: { title: parsed.title ?? input.title ?? 'Book one', order: 1 } }); }
      let chapterOrder = model.all('chapter').reduce((most, one) => Math.max(most, one.data.order ?? 0), 0);
      let chapterNumber = model.all('chapter').length;
      let sceneNumber = model.all('scene').length;
      const free = (prefix: string, start: number) => { let n = start; while (ctx.model.state.history.has(`${prefix}${n}`)) n += 1; return n; };
      let pending: Op[] = first;
      let size = 0;
      const flush = () => { if (pending.length) ctx.write(pending, { reason: input.reason ?? 'Imported text' }); pending = []; size = 0; };
      for (const chapter of parsed.chapters) {
        chapterNumber = free('ch', chapterNumber + 1);
        chapterOrder += 1;
        const chapterId = `ch${chapterNumber}`;
        pending.push({ op: 'create', type: 'chapter', id: chapterId, data: { title: chapter.title ?? `Chapter ${chapterOrder}`, book, order: chapterOrder } });
        for (const [index, part] of chapter.scenes.entries()) {
          sceneNumber = free('s', sceneNumber + 1);
          const sceneId = `s${sceneNumber}`;
          const aligned = alignBlocks([], part.blocks, 1);
          const revision = newId('rev');
          pending.push({ op: 'create', type: 'scene', id: sceneId, data: { ...(part.title ? { title: part.title } : {}), book, chapter: chapterId, order: index + 1, ...(ctx.actor.kind === 'agent' ? {} : { state: 'accepted', revision }), ...(format === (model.get('project') ? theProject : format) ? {} : { format }) } });
          pending.push({ op: 'create', type: 'revision', id: revision, data: { scene: sceneId, parent: null, number: 1, blocks: aligned.blocks, next: aligned.next, origin: 'import' } });
          made.push({ id: sceneId, revision, chapter: chapterId, title: part.title ?? null });
          size += part.blocks.reduce((sum, block) => sum + block.text.length, 0);
          // One change holds only so much.
          if (size > 120_000) flush();
        }
      }
      flush();
      if (ctx.actor.kind === 'agent') {
        const change = newId('chg');
        ctx.write([asChange(ctx, change, `Imported ${plural(made.length, 'scene')}`, made.map((one) => ({ op: 'patch', id: one.id, set: { revision: one.revision, state: 'accepted' } })), made.map((one) => one.id))], { reason: input.reason ?? 'Imported text' });
        return { ok: true, snapshot: ctx.snapshot, book, chapters: parsed.chapters.length, scenes: made, change, waits: WAITS };
      }
      return { ok: true, snapshot: ctx.snapshot, book, chapters: parsed.chapters.length, scenes: made };
    },
  },
  {
    name: 'export',
    description: 'The published manuscript as clean Markdown: prose and headings, with nothing the engine added. A script comes out as Fountain, which screenwriting programs open. With to_folder it is saved as a file in the project folder and the path returned. For round trips without loss, the project folder itself is the package: its journal holds every id, passage, decision and version.',
    input: object({ book: str('Only this book.'), to_folder: bool('Save it in the project folder as export/manuscript.md.'), format: str('Default: fountain for a script, else markdown.', { enum: ['markdown', 'text', 'fountain'] }) }),
    reader: true,
    run: (ctx, input) => {
      const book = typeof input.book === 'string' && input.book ? input.book : undefined;
      const format = ['markdown', 'text', 'fountain'].includes(input.format) ? input.format as string : ctx.model.project().format === 'script' ? 'fountain' : 'markdown';
      const script = format === 'fountain' ? manuscriptFountain(ctx, book) : null;
      const left = script?.skipped.length ? { skipped: script.skipped, skipped_why: 'These scenes are prose, not script. Export as Markdown to have them.' } : {};
      let text = script ? script.text : manuscriptMarkdown(ctx, book);
      if (format === 'text') text = text.replace(/^#{1,3} /gm, '').replace(/^\* \* \*$/gm, '').replace(/ {2}$/gm, '');
      if (input.to_folder === true && ctx.view.clearance !== 'reader') {
        const name = `manuscript${input.book ? `-${String(input.book).replace(/[^A-Za-z0-9_-]/g, '')}` : ''}.${format === 'text' ? 'txt' : format === 'fountain' ? 'fountain' : 'md'}`;
        const dir = path.join(ctx.room.dir, 'export');
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, name), text);
        return { ok: true, file: path.posix.join(path.basename(ctx.room.dir), 'export', name), bytes: Buffer.byteLength(text), words: wordCount(text), format, ...left };
      }
      const cut = text.length > 30_000;
      return { format, words: wordCount(text), ...left, text: cut ? text.slice(0, 30_000) : text, ...(cut ? { cut: true, note: 'Only the beginning fits here. Ask for one book, or use to_folder to get all of it as a file.' } : {}) };
    },
  },
];

/** Every operation here shows links, and shows them as its caller may see them. Calls do not overlap, so one place to remember the caller is enough. */
export const textOperations: Operation[] = operations.map((operation) => ({
  ...operation,
  run: (ctx, input) => {
    showing = ctx;
    try { return operation.run(ctx, input); } finally { showing = null; }
  },
}));

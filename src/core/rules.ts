import { policyOf } from './access.js';
import { allLinks, linksByTarget, sceneLinks, SCAN_SOURCE, type LinkView } from './links.js';
import { END, interval, MAIN_FRAME, type Model, type SceneInfo } from './model.js';
import { certain, speeches } from './dialogue.js';
import { beatsOf, boundWords, droughts, expectationsOf, gapsOf, scoringOf, storyPoints, TOTAL, visionOf, worldKind, worldOwed } from './points.js';
import { askedByPeople, HOW_TO_NAME, namesWords, unaskedFor, unaskedIn } from './names.js';
import { phraseAsked, phrasesIn } from './craft/phrases.js';
import { continuity, enforcedFor, guarded, logOf, notShown, planAgainstProse, standsPrint, unfiled } from './continuity.js';
import { firstHeading, formatOf } from './script.js';
import { exceptionsOf, restsOn, secondLook, waiting, waiverStands } from './eyes.js';
import { blockName, blocksAround, reviewed, reviewsOf } from './blocks.js';
import { CHECK_IDS, craftHabits, craftSlips } from './craft/catalog.js';
import { acting, notLogged, sayDetail } from './details.js';
import { lastRead, standing, wantsReading } from './wholebook.js';
import { claims, slipsOfView, shares, unproven, viewOf } from './narrator.js';
import { plotLine, subplotsOf } from './subplots.js';
import { lastTest, mistaken, narration, slips, TRAITS, unheard, unsheeted, voicesPrint } from './voice.js';
import { tropesOf } from './tropes.js';
import { baselineOf, checkpointsOf, doneOf, heldTo, panelOf, rewrittenSince, guesses, lostStretches, notesOf, qualityOf, readerReports, unasked, unstanced } from './quality.js';
import { normalize, pointLength, wordCount, wordsOf } from './text.js';
import { compare, groupBy, hashOf } from './util.js';
import { assertion, effects, exposures, holderOf, knowledge, locationOf, momentPlace, presence, type Effect } from './world.js';

/**
 * The checks. Each one says what it looked at, what it expected, what it found
 * and on what basis. None of them calls a model: text checks read the words,
 * structured checks read accepted annotations and state. Run twice on the same
 * snapshot, they give the same findings in the same order.
 */

export const RULES: Record<string, { version: number; title: string; basis: 'text' | 'structured' | 'editorial' }> = {
  'TXT-01': { version: 1, title: 'Required or prohibited names and phrases', basis: 'text' },
  'TXT-02': { version: 1, title: 'Length and repeated lines', basis: 'text' },
  'CAST-01': { version: 1, title: 'Who takes part, and how', basis: 'structured' },
  'DLG-01': { version: 1, title: 'Dialogue turns by speaker', basis: 'structured' },
  'TIME-01': { version: 1, title: 'One person in two places', basis: 'structured' },
  'ITEM-01': { version: 1, title: 'Who holds what', basis: 'structured' },
  'CONT-01': { version: 1, title: 'What a scene takes for granted, against how things stand', basis: 'structured' },
  'CONT-02': { version: 1, title: 'A continuity log for every scene, and a second reader for it', basis: 'structured' },
  'ITEM-02': { version: 1, title: 'Things that are kept track of: whether they are there, and can do what they do', basis: 'structured' },
  'CONT-03': { version: 1, title: 'The facts of a scene, filed under everybody and everything in it', basis: 'structured' },
  'CONT-04': { version: 1, title: 'The facts of the prose against the plan: they may add to it, and not go against it', basis: 'structured' },
  'CONT-05': { version: 1, title: 'What the text says and nobody has put on record', basis: 'text' },
  'CRAFT-01': { version: 1, title: 'Words twice, echoes, and sentences that stand in the book twice', basis: 'text' },
  'CRAFT-02': { version: 1, title: 'Habits: what the prose does again and again', basis: 'text' },
  'CRAFT-03': { version: 1, title: 'The whole book, read by one pair of eyes', basis: 'editorial' },
  'VOICE-01': { version: 1, title: 'Whether each character sounds like themselves', basis: 'structured' },
  'VOICE-02': { version: 1, title: 'Whether the narration keeps one voice', basis: 'text' },
  'VOICE-03': { version: 1, title: 'Whether a listener can tell the characters apart, and has listened', basis: 'editorial' },
  'SEEN-01': { version: 1, title: 'Whether somebody other than its maker has seen the plan a scene rests on', basis: 'editorial' },
  'FLAG-01': { version: 1, title: 'Whether what a scene touches has been read again since it changed', basis: 'editorial' },
  'POV-01': { version: 1, title: 'Who tells each scene, and through whom it is seen', basis: 'structured' },
  'POV-02': { version: 1, title: 'Whether the telling keeps its place: one person, one head, and what the teller can know', basis: 'text' },
  'POV-03': { version: 1, title: 'How much of the book each character has', basis: 'structured' },
  'POV-04': { version: 1, title: 'What an unreliable teller says, against what happened', basis: 'structured' },
  'KNOW-01': { version: 1, title: 'Knowledge used before it was gained', basis: 'structured' },
  'READ-01': { version: 1, title: 'What the reader learns, and when', basis: 'structured' },
  'PLOT-01': { version: 1, title: 'Prerequisites, promises and order', basis: 'structured' },
  'PLOT-02': { version: 1, title: 'Subplots step by step, and what happens out of sight', basis: 'structured' },
  'LINK-01': { version: 1, title: 'Connections that no longer hold', basis: 'structured' },
  'PACE-01': { version: 1, title: 'Points for interest, against what is wanted here', basis: 'structured' },
  'SHAPE-01': { version: 1, title: 'The beats of the path, and what readers of the genre expect', basis: 'structured' },
  'WORLD-01': { version: 1, title: 'A world that is not ours: how it works, and what of it is on the page', basis: 'structured' },
  'RHYTHM-01': { version: 1, title: 'Chapters that all have the same number of scenes', basis: 'structured' },
  'PLAN-01': { version: 1, title: 'What was planned for a scene, against what its prose does', basis: 'structured' },
  'VISION-01': { version: 1, title: 'What the author rules out, and what has to be there', basis: 'structured' },
  'NAME-01': { version: 1, title: 'Names that AI models fall back on, and the author did not ask for', basis: 'text' },
  'BAN-01': { version: 1, title: 'Phrases that AI models fall back on, and no person asked for', basis: 'text' },
  'SCRIPT-01': { version: 1, title: 'The form of a script', basis: 'text' },
  'EDIT-01': { version: 1, title: 'Editorial intentions', basis: 'editorial' },
  'NOTE-01': { version: 1, title: 'Editorial notes that stay open until they are dealt with', basis: 'editorial' },
  'READ-02': { version: 1, title: 'What a panel of readers guessed, and where they lost interest', basis: 'editorial' },
  'READ-03': { version: 1, title: 'A blind panel at every act, or every third of the book, before the book goes on', basis: 'editorial' },
  'TROPE-01': { version: 1, title: 'What is done with every planned trope: lean, subvert or leave out', basis: 'structured' },
  'VOICE-04': { version: 1, title: 'A voice for the book, chosen before its first scene goes out', basis: 'editorial' },
  'DONE-01': { version: 1, title: 'Whether a chapter is done', basis: 'editorial' },
};

export type Outcome = 'pass' | 'fail' | 'unknown' | 'not_applicable';
export type Severity = 'block' | 'warning' | 'info';

export interface Evidence { link?: string; scene?: string; block?: string; quote?: string; note?: string; record?: string }

export interface Finding {
  key: string;
  rule: string;
  version: number;
  scene?: string;
  contract?: string;
  item?: string;
  target?: string;
  outcome: Outcome;
  severity: Severity;
  basis: 'text' | 'structured' | 'editorial';
  message: string;
  expected?: unknown;
  observed?: unknown;
  evidence: Evidence[];
  /** What was looked through to reach the result. */
  searched?: string;
  /** Every record the finding tells something about. Somebody who may not see one of them is not shown the finding. */
  records: string[];
  /** Changes when what the finding rests on changes. A waiver is for one value of this. */
  deps: string;
  waiver?: { id: string; by: string; reason: string; disposition: string; blocking: boolean };
  /** Whether it stands in the way of approval as things are. */
  blocks: boolean;
  actions: string[];
}

interface Draft { rule: string; scene?: string; contract?: string; item?: string; target?: string; subject?: string; outcome: Outcome; severity: Severity; message: string; expected?: unknown; observed?: unknown; evidence?: Evidence[]; searched?: string; records?: string[]; basis?: Finding['basis'] }

function finding(model: Model, draft: Draft): Finding {
  const rule = RULES[draft.rule]!;
  const evidence = draft.evidence ?? [];
  const revision = draft.scene ? model.get(draft.scene)?.data.revision ?? null : null;
  const actions = draft.outcome === 'pass' || draft.outcome === 'not_applicable' ? [] : ['correct_prose', 'correct_link', 'propose_plan_change', 'request_exception'];
  return {
    key: [draft.rule, draft.scene ?? '-', draft.item ?? draft.subject ?? draft.target ?? '-'].join(':'), rule: draft.rule, version: rule.version,
    ...(draft.scene ? { scene: draft.scene } : {}), ...(draft.contract ? { contract: draft.contract } : {}), ...(draft.item ? { item: draft.item } : {}), ...(draft.target ? { target: draft.target } : {}),
    outcome: draft.outcome, severity: draft.severity, basis: draft.basis ?? rule.basis, message: draft.message,
    ...(draft.expected !== undefined ? { expected: draft.expected } : {}), ...(draft.observed !== undefined ? { observed: draft.observed } : {}),
    evidence, ...(draft.searched ? { searched: draft.searched } : {}),
    records: [...new Set([...(draft.records ?? []), ...(draft.scene ? [draft.scene] : []), ...(draft.target ? [draft.target] : []), ...(draft.contract ? [draft.contract] : [])])],
    deps: hashOf([draft.rule, rule.version, revision, draft.outcome, draft.expected ?? null, draft.observed ?? null, evidence.map((one) => [one.link ?? null, one.block ?? null, one.quote ?? null, one.record ?? null])]),
    blocks: false, actions,
  };
}

const evidenceOf = (link: LinkView): Evidence => ({ link: link.id, scene: link.scene, block: link.ranges[0]?.block, quote: link.ranges.map((range) => range.quote).join(' … ') });
const names = (model: Model, ids: Array<string | null | undefined>): string => ids.map((id) => model.name(id) || String(id)).join(', ');
const label = (scene: SceneInfo): string => scene.data.title ? `${scene.id} (${scene.data.title})` : scene.id;
const lost = (link: LinkView): boolean => link.stored && link.review === 'accepted' && !link.qualifies;

// ---- the requirements of one scene ----

export interface Item {
  id: string;
  section?: 'entry' | 'required' | 'exit' | 'prohibited';
  target?: string;
  predicate: string;
  scope?: string;
  min?: number;
  max?: number;
  equals?: string;
  what?: string;
  who?: string;
  phrase?: string;
  relation?: string;
  channel?: string;
  negate?: boolean;
  evidence?: string;
  severity?: Severity;
  owner?: string;
  rationale?: string;
  text?: string;
  when?: { record: string; field?: string; equals: unknown };
}

export function contractItems(contract: Record<string, any> | undefined): Item[] {
  if (!contract) return [];
  const from = (list: unknown, section: Item['section']): Item[] => (Array.isArray(list) ? list.filter((item) => item && typeof item === 'object').map((item) => ({ section, ...item })) : []);
  return [...from(contract.entry, 'entry'), ...from(contract.requirements, 'required'), ...from(contract.exit, 'exit'), ...from(contract.prohibited, 'prohibited'),
    ...from(contract.editorial, 'required').map((item) => ({ ...item, predicate: 'editorial' }))];
}

const NARRATIVE = new Set(['sets_up', 'advances', 'complicates', 'pays_off', 'echoes']);

function inScope(model: Model, scene: string, item: Item, frame: string): boolean {
  if (!item.scope || item.scope === 'scene') return true;
  return model.frames(scene).some((one) => one.id === item.scope) ? frame === item.scope : true;
}

function checkItem(model: Model, scene: SceneInfo, contract: string, item: Item): Finding {
  const severity: Severity = item.severity ?? (item.predicate === 'editorial' ? 'info' : 'block');
  const base = { scene: scene.id, contract, item: item.id, ...(item.target ? { target: item.target } : {}), severity };
  const make = (rule: string, outcome: Outcome, message: string, more: Partial<Draft> = {}): Finding => finding(model, { rule, outcome, message, ...base, ...more });
  if (item.when && model.get(item.when.record)?.data[item.when.field ?? 'status'] !== item.when.equals) {
    return make('PLOT-01', 'not_applicable', `Does not apply: ${model.name(item.when.record) || item.when.record} is not ${String(item.when.equals)}.`, { records: [item.when.record] });
  }
  const revision = model.published(scene.id);
  const { links } = sceneLinks(model, scene.id);
  const scoped = links.filter((link) => inScope(model, scene.id, item, link.frame));
  const negate = item.negate === true || item.section === 'prohibited';
  const complete = assertion(model, scene.id, 'complete_review', MAIN_FRAME);
  const target = item.target ?? '';
  const who = model.name(target) || target;
  const searched = revision ? `All ${revision.blocks.length} paragraphs of ${scene.id} r${revision.number}.` : `${scene.id} has no text yet.`;
  const predicate = item.predicate === 'plants' ? 'sets_up' : item.predicate;

  // Text checks: the words themselves, all of them.
  if (predicate === 'name_count' || predicate === 'phrase_count' || predicate === 'word_count') {
    const rule = predicate === 'word_count' ? 'TXT-02' : 'TXT-01';
    if (!revision) return make(rule, 'unknown', `${scene.id} has no text yet.`, { searched });
    const min = negate ? 0 : item.min ?? (item.max === undefined ? 1 : 0);
    const max = negate ? 0 : item.max ?? Infinity;
    const bounds = { ...(min > 0 ? { min } : {}), ...(max < Infinity ? { max } : {}) };
    if (predicate === 'word_count') {
      const count = revision.blocks.filter((block) => inScope(model, scene.id, item, block.frame ?? MAIN_FRAME)).reduce((sum, block) => sum + wordCount(block.text), 0);
      const ok = count >= min && count <= max;
      return make(rule, ok ? 'pass' : 'fail', `${count} words${ok ? '' : `, where ${min > 0 ? `at least ${min}` : ''}${min > 0 && max < Infinity ? ' and ' : ''}${max < Infinity ? `at most ${max}` : ''} are wanted`}.`, { expected: bounds, observed: count, searched });
    }
    if (predicate === 'phrase_count') {
      const phrase = normalize(String(item.phrase ?? '').trim()).text;
      const places: Evidence[] = [];
      for (const block of revision.blocks) {
        if (!inScope(model, scene.id, item, block.frame ?? MAIN_FRAME) || !phrase) continue;
        const hay = normalize(block.text);
        for (let at = hay.text.indexOf(phrase); at !== -1; at = hay.text.indexOf(phrase, at + 1)) places.push({ scene: scene.id, block: block.id, quote: Array.from(block.text).slice(hay.from[at]!, hay.to[at + phrase.length - 1]!).join('') });
      }
      const ok = places.length >= min && places.length <= max;
      return make(rule, ok ? 'pass' : 'fail', `"${item.phrase}" stands ${places.length} time${places.length === 1 ? '' : 's'}.`, { expected: bounds, observed: places.length, evidence: places, searched, subject: item.id });
    }
    const hits = scoped.filter((link) => link.relation === 'named' && link.target === target && link.source === SCAN_SOURCE && link.review !== 'rejected' && (!link.stored || link.validity === 'current'));
    const sure = hits.filter((link) => link.qualifies);
    const unsure = hits.filter((link) => !link.qualifies);
    const outcome: Outcome = sure.length > max ? 'fail' : sure.length + unsure.length > max ? 'unknown' : sure.length >= min ? 'pass' : sure.length + unsure.length >= min ? 'unknown' : 'fail';
    const words = outcome === 'pass' ? `${who} is named ${sure.length} time${sure.length === 1 ? '' : 's'}.`
      : outcome === 'unknown' ? `${unsure.length} name${unsure.length === 1 ? '' : 's'} could be ${who} or something else. Somebody has to say which.`
        : sure.length > max ? `${who} is named ${sure.length} time${sure.length === 1 ? '' : 's'}; at most ${max} ${max === 1 ? 'is' : 'are'} allowed.` : `${who} is not named${min > 1 ? ` ${min} times (${sure.length} found)` : ''}.`;
    return make(rule, outcome, words, { expected: bounds, observed: { named: sure.length, ambiguous: unsure.length }, evidence: [...sure, ...unsure].map(evidenceOf), searched });
  }

  if (predicate === 'editorial') {
    const reviews = model.all('report').filter((report) => report.data.kind === 'editorial' && report.data.scene === scene.id && report.data.item === item.id && report.data.revision === revision?.id);
    const last = reviews.sort((a, b) => compare(a.ts, b.ts)).pop();
    const outcome: Outcome = last?.data.verdict === 'pass' ? 'pass' : last?.data.verdict === 'fail' ? 'fail' : 'unknown';
    return make('EDIT-01', outcome, last ? `${last.actor.name}: ${String(last.data.text ?? last.data.verdict).slice(0, 300)}` : `Waiting for an editorial review: ${item.text ?? item.rationale ?? ''}`, { expected: item.text, evidence: last ? [{ record: last.id }] : [], subject: item.id });
  }
  if (!revision) return make('PLOT-01', 'unknown', `${scene.id} has no text yet.`, { searched });

  if (predicate === 'physically_present' || predicate === 'physically_absent' || predicate === 'participates') {
    const there = presence(model, scene.id).filter((one) => one.person === target && inScope(model, scene.id, item, one.frame));
    const physical = there.filter((one) => one.physical);
    const frame = item.scope && item.scope !== 'scene' && model.frames(scene.id).some((one) => one.id === item.scope) ? item.scope : MAIN_FRAME;
    const cast = assertion(model, scene.id, 'complete_cast', frame);
    const evidence = there.flatMap((one) => one.links.map((link) => ({ link, scene: scene.id })));
    const named = scoped.filter((link) => link.relation === 'named' && link.target === target && link.qualifies);
    const gone = scoped.filter((link) => link.target === target && lost(link));
    const absent = predicate === 'physically_absent' ? !negate : predicate === 'physically_present' ? negate : false;
    if (predicate === 'participates') {
      const fits = there.filter((one) => !item.channel || one.channels.includes(item.channel));
      if (fits.length) return make('CAST-01', negate ? 'fail' : 'pass', `${who} takes part (${fits.flatMap((one) => one.channels).join(', ')}).`, { evidence });
      if (cast) return make('CAST-01', negate ? 'pass' : 'fail', `${cast.by} signed the cast of this part of the scene as complete, and ${who} is not in it.`, { evidence: [{ record: cast.id }] });
      return make('CAST-01', 'unknown', `Nothing reviewed says that ${who} takes part.`, { evidence: named.map(evidenceOf) });
    }
    if (physical.length) return make('CAST-01', absent ? 'fail' : 'pass', `${who} is in the scene${absent ? ', and must not be' : ''}.`, { expected: absent ? 'absent' : 'present', observed: 'present', evidence });
    const remoteOnly = there.length > 0 && (cast?.remote.includes(target) || scoped.some((link) => link.target === target && link.qualifies && link.detail.only === true));
    if (cast && !cast.present.includes(target)) {
      return make('CAST-01', absent ? 'pass' : 'fail', `${cast.by} signed the cast of this part of the scene as complete, and ${who} is ${cast.remote.includes(target) ? 'in it only from afar' : 'not in it'}.`, { expected: absent ? 'absent' : 'present', observed: 'absent', evidence: [{ record: cast.id }, ...evidence] });
    }
    if (remoteOnly) return make('CAST-01', absent ? 'pass' : 'fail', `${who} takes part only from afar (${there.flatMap((one) => one.channels).join(', ')}).`, { expected: absent ? 'absent' : 'present', observed: 'remote', evidence });
    if (absent) {
      const elsewhere = model.all('fact').find((fact) => fact.data.status === 'accepted' && fact.data.predicate === 'location' && fact.data.subject === target && fact.data.object && fact.data.object !== model.frame(scene.id, frame).location && (!fact.data.from || (model.scene(fact.data.from)?.index ?? 0) <= scene.index) && (!fact.data.until || (model.scene(fact.data.until)?.index ?? 1e9) >= scene.index));
      if (elsewhere) return make('CAST-01', 'pass', `${who} is at ${model.name(elsewhere.data.object)} for this scene.`, { expected: 'absent', observed: 'elsewhere', evidence: [{ record: elsewhere.id }], records: [elsewhere.id] });
    }
    const notes = [
      named.length ? `${who} is named in ${[...new Set(named.map((link) => link.ranges[0]?.block))].join(', ')}, but a name is not a presence.` : '',
      there.length ? `${who} takes part by ${there.flatMap((one) => one.channels).join(', ')}${there.some((one) => model.frame(scene.id, one.frame).mode !== 'present') ? ', in a part of the scene that is not the present action' : ''}.` : '',
      gone.length ? `Earlier evidence no longer applies: ${gone[0]!.why ?? ''}` : '',
      absent ? 'It takes a location for them that is verified, or a cast that a reviewer signed as complete.' : 'It takes a reviewed passage that shows them there.',
    ].filter(Boolean);
    return make('CAST-01', 'unknown', notes.join(' '), { expected: absent ? 'absent' : 'present', observed: there.length ? 'remote or not now' : 'no evidence', evidence: [...evidence, ...named.map(evidenceOf), ...gone.map(evidenceOf)] });
  }

  if (predicate === 'dialogue_turns') {
    const said = speeches(model, scene.id);
    const linked = scoped.filter((link) => link.relation === 'speaks' && link.target === target && link.qualifies && (!item.channel || (link.detail.channel ?? 'physical') === item.channel));
    // In a script the cue says who speaks. It is read from the text and needs no review.
    const cued = said.filter((one) => one.how === 'cue' && one.speaker === target && inScope(model, scene.id, item, one.frame) && (!item.channel || (item.channel === 'physical' && !one.extension)));
    const turns: Evidence[] = [...linked.map(evidenceOf), ...cued.map((one) => ({ scene: scene.id, block: one.block, quote: one.text.slice(0, 160) }))];
    const min = item.min ?? 1;
    const max = item.max ?? Infinity;
    if (turns.length > max) return make('DLG-01', 'fail', `${who} speaks ${turns.length} times; at most ${max} ${max === 1 ? 'is' : 'are'} wanted.`, { expected: { max }, observed: turns.length, evidence: turns });
    if (turns.length >= min) return make('DLG-01', 'pass', `${who} speaks ${turns.length} time${turns.length === 1 ? '' : 's'}.`, { expected: { min }, observed: turns.length, evidence: turns });
    const open = said.filter((span) => !certain(span));
    if (!open.length) return make('DLG-01', 'fail', `${who} speaks ${turns.length} time${turns.length === 1 ? '' : 's'}, and every line in the scene has a reviewed speaker. ${min} ${min === 1 ? 'is' : 'are'} wanted.`, { expected: { min }, observed: turns.length, evidence: turns, searched });
    return make('DLG-01', 'unknown', `${who} has ${turns.length} reviewed turn${turns.length === 1 ? '' : 's'} of the ${min} wanted. ${open.length} spoken passage${open.length === 1 ? ' has' : 's have'} no reviewed speaker. A name inside somebody's speech is not a turn.`, { expected: { min }, observed: turns.length, evidence: [...turns, ...open.slice(0, 5).map((span) => ({ scene: scene.id, block: span.block, quote: span.text.slice(0, 80) }))] });
  }

  if (predicate === 'holder_at_exit' || predicate === 'holder_at_entry') {
    const edge = predicate === 'holder_at_exit' ? 'exit' : 'entry';
    const held = holderOf(model, target, { scene: scene.id, edge });
    const evidence: Evidence[] = held.evidence.slice(0, 4).flatMap((effect): Evidence[] => (effect.links.length ? effect.links.map((link) => ({ link, scene: effect.place.scene })) : effect.record ? [{ record: effect.record }] : []));
    const wanted = model.name(item.equals) || item.equals;
    const records = [item.equals ?? '', held.holder ?? '', held.planned ?? '', ...held.evidence.flatMap((effect) => [effect.record ?? '', effect.value ?? '', effect.from ?? ''])].filter(Boolean);
    if (held.certainty === 'conflict') return make('ITEM-01', 'fail', held.issues.join(' '), { expected: item.equals, observed: held.holder, evidence, records });
    // A handover that somebody has proposed here and nobody has reviewed yet leaves the question open.
    const about = (link: LinkView) => link.target === target || (model.get(link.target)?.data.effects ?? []).some((effect: { item?: string }) => effect.item === target);
    const pending = edge === 'exit' ? links.filter((link) => link.stored && link.review === 'proposed' && link.validity === 'current' && ['transfers', 'holds', 'depicts'].includes(link.relation) && about(link)) : [];
    if (held.certainty === 'known' && (held.holder === item.equals) === negate && pending.length) {
      return make('ITEM-01', 'unknown', `${model.name(held.holder) || 'Nobody'} holds ${who} as far as is accepted. ${pending.length} proposed connection${pending.length === 1 ? '' : 's'} about it in this scene ${pending.length === 1 ? 'waits' : 'wait'} for a reviewer.`, { expected: item.equals, observed: held.holder, evidence: [...pending.map(evidenceOf), ...evidence], records });
    }
    if (held.certainty === 'known') {
      const ok = (held.holder === item.equals) !== negate;
      return make('ITEM-01', ok ? 'pass' : 'fail', `${model.name(held.holder) || 'Nobody'} holds ${who} at the ${edge === 'exit' ? 'end' : 'start'} of the scene${ok ? '' : `; it ${negate ? 'must not be' : 'should be'} ${wanted}`}.`, { expected: item.equals, observed: held.holder, evidence, records });
    }
    return make('ITEM-01', 'unknown', held.issues.length ? held.issues.join(' ') : `No accepted record says who holds ${who} at the ${edge === 'exit' ? 'end' : 'start'} of the scene.${held.planned ? ` The plan has it with ${model.name(held.planned)}.` : ''}`, { expected: item.equals, observed: null, evidence, records });
  }

  if (predicate === 'location_at_exit' || predicate === 'location_at_entry') {
    const located = locationOf(model, target, { scene: scene.id, edge: predicate === 'location_at_exit' ? 'exit' : 'entry' });
    const evidence = located.evidence.flatMap((effect) => effect.links.map((link) => ({ link, scene: effect.place.scene })));
    if (located.certainty === 'unknown') return make('TIME-01', 'unknown', `No accepted record says where ${who} is.`, { expected: item.equals, evidence });
    const ok = (located.place === item.equals) !== negate;
    return make('TIME-01', ok ? 'pass' : 'fail', `${who} is at ${model.name(located.place)}.`, { expected: item.equals, observed: located.place, evidence, records: [item.equals ?? '', located.place ?? ''].filter(Boolean) });
  }

  if (predicate === 'knows_at_exit' || predicate === 'knows_at_entry') {
    const what = item.what ?? item.equals ?? '';
    const known = knowledge(model, target, what, momentPlace(model, { scene: scene.id, edge: predicate === 'knows_at_exit' ? 'exit' : 'entry' }));
    const evidence = known.evidence.flatMap((effect) => effect.links.map((link) => ({ link, scene: effect.place.scene })));
    const knows = known.state === 'learns';
    if (negate) {
      if (knows) return make('KNOW-01', 'fail', `${who} has learned ${model.name(what)}, and must not have.`, { evidence, records: [what] });
      return make('KNOW-01', complete ? 'pass' : 'unknown', complete ? `Nothing shows ${who} learning ${model.name(what)}, and the scene's review is signed as complete.` : `Nothing recorded shows ${who} learning ${model.name(what)}. That alone does not show it was kept from them.`, { evidence, records: [what] });
    }
    if (knows) return make('KNOW-01', 'pass', `${who} has learned ${model.name(what)}.`, { evidence, records: [what] });
    return make('KNOW-01', complete ? 'fail' : 'unknown', known.state === 'none' ? `Nothing accepted shows ${who} learning ${model.name(what)}.` : `${who} only ${known.state === 'told' ? 'has been told' : known.state} ${model.name(what)}.`, { observed: known.state, evidence, records: [what] });
  }

  if (predicate === 'reader_not_told' || predicate === 'reader_told') {
    const position = { reading: scene.index, block: END };
    const shown = exposures(model, position).filter((exposure) => exposure.subject === target && exposure.kind === 'revealed');
    const evidence = shown.flatMap((exposure) => exposure.links.map((link) => ({ link, scene: exposure.scene })));
    const wantHidden = (predicate === 'reader_not_told') !== negate;
    if (shown.length) return make('READ-01', wantHidden ? 'fail' : 'pass', `The reader is told ${who} in ${shown[0]!.scene}.`, { expected: wantHidden ? 'hidden' : 'revealed', observed: 'revealed', evidence });
    const pending = links.filter((link) => link.stored && link.target === target && link.relation === 'reveals_to_reader' && !link.qualifies && link.review !== 'rejected');
    if (pending.length) return make('READ-01', 'unknown', `${pending.length} connection${pending.length === 1 ? '' : 's'} that would show the reader being told ${who} ${pending.length === 1 ? 'waits' : 'wait'} for a reviewer.`, { expected: wantHidden ? 'hidden' : 'revealed', observed: 'not reviewed', evidence: pending.map(evidenceOf) });
    const review = assertion(model, scene.id, 'reader_review', MAIN_FRAME);
    if (review) return make('READ-01', wantHidden ? 'pass' : 'fail', `${review.by} read the scene as a reader would and signed that it does not give ${who} away.`, { expected: wantHidden ? 'hidden' : 'revealed', observed: 'hidden', evidence: [{ record: review.id }] });
    return make('READ-01', 'unknown', `No revelation of ${who} is recorded, and nobody has yet read the scene for it. That nothing is recorded does not show the secret was kept.`, { expected: wantHidden ? 'hidden' : 'revealed', observed: 'no record' });
  }

  // Everything else asks for a reviewed passage with a given meaning.
  const relation = NARRATIVE.has(predicate) ? predicate : predicate === 'event_occurs' ? 'depicts' : predicate === 'fact_established' ? 'supports' : predicate === 'link_exists' ? String(item.relation ?? '') : predicate;
  const fits = (link: LinkView) => link.target === target && (link.relation === relation || (predicate === 'event_occurs' && link.relation === 'transfers')) && (!item.who || link.detail.who === item.who) && (!link.item || link.item === item.id);
  const rule = NARRATIVE.has(relation) || predicate === 'event_occurs' ? 'PLOT-01' : ['learns', 'suspects', 'believes', 'conceals'].includes(relation) ? 'KNOW-01' : relation === 'reveals_to_reader' ? 'READ-01' : 'PLOT-01';
  const found = scoped.filter((link) => fits(link) && link.qualifies);
  const waiting = scoped.filter((link) => fits(link) && !link.qualifies && link.review !== 'rejected');
  const what = `${relation.replace(/_/g, ' ')} ${who}`;
  if (found.length) return make(rule, negate ? 'fail' : 'pass', negate ? `A reviewed passage ${what}, which this scene must not do.` : `A reviewed passage ${what}.`, { evidence: found.map(evidenceOf) });
  if (negate) {
    // Something that somebody proposed, or that was accepted and has to be looked at again, keeps the question open whatever was signed.
    if (waiting.length) return make(rule, 'unknown', `${waiting.length} connection${waiting.length === 1 ? '' : 's'} that would show a passage ${what} ${waiting.length === 1 ? 'waits' : 'wait'} for a reviewer.`, { evidence: waiting.map(evidenceOf) });
    return make(rule, complete ? 'pass' : 'unknown', complete ? `No passage ${what}, and the scene's review is signed as complete.` : `No passage that ${what} is recorded. That alone does not show there is none.`);
  }
  const gone = waiting.filter(lost);
  const message = gone.length ? `The passage that used to show this no longer does: ${gone[0]!.why ?? ''}` : waiting.length ? `${waiting.length} proposed connection${waiting.length === 1 ? ' is' : 's are'} waiting for a reviewer.` : `No reviewed passage ${what}.`;
  return make(rule, complete && !waiting.length ? 'fail' : 'unknown', message, { evidence: waiting.map(evidenceOf) });
}

export function sceneFindings(model: Model, id: string): Finding[] {
  return model.memo(`findings.scene.${id}`, () => {
    const scene = model.scene(id);
    if (!scene) return [];
    const contract = model.get(scene.data.contract) ?? model.all('contract').find((one) => one.data.scene === id);
    if (!contract) return [];
    const found = contractItems(contract.data).map((item) => checkItem(model, scene, contract.id, item));
    const cast = contract.data.cast;
    for (const who of cast?.forbidden ?? []) {
      if (!model.published(id)) break;
      const there = presence(model, id).find((entry) => entry.physical && entry.person === who);
      const does = acting(model, id).get(who);
      if (there || does) found.push(finding(model, { rule: 'CAST-01', scene: id, contract: contract.id, target: who, subject: `forbidden.${who}`, outcome: 'fail', severity: 'block', message: `${model.name(who)} is in the scene, and the contract says that they are not to be.`, expected: 'not there', observed: 'there', evidence: there ? there.links.map((link) => ({ link, scene: id })) : [{ scene: id, block: does!.block, quote: does!.quote }] }));
    }
    if (cast?.closed === true && Array.isArray(cast.expected) && model.published(id)) {
      for (const one of presence(model, id).filter((entry) => entry.physical && !cast.expected.includes(entry.person))) {
        found.push(finding(model, { rule: 'CAST-01', scene: id, contract: contract.id, target: one.person, subject: `unexpected.${one.person}`, outcome: 'fail', severity: 'warning', message: `${model.name(one.person)} is in the scene, and the contract does not expect them.`, evidence: one.links.map((link) => ({ link, scene: id })) }));
      }
    }
    return found;
  });
}

// ---- checks over the whole manuscript ----

function repetition(model: Model): Finding[] {
  const settings = model.project().repetition ?? {};
  const minWords: number = settings.minWords ?? 5;
  const window: number = settings.window ?? 1e9;
  const phraseWords: number = settings.phraseWords ?? 6;
  const phraseWindow: number = settings.phraseWindow ?? 3;
  const allowed = exceptionsOf(model);
  const excused = (scene: string, block: string, line: string) => allowed.find((one) => one.data.scene === scene && (!one.data.block || one.data.block === block) && (!one.data.text || wordsOf(String(one.data.text)).join(' ') === line || line.includes(wordsOf(String(one.data.text)).join(' '))));
  const found: Finding[] = [];
  const lines = new Map<string, { scene: SceneInfo; block: string; text: string }>();
  const phrases = new Map<string, { scene: SceneInfo; block: string; text: string }>();
  for (const scene of model.scenes()) {
    const revision = model.published(scene.id);
    if (!revision) continue;
    const spokenIn = groupBy(speeches(model, scene.id), (one) => one.block);
    for (const block of revision.blocks) {
      for (const span of spokenIn.get(block.id) ?? []) {
        const said = wordsOf(span.text);
        const line = said.join(' ');
        const speaker = certain(span) ? span.speaker : null;
        if (said.length >= minWords) {
          const before = lines.get(line);
          if (before && scene.index - before.scene.index <= window && !(before.scene.id === scene.id && before.block === block.id)) {
            const exception = excused(scene.id, block.id, line);
            if (!exception) {
              found.push(finding(model, {
                rule: 'TXT-02', scene: scene.id, subject: `line.${block.id}.${span.start}`, outcome: 'fail', severity: settings.severity ?? 'warning',
                message: `This line was already said in ${label(before.scene)}: "${span.text.slice(0, 120)}"`, expected: 'a line not said before', observed: 'the same line',
                evidence: [{ scene: scene.id, block: block.id, quote: span.text }, { scene: before.scene.id, block: before.block, quote: before.text, note: 'earlier' }], records: [before.scene.id],
              }));
            }
          } else if (!before) lines.set(line, { scene, block: block.id, text: span.text });
        }
        if (speaker && said.length >= phraseWords) {
          const mine = new Set<string>();
          for (let at = 0; at + phraseWords <= said.length; at += 1) {
            const phrase = `${speaker}\n${said.slice(at, at + phraseWords).join(' ')}`;
            if (mine.has(phrase)) continue;
            mine.add(phrase);
            const before = phrases.get(phrase);
            if (before && before.scene.id !== scene.id && scene.index - before.scene.index <= phraseWindow && lines.get(line)?.scene.id === scene.id && !excused(scene.id, block.id, said.slice(at, at + phraseWords).join(' '))) {
              found.push(finding(model, {
                rule: 'TXT-02', scene: scene.id, target: speaker, subject: `phrase.${block.id}.${at}`, outcome: 'fail', severity: 'info',
                message: `${model.name(speaker)} used the same words in ${label(before.scene)}: "${said.slice(at, at + phraseWords).join(' ')}"`,
                evidence: [{ scene: scene.id, block: block.id, quote: span.text.slice(0, 160) }, { scene: before.scene.id, block: before.block, quote: before.text.slice(0, 160), note: 'earlier' }], records: [before.scene.id],
              }));
              break;
            }
            if (!before) phrases.set(phrase, { scene, block: block.id, text: span.text });
          }
        }
      }
    }
  }
  return found;
}

function twoPlaces(model: Model): Finding[] {
  const found: Finding[] = [];
  const stays: Array<{ person: string; scene: SceneInfo; place: string; start: number | null; end: number | null; links: string[] }> = [];
  for (const scene of model.scenes()) {
    for (const one of presence(model, scene.id)) {
      if (!one.physical) continue;
      const frame = model.frame(scene.id, one.frame);
      if (!frame.location) continue;
      const { start, end } = interval(frame.time);
      stays.push({ person: one.person, scene, place: frame.location, start, end, links: one.links });
    }
  }
  // Two places can be too far apart for the time between them.
  const far = (from: string, to: string): number | null => { const way = (one: string, other: string) => (model.get(one)?.data.travel as Array<{ to: string; takes: number }> | undefined)?.filter((leg) => leg.to === other).map((leg) => leg.takes) ?? []; const all = [...way(from, to), ...way(to, from)]; return all.length ? Math.min(...all) : null; };
  for (const person of new Set(stays.map((one) => one.person))) {
    const mine = stays.filter((one) => one.person === person && one.start !== null).sort((one, other) => one.start! - other.start! || one.scene.index - other.scene.index);
    for (let at = 1; at < mine.length; at += 1) {
      const [one, other] = [mine[at - 1]!, mine[at]!];
      const takes = one.place === other.place ? null : far(one.place, other.place);
      const left = one.end ?? one.start!;
      if (takes === null || other.start! < left || other.start! - left >= takes) continue;
      found.push(finding(model, { rule: 'TIME-01', scene: other.scene.id, target: person, subject: `${person}.${one.scene.id}.way`, outcome: 'fail', severity: 'block', message: `${model.name(person)} is at ${model.name(one.place)} until ${left} in ${label(one.scene)}, and at ${model.name(other.place)} at ${other.start} in ${label(other.scene)}. The way takes ${takes}.`, expected: takes, observed: other.start! - left, evidence: [...one.links.map((link) => ({ link, scene: one.scene.id })), ...other.links.map((link) => ({ link, scene: other.scene.id }))], records: [one.scene.id, one.place, other.place] }));
    }
  }
  for (let a = 0; a < stays.length; a += 1) {
    for (let b = a + 1; b < stays.length; b += 1) {
      const [one, other] = [stays[a]!, stays[b]!];
      if (one.person !== other.person || one.place === other.place || one.scene.id === other.scene.id) continue;
      if (one.start === null || other.start === null) continue;
      // With both ends known the answer is certain. With an end missing, they may overlap or not.
      const certain = one.end !== null && other.end !== null;
      const overlap = certain ? one.start < other.end! && other.start < one.end! : (one.end === null || other.start < one.end) && (other.end === null || one.start < other.end) && one.start !== other.start ? null : one.start === other.start;
      if (overlap === false) continue;
      found.push(finding(model, {
        rule: 'TIME-01', scene: other.scene.id, target: one.person, subject: `${one.person}.${one.scene.id}`, outcome: overlap === true ? 'fail' : 'unknown', severity: overlap === true ? 'block' : 'warning',
        message: overlap === true ? `${model.name(one.person)} is at ${model.name(one.place)} in ${label(one.scene)} and at ${model.name(other.place)} in ${label(other.scene)} at the same time.`
          : `${model.name(one.person)} is at ${model.name(one.place)} in ${label(one.scene)} and at ${model.name(other.place)} in ${label(other.scene)}. One of the two has no end time, so they may overlap.`,
        expected: 'one place at a time', observed: [one.place, other.place], evidence: [...one.links.map((link) => ({ link, scene: one.scene.id })), ...other.links.map((link) => ({ link, scene: other.scene.id }))], records: [one.scene.id, one.place, other.place],
      }));
    }
  }
  return found;
}

function possession(model: Model): Finding[] {
  const found: Finding[] = [];
  const all = effects(model);
  const items = [...new Set(all.filter((effect) => effect.kind === 'holder').map((effect) => effect.subject))].sort();
  for (const item of items) {
    if (model.get(item)?.data.unique === false) continue;
    let holder: string | null = null;
    let known = false;
    let broken: Effect | null = null;
    for (const effect of all) {
      if (effect.subject !== item || effect.kind !== 'holder' || effect.standing === 'planned' || effect.place.story === null) continue;
      const scene = effect.place.scene || undefined;
      const evidence = effect.links.map((link) => ({ link, scene: effect.place.scene }));
      if (effect.standing === 'unsupported') {
        broken = effect;
        found.push(finding(model, {
          rule: 'ITEM-01', ...(scene ? { scene } : {}), target: item, subject: `support.${item}.${effect.links[0] ?? effect.record}`, outcome: 'unknown', severity: 'block',
          message: `${model.name(item)} changing hands${effect.value ? ` to ${model.name(effect.value)}` : ''} is no longer supported${effect.why ? `: ${effect.why}` : '.'} Who holds it from here on is not known.`,
          evidence: [...evidence, ...(effect.record ? [{ record: effect.record }] : [])], records: [effect.value ?? '', effect.record ?? ''].filter(Boolean),
        }));
        known = false;
        continue;
      }
      if (effect.mode === 'ends') { known = false; continue; }
      const giver = effect.mode === 'holds' ? null : effect.from;
      if (known && ((giver && giver !== holder) || (effect.mode === 'holds' && effect.value !== holder))) {
        found.push(finding(model, {
          rule: 'ITEM-01', ...(scene ? { scene } : {}), target: item, subject: `chain.${item}.${effect.links[0] ?? effect.record}`, outcome: 'fail', severity: 'block',
          message: effect.mode === 'holds' ? `${model.name(effect.value)} has ${model.name(item)} here, but ${model.name(holder)} had it and no handover is recorded.` : `${model.name(giver)} hands over ${model.name(item)} here, but ${model.name(holder)} had it.`,
          expected: holder, observed: giver ?? effect.value, evidence, records: [holder ?? '', effect.value ?? '', giver ?? ''].filter(Boolean),
        }));
      }
      holder = effect.value;
      known = true;
      broken = null;
    }
    // Whoever uses the thing later should be the one who has it.
    for (const use of all) {
      if (use.kind !== 'use' || use.value !== item || use.standing !== 'accepted') continue;
      const held = holderOf(model, item, { scene: use.place.scene, edge: use.place.block });
      if (held.certainty === 'known' && held.holder === use.subject) continue;
      found.push(finding(model, {
        rule: 'ITEM-01', scene: use.place.scene, target: item, subject: `use.${item}.${use.links[0]}`, outcome: held.certainty === 'known' || held.certainty === 'conflict' ? 'fail' : 'unknown', severity: 'block',
        message: held.certainty === 'known' ? `${model.name(use.subject)} uses ${model.name(item)} here, but ${model.name(held.holder) || 'nobody'} holds it.` : `${model.name(use.subject)} uses ${model.name(item)} here, and it is not known who holds it. ${held.issues.join(' ')}`.trim(),
        expected: use.subject, observed: held.holder, evidence: [...use.links.map((link) => ({ link, scene: use.place.scene })), ...held.evidence.slice(0, 2).flatMap((effect) => effect.links.map((link) => ({ link, scene: effect.place.scene })))], records: [use.subject, held.holder ?? ''].filter(Boolean),
      }));
    }
    void broken;
  }
  return found;
}

function knowledgeUse(model: Model): Finding[] {
  const found: Finding[] = [];
  for (const use of effects(model)) {
    if (use.kind !== 'use' || !use.value || use.standing !== 'accepted') continue;
    const what = model.get(use.value);
    if (!what || (what.type === 'object' && !['secret', 'clue', 'rule', 'theme'].includes(what.data.kind))) continue;
    if (use.mode === 'lie' || use.mode === 'guess') continue;
    const known = knowledge(model, use.subject, use.value, use.place);
    const evidence = [...use.links.map((link) => ({ link, scene: use.place.scene })), ...known.later.flatMap((effect) => effect.links.map((link) => ({ link, scene: effect.place.scene, note: 'learned later' })))];
    const enough = use.mode === 'belief' ? known.state !== 'none' : known.state === 'learns';
    if (enough) continue;
    found.push(finding(model, {
      rule: 'KNOW-01', scene: use.place.scene, target: use.subject, subject: `${use.subject}.${use.value}.${use.links[0]}`, outcome: 'fail', severity: 'block',
      message: known.later.length ? `${model.name(use.subject)} acts on ${model.name(use.value)} here, and only learns it in ${known.later[0]!.place.scene}.`
        : known.state === 'none' ? `${model.name(use.subject)} acts on ${model.name(use.value)} here, and nothing accepted shows how they came to know it.` : `${model.name(use.subject)} acts on ${model.name(use.value)} as known, but so far only ${known.state === 'told' ? 'has been told it' : `${known.state} it`}.`,
      expected: 'learned before use', observed: known.state, evidence, records: [use.value],
    }));
  }
  return found;
}

function readerOrder(model: Model): Finding[] {
  const found: Finding[] = [];
  const all = exposures(model);
  const subjects = new Set(all.map((exposure) => exposure.subject));
  const payoffs = allLinks(model).filter((link) => link.relation === 'pays_off' && link.qualifies);
  for (const link of payoffs) subjects.add(link.target);
  for (const subject of [...subjects].sort()) {
    const record = model.get(subject);
    if (!record) continue;
    const reveals = all.filter((exposure) => exposure.subject === subject && exposure.kind === 'revealed');
    const setups = all.filter((exposure) => exposure.subject === subject && exposure.kind === 'clue');
    const paid = payoffs.filter((link) => link.target === subject).map((link) => ({ link, reading: model.scene(link.scene)?.index ?? 0, block: Math.max(0, model.blocks(link.scene).findIndex((block) => block.id === link.ranges[0]?.block)) }))
      .sort((a, b) => compare(a.reading, b.reading) || compare(a.block, b.block));
    // Not before the point the plan keeps it hidden until.
    const until = record.data.revealAfter ?? (typeof record.data.visibility === 'object' ? record.data.visibility?.until : undefined) ?? record.data.plot?.revealAfter;
    const limit = typeof until === 'string' ? model.scene(until) : undefined;
    const first = reveals[0];
    if (first && limit && first.reading < limit.index) {
      found.push(finding(model, {
        rule: 'READ-01', scene: first.scene, target: subject, subject: `early.${subject}`, outcome: 'fail', severity: 'block',
        message: `The reader is told ${model.name(subject)} in ${first.scene}. The plan keeps it hidden until ${label(limit)}.`, expected: `not before ${limit.id}`, observed: first.scene, evidence: first.links.map((link) => ({ link, scene: first.scene })), records: [limit.id],
      }));
    }
    // A payoff or a revelation needs its setup to have come first, in the order of reading.
    const earliest = [first ? { reading: first.reading, block: first.block, scene: first.scene, links: first.links, word: 'revealed' } : null, paid[0] ? { reading: paid[0].reading, block: paid[0].block, scene: paid[0].link.scene, links: [paid[0].link.id], word: 'paid off' } : null]
      .filter((one): one is NonNullable<typeof one> => one !== null).sort((a, b) => compare(a.reading, b.reading) || compare(a.block, b.block))[0];
    if (!earliest) continue;
    const needsSetup = setups.length > 0 || (record.type === 'object' && ['clue', 'promise'].includes(record.data.kind) && record.data.coverage !== 'background');
    if (!needsSetup) continue;
    const prior = setups.filter((setup) => setup.reading < earliest.reading || (setup.reading === earliest.reading && setup.block < earliest.block));
    if (prior.length) continue;
    found.push(finding(model, {
      rule: 'READ-01', scene: earliest.scene, target: subject, subject: `setup.${subject}`, outcome: setups.length ? 'fail' : 'unknown', severity: setups.length ? 'block' : 'warning',
      message: setups.length ? `${model.name(subject)} is ${earliest.word} in ${earliest.scene}, before it is set up in ${setups[0]!.scene}. The reader meets them in that order.` : `${model.name(subject)} is ${earliest.word} in ${earliest.scene}, and no earlier passage is recorded as setting it up.`,
      expected: 'set up first', observed: setups.length ? `set up in ${setups[0]!.scene}` : 'no setup recorded',
      evidence: [...earliest.links.map((link) => ({ link, scene: earliest.scene })), ...setups.slice(0, 1).flatMap((setup) => setup.links.map((link) => ({ link, scene: setup.scene, note: 'setup' })))], records: setups.slice(0, 1).map((setup) => setup.scene),
    }));
  }
  return found;
}

/** A loop among "this must come before that". Returns the ids on it, or null. */
export function orderCycle(edges: Map<string, string[]>): string[] | null {
  const state = new Map<string, 1 | 2>();
  const stack: string[] = [];
  const visit = (node: string): string[] | null => {
    state.set(node, 1);
    stack.push(node);
    for (const next of edges.get(node) ?? []) {
      if (state.get(next) === 1) return stack.slice(stack.indexOf(next));
      if (!state.has(next)) { const loop = visit(next); if (loop) return loop; }
    }
    stack.pop();
    state.set(node, 2);
    return null;
  };
  for (const node of [...edges.keys()].sort()) if (!state.has(node)) { const loop = visit(node); if (loop) return loop; }
  return null;
}

/** For each event, the events that must come before it. */
export function eventOrderEdges(events: Array<{ id: string; data: Record<string, any> }>): Map<string, string[]> {
  const edges = new Map<string, string[]>();
  const add = (later: string, earlier: string) => edges.set(later, [...(edges.get(later) ?? []), earlier]);
  for (const event of events) {
    if (!edges.has(event.id)) edges.set(event.id, []);
    for (const earlier of [...(Array.isArray(event.data.prerequisites) ? event.data.prerequisites : []), ...(Array.isArray(event.data.after) ? event.data.after : [])]) add(event.id, String(earlier));
    for (const later of Array.isArray(event.data.before) ? event.data.before : []) add(String(later), event.id);
  }
  return edges;
}

function plot(model: Model): Finding[] {
  const found: Finding[] = [];
  const events = model.all('event');
  const edges = eventOrderEdges(events);
  const loop = orderCycle(edges);
  if (loop) {
    found.push(finding(model, { rule: 'PLOT-01', subject: `cycle.${[...loop].sort()[0]}`, target: loop[0], outcome: 'fail', severity: 'block', message: `These events each have to come before the next, in a circle: ${names(model, [...loop, loop[0]])}.`, records: loop, evidence: loop.map((record) => ({ record })) }));
  }
  const byTarget = linksByTarget(model);
  const shown = (event: string) => (byTarget.get(event) ?? []).filter((link) => (link.relation === 'depicts' || link.relation === 'transfers') && link.qualifies)
    .map((link) => ({ link, place: model.place(link.scene, Math.max(0, model.blocks(link.scene).findIndex((block) => block.id === link.ranges[0]?.block)), link.frame) }))
    .sort((a, b) => compare(a.place.story ?? 1e12, b.place.story ?? 1e12) || compare(a.place.block, b.place.block));
  for (const event of events) {
    const mine = shown(event.id)[0];
    if (!mine) continue;
    for (const earlier of edges.get(event.id) ?? []) {
      const record = model.get(earlier);
      if (!record) continue;
      const theirs = shown(earlier)[0];
      const required = (event.data.prerequisites ?? []).includes(earlier);
      if (theirs && mine.place.story !== null && theirs.place.story !== null && (theirs.place.story > mine.place.story || (theirs.place.story === mine.place.story && theirs.place.block > mine.place.block))) {
        found.push(finding(model, {
          rule: 'PLOT-01', scene: mine.link.scene, target: event.id, subject: `order.${event.id}.${earlier}`, outcome: 'fail', severity: 'block',
          message: `${model.name(event.id)} happens in ${mine.link.scene}, before ${model.name(earlier)} in ${theirs.link.scene}, which has to come first.`, expected: `${earlier} first`, observed: `${event.id} first`,
          evidence: [evidenceOf(mine.link), evidenceOf(theirs.link)], records: [earlier, theirs.link.scene],
        }));
      } else if (!theirs && required && !(record.data.status === 'accepted' && (record.data.coverage === 'background' || record.data.onPage === false))) {
        found.push(finding(model, {
          rule: 'PLOT-01', scene: mine.link.scene, target: event.id, subject: `prerequisite.${event.id}.${earlier}`, outcome: 'unknown', severity: 'block',
          message: `${model.name(event.id)} happens in ${mine.link.scene}. It needs ${model.name(earlier)} to have happened, and no reviewed passage shows that.`, expected: `${earlier} shown before`, observed: 'not shown', evidence: [evidenceOf(mine.link), { record: earlier }], records: [earlier],
        }));
      }
    }
  }
  // Promises and threads.
  const scenes = model.scenes();
  const written = scenes.filter((scene) => model.published(scene.id));
  const lastWritten = written[written.length - 1];
  for (const thread of model.all('object')) {
    if (!['promise', 'thread', 'arc', 'clue'].includes(thread.data.kind)) continue;
    const plan = thread.data.plot ?? {};
    const state = plan.state ?? 'open';
    const links = (byTarget.get(thread.id) ?? []).filter((link) => link.qualifies && NARRATIVE.has(link.relation));
    const paid = links.filter((link) => link.relation === 'pays_off');
    const last = links.map((link) => model.scene(link.scene)!).filter(Boolean).sort((a, b) => compare(a.index, b.index)).pop();
    if (state === 'fulfilled' && !paid.length) {
      found.push(finding(model, { rule: 'PLOT-01', target: thread.id, subject: `fulfilled.${thread.id}`, outcome: 'fail', severity: 'warning', message: `${thread.data.name} is marked as fulfilled, and no reviewed passage pays it off.`, expected: 'a passage that pays it off', observed: 'none' }));
    }
    if (state !== 'open') continue;
    const by = typeof plan.by === 'string' ? model.scene(plan.by) : undefined;
    if (by && lastWritten && lastWritten.index > by.index && !paid.length) {
      found.push(finding(model, {
        rule: 'PLOT-01', scene: by.id, target: thread.id, subject: `overdue.${thread.id}`, outcome: 'fail', severity: plan.severity ?? 'warning',
        message: `${thread.data.name} was to be resolved by ${label(by)}. The manuscript is past that, and it is still open.${last ? ` It last moved in ${label(last)}.` : ''}`, expected: `resolved by ${by.id}`, observed: 'open',
        evidence: links.slice(-2).map(evidenceOf),
      }));
    }
    const gap = typeof plan.maxGap === 'number' ? plan.maxGap : null;
    if (gap !== null && last && lastWritten && lastWritten.index - last.index > gap) {
      found.push(finding(model, {
        rule: 'PLOT-01', scene: lastWritten.id, target: thread.id, subject: `gap.${thread.id}`, outcome: 'fail', severity: 'info',
        message: `${thread.data.name} has not moved for ${lastWritten.index - last.index} scenes (since ${label(last)}); it is meant to move every ${gap}.`, expected: { maxGap: gap }, observed: lastWritten.index - last.index, evidence: links.slice(-1).map(evidenceOf),
      }));
    }
  }
  return found;
}

/** Contradictions between scenes and inside them, from what each scene's writer has put on record. */
function agrees(model: Model): Finding[] {
  const found: Finding[] = [];
  const of = (one: { subject: string; about: string }) => `${model.name(one.subject)}: ${one.about.replace(/_/g, ' ')}`;
  const since = (scene: string | null, source: string) => (scene ? `since ${scene}` : model.get(source)?.type === 'event' ? `since "${model.name(source)}"` : 'from the plan');
  const { clashes } = continuity(model);
  clashes.forEach((clash) => {
    const { entry, stands } = clash;
    const which = `${clash.kind}.${entry.subject}.${entry.about}.${clash.block ?? '-'}`;
    const message = clash.kind === 'contradicts' ? `${of(entry)} is "${stands!.value}" ${since(stands!.scene, stands!.source)}, and here ${entry.does === 'relies_on' ? 'the scene takes for granted' : 'it is set as'} "${entry.value}".${entry.does === 'sets' ? ' If it changes here, say "changes" and let the reader see it.' : ' Mend the prose, or show the change before this.'}`
      : clash.kind === 'unfounded' ? `The scene takes for granted that ${of(entry)} is "${entry.value}", and nothing before it says so. If it is said here for the first time, the entry is "sets".`
        : clash.kind === 'gone' ? `The log says that "${entry.quote!.slice(0, 80)}" ${entry.does.replace('_', ' ')} ${of(entry)}, and those words are not in the text any more. Send a new log.`
          : clash.kind === 'lasting' ? `${of(entry)} changes here to "${entry.value}"${stands ? `, from "${stands.value}"` : ''}. That does not change by itself: give the entry why, and let the reader see how.`
          : clash.kind === 'near' ? `"${of(entry)}" is "${entry.value}" here, and "${stands!.about.replace(/_/g, ' ')}" is "${stands!.value}". If it is the same side of them, file it under one name, so that the two are compared.`
          : clash.kind === 'cannot_use' ? `${model.name(entry.who)} uses ${model.name(entry.subject)} here (${entry.value}), and cannot: ${clash.because}.`
          : `${of(entry)} is "${stands!.value}" ${since(stands!.scene, stands!.source)}, and was to be carried on. ${model.name(entry.subject)} is in this scene, and its log does not deal with it: relies_on, changes, or leaves with why.`;
    found.push(finding(model, { rule: clash.kind === 'cannot_use' ? 'ITEM-02' : 'CONT-01', scene: clash.scene, target: entry.subject, subject: which, outcome: clash.kind === 'unfounded' || clash.kind === 'near' ? 'unknown' : 'fail', severity: clash.kind === 'near' ? 'info' : 'block', message, ...(stands ? { expected: stands.value } : {}), observed: clash.kind === 'dropped' ? 'not dealt with' : entry.value, evidence: [{ scene: clash.scene, ...(clash.block ? { block: clash.block } : {}), ...(entry.quote ? { quote: entry.quote } : {}) }], records: [...(stands?.scene ? [stands.scene] : []), ...(stands && model.get(stands.source)?.type !== 'continuity' ? [stands.source] : [])] }));
  });
  for (const one of guarded(model)) {
    const fact = model.get(one.fact)!;
    found.push(finding(model, { rule: 'CONT-01', scene: one.scene, target: one.subject, subject: `trait.${one.fact}.${one.block}.${one.phrase.toLowerCase().replace(/\s+/g, '_')}`, outcome: 'fail', severity: 'block', message: `"${one.phrase}" is said close to ${model.name(one.subject)}, and cannot be true: ${fact.data.predicate} is ${String(fact.data.value ?? model.name(fact.data.object))}. If it is said of somebody else, a planner can record an exception of kind "trait".`, expected: `not "${one.phrase}"`, observed: one.phrase, evidence: [{ scene: one.scene, block: one.block, quote: one.phrase }], records: [one.fact] }));
  }
  const already = new Set(clashes.filter((clash) => clash.stands && clash.stands.scene === null).map((clash) => `${clash.scene}.${clash.entry.subject}.${clash.entry.about}`));
  for (const one of planAgainstProse(model)) {
    if (!one.scene || (one.verdict !== 'contradicts' && one.verdict !== 'missing') || already.has(`${one.scene}.${one.subject}.${one.about}`)) continue;
    const source = model.get(one.source)!;
    const says = source.type === 'event' ? `the plan has "${model.name(one.source)}" leave it` : 'the plan says that it is';
    found.push(finding(model, { rule: 'CONT-04', scene: one.scene, target: one.subject, subject: `${one.verdict}.${one.subject}.${one.about}.${one.block ?? '-'}`, outcome: one.verdict === 'missing' ? 'unknown' : 'fail', severity: 'block', message: `${of(one)}: ${says} "${one.plan}", and ${one.verdict === 'missing' ? 'the scene has nothing on record about it' : `the scene has "${one.prose}"`}. The prose may add to the plan and not go against it: mend the scene, or have a planner change the plan if the scene is right.`, expected: one.plan, observed: one.prose ?? 'nothing', evidence: [{ scene: one.scene, ...(one.block ? { block: one.block } : {}), ...(one.quote ? { quote: one.quote } : {}) }, { record: one.source! }], records: [one.source!] }));
  }
  const enforced = enforcedFor(model);
  if (enforced === 'off') return found;
  for (const one of notShown(model)) {
    if (enforced === 'agents' && model.published(one.scene)!.version.madeBy.kind !== 'agent') continue;
    found.push(finding(model, { rule: 'CONT-04', scene: one.scene, target: one.event, subject: `event.${one.event}`, outcome: one.waiting ? 'unknown' : 'fail', severity: 'block', message: `The plan has "${model.name(one.event)}" happen in this scene, and no ${one.waiting ? 'reviewer has accepted the passage put forward for it' : 'passage is connected that shows it'}. Show it, connect it with depicts, or have a planner move it, or mark it optional.`, expected: 'shown', observed: one.waiting ? 'not reviewed' : 'not shown', evidence: [{ record: one.event }], records: [one.event] }));
  }
  for (const scene of model.scenes()) {
    const text = model.published(scene.id);
    if (!text || (enforced === 'agents' && text.version.madeBy.kind !== 'agent')) continue;
    const log = logOf(model, scene.id);
    const empty = !log || (!log.entries.length && !log.nothing);
    found.push(finding(model, { rule: 'CONT-02', scene: scene.id, subject: 'log', outcome: empty ? 'unknown' : 'pass', severity: 'block', message: empty ? 'Nobody has written down what this scene makes the case and what it takes for granted. Send it with continuity, or log_continuity.' : `The scene has a continuity log of ${log.entries.length} entries.`, expected: 'a continuity log', observed: log?.entries.length ?? 'none' }));
    if (empty) continue;
    const missing = unfiled(model, scene.id, log);
    found.push(finding(model, { rule: 'CONT-03', scene: scene.id, subject: 'filed', outcome: missing.length ? 'fail' : 'pass', severity: 'block', message: missing.length ? `The scene has nothing on record about ${missing.map((one) => `${model.name(one.id)} [${one.id}] (${one.as})`).join(', ')}. File what it says of each: people, places, how the world works and where the plot stands. If it says nothing new of one, "leaves" with why.` : 'Everybody and everything in the scene has its facts on record.', expected: 'an entry for each', observed: missing.map((one) => one.id), records: missing.map((one) => one.id) }));
    const signed = assertion(model, scene.id, 'continuity_review', MAIN_FRAME, text.id);
    const then = signed ? model.get(signed.id)?.data.stood : undefined;
    if (then && then !== standsPrint(model, scene.id)) found.push(finding(model, { rule: 'CONT-02', scene: scene.id, subject: 'reread', outcome: 'unknown', severity: 'warning', message: `Something that this scene takes up from before it has changed since ${signed!.by} signed. Read it again with get_continuity, and sign again if it still holds.`, expected: 'as it stood', observed: 'changed' }));
    found.push(finding(model, { rule: 'CONT-02', scene: scene.id, subject: 'reader', outcome: signed ? 'pass' : 'unknown', severity: 'block', message: signed ? `${signed.by} has read the scene against its continuity log.` : 'Nobody but its writer has read this text against its continuity log and how things stand. That is signed with sign_review, kind continuity_review.', expected: 'signed', observed: signed ? signed.id : 'not signed' }));
  }
  return found;
}

/** What stands in the text and not in the log, which is how a mistake gets past every other check. */
function unlogged(model: Model): Finding[] {
  const enforced = enforcedFor(model);
  if (enforced === 'off') return [];
  return model.scenes().flatMap((scene) => {
    const text = model.published(scene.id);
    if (!text || (enforced === 'agents' && text.version.madeBy.kind !== 'agent')) return [];
    const all = notLogged(model, scene.id);
    const found: Finding[] = [];
    // A dead man at the gate is a question of its own. The rest are asked about together.
    for (const one of all) if (['dead', 'colour', 'name', 'body', 'holds'].includes(one.kind)) found.push(finding(model, { rule: 'CONT-05', scene: scene.id, target: one.whom, subject: `${one.kind}.${one.whom ?? wordsOf(one.known ?? '').join('_')}.${one.block}`, outcome: 'fail', severity: one.kind === 'name' || one.kind === 'holds' ? 'warning' : 'block', message: `${sayDetail(model, one)}: "${one.quote}". Mend the text, or put on record how it can be.`, expected: 'as on record', observed: one.quote, evidence: [{ scene: scene.id, block: one.block, quote: one.quote }] }));
    const rest = all.filter((one) => !['dead', 'colour', 'name', 'body', 'holds'].includes(one.kind));
    if (rest.length) found.push(finding(model, { rule: 'CONT-05', scene: scene.id, subject: 'details', outcome: 'unknown', severity: 'warning', message: `The text says ${plural(rest.length, 'thing')} that the log does not: ${rest.slice(0, 8).map((one) => `${sayDetail(model, one)} ("${one.quote.slice(0, 90)}")`).join('; ')}${rest.length > 8 ? `; and ${rest.length - 8} more` : ''}. Log what a later scene could get wrong, and set the rest aside with asides. get_continuity lists them all.`, expected: 'logged or set aside', observed: rest.map((one) => one.quote), evidence: rest.slice(0, 20).map((one) => ({ scene: scene.id, block: one.block, quote: one.quote })) }));
    return found;
  });
}

/** The prose as prose: slips, sentences that come twice, habits, and what only somebody who reads the whole book can say. */
function craft(model: Model): Finding[] {
  const found: Finding[] = [];
  const by = (scene: string): Severity => (model.published(scene)?.version.madeBy.kind === 'agent' ? 'warning' : 'info');
  const excused = exceptionsOf(model).filter((one) => one.data.kind === 'refrain' || one.data.kind === 'callback');
  const free = (scene: string, block: string) => excused.some((one) => one.data.scene === scene && (!one.data.block || one.data.block === block));
  // Which checks run, and how loud, is the project's to say: craft {packs, checks}, and the catalogue in craft/catalog.ts.
  for (const one of craftSlips(model)) if (!(one.excusable && free(one.scene, one.block))) found.push(finding(model, { rule: CHECK_IDS.get(one.check)!.rule, scene: one.scene, subject: one.subject, outcome: 'fail', severity: one.severity ?? by(one.scene), message: one.message, ...(one.records ? { records: one.records } : { observed: one.what }), evidence: one.evidence ?? [{ scene: one.scene, block: one.block, quote: one.quote }] }));
  for (const one of craftHabits(model)) if (one.loud) {
    found.push(finding(model, { rule: CHECK_IDS.get(one.check)!.rule, subject: one.id, outcome: 'unknown', severity: one.severity ?? (one.spots.some((spot) => by(spot.scene) === 'warning') ? 'warning' : 'info'), message: `${one.says_all} No one of them is wrong; together they are a habit. Change those that are not worth it, or decide that it is the voice of this book.`, expected: 'chosen each time', observed: one.id, evidence: one.spots.slice(0, 20).map((spot) => ({ ...spot })) }));
  }
  for (const book of new Set(model.scenes().map((scene) => scene.book))) {
    const last = lastRead(model, book);
    const due = wantsReading(model, book);
    const agent = model.scenes().some((scene) => scene.book === book && model.published(scene.id)?.version.madeBy.kind === 'agent');
    if (due) found.push(finding(model, { rule: 'CRAFT-03', subject: `read.${book ?? '-'}`, outcome: 'unknown', severity: agent ? 'warning' : 'info', message: `${last ? `${due.fresh} scenes are new since anybody read the book whole` : `Nobody has read the book whole, and ${due.written} scenes are written`}. Somebody who did not write it reads it from beginning to end and answers the questions of read_book.`, expected: 'a reading', observed: 'none' }));
    if (last) for (const one of standing(model, last)) found.push(finding(model, { rule: 'CRAFT-03', scene: one.scene, subject: `problem.${one.question}.${hashOf([one.quote, one.what]).slice(0, 8)}`, outcome: 'fail', severity: one.weight === 'heavy' ? by(one.scene) : 'info', message: `${last.by}, who read the whole book: ${one.what}`, observed: one.quote, evidence: [{ scene: one.scene, quote: one.quote }], records: [last.id] }));
  }
  return found;
}

/** What one agent put in the plan and nobody else has read. */
function seen(model: Model): Finding[] {
  if (!secondLook(model)) return [];
  const all = waiting(model);
  const open = new Map(all.map((one) => [one.record.id, one]));
  const found: Finding[] = [];
  const used = new Set<string>();
  const say = (ids: string[]) => `${ids.slice(0, 6).map((id) => { const { record, gone } = open.get(id)!; if (gone) return `"${String(record.data.name ?? record.data.title ?? record.data.predicate ?? record.id)}", which was ${gone}`; return record.type === 'waiver' ? `the waiver of ${record.data.finding}` : model.name(id) || (record.data.reason ? `the exception "${String(record.data.reason).slice(0, 60)}"` : id); }).join('; ')}${ids.length > 6 ? `; and ${ids.length - 6} more` : ''}`;
  for (const scene of model.scenes()) {
    const mine = [...restsOn(model, scene)].filter((id) => open.has(id)).sort(compare);
    for (const id of mine) used.add(id);
    const text = model.published(scene.id);
    if (!text) continue;
    const agent = text.version.madeBy.kind === 'agent';
    if (!agent && !mine.length) continue;
    found.push(finding(model, { rule: 'SEEN-01', scene: scene.id, subject: 'plan', outcome: mine.length ? 'unknown' : 'pass', severity: agent ? 'block' : 'info', message: mine.length ? `This scene rests on ${plural(mine.length, 'part')} of the plan that only ${mine.length === 1 ? 'its maker has' : 'their makers have'} seen: ${say(mine)}. Somebody else reads them, and agrees with second_look.` : 'Somebody other than its maker has seen everything in the plan that this scene rests on.', expected: 'a second look', observed: mine.map((id) => [id, open.get(id)!.record.rev]), records: mine.slice(0, 50) }));
  }
  const rest = all.map((one) => one.record.id).filter((id) => !used.has(id));
  if (rest.length) found.push(finding(model, { rule: 'SEEN-01', subject: 'rest', outcome: 'unknown', severity: 'info', message: `${plural(rest.length, 'part')} of the plan that no scene rests on yet ${rest.length === 1 ? 'has' : 'have'} been seen only by whoever made ${rest.length === 1 ? 'it' : 'them'}: ${say(rest)}.`, expected: 'a second look', observed: rest.length }));
  return found;
}

/** Blocks of the review board that have to do with a scene and that nobody has read since something in them changed. */
function flagged(model: Model): Finding[] {
  if (reviewsOf(model) === 'off') return [];
  const all = reviewed(model);
  return model.scenes().filter((scene) => model.published(scene.id)?.version.madeBy.kind === 'agent').map((scene) => {
    const open = blocksAround(model, scene.id).map((key) => all.get(key)!).filter((one) => one.open);
    return finding(model, { rule: 'FLAG-01', scene: scene.id, subject: 'blocks', outcome: open.length ? 'unknown' : 'pass', severity: reviewsOf(model) === 'block' ? 'block' : 'info', message: open.length ? `${plural(open.length, 'review')} around this scene ${open.length === 1 ? 'waits' : 'wait'}: ${open.slice(0, 6).map((one) => `${blockName(model, one.block)} [${one.block.key}]${one.problems.length ? `, where ${one.problems[one.problems.length - 1]!.by} found: ${one.problems[one.problems.length - 1]!.note.slice(0, 160)}` : ''}`).join('; ')}${open.length > 6 ? `; and ${open.length - 6} more` : ''}. Take them from review_board.` : 'Everything this scene touches has been read since it last changed.', expected: 'read again', observed: open.map((one) => one.block.key), records: [...new Set(open.map((one) => one.block.about).filter((id): id is string => Boolean(id)))] });
  });
}

/** Who tells it, from where, what they can know, and what they get wrong. */
function telling(model: Model): Finding[] {
  const found: Finding[] = [];
  const enforced = enforcedFor(model);
  for (const scene of model.scenes()) {
    const text = model.published(scene.id);
    if (!text || enforced === 'off' || (enforced === 'agents' && text.version.madeBy.kind !== 'agent') || formatOf(model, scene.id) === 'script') continue;
    const { teller, focus } = viewOf(model, scene);
    const missing = !teller ? 'who tells it' : !focus && !['omniscient', 'objective'].includes(teller.mode) ? 'through whom it is seen' : null;
    found.push(finding(model, { rule: 'POV-01', scene: scene.id, subject: 'teller', outcome: missing ? 'unknown' : 'pass', severity: 'warning', message: missing ? `Nobody has said ${missing}. Make an object of kind narrator, with narrator {mode: first, second, limited, omniscient, objective or document, who}, and name it on the project, the book or the scene (narrator)${missing.startsWith('through') ? ', and give the scene a focus' : ''}.` : `${teller!.name} tells it${focus ? `, through ${model.name(focus)}` : ''}.`, expected: 'narrator and focus', observed: missing ?? teller!.id }));
  }
  for (const one of slipsOfView(model)) {
    const { teller, focus } = viewOf(model, model.scene(one.scene)!);
    const message = one.kind === 'nobody' ? `${teller!.name} tells it as "I", and there is no "I" in this scene.` : one.kind === 'tense' ? `${teller!.name} tells it in the ${(teller!.tense ?? '').toLowerCase()} tense, and this paragraph is in another.` : one.kind === 'person' ? `${teller!.name} tells in the third person, and says "I" here.` : one.kind === 'inside' ? `${teller!.name} tells only what can be seen and heard, and goes into somebody's thoughts here.` : one.kind === 'head' ? `This scene is seen through ${model.name(focus) || 'one character'}, and here we are in ${model.name(one.whom)}'s head. If ${model.name(focus) || 'the teller'} only thinks so, let it be heard.`
      : one.kind === 'never' ? `${teller!.name} never knows of "${model.name(one.record)}", in any scene, and tells of it here.` : `The narration tells of "${model.name(one.record)}", and ${model.name(one.whom)}, through whom this scene is seen, does not know of it.`;
    found.push(finding(model, { rule: 'POV-02', scene: one.scene, target: one.whom ?? one.record ?? teller!.id, subject: `${one.kind}.${one.block}.${one.whom ?? one.record ?? '-'}`, outcome: ['head', 'inside', 'tense', 'nobody'].includes(one.kind) ? 'unknown' : 'fail', severity: one.kind === 'never' ? 'block' : 'warning', message, expected: 'within the view', observed: one.quote, evidence: [{ scene: one.scene, block: one.block, quote: one.quote }], records: one.record ? [one.record] : [] }));
  }
  for (const book of new Set(model.scenes().map((scene) => scene.book))) for (const one of shares(model, book)) for (const off of one.off) {
    const percent = (value: number) => `${Math.round(value * 100)}%`;
    found.push(finding(model, { rule: 'POV-03', target: one.who, subject: `${off}.${one.who}.${book ?? '-'}`, outcome: 'fail', severity: 'warning', message: off === 'away' ? `Nothing has been seen through ${model.name(one.who)} for ${one.away} written scenes; at most ${one.want!.every} are wanted.` : `${model.name(one.who)} has ${percent(one.share)} of the book so far, in ${plural(one.scenes, 'scene')}, and is meant to have at ${off === 'little' ? `least ${percent(one.want!.min!)}` : `most ${percent(one.want!.max!)}`}.`, expected: one.want, observed: off === 'away' ? one.away : one.share }));
  }
  for (const one of claims(model)) for (const wrong of one.wrong) {
    const what = `${model.name(one.who)} says of ${model.name(one.subject)}, ${one.about.replace(/_/g, ' ')}: "${one.says}"`;
    const message = wrong === 'gone' ? `${what}, and the words that say it are not in the text any more.` : wrong === 'against_the_record' ? `${what}. The truth kept beside it is "${one.truth}", and on record it is "${one.against}". There can be a lie, and one truth.` : wrong === 'against_itself' ? `${what}, and said "${one.against}" before. Somebody who is not to be trusted still has one story, unless changing it is the point: then end the first with until.` : wrong === 'trusted' ? `${what}, and what happened is "${one.truth}". The teller is not marked as unreliable. Mark them, or mend the scene.` : `${what}. The reader was to learn the truth of it by ${one.learned}, and no reviewed passage tells it.`;
    found.push(finding(model, { rule: 'POV-04', ...(one.scene ? { scene: wrong === 'overdue' ? one.learned! : one.scene } : {}), target: one.subject, subject: `${wrong}.${one.id}`, outcome: wrong === 'overdue' || wrong === 'trusted' ? 'unknown' : 'fail', severity: wrong === 'against_the_record' || wrong === 'gone' ? 'block' : 'warning', message, expected: one.truth, observed: one.says, evidence: [{ record: one.id, ...(one.scene ? { scene: one.scene } : {}), ...(one.quote ? { quote: one.quote } : {}) }], records: [one.id] }));
  }
  for (const teller of unproven(model)) found.push(finding(model, { rule: 'POV-04', target: teller.id, subject: `unproven.${teller.id}`, outcome: 'unknown', severity: 'warning', message: `${teller.name} is not to be trusted, and nothing they say has been set beside what happened. Put each on record: a fact with perspective, value, truth, from and quote.`, expected: 'claims', observed: 'none' }));
  return found;
}

/** Characters against their sheets, the narration against the rest of the book, and what a listener made of both. */
function voices(model: Model): Finding[] {
  const found: Finding[] = [];
  for (const one of slips(model)) {
    const who = model.name(one.speaker);
    const says = one.kind === 'never' ? `${who} would never say "${one.what}"` : one.kind === 'borrowed' ? `"${one.what}" is ${model.name(one.whose)}'s and nobody else's, and ${who} says it` : one.kind === 'contractions' ? `${who} speaks without contractions, and says "${one.what}"` : `${who} speaks here at another length: ${one.what}`;
    found.push(finding(model, { rule: 'VOICE-01', scene: one.scene, target: one.speaker, subject: `${one.kind}.${one.speaker}.${one.block}.${one.kind === 'length' ? '-' : one.what.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '_')}`, outcome: one.sure ? 'fail' : 'unknown', severity: one.sure && one.kind === 'never' ? 'block' : 'warning', message: `${says}.${one.sure ? '' : ' Who speaks is read from the words around it: if it is somebody else, connect the line with "speaks".'}${one.kind === 'length' ? '' : ' Mend the line, or record an exception of kind "voice" with the reason.'}`, expected: 'in their voice', observed: one.what, evidence: [{ scene: one.scene, block: one.block, quote: one.line.slice(0, 160) }], records: one.whose ? [one.whose] : [] }));
  }
  const told = narration(model);
  for (const one of told.scenes) for (const drift of one.drifts) {
    const { says } = TRAITS[drift.trait];
    found.push(finding(model, { rule: 'VOICE-02', scene: one.scene, subject: `drift.${drift.trait}`, outcome: 'unknown', severity: 'warning', message: `The narration sounds otherwise here: ${drift.here} ${says}, where this book usually has ${drift.usual}. If it is another hand, bring it back. If the scene is meant to sound so, say why in apart on the scene.`, expected: drift.usual, observed: drift.here, searched: 'the narration, without what is said' }));
  }
  const enforced = enforcedFor(model);
  if (enforced === 'off') return found;
  const theirs = (scene: string): boolean => enforced === 'everyone' || model.published(scene)?.version.madeBy.kind === 'agent';
  const written = model.scenes().filter((scene) => model.published(scene.id) && theirs(scene.id));
  if (written.length) for (const one of unsheeted(model)) found.push(finding(model, { rule: 'VOICE-01', target: one.id, subject: `sheet.${one.id}`, outcome: 'unknown', severity: 'warning', message: `${model.name(one.id)} has ${one.lines} lines and no voice to hold them to. Give the record a voice with says, never, own, contractions or words.`, expected: 'a voice sheet', observed: one.lines }));
  for (const one of unheard(model)) if (theirs(one.scene)) found.push(finding(model, { rule: 'VOICE-01', scene: one.scene, subject: 'unheard', outcome: 'unknown', severity: 'warning', message: `Nobody knows who says ${one.unknown} of the ${one.of} lines here, so they are held to no voice. Connect them with "speaks"; extract_dialogue with unknown lists them.`, expected: 'a speaker for nine lines in ten', observed: one.unknown }));
  for (const scene of written) {
    const heard = assertion(model, scene.id, 'voice_review', MAIN_FRAME, model.published(scene.id)!.id);
    const meant = heard ? model.get(heard.id)?.data.voices : undefined;
    // Somebody was given another voice since, or the scene another teller: then it was signed for something else.
    const signed = heard && (!meant || meant === voicesPrint(model, scene.id)) ? heard : null;
    found.push(finding(model, { rule: 'VOICE-03', scene: scene.id, subject: 'heard', outcome: signed ? 'pass' : 'unknown', severity: 'block', message: signed ? `${signed.by} has heard every voice in this scene.` : 'Nobody but its writer has read this text for its voices: whether the narrator is the narrator, and every line its speaker\'s. That is signed with sign_review, kind voice_review.', expected: 'signed', observed: signed ? signed.id : 'not signed' }));
  }
  const test = lastTest(model);
  if (test) for (const one of mistaken(test)) found.push(finding(model, { rule: 'VOICE-03', target: one.speaker, subject: `test.${one.speaker}`, outcome: 'fail', severity: 'warning', message: `In a blind test ${test.by} knew ${model.name(one.speaker)} by ${one.right} of ${one.of} lines, and heard ${names(model, one.for)} instead. The voices are too close.`, expected: 'known by most lines', observed: `${one.right} of ${one.of}`, records: one.for }));
  return found;
}

/** Lines of the plot that stand still, and things the reader was to learn by now, or not yet. */
function unseen(model: Model): Finding[] {
  const found: Finding[] = [];
  for (const subplot of subplotsOf(model)) {
    const { name, plot: plan, kind } = subplot.record.data;
    if (kind === 'subplot' && !subplot.steps.length) {
      found.push(finding(model, { rule: 'PLOT-02', target: subplot.id, subject: `steps.${subplot.id}`, outcome: 'unknown', severity: 'warning', message: `The subplot ${name} has no steps. Say what happens in it with events that name it in threads, also those the reader does not see.`, expected: 'events', observed: 'none' }));
      continue;
    }
    for (const run of subplot.quiet) {
      found.push(finding(model, {
        rule: 'PLOT-02', scene: run.scene, target: subplot.id, subject: `quiet.${subplot.id}.${run.scene}`, outcome: 'fail', severity: plan?.severity ?? 'warning',
        message: `Nothing has happened in ${name} for ${run.since} written scenes, seen or unseen; at most ${subplot.most} are wanted. What were these people doing? An event with where "offstage" says so without a word on the page.`, expected: { maxGap: subplot.most }, observed: run.since, evidence: subplot.steps.slice(-1).map((step) => ({ record: step.id })),
      }));
    }
  }
  for (const step of plotLine(model)) {
    const event = model.get(step.id)!;
    const title = model.name(step.id);
    const base = { rule: 'PLOT-02', target: step.id, evidence: [{ record: step.id }], records: [step.id, ...step.threads] };
    if (step.where !== 'page' && step.state === 'overdue') found.push(finding(model, { ...base, scene: step.learned!, subject: `learned.${step.id}`, outcome: 'unknown', severity: 'warning', message: `The reader is to learn of "${title}" in this scene, and no reviewed passage tells it. Connect the passage with reports, depicts or reveals_to_reader.`, expected: step.learned, observed: 'not told' }));
    if (step.state === 'early') found.push(finding(model, { ...base, scene: step.told!.scene, subject: `early.${step.id}`, outcome: 'fail', severity: 'warning', message: `The reader is told of "${title}" here, and ${step.learned === 'never' ? 'was never to learn of it' : `was not to learn of it ${step.learned === 'later' ? 'in this part of the story' : `before ${step.learned}`}`}.`, expected: step.learned, observed: step.told!.scene, evidence: [{ record: step.id, link: step.told!.link, scene: step.told!.scene }] }));
    if (step.where !== 'page' && step.state === 'open') found.push(finding(model, { ...base, subject: `open.${step.id}`, outcome: 'unknown', severity: 'info', message: `"${title}" happens out of sight, and nobody has said whether the reader learns of it. Give learned: a scene, "later" or "never".`, expected: 'learned', observed: 'not said' }));
    if (step.where === 'offstage' && !event.data.during) found.push(finding(model, { ...base, subject: `during.${step.id}`, outcome: 'unknown', severity: 'info', message: `"${title}" happens out of sight, and nobody has said when. Give during: the scene it happens alongside.`, expected: 'during', observed: 'not said' }));
  }
  return found;
}

const OWED: Record<string, string> = { magic: 'what magic can do and what it takes', technology: 'what the machines can do and who has them', power: 'who rules, and by what law', money: 'what things cost and who owns what', belief: 'what people hold true or holy', everyday: 'how an ordinary day goes', history: 'what happened that is still felt' };

/** A world that is not the reader's own has to be worked out, and to show. */
function worldBuilt(model: Model): Finding[] {
  if (!worldOwed(model) || (!scoringOf(model).on && !model.project().world?.kind)) return [];
  const found: Finding[] = [];
  const kind = worldKind(model)!;
  const systems = model.all('object').filter((one) => one.data.kind === 'system');
  const owed = ['power', 'money', 'belief', 'everyday', 'history', ...(kind === 'invented' || kind === 'altered' ? ['magic'] : kind === 'future' ? ['technology'] : [])].filter((one) => !(model.project().world?.without ?? []).includes(one));
  for (const domain of owed) {
    if (systems.some((one) => one.data.system?.domain === domain)) continue;
    found.push(finding(model, { rule: 'WORLD-01', subject: `domain.${domain}`, outcome: 'fail', severity: 'warning', message: `The world of this story is ${kind}, and the plan does not say ${OWED[domain]}. Add an object of kind system with system {domain: "${domain}", works, cost, limits}. If this world has none, name it in world.without.`, expected: domain, observed: 'none' }));
  }
  const written = model.scenes().filter((scene) => model.published(scene.id));
  const seen = linksByTarget(model);
  for (const one of systems) {
    const missing = ['works', 'cost', 'limits'].filter((field) => !one.data.system?.[field]);
    if (missing.length) found.push(finding(model, { rule: 'WORLD-01', target: one.id, subject: `system.${one.id}`, outcome: 'unknown', severity: 'warning', message: `${one.data.name}: not said yet: ${missing.map((field) => ({ works: 'how it works', cost: 'what it costs', limits: 'what it cannot do' })[field]).join(', ')}. A system without a price or a limit solves everything.`, expected: ['works', 'cost', 'limits'], observed: missing }));
    const links = (seen.get(one.id) ?? []).filter((link) => link.qualifies && link.stored);
    if (written.length >= 4) found.push(finding(model, { rule: 'WORLD-01', target: one.id, subject: `shown.${one.id}`, outcome: links.length ? 'pass' : 'fail', severity: 'warning', message: links.length ? `${one.data.name} is on the page in ${plural(new Set(links.map((link) => link.scene)).size, 'scene')}.` : `${one.data.name} is worked out in the plan, and in ${written.length} written scenes no reviewed passage shows it. Connect one that does, such as uses_technique with it as the target.`, expected: 'on the page', observed: links.length, evidence: links.slice(0, 5).map(evidenceOf) }));
  }
  return found;
}

const plural = (count: number, word: string): string => `${count} ${word}${count === 1 ? '' : 's'}`;

/** A chapter is as long as what happens in it. When all have the same number of scenes, somebody was filling a form. */
function rhythm(model: Model): Finding[] {
  const found: Finding[] = [];
  for (const [book, scenes] of groupBy(model.scenes().filter((scene) => scene.chapter), (scene) => scene.book ?? '')) {
    const counts = [...groupBy(scenes, (scene) => scene.chapter!).values()].map((one) => one.length);
    // One scene to a chapter is a form of its own, and an old one.
    if (counts.length < 4 || counts[0] === 1 || counts.some((count) => count !== counts[0])) continue;
    found.push(finding(model, { rule: 'RHYTHM-01', ...(book ? { target: book } : {}), subject: `even.${book || 'story'}`, outcome: 'unknown', severity: 'info', message: `All ${counts.length} chapters have ${counts[0]} scenes. If that is how the story falls, good. If it is a habit, there is no such rule: a chapter has as many scenes as it needs, one or nine.`, expected: 'chapters of different length', observed: counts }));
  }
  return found;
}

function hygiene(model: Model): Finding[] {
  const found: Finding[] = [];
  for (const scene of model.scenes()) {
    const { links } = sceneLinks(model, scene.id);
    const hits = new Map<string, LinkView[]>();
    for (const link of links) {
      if (!link.stored) {
        if (link.review === 'ambiguous') {
          const key = `${link.ranges[0]!.block}.${link.ranges[0]!.start}`;
          hits.set(key, [...(hits.get(key) ?? []), link]);
        }
        continue;
      }
      if (link.review === 'rejected' || link.validity === 'pending') continue;
      if (link.validity === 'current') continue;
      const was = link.review === 'accepted';
      found.push(finding(model, {
        rule: 'LINK-01', scene: scene.id, target: link.target, subject: `${link.id}`, outcome: link.validity === 'dangling' ? 'fail' : 'unknown', severity: was ? 'warning' : 'info',
        message: `${link.validity === 'dangling' ? 'A connection points at something that is gone' : link.validity === 'deleted' ? 'The passage of a connection is gone' : link.validity === 'ambiguous' ? 'A connection could now be in more than one place' : 'A connection has to be looked at again'}: "${link.ranges.map((range) => range.quote).join(' … ').slice(0, 80)}" ${link.relation.replace(/_/g, ' ')} ${model.name(link.target) || link.target}. ${link.why ?? ''}`.trim(),
        expected: 'current', observed: link.validity, evidence: [evidenceOf(link)],
      }));
    }
    for (const [key, same] of hits) {
      found.push(finding(model, {
        rule: 'LINK-01', scene: scene.id, subject: `name.${key}`, outcome: 'unknown', severity: 'info',
        message: `"${same[0]!.ranges[0]!.quote}" in ${same[0]!.ranges[0]!.block} could be ${same.length > 1 ? names(model, same.map((link) => link.target)).replace(/, ([^,]*)$/, ' or $1') : `${model.name(same[0]!.target)}, or just the word`}. Nobody has said which.`,
        expected: 'one meaning', observed: same.map((link) => link.target), evidence: [evidenceOf(same[0]!)], records: same.map((link) => link.target),
      }));
    }
    // Paragraph lengths that a link's offsets cannot be inside are caught when the link is made; a dangling quote is the one thing that can still go wrong here.
    for (const link of links) {
      if (!link.stored || link.validity !== 'current') continue;
      const blocks = model.blocks(scene.id);
      const bad = link.ranges.find((range) => { const block = blocks.find((one) => one.id === range.block); return !block || range.end > pointLength(block.text) || Array.from(block.text).slice(range.start, range.end).join('') !== range.quote; });
      if (bad) found.push(finding(model, { rule: 'LINK-01', scene: scene.id, target: link.target, subject: `quote.${link.id}`, outcome: 'fail', severity: 'warning', message: `The quote of a connection does not match the text at ${bad.block} ${bad.start}–${bad.end}.`, evidence: [evidenceOf(link)] }));
    }
  }
  // What the story is said to rest on, and no longer does.
  for (const fact of model.all('fact')) {
    if (fact.data.status !== 'accepted') continue;
    const support = (linksByTarget(model).get(fact.id) ?? []).filter((link) => link.stored && link.relation === 'supports' && link.review === 'accepted');
    if (support.length && !support.some((link) => link.qualifies)) {
      found.push(finding(model, {
        rule: 'LINK-01', scene: support[0]!.scene, target: fact.id, subject: `support.${fact.id}`, outcome: 'unknown', severity: 'warning',
        message: `Nothing in the manuscript supports this accepted fact any more: ${model.name(fact.data.subject)} ${fact.data.predicate} ${model.name(fact.data.object) || String(fact.data.value ?? '')}. ${support[0]!.why ?? ''}`.trim(), expected: 'a passage that supports it', observed: 'none current', evidence: support.map(evidenceOf),
      }));
    }
  }
  return found;
}

/** Points against what the project wants at each stage of the story. Nothing here unless the project has turned it on. */
function pace(model: Model): Finding[] {
  const scoring = scoringOf(model);
  if (!scoring.on) return [];
  const found: Finding[] = [];
  const all = storyPoints(model);
  for (const scene of model.scenes()) {
    const points = all.get(scene.id)!;
    if (!points.written) continue;
    const gaps = new Map(gapsOf(points).map((gap) => [gap.category, gap]));
    for (const [category, bound] of Object.entries(points.want)) {
      const gap = gaps.get(category);
      const have = points.earned[category] ?? 0;
      const possible = points.possible[category] ?? 0;
      const uses = points.uses.filter((use) => use.link && (category === TOTAL || use.points[category]));
      const what = category === TOTAL ? 'points in all' : category;
      found.push(finding(model, {
        rule: 'PACE-01', scene: scene.id, subject: `points.${category}`, outcome: !gap ? 'pass' : gap.state === 'waiting' ? 'unknown' : 'fail', severity: scoring.severity,
        message: `${label(scene)} has ${have} ${what}, where ${boundWords(bound)} is wanted at ${Math.round(points.position * 100)}% of the story.${gap && possible !== have ? ` With what waits for a reviewer it would have ${possible}.` : ''}`,
        expected: bound, observed: have, evidence: uses.map((use) => ({ ...evidenceOf(use.link!), note: `${use.name}${use.review === 'proposed' ? ', not reviewed' : ''}` })), records: uses.map((use) => use.link!.target),
      }));
    }
  }
  for (const drought of droughts(model, all)) {
    found.push(finding(model, {
      rule: 'PACE-01', scene: drought.scene, subject: `every.${drought.category}`, outcome: drought.waiting ? 'unknown' : 'fail', severity: scoring.severity,
      message: `No ${drought.category} in ${drought.since} written scenes in a row; at most ${drought.most} are wanted without any.${drought.waiting ? ' A technique that would bring some waits for a reviewer.' : ''}`, expected: { every: drought.most }, observed: drought.since,
    }));
  }
  return found;
}

/** Every trope that was planned for a scene, a chapter or the book, and every beat given to a scene, is done by a passage that a reviewer accepted, or was dropped with a reason. */
function asPlanned(model: Model): Finding[] {
  const found: Finding[] = [];
  // What a person wrote as they meant it is not held against a list.
  const severityIn = (scene: string): Severity => (model.published(scene)?.version.madeBy.kind === 'agent' ? 'block' : 'info');
  for (const one of tropesOf(model)) {
    if (one.dropped || !one.due || !['done', 'waiting', 'missing'].includes(one.state)) continue;
    const where = one.level === 'scene' ? 'for this scene' : one.level === 'chapter' ? `for the chapter ${model.name(one.of)}, which ends its share here` : `for the whole book, to land by here`;
    const partly = one.uses.filter((use) => use.stage === 'setup' || use.stage === 'build');
    found.push(finding(model, {
      rule: 'PLAN-01', scene: one.due, subject: `${one.level === 'scene' ? 'technique' : `${one.level}.${one.of}`}.${one.technique}`, outcome: one.state === 'done' ? 'pass' : one.state === 'waiting' ? 'unknown' : 'fail', severity: severityIn(one.due),
      message: one.state === 'done' ? `${one.name} was planned ${where}, and lands.` : one.state === 'waiting' ? `${one.name} was planned ${where}. A passage is put forward for it, and no reviewer has accepted that it does.` : `${one.name} was planned ${where}${one.note ? ` (${one.note})` : ''}, and ${partly.length ? 'it is only prepared: no passage lands it' : 'no passage is connected that does it'}. ${one.asked ? `Dropping it was asked for ("${one.asked}"), and counts once somebody else has agreed with second_look.` : 'Write it, connect it, or have a planner drop it with a reason (dropped on the technique), which somebody else then has to agree to.'}`,
      expected: one.technique, observed: one.state, evidence: one.uses.map((use) => evidenceOf(use.link)), records: one.uses.map((use) => use.link.target),
    }));
  }
  for (const scene of model.scenes()) {
    if (!model.published(scene.id)) continue;
    for (const id of asBeats(scene.data.beats)) {
      const mine = sceneLinks(model, scene.id).links.filter((link) => link.validity === 'current' && link.review !== 'rejected' && link.relation === 'lands_beat' && link.detail.beat === id);
      const done = mine.some((link) => link.qualifies);
      found.push(finding(model, { rule: 'PLAN-01', scene: scene.id, subject: `beat.${id}`, outcome: done ? 'pass' : mine.length ? 'unknown' : 'fail', severity: severityIn(scene.id), message: done ? `The beat ${id.replace(/_/g, ' ')} was given to this scene, and lands.` : `The beat ${id.replace(/_/g, ' ')} was given to this scene, and no ${mine.length ? 'reviewer has accepted the passage put forward' : 'passage is connected that lands it'}.`, expected: id, observed: done ? 'done' : mine.length ? 'waiting' : 'missing', evidence: mine.map(evidenceOf) }));
    }
  }
  return found;
}
const asBeats = (value: unknown): string[] => (Array.isArray(value) ? value.map(String) : []);

/** The beats of a path the author wants followed, and what readers of the genre come for. */
function shapeOf(model: Model): Finding[] {
  const scoring = scoringOf(model);
  if (!scoring.on) return [];
  const found: Finding[] = [];
  const cited = (links: Array<{ link: LinkView }>) => ({ evidence: links.map((one) => evidenceOf(one.link)), records: links.map((one) => one.link.target) });
  if (scoring.path === 'follow') {
    let before: ReturnType<typeof beatsOf>[number] | null = null;
    for (const beat of beatsOf(model)) {
      if (before && before.book !== beat.book) before = null;
      const first = beat.landings.find((one) => one.accepted);
      if (beat.scene && beat.state !== 'ahead' && !(beat.optional && !first)) {
        found.push(finding(model, {
          rule: 'SHAPE-01', scene: first?.scene ?? beat.scene, subject: `beat.${beat.id}`, outcome: beat.state === 'landed' ? 'pass' : beat.state === 'waiting' ? 'unknown' : 'fail', severity: scoring.severity,
          message: beat.state === 'landed' ? `"${beat.name}" lands here.` : beat.state === 'waiting' ? `A passage said to land "${beat.name}" waits for a reviewer.` : `"${beat.name}" (${beat.about}) belongs ${beat.planned ? 'in this scene' : `at about ${Math.round(beat.at * 100)}% of the story, which is here`}, and no passage of the book lands it.`,
          expected: beat.id, observed: beat.state, ...cited(beat.landings),
        }));
      }
      if (!first) continue;
      const earlier = before?.landings.find((one) => one.accepted);
      if (before && earlier && (first.reading < earlier.reading || (first.reading === earlier.reading && first.block < earlier.block))) {
        found.push(finding(model, { rule: 'SHAPE-01', scene: first.scene, subject: `order.${beat.id}`, outcome: 'fail', severity: scoring.severity, message: `"${beat.name}" lands here, before "${before.name}" in ${earlier.scene}. On the path it comes after.`, expected: `${before.id} first`, observed: `${beat.id} first`, ...cited([first, earlier]) }));
      }
      before = beat;
    }
  }
  for (const one of expectationsOf(model, storyPoints(model))) {
    if (one.subverted || !one.due || one.met || !one.scene) continue;
    found.push(finding(model, {
      rule: 'SHAPE-01', scene: one.scene, subject: `genre.${one.key}`, outcome: one.waiting ? 'unknown' : 'fail', severity: scoring.path === 'follow' ? scoring.severity : 'info',
      message: one.waiting ? `"${one.name}", which readers of ${one.genre.replace(/_/g, ' ')} expect, waits for a reviewer.` : `Readers of ${one.genre.replace(/_/g, ' ')} expect "${one.name}" by about here, and no reviewed passage brings it: one of ${one.any.map((id) => id.replace(/_/g, ' ')).join(', ')}. If the story breaks it on purpose, the author can say so.`, expected: one.any, observed: one.waiting ? 'not reviewed' : 'none',
    }));
  }
  return found;
}

/** The author's word on what this story never does and has to do. It holds whether or not points are asked for. */
function vision(model: Model): Finding[] {
  const { avoid, must } = visionOf(model);
  if (!avoid.length && !must.length) return [];
  const found: Finding[] = [];
  const all = storyPoints(model);
  const name = (id: string) => scoringOf(model).techniques.get(id)?.name ?? id.replace(/_/g, ' ');
  const scenes = model.scenes();
  for (const scene of scenes) {
    if (!model.published(scene.id)) continue;
    for (const id of avoid) {
      const uses = all.get(scene.id)!.uses.filter((use) => use.link && use.technique === id);
      if (uses.length) found.push(finding(model, { rule: 'VISION-01', scene: scene.id, subject: `avoid.${id}`, outcome: uses.some((use) => use.review === 'accepted') ? 'fail' : 'unknown', severity: 'block', message: `This scene uses ${name(id)}, and the author wants none of it in this story.`, expected: 'none', observed: uses.length, evidence: uses.map((use) => evidenceOf(use.link!)), records: uses.map((use) => use.link!.target) }));
    }
  }
  // What has to be there can still come as long as a scene is unwritten.
  const last = scenes[scenes.length - 1];
  if (last && scenes.every((scene) => model.published(scene.id))) {
    for (const id of must) {
      const uses = scenes.flatMap((scene) => all.get(scene.id)!.uses.filter((use) => use.link && use.technique === id));
      if (!uses.some((use) => use.review === 'accepted')) found.push(finding(model, { rule: 'VISION-01', scene: last.id, subject: `must.${id}`, outcome: uses.length ? 'unknown' : 'fail', severity: 'warning', message: uses.length ? `${name(id)}, which the author wants in this story, waits for a reviewer.` : `The author wants ${name(id)} somewhere in this story. Every scene is written, and no reviewed passage does it.`, expected: 'at least once', observed: uses.length, evidence: uses.map((use) => evidenceOf(use.link!)), records: uses.map((use) => use.link!.target) }));
    }
  }
  return found;
}

/** Names from the banned list. An ordinary word with a capital may be innocent, so it is only pointed out. */
function bannedNames(model: Model): Finding[] {
  const found: Finding[] = [];
  for (const object of model.all('object')) {
    const names = unaskedFor(model, object.data);
    if (names.length) found.push(finding(model, { rule: 'NAME-01', target: object.id, outcome: 'fail', severity: 'block', message: `${object.data.name} has a name that AI models fall back on: ${namesWords(names)}. Rename it, or the author asks for the name in the vision. ${HOW_TO_NAME}`, expected: 'another name', observed: names.map((one) => one.name), evidence: [{ record: object.id }] }));
  }
  for (const scene of model.scenes()) {
    const revision = model.published(scene.id);
    if (!revision) continue;
    for (const { banned, hits } of unaskedIn(model, revision)) {
      found.push(finding(model, {
        rule: 'NAME-01', scene: scene.id, subject: `name.${banned.words.join('_')}`, outcome: banned.ordinary ? 'unknown' : 'fail', severity: banned.ordinary ? 'warning' : 'block',
        message: banned.ordinary ? `"${banned.name}" is on the list of names that AI models fall back on, and is also an ordinary word or something real. If it is a name here, choose another.` : `"${banned.name}" is a name that AI models fall back on, and the author did not ask for it. ${HOW_TO_NAME}`,
        expected: 'another name', observed: hits.length, evidence: hits.slice(0, 20).map((hit) => ({ scene: scene.id, block: hit.block, quote: hit.text })), searched: 'the prose of the scene',
      }));
    }
  }
  return found;
}

/**
 * Phrases from the ban list, in the narration and in what people say. Like a
 * banned name it blocks, and it gives way only to a person: one who asked for
 * the phrase in the vision, or allowed it in one passage with an exception of
 * kind "phrase" (a character who talks in clichés on purpose).
 */
function bannedPhrases(model: Model): Finding[] {
  const found: Finding[] = [];
  // What a person wrote into the prose themselves they asked for. Mending a comma in an agent's draft does not ask for the phrases in it.
  const asked = [...askedByPeople(model, 'phrases'), ...model.memo('phrases.written', () => model.all('revision').filter((one) => one.madeBy.kind === 'human').flatMap((one) => {
    const parent = model.revision(one.data.parent);
    const there = new Set(parent ? phrasesIn(parent.blocks).map((hit) => hit.text.toLowerCase()) : []);
    return phrasesIn((one.data as { blocks: Array<{ id: string; text: string }> }).blocks).map((hit) => hit.text.toLowerCase()).filter((text) => !there.has(text));
  }))];
  const allowed = model.all('exception').filter((one) => one.data.kind === 'phrase' && one.data.withdrawn !== true && one.madeBy.kind === 'human');
  for (const scene of model.scenes()) {
    const revision = model.published(scene.id);
    if (!revision) continue;
    const hits = phrasesIn(revision.blocks).filter((hit) => !phraseAsked(asked, hit) && !allowed.some((one) => one.data.scene === scene.id && (!one.data.block || one.data.block === hit.block) && (!one.data.text || hit.text.toLowerCase().includes(String(one.data.text).toLowerCase()) || String(one.data.text).toLowerCase().includes(hit.text.toLowerCase()))));
    for (const [id, mine] of groupBy(hits, (hit) => hit.phrase.id)) {
      found.push(finding(model, {
        rule: 'BAN-01', scene: scene.id, subject: `phrase.${id}`, outcome: 'fail', severity: 'block',
        message: `"${mine[0]!.text}" is a phrase that AI models fall back on (like "${mine[0]!.phrase.example}"). Say what happens here, in this story's words. Only a person can allow it: in the vision (phrases), or for one passage with an exception of kind "phrase".`,
        expected: 'words of this story', observed: mine.length, evidence: mine.slice(0, 20).map((hit) => ({ scene: scene.id, block: hit.block, quote: hit.text })), searched: 'the prose of the scene, narration and speech',
      }));
    }
  }
  return found;
}

/** The ban list gives way only to a person. */
const BAN_RULES = new Set(['NAME-01', 'BAN-01']);

/** What a script program, or an actor looking for their lines, would trip over. For information only. */
function scriptForm(model: Model): Finding[] {
  const found: Finding[] = [];
  for (const scene of model.scenes()) {
    const revision = model.published(scene.id);
    if (!revision || formatOf(model, scene.id) !== 'script') continue;
    if (firstHeading(revision.blocks) === null) found.push(finding(model, { rule: 'SCRIPT-01', scene: scene.id, subject: 'heading', outcome: 'fail', severity: 'info', message: `${label(scene)} is a script and has no scene heading, such as INT. KITCHEN - NIGHT.`, expected: 'a scene heading', observed: 'none' }));
    const unknown = new Map<string, Evidence>();
    for (const one of speeches(model, scene.id)) if (!one.speaker && one.cue && !unknown.has(one.cue)) unknown.set(one.cue, { scene: scene.id, block: one.block, quote: one.text.slice(0, 80) });
    for (const [cue, evidence] of unknown) found.push(finding(model, { rule: 'SCRIPT-01', scene: scene.id, subject: `cue.${cue}`, outcome: 'unknown', severity: 'info', message: `${cue} speaks, and that is not the name of exactly one person in the plan. Correct the cue, or add the person or an alias.`, expected: 'a name from the plan', observed: cue, evidence: [evidence] }));
  }
  return found;
}

// ---- quality: notes, readers, tropes, the voice, and done ----

const GRADE_WORD: Record<string, string> = { must: 'must be dealt with before the scene is published', should: 'must be dealt with before the chapter is done', author: 'is for the author to decide' };

/** Notes a reviewer filed, open until their words are gone and somebody else agrees, or somebody else agrees to decline them. */
function editorialNotes(model: Model): Finding[] {
  const found: Finding[] = notesOf(model).map((note) => {
    const open = note.state === 'open' || note.state === 'asked';
    return finding(model, {
      rule: 'NOTE-01', scene: note.scene, subject: note.id, outcome: !open ? 'pass' : note.grade === 'author' ? 'unknown' : 'fail', severity: note.grade === 'must' ? 'block' : 'info', records: [note.id],
      message: !open ? `${note.by.name}'s note (${note.grade}) is settled. ${note.how ?? ''}`.trim() : `${note.by.name}'s note (${note.grade}) ${GRADE_WORD[note.grade]}: "${note.quote.slice(0, 160)}" ${note.effect ? `${note.effect.slice(0, 400)} ` : ''}${note.how ?? ''} Mend the prose, then somebody who did not write the new text agrees with file_report kind verdict, verdict fixed; or decline it with a reason (verdict decline), which somebody else agrees to.`,
      expected: 'dealt with', observed: note.state, evidence: [{ scene: note.scene, ...(note.block ? { block: note.block } : {}), quote: note.quote, record: note.id }],
    });
  });
  // Where most of the panel stopped caring, there is a note whether or not anybody filed one.
  for (const one of lostStretches(model)) found.push(finding(model, {
    rule: 'NOTE-01', scene: one.scene, subject: 'lost', outcome: one.stands ? 'fail' : 'pass', severity: 'info',
    message: one.stands ? `${one.lost.length} of ${one.of} readers lost interest in this scene (should): ${one.quotes.slice(0, 3).map((quote) => `"${quote.slice(0, 100)}"`).join('; ')}. Rework the stretch, or decide that it stays with resolve_finding and a reason.` : `Readers lost interest here, and the words they quoted are gone.`,
    expected: 'readers who keep reading', observed: `${one.lost.length} of ${one.of}`, evidence: one.quotes.map((quote) => ({ scene: one.scene, quote })),
  }));
  return found;
}

/** A blind panel: how many have read each chapter, which revelations they were sure of too soon, and which nobody saw coming at all. */
function readerPanel(model: Model): Finding[] {
  const quality = qualityOf(model);
  const found: Finding[] = [];
  for (const one of guesses(model)) {
    const { question, early } = one;
    const scene = question.reveal.id;
    if (early.of && early.sure.length && early.sure.length / early.of >= quality.readers.sure) found.push(finding(model, {
      rule: 'READ-02', scene, target: question.record, subject: `early.${question.record}`, outcome: 'fail', severity: 'warning', records: [question.record],
      message: `${early.sure.length} of ${early.of} readers were sure, and right, about "${question.ask}" ${quality.readers.early} or more scenes before it is revealed in ${scene}. A hunch that early is fair play; certainty is a mystery solved before it is told. Hide the clue better, give a fair red herring, or bring the reveal forward.`,
      expected: `fewer than ${Math.round(quality.readers.sure * 100)}% sure`, observed: `${early.sure.length} of ${early.of}`,
    }));
    if (one.reached && !one.suspected) found.push(finding(model, {
      rule: 'READ-02', scene, target: question.record, subject: `unseen.${question.record}`, outcome: 'unknown', severity: 'warning', records: [question.record],
      message: `No reader suspected the answer to "${question.ask}" before it is revealed in ${scene}, not even as a hunch. Check that its clues are on the page and fair: a sharp reader should be able to guess.`,
      expected: 'a reader who guessed', observed: 'none',
    }));
  }
  if (quality.readers.min > 0) {
    for (const chapter of model.all('chapter')) {
      const scenes = model.scenes().filter((scene) => scene.chapter === chapter.id);
      const last = scenes[scenes.length - 1];
      if (!last || !scenes.every((scene) => model.published(scene.id)) || !heldTo(model, scenes)) continue;
      const panel = new Set(panelOf(model, chapter.id));
      const rewritten = [...new Set(readerReports(model).filter((report) => report.through >= last.index).flatMap((report) => rewrittenSince(model, report, scenes)))];
      found.push(finding(model, {
        rule: 'READ-02', scene: last.id, target: chapter.id, subject: `panel.${chapter.id}`, outcome: panel.size >= quality.readers.min ? 'pass' : 'unknown', severity: 'info',
        message: panel.size >= quality.readers.min ? `${panel.size} readers have read ${model.name(chapter.id) || chapter.id} through and reported.` : `${panel.size} of ${quality.readers.min} readers have read ${model.name(chapter.id) || chapter.id} through and reported${rewritten.length ? ` (${rewritten.join(', ')} changed by more than a fifth of its words since earlier readers read it, so their reading of this chapter no longer counts)` : ''}. A reader (role reader, through ${last.id}) files file_report kind reader with read and suspicions. Until then the chapter is not done.`,
        expected: quality.readers.min, observed: panel.size,
      }));
    }
    if (readerReports(model).length) for (const record of unasked(model)) found.push(finding(model, { rule: 'READ-02', target: record.id, subject: `question.${record.id}`, outcome: 'unknown', severity: 'info', message: `${model.name(record.id)} is kept from the reader until a scene, and readers are given no question to guess at. Give it a question (plot.question on an object, question on an event) and answer, so the panel can say whether it is guessed too soon or not at all.`, expected: 'a question', observed: 'none' }));
  }
  return found;
}

/** A blind panel at each checkpoint (the end of an act, or of a third of the planned book) before anything past it is published. */
function checkpoints(model: Model): Finding[] {
  const quality = qualityOf(model);
  const found: Finding[] = [];
  for (const point of checkpointsOf(model)) {
    const after = model.scenes().filter((scene) => (scene.book ?? null) === point.book && scene.index > point.scene.index && model.published(scene.id));
    const reached = model.published(point.scene.id) !== undefined;
    if (!point.due) { if (reached) found.push(finding(model, { rule: 'READ-03', scene: point.scene.id, subject: `checkpoint.${point.scene.id}`, outcome: 'pass', severity: 'info', message: `${point.panel.length} readers have read through ${point.label} (${point.scene.id}).`, expected: quality.readers.min, observed: point.panel.length })); continue; }
    const how = `${point.panel.length} of ${quality.readers.min} blind readers have read through ${point.label}, which ends with ${point.scene.id}. A panel read only at the end finds the dull stretch, the solved mystery and the missing clue when they are hardest to mend. Readers (role reader, who wrote none of it, through ${point.scene.id}) file file_report kind reader with read and suspicions; then the book goes on.`;
    if (reached && !after.length) found.push(finding(model, { rule: 'READ-03', scene: point.scene.id, subject: `checkpoint.${point.scene.id}`, outcome: 'unknown', severity: 'info', message: `${how} Nothing past it is published until then.`, expected: quality.readers.min, observed: point.panel.length }));
    for (const scene of after) found.push(finding(model, { rule: 'READ-03', scene: scene.id, subject: `checkpoint.${point.scene.id}`, outcome: 'fail', severity: heldTo(model, [scene]) ? 'block' : 'warning', message: `${scene.id} is past ${point.label}, and the panel has not read that far: ${how}`, expected: quality.readers.min, observed: point.panel.length }));
  }
  return found;
}

/** Every planned trope says what is done with it, before the scene it stands over is published. */
function stances(model: Model): Finding[] {
  const { tropes } = qualityOf(model);
  if (tropes === 'off') return [];
  const found: Finding[] = [];
  for (const one of unstanced(model)) for (const scene of one.scenes) {
    const text = model.published(scene) ?? model.all('revision').filter((revision) => revision.data.scene === scene).sort((a, b) => compare(a.ts, b.ts)).map((revision) => model.revision(revision.id)!).pop();
    const agent = text?.version.madeBy.kind === 'agent';
    const what = one.missing === 'stance' ? 'has no stance' : one.missing === 'how' ? 'is to be turned over, and does not say how' : 'is to be left out, and does not say why';
    found.push(finding(model, {
      rule: 'TROPE-01', scene, target: one.of, subject: `${one.level}.${one.of}.${one.technique}`, outcome: 'fail', severity: agent ? (tropes === 'block' ? 'block' : 'warning') : 'info',
      message: `${one.technique.replace(/_/g, ' ')}, planned for ${one.level === 'scene' ? 'this scene' : `the ${one.level} ${model.name(one.of) || one.of}`}, ${what}. Give it stance: lean (play it straight, it serves), subvert with how, or ignore with why, on the technique in put_records.`,
      expected: 'a stance', observed: one.missing,
    }));
  }
  return found;
}

/** No scene goes out before the book has a voice that somebody chose. */
function audition(model: Model): Finding[] {
  if (baselineOf(model)) return [];
  const { voice } = qualityOf(model);
  const enforced = enforcedFor(model);
  return model.scenes().flatMap((scene) => {
    const text = model.published(scene.id);
    if (!text || formatOf(model, scene.id) === 'script' || (enforced !== 'everyone' && text.version.madeBy.kind !== 'agent')) return [];
    return [finding(model, {
      rule: 'VOICE-04', scene: scene.id, subject: 'baseline', outcome: 'unknown', severity: voice,
      message: 'The book has no chosen voice, so nothing is published yet. Audition it: two or more writers draft the same passage (submit_draft on one scene), each enters a draft with file_report kind audition, and the author chooses one with put_records on the project, voice {chosen: the revision, why}. Or the author names scenes that have it right, voice {sample}. VOICE-02 then holds every scene to it.',
      expected: 'a chosen voice', observed: 'none',
    })];
  });
}

/** A chapter is done when it is out, its notes are dealt with, the panel has read it, and the book's reading is not overdue. None of this stops a scene from being published. */
function done(model: Model): Finding[] {
  return doneOf(model).flatMap((one) => {
    const scenes = model.scenes().filter((scene) => scene.chapter === one.chapter);
    if (!scenes.some((scene) => model.published(scene.id))) return [];
    return [finding(model, { rule: 'DONE-01', scene: scenes[scenes.length - 1]!.id, target: one.chapter, subject: `chapter.${one.chapter}`, outcome: one.done ? 'pass' : 'unknown', severity: 'info', message: one.done ? `${one.title ?? one.chapter} is done.` : `${one.title ?? one.chapter} is not done: ${one.missing.join('; ')}.`, expected: 'done', observed: one.missing })];
  });
}

function globalFindings(model: Model): Finding[] {
  return model.memo('findings.global', () => [...editorialNotes(model), ...readerPanel(model), ...checkpoints(model), ...stances(model), ...audition(model), ...done(model), ...repetition(model), ...twoPlaces(model), ...possession(model), ...knowledgeUse(model), ...readerOrder(model), ...agrees(model), ...unlogged(model), ...craft(model), ...seen(model), ...flagged(model), ...voices(model), ...telling(model), ...plot(model), ...unseen(model), ...worldBuilt(model), ...rhythm(model), ...pace(model), ...shapeOf(model), ...asPlanned(model), ...vision(model), ...bannedNames(model), ...bannedPhrases(model), ...scriptForm(model), ...hygiene(model)]);
}

export interface ValidateOptions { scenes?: string[]; rules?: string[]; includePassing?: boolean }

/** Every finding for the scope, in a fixed order, with waivers that still apply noted on them. */
export function validate(model: Model, options: ValidateOptions = {}): Finding[] {
  const scope = options.scenes ? new Set(options.scenes) : null;
  const scenes = model.scenes().filter((scene) => !scope || scope.has(scene.id));
  const policy = policyOf(model.project());
  const waivers = model.all('waiver').filter((waiver) => waiver.data.withdrawn !== true && waiverStands(model, waiver));
  const found = [...scenes.flatMap((scene) => sceneFindings(model, scene.id)), ...globalFindings(model).filter((one) => !scope || (one.scene !== undefined && scope.has(one.scene)))]
    .filter((one) => !options.rules?.length || options.rules.includes(one.rule))
    .map((one): Finding => {
      const decisions = waivers.filter((record) => record.data.finding === one.key && record.data.deps === one.deps).sort((a, b) => compare(a.ts, b.ts));
      const open = one.outcome === 'fail' || one.outcome === 'unknown';
      if (!decisions.length) return { ...one, blocks: open && one.severity === 'block' };
      // A waiver lets the work go on. It does not make the check pass. A note is only a note, whoever wrote it and whenever.
      const lifts = decisions.filter((record) => (record.data.disposition ?? 'waive') === 'waive' && record.actor.roles.some((role) => policy.waiveBlocking.includes(role)) && (!BAN_RULES.has(one.rule) || one.severity !== 'block' || record.actor.kind === 'human')).pop();
      const waiver = lifts ?? decisions[decisions.length - 1]!;
      return { ...one, waiver: { id: waiver.id, by: waiver.actor.name, reason: String(waiver.data.reason ?? ''), disposition: String(waiver.data.disposition ?? 'waive'), blocking: Boolean(lifts) }, blocks: open && one.severity === 'block' && !lifts };
    });
  const index = (one: Finding) => (one.scene ? model.scene(one.scene)?.index ?? 1e9 : 1e9);
  found.sort((a, b) => compare(index(a), index(b)) || compare(a.rule, b.rule) || compare(a.key, b.key));
  return options.includePassing === false ? found.filter((one) => one.outcome !== 'pass' && one.outcome !== 'not_applicable') : found;
}

/** What stands between a scene and approval: blocking findings, and warnings nobody has dealt with. */
export function gate(findings: Finding[]): { blocking: Finding[]; undisposed: Finding[] } {
  const open = findings.filter((one) => one.outcome === 'fail' || one.outcome === 'unknown');
  return { blocking: open.filter((one) => one.blocks), undisposed: open.filter((one) => one.severity === 'warning' && !one.waiver) };
}

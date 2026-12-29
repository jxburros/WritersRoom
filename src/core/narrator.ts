import { aliasTable, linksByTarget, scanText } from './links.js';
import { continuity } from './continuity.js';
import { wordsIn } from './length.js';
import type { Model, SceneInfo } from './model.js';
import { formatOf } from './script.js';
import { spoken, wordCount, wordsOf } from './text.js';
import { asArray, compare } from './util.js';

/**
 * Who tells the story, from where, and how much they can know. A book may
 * change its teller or whose shoulder it looks over from scene to scene, but
 * within a scene it looks over one, and a teller's limits are the same
 * wherever they tell. If they are not to be trusted, what they say is kept
 * beside what happened, so that the lie is as consistent as the truth.
 */

export const MODES = ['first', 'second', 'limited', 'omniscient', 'objective', 'document'] as const;
export type Mode = typeof MODES[number];
export const MODE_SAYS: Record<Mode, string> = {
  first: 'somebody in the story tells it as "I", and knows what they know', second: 'told as "you"', limited: 'third person, over one character\'s shoulder: what they see, know and feel, and nobody else\'s thoughts',
  omniscient: 'third person, and may enter anybody; within limits that never change', objective: 'third person, from outside: what can be seen and heard, and no thoughts at all', document: 'a letter, minutes, a report: whoever wrote it is the teller',
};
export const UNRELIABLE = ['mistaken', 'lies', 'withholds', 'deluded', 'too_young', 'cannot_know'] as const;

export interface Teller { id: string; name: string; mode: Mode; /** The character who tells it. */ who: string | null; unreliable: string | null; /** Records this teller never knows of, in any scene. */ never: string[]; knows: string | null; how: string | null; tense: string | null }
export interface View { scene: string; teller: Teller | null; /** Whose shoulder it is. */ focus: string | null }

const tellerOf = (model: Model, id: string | undefined | null): Teller | null => {
  const record = model.get(id);
  if (record?.data.kind !== 'narrator') return null;
  const data = record.data.narrator ?? {};
  return { id: record.id, name: record.data.name, mode: data.mode ?? 'limited', who: data.who ?? null, unreliable: data.unreliable ?? null, never: asArray(data.never as string[]), knows: data.knows ?? null, how: data.how ?? null, tense: data.tense ?? null };
};

/** The teller and the focus of a scene: its own, else the book's, else the project's. */
export function viewOf(model: Model, scene: SceneInfo): View {
  const teller = tellerOf(model, scene.data.narrator) ?? tellerOf(model, model.get(scene.book)?.data.narrator) ?? tellerOf(model, model.project().narrator);
  const focus = scene.data.focus ?? (teller && ['first', 'document'].includes(teller.mode) ? teller.who : null) ?? scene.data.pov ?? null;
  return { scene: scene.id, teller, focus };
}
const oneHead = (teller: Teller | null): boolean => teller !== null && ['first', 'second', 'limited', 'document'].includes(teller.mode);

export interface Slipped { scene: string; block: string; quote: string; kind: 'person' | 'head' | 'inside' | 'cannot_know' | 'never' | 'tense' | 'nobody'; whom?: string; record?: string }

const INNER = 'knew|felt|wondered|hoped|feared|remembered|realised|realized|wished|believed|regretted|longed|dreaded|understood|resented|imagined';
const INSIDE = new RegExp(`^\\s+(?:\\p{L}+ly\\s+|had\\s+|still\\s+|suddenly\\s+|never\\s+|always\\s+)?(?:${INNER})(?![\\p{L}])`, 'iu');
/** What an onlooker may guess, and a narrator over one shoulder may not say of another. */
const SOFT = 'thought|wanted|decided|guessed|suspected|knew|worried|doubted|considered|(?:could|did not|didn\'t|didn\u2019t) (?:feel|know|want|understand|believe)|was (?:afraid|ashamed|sure|certain|glad|jealous|surprised|relieved|worried|tempted)|felt';
const SOFTLY = new RegExp(`^\\s+(?:\\p{L}+ly\\s+|had\\s+|still\\s+|suddenly\\s+|never\\s+|always\\s+)?(?:${SOFT})(?![\\p{L}])`, 'iu');
const THEY_INSIDE = new RegExp(`(?:^|[.!?]\\s+)(?:He|She|They)\\s+(?:\\p{L}+ly\\s+|had\\s+|still\\s+|never\\s+|always\\s+)?(?:${SOFT}|${INNER})(?![\\p{L}])`, 'u');
const PAST = /\b(?:was|were|had|said|came|went|took|looked|did|could|would|stood|sat|got|made|put|saw|knew)\b/giu;
const PRESENT = /\b(?:(?:he|she|it|they|I|we|there)\s+(?:is|are|am|has|have|does|do|says|say|walks?|looks?|takes?|goes|go|comes?|stands?|sits?|gets?|makes?|puts?|sees?|knows?|picks?|turns?|opens?|runs?|holds?|gives?|feels?|thinks?|wants?))\b/giu;

/** Somebody doing things, one after the other, in the present. */
const DOING = /\b(?:(?:he|she|I|they|\p{Lu}\p{Ll}+) |and |then )(?:walks?|looks?|takes?|goes|go|comes?|stands?|sits?|puts?|picks?|turns?|opens?|runs?|holds?|gives?|says?|smiles?|nods?|leans?|pulls?|pushes|reaches|steps?|stops?)\b/gu;

const ANYBODY = new RegExp(`\\b(?:he|she|they)\\s+(?:\\p{L}+ly\\s+|had\\s+|still\\s+|never\\s+|always\\s+)?(?:${INNER})\\b`, 'iu');
const FIRST = /(?<![\p{L}'\u2019])(?:I|I'm|I'd|I've|I'll|my|me|mine|myself)(?![\p{L}])/u;

/** The narration of a paragraph: what is spoken is blanked, so that places in it stay the same. */
function narrated(text: string): string {
  const chars = Array.from(text);
  for (const span of spoken(text)) chars.fill('\u0001', span.start, span.end);
  return chars.join('');
}
const around = (text: string, at: number): string => { const from = Math.max(0, text.lastIndexOf('.', at - 1) + 1); const to = text.slice(at).search(/[.!?]/); return text.slice(from, to < 0 ? undefined : at + to + 1).replace(/\u0001+/g, '…').trim().slice(0, 160); };

/** Where the telling leaves its place: another person, another head, or more than its teller can know. */
export function slipsOfView(model: Model): Slipped[] {
  return model.memo('narrator.slips', () => {
    const out: Slipped[] = [];
    const table = aliasTable(model);
    const byTarget = linksByTarget(model);
    const views = new Map(model.scenes().map((scene) => [scene.id, viewOf(model, scene)]));
    for (const scene of model.scenes()) {
      const { teller, focus } = views.get(scene.id)!;
      if (!teller || !model.published(scene.id) || formatOf(model, scene.id) === 'script') continue;
      const present = model.blocks(scene.id).filter((block) => model.frame(scene.id, block.frame).mode === 'present').map((block) => ({ block, text: narrated(block.text) }));
      const whole = present.map((one) => one.text).join('\n');
      // Told by an "I" who never says so.
      if (teller.mode === 'first' && wordCount(whole.replace(/\u0001/g, ' ')) >= 150 && !FIRST.test(whole)) out.push({ scene: scene.id, block: present[0]!.block.id, quote: around(present[0]!.text, 0), kind: 'nobody' });
      const tense = /past/i.test(teller.tense ?? '') ? 'past' : /present/i.test(teller.tense ?? '') ? 'present' : null;
      if (tense) for (const { block, text } of present) {
        const [past, now] = [text.match(PAST)?.length ?? 0, text.match(PRESENT)?.length ?? 0];
        // A narrator says what is always so in the present. A paragraph that has nothing else, and more than one of it, has slipped.
        const lone = tense === 'past' ? text.split(/(?<=[.!?])\s+/).find((one) => (one.match(DOING)?.length ?? 0) >= 3 && !new RegExp(PAST.source, 'iu').test(one)) : undefined;
        if (lone) out.push({ scene: scene.id, block: block.id, quote: lone.replace(/\u0001+/g, '…').trim().slice(0, 160), kind: 'tense' });
        else if (tense === 'past' ? now >= 4 && past === 0 && (text.match(DOING)?.length ?? 0) >= 2 : past >= 3 && now === 0) out.push({ scene: scene.id, block: block.id, quote: around(text, (tense === 'past' ? new RegExp(PRESENT.source, 'iu') : new RegExp(PAST.source, 'iu')).exec(text)?.index ?? 0), kind: 'tense' });
      }
      for (const { block, text } of present) {
        if (['limited', 'omniscient', 'objective'].includes(teller.mode)) { const found = FIRST.exec(text); if (found) out.push({ scene: scene.id, block: block.id, quote: around(text, found.index), kind: 'person' }); }
        if (teller.mode === 'objective') { const found = ANYBODY.exec(text); if (found) out.push({ scene: scene.id, block: block.id, quote: around(text, found.index), kind: 'inside' }); }
        if (!oneHead(teller) && teller.mode !== 'objective') continue;
        const chars = Array.from(text);
        // One other person is named, and then "she knew": it is that one's head, unless the reader is to take it otherwise.
        if (teller.mode === 'limited') { const people = [...new Set(scanText(text, table).filter((hit) => hit.candidates.length === 1 && model.get(hit.candidates[0])?.data.kind === 'person').map((hit) => hit.candidates[0]!))]; const slip = THEY_INSIDE.exec(text); if (slip && people.length === 1 && people[0] !== focus) out.push({ scene: scene.id, block: block.id, quote: around(text, slip.index + 2), kind: 'head', whom: people[0]! }); }
        for (const hit of scanText(text, table)) {
          const who = hit.candidates[0];
          if (hit.candidates.length !== 1 || !who || who === focus || model.get(who)?.data.kind !== 'person') continue;
          if (INSIDE.test(chars.slice(hit.end).join('')) || (teller.mode !== 'first' && SOFTLY.test(chars.slice(hit.end).join('')))) out.push({ scene: scene.id, block: block.id, quote: around(text, chars.slice(0, hit.start).join('').length), kind: teller.mode === 'objective' ? 'inside' : 'head', whom: who });
        }
      }
    }
    // What is told by the narration itself, and not by somebody who speaks: a "said Mira" beside the words does not make it the narrator's.
    const aloud = (scene: string, block: string | undefined, start: number, end: number): boolean => {
      const text = model.blocks(scene).find((one) => one.id === block)?.text ?? '';
      const cut = (part: string): number => wordCount(Array.from(part).slice(start, end).join('').replace(/\u0001/g, ' '));
      return cut(narrated(text)) * 2 < cut(text);
    };
    for (const record of [...model.all('event'), ...model.all('object'), ...model.all('fact')]) {
      const known = record.type === 'event' && Array.isArray(record.data.knownBy) ? new Set<string>([...record.data.knownBy, ...asArray(record.data.participants as any[]).map((one) => one.id)]) : null;
      const barred = [...views.values()].some((view) => view.teller?.never.includes(record.id));
      if (!known && !barred) continue;
      for (const link of byTarget.get(record.id) ?? []) {
        if (!link.qualifies || !['reports', 'reveals_to_reader', 'depicts'].includes(link.relation)) continue;
        const { teller, focus } = views.get(link.scene) ?? { teller: null, focus: null };
        const range = link.ranges[0];
        if (!teller || !range) continue;
        const base = { scene: link.scene, block: range.block, quote: range.quote.slice(0, 160), record: record.id };
        if (teller.never.includes(record.id)) out.push({ ...base, kind: 'never' });
        else if (known && oneHead(teller) && focus && !known.has(focus) && record.data.scene !== link.scene && !aloud(link.scene, range.block, range.start, range.end)) out.push({ ...base, kind: 'cannot_know', whom: focus });
      }
    }
    return out;
  });
}

// ---- how much of the book is whose ----

export interface Share { who: string; scenes: number; words: number; share: number; /** Written scenes since theirs. */ away: number; want: { min?: number; max?: number; every?: number } | null; off: Array<'little' | 'much' | 'away'> }

/** The time each character's view has had, against what is planned for them (perspectives on the project or the book: who, min and max as a share from 0 to 1, every: scenes they may be away). */
export function shares(model: Model, book?: string | null): Share[] {
  const scenes = model.scenes().filter((scene) => (book === undefined || scene.book === book) && model.published(scene.id));
  const plan = asArray((model.get(book ?? undefined)?.data.perspectives ?? model.project().perspectives) as Array<{ who: string; min?: number; max?: number; every?: number }>);
  const views = scenes.map((scene) => ({ scene, focus: viewOf(model, scene).focus, words: wordsIn(model, scene.id) }));
  const total = views.reduce((sum, one) => sum + one.words, 0);
  const all = [...new Set([...views.map((one) => one.focus).filter((one): one is string => Boolean(one)), ...plan.map((one) => one.who)])];
  // A share says something once there is a book to have a share of.
  const enough = scenes.length >= 5;
  return all.map((who): Share => {
    const mine = views.filter((one) => one.focus === who);
    const words = mine.reduce((sum, one) => sum + one.words, 0);
    const share = total ? words / total : 0;
    const want = plan.find((one) => one.who === who) ?? null;
    const last = views.map((one) => one.focus).lastIndexOf(who);
    const away = views.length - 1 - last;
    const off: Share['off'] = [];
    if (want && enough && want.min !== undefined && share < want.min) off.push('little');
    if (want && enough && want.max !== undefined && share > want.max) off.push('much');
    if (want?.every !== undefined && away > want.every) off.push('away');
    return { who, scenes: mine.length, words, share: Math.round(share * 1000) / 1000, away, want: want ? { ...(want.min !== undefined ? { min: want.min } : {}), ...(want.max !== undefined ? { max: want.max } : {}), ...(want.every !== undefined ? { every: want.every } : {}) } : null, off };
  }).sort((a, b) => b.words - a.words || compare(a.who, b.who));
}

// ---- what an unreliable teller says, and what happened ----

export interface Claim { id: string; teller: string | null; who: string; scene: string | null; subject: string; about: string; says: string; truth: string; quote: string | null; learned: string | null; wrong: Array<'gone' | 'against_the_record' | 'against_itself' | 'trusted' | 'overdue'>; against?: string }

/** Facts that hold only for whoever tells them (perspective), each with what is so (truth). */
export function claims(model: Model): Claim[] {
  return model.memo('narrator.claims', () => {
    const rows = model.all('fact').filter((fact) => typeof fact.data.truth === 'string' && fact.data.perspective && !['world', 'reader'].includes(fact.data.perspective) && fact.data.status !== 'superseded');
    const { now } = continuity(model);
    const same = (a: string, b: string) => wordsOf(a).join(' ') === wordsOf(b).join(' ');
    const key = (value: unknown) => wordsOf(String(value ?? '').replace(/_/g, ' ')).join('_');
    const told = linksByTarget(model);
    const written = model.scenes().filter((scene) => model.published(scene.id));
    const reached = written[written.length - 1]?.index ?? -1;
    return rows.map((fact): Claim => {
      const scene = model.scene(fact.data.from) ?? null;
      const view = scene ? viewOf(model, scene) : null;
      const wrong: Claim['wrong'] = [];
      let against: string | undefined;
      const text = scene && model.published(scene.id) ? model.blocks(scene.id) : null;
      if (text && fact.data.quote && !text.some((block) => block.text.includes(fact.data.quote))) wrong.push('gone');
      // The truth has to be the truth of the story, and not a third version.
      const stands = now.get(`${fact.data.subject}\n${key(fact.data.predicate)}`)?.value;
      if (stands !== undefined && !same(stands, fact.data.truth)) { wrong.push('against_the_record'); against = stands; }
      // And a liar has to remember what they said.
      const earlier = rows.filter((other) => other.id !== fact.id && other.data.perspective === fact.data.perspective && other.data.subject === fact.data.subject && key(other.data.predicate) === key(fact.data.predicate) && (model.scene(other.data.from)?.index ?? -1) < (scene?.index ?? -1) && (!other.data.until || (model.scene(other.data.until)?.index ?? 1e9) >= (scene?.index ?? -1))).sort((a, b) => compare(model.scene(b.data.from)?.index ?? 0, model.scene(a.data.from)?.index ?? 0))[0];
      if (earlier && !same(String(earlier.data.value), String(fact.data.value))) { wrong.push('against_itself'); against = String(earlier.data.value); }
      if (text && view?.teller && view.focus === fact.data.perspective && !view.teller.unreliable) wrong.push('trusted');
      const due = model.scene(fact.data.learned)?.index;
      if (due !== undefined && due <= reached && model.published(String(fact.data.learned)) && !(told.get(fact.id) ?? []).some((link) => link.qualifies && ['reveals_to_reader', 'reports', 'supports'].includes(link.relation))) wrong.push('overdue');
      return { id: fact.id, teller: view?.teller?.id ?? null, who: fact.data.perspective, scene: scene?.id ?? null, subject: fact.data.subject, about: fact.data.predicate, says: String(fact.data.value ?? ''), truth: fact.data.truth, quote: fact.data.quote ?? null, learned: fact.data.learned ?? null, wrong, ...(against !== undefined ? { against } : {}) };
    }).sort((a, b) => compare(model.scene(a.scene)?.index ?? -1, model.scene(b.scene)?.index ?? -1) || compare(a.id, b.id));
  });
}

/** Tellers who are said not to be reliable, and for whom nobody has written down a single thing they get wrong. */
export const unproven = (model: Model): Teller[] => {
  const all = claims(model);
  const tellers = new Map<string, { teller: Teller; scenes: number }>();
  for (const scene of model.scenes()) { const { teller } = viewOf(model, scene); if (teller?.unreliable && model.published(scene.id)) tellers.set(teller.id, { teller, scenes: (tellers.get(teller.id)?.scenes ?? 0) + 1 }); }
  return [...tellers.values()].filter(({ teller, scenes }) => scenes >= 3 && !all.some((one) => one.teller === teller.id)).map((one) => one.teller);
};

/** What the writer of a scene is told of its telling. */
export function narratorBrief(model: Model, scene: SceneInfo, sees: (id: string) => boolean): string {
  const { teller, focus } = viewOf(model, scene);
  const share = shares(model, scene.book).filter((one) => one.off.length && sees(one.who));
  const mine = claims(model).filter((one) => sees(one.id) && (one.who === focus || one.who === teller?.who) && (model.scene(one.scene)?.index ?? -1) < scene.index);
  const lines = [
    teller ? `${teller.name}: ${MODE_SAYS[teller.mode]}.${focus && sees(focus) ? ` In this scene the view is ${model.name(focus)}'s, from beginning to end.` : ''}${teller.tense ? ` ${teller.tense} tense.` : ''}` : '',
    teller?.knows ? `What the teller knows: ${teller.knows}` : '', teller?.never.filter(sees).length ? `Never known to this teller, in any scene: ${teller.never.filter(sees).map((id) => model.name(id)).join(', ')}.` : '',
    teller?.unreliable ? `Not to be trusted (${teller.unreliable.replace(/_/g, ' ')}).${teller.how ? ` ${teller.how}` : ''} Whenever the telling departs from what happens, put it on record: a fact with perspective, value (what they say), truth (what is so), from (this scene) and quote.` : '',
    ...mine.slice(-20).map((one) => `- ${one.scene ? `In ${one.scene} ` : ''}they say of ${model.name(one.subject)}, ${one.about}: "${one.says}". In truth: "${one.truth}".${one.learned === 'later' || one.learned === 'never' || (model.scene(one.learned)?.index ?? -1) > scene.index ? ' The reader is not told so yet.' : ''}`),
    ...share.map((one) => `- ${model.name(one.who)} has ${Math.round(one.share * 100)}% of the book so far${one.off.includes('little') ? `, and is meant to have at least ${Math.round(one.want!.min! * 100)}%` : one.off.includes('much') ? `, and is meant to have at most ${Math.round(one.want!.max! * 100)}%` : ''}${one.off.includes('away') ? `; not seen through for ${one.away} scenes` : ''}.`),
  ].filter(Boolean);
  return lines.join('\n');
}

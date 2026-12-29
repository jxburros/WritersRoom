import { viewOf } from './narrator.js';
import { aliasTable, scanText, sceneLinks } from './links.js';
import type { Model } from './model.js';
import { formatOf, scriptElements } from './script.js';
import { normalizeWords, points, spoken } from './text.js';

/**
 * What is said aloud in a scene, and by whom. In a script the cue names the
 * speaker. In prose a reviewed "speaks" connection does; where there is none,
 * the words around the speech often show it ("said Cal"). Such a reading is
 * given as what it is, a guess, and never counts as evidence in a check.
 */

export type How =
  /** An accepted connection. */
  | 'reviewed'
  /** The cue of a script, which is a name in the plan. */
  | 'cue'
  /** A connection that waits for a reviewer. */
  | 'proposed'
  /** Read from "said Cal", or from the same paragraph or a speech that runs on. */
  | 'tag'
  /** Read from what somebody does in the same paragraph. */
  | 'beat';

export interface Speech {
  block: string;
  start: number;
  end: number;
  text: string;
  frame: string;
  speaker: string | null;
  how: How | null;
  listeners: string[];
  /** In a script: the name as the cue has it, and what follows it, such as V.O. */
  cue?: string;
  extension?: string;
}

export const certain = (speech: Pick<Speech, 'how'>): boolean => speech.how === 'reviewed' || speech.how === 'cue';

const VERBS = 'said|says|asked|asks|replied|replies|answered|answers|whispered|whispers|shouted|shouts|yelled|yells|murmured|murmurs|muttered|mutters|called|calls|cried|cries|added|adds|continued|continues|began|begins|snapped|snaps|sighed|sighs|hissed|hisses|growled|growls|demanded|demands|insisted|insists|admitted|admits|agreed|agrees|repeated|repeats|told|tells|explained|explains|offered|offers|warned|warns|breathed|breathes|laughed|laughs|screamed|screams|stammered|stammers|groaned|groans|interrupted|interrupts|declared|declares|announced|announces|remarked|remarks|observed|observes|pleaded|pleads|begged|begs|promised|promises|lied|lies|joked|jokes|went on|goes on';
const NAME_THEN_VERB = new RegExp(`^\\s+(?:\\p{L}+ly\\s+|just\\s+|then\\s+)?(?:${VERBS})(?![\\p{L}])`, 'iu');
const VERB_FIRST = new RegExp(`^\\s*(?:${VERBS})\\s+(?:the\\s+)?$`, 'iu');
const I_SAID = new RegExp(`^\\s*(?:I\\s+(?:\\p{L}+ly\\s+|just\\s+|then\\s+)?(?:${VERBS})|(?:${VERBS})\\s+I)(?![\\p{L}'\u2019])`, 'u');
const I_SAID_BEFORE = new RegExp(`(?:^|[.!?\u2026\u201d"]\\s+|\\s)I\\s+(?:\\p{L}+ly\\s+|just\\s+|then\\s+)?(?:${VERBS})\\b[^.!?]*[,:]\\s*$`, 'u');

/** Who a cue names, if the plan has exactly one such person. */
function cueTarget(model: Model, cue: string): string | null {
  const table = aliasTable(model);
  const wanted = normalizeWords(cue);
  const found = new Set([...(table.folded.get(wanted) ?? []), ...[...table.exact].filter(([text]) => text.toLowerCase() === wanted).flatMap(([, entries]) => entries)].map((entry) => entry.object));
  const speakers = [...found].filter((id) => ['person', 'group'].includes(model.get(id)?.data.kind));
  const all = speakers.length ? speakers : [...found];
  return all.length === 1 ? all[0]! : null;
}

export function speeches(model: Model, scene: string, revision?: string): Speech[] {
  const at = revision ?? model.get(scene)?.data.revision;
  if (!at) return [];
  return model.memo(`speech.${scene}.${at}`, () => {
    const blocks = model.blocks(scene, at);
    const { links } = sceneLinks(model, scene, at);
    const on = (block: string, start: number, end: number, relation: string) => links.filter((link) => link.relation === relation && link.validity === 'current' && link.ranges.some((range) => range.block === block && range.start < end && range.end > start));
    const settled = (speech: Speech): Speech => {
      const said = on(speech.block, speech.start, speech.end, 'speaks');
      const accepted = said.find((link) => link.qualifies);
      const proposed = said.find((link) => link.review === 'proposed');
      const listeners = on(speech.block, speech.start, speech.end, 'addressed').filter((link) => link.qualifies).map((link) => link.target);
      if (accepted) return { ...speech, listeners, speaker: accepted.target, how: 'reviewed' };
      // Somebody has said that it is not the one the words suggest.
      if (speech.speaker && said.some((link) => link.review === 'rejected' && link.target === speech.speaker)) return { ...speech, listeners, speaker: null, how: null };
      if (proposed && !certain(speech)) return { ...speech, listeners, speaker: proposed.target, how: 'proposed' };
      return { ...speech, listeners };
    };

    if (formatOf(model, scene) === 'script') {
      return scriptElements(blocks).flatMap((elements, index) => {
        const cue = elements.find((one) => one.kind === 'cue');
        const lines = elements.filter((one) => one.kind === 'dialogue' || one.kind === 'lyric');
        if (!cue || !lines.length) return [];
        const speaker = cueTarget(model, cue.speaker!);
        const block = blocks[index]!;
        return [settled({ block: block.id, start: lines[0]!.start, end: lines[lines.length - 1]!.end, text: lines.map((one) => one.text).join(' '), frame: block.frame ?? 'main', speaker, how: speaker ? 'cue' : null, listeners: [], cue: cue.speaker!, ...(cue.extension ? { extension: cue.extension } : {}) })];
      });
    }

    const out: Speech[] = [];
    const view = viewOf(model, model.needScene(scene));
    // "I" is whoever tells it.
    const pov = (view.teller && ['first', 'document'].includes(view.teller.mode) ? view.focus : null) ?? model.get(scene)?.data.pov ?? null;
    let running: string | null | undefined;
    for (const block of blocks) {
      const spans = spoken(block.text);
      const chars = points(block.text);
      const between = (from: number, to: number) => chars.slice(Math.max(0, from), Math.max(0, to)).join('');
      const outside = (start: number) => !spans.some((span) => span.start <= start && span.end > start);
      const names = scanText(block.text, aliasTable(model)).filter((hit) => hit.candidates.length === 1 && !hit.common && ['person', 'group'].includes(model.get(hit.candidates[0])?.data.kind) && outside(hit.start));
      const mine = spans.map((span, index): Speech => {
        const base: Speech = { block: block.id, start: span.start, end: span.end, text: span.text, frame: block.frame ?? 'main', speaker: null, how: null, listeners: [] };
        const next = spans[index + 1]?.start ?? chars.length + 1;
        const before = spans[index - 1] ? spans[index - 1]!.end + 1 : 0;
        const tag = (speaker: string | null): Speech => (speaker ? { ...base, speaker, how: 'tag' } : base);
        const after = between(span.end + 1, next - 1);
        if (I_SAID.test(after)) return tag(pov);
        for (const hit of names) {
          if (hit.start > span.end && hit.start < next) {
            const lead = between(span.end + 1, hit.start);
            if ((!lead.trim() && NAME_THEN_VERB.test(between(hit.end, next - 1))) || VERB_FIRST.test(lead)) return tag(hit.candidates[0]!);
          }
        }
        const lead = between(before, span.start - 1);
        if (/[,:]\s*$/.test(lead)) {
          if (I_SAID_BEFORE.test(lead)) return tag(pov);
          const near = names.filter((hit) => hit.start >= before && hit.end < span.start && NAME_THEN_VERB.test(between(hit.end, span.start - 1)) && !/[.!?]/.test(between(hit.end, span.start - 1))).pop();
          if (near) return tag(near.candidates[0]!);
        }
        return base;
      }).map(settled);
      // A speech that was not closed runs on into this paragraph.
      if (running !== undefined && mine[0] && !mine[0].speaker && mine[0].start <= 1 && running) mine[0] = { ...mine[0], speaker: running, how: 'tag' };
      const known = [...new Set(mine.map((one) => one.speaker).filter((one): one is string => Boolean(one)))];
      const subjects = [...new Set(names.filter((hit) => /(?:^|[.!?\u2026\u201d"]\s*)$/.test(between(0, hit.start)) && /^\s+\p{Ll}/u.test(between(hit.end, hit.end + 3))).map((hit) => hit.candidates[0]!))];
      const guess: Pick<Speech, 'speaker' | 'how'> | null = known.length === 1 ? { speaker: known[0]!, how: 'tag' } : !known.length && subjects.length === 1 && names.every((hit) => hit.candidates[0] === subjects[0]) ? { speaker: subjects[0]!, how: 'beat' } : null;
      for (const one of mine) {
        const refused = guess && on(one.block, one.start, one.end, 'speaks').some((link) => link.review === 'rejected' && link.target === guess.speaker);
        out.push(!one.speaker && guess && !refused ? { ...one, ...guess } : one);
      }
      const last = spans[spans.length - 1];
      running = last && last.end === chars.length ? out[out.length - 1]!.speaker : undefined;
    }
    return out;
  });
}

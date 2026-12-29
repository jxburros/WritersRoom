import type { Block, Incoming } from './manuscript.js';
import type { Model } from './model.js';
import { points } from './text.js';

/**
 * Scenes written as a script. The text is Fountain, the plain-text form that
 * screenwriting programs read: a heading, action, and speeches that start with
 * the speaker's name in capitals. One paragraph of a scene is one group of lines
 * without a blank line between them, so a speech with its cue is one paragraph.
 */

export type Format = 'prose' | 'script';
export const FORMATS = ['prose', 'script'] as const;

/** How a scene is written: as it says itself, else as the project says. */
export const formatOf = (model: Model, scene: string): Format => (model.get(scene)?.data.format ?? model.project().format ?? 'prose') as Format;

export type ElementKind = 'heading' | 'action' | 'cue' | 'parenthetical' | 'dialogue' | 'lyric' | 'transition' | 'centered' | 'section' | 'synopsis' | 'note' | 'page_break';

/** One line of a script. Offsets are code points in its paragraph. `text` is without the marks that force a kind. */
export interface Element { kind: ElementKind; start: number; end: number; text: string; speaker?: string; extension?: string }

const HEADING = /^(?:INT|EXT|EST|INT\.?\/EXT|EXT\.?\/INT|I\/E)[. ]/i;

function cueOf(line: string): { speaker: string; extension?: string } | null {
  const forced = line.startsWith('@');
  const found = /^([^()]+?)\s*((?:\([^()]*\)\s*)*)\^?\s*$/.exec(forced ? line.slice(1) : line);
  if (!found) return null;
  const speaker = found[1]!.replace(/\s*\^$/, '').trim();
  if (!speaker || !/\p{L}/u.test(speaker) || (!forced && (/\p{Ll}/u.test(speaker) || /[.!?:]$/.test(speaker)))) return null;
  const extension = found[2]!.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();
  return { speaker, ...(extension ? { extension } : {}) };
}

/** The lines of a script by paragraph. Notes and cut passages may run over several paragraphs, so the scene is read as a whole. */
export function scriptElements(blocks: Array<{ text: string }>): Element[][] {
  let within: '*/' | ']]' | null = null;
  return blocks.map((block) => {
    const out: Element[] = [];
    const lines = block.text.split('\n');
    let at = 0;
    let speaking = false;
    let fresh = true;
    lines.forEach((line, index) => {
      const start = at;
      const length = points(line).length;
      at += length + 1;
      const text = line.trim();
      const add = (kind: ElementKind, shown = text, more: Partial<Element> = {}) => out.push({ kind, start, end: start + length, text: shown.trim(), ...more });
      if (within) { add('note'); if (text.includes(within)) within = null; return; }
      if (text.startsWith('/*') || text.startsWith('[[')) {
        const close = text.startsWith('/*') ? '*/' : ']]';
        if (!text.includes(close)) { within = close; add('note'); return; }
        if (text.endsWith(close)) { add('note'); return; }
      }
      if (!text) return;
      const first = fresh;
      fresh = false;
      if (speaking) { add(/^\(.*\)$/.test(text) ? 'parenthetical' : text.startsWith('~') ? 'lyric' : 'dialogue', text.startsWith('~') ? text.slice(1) : text); return; }
      if (/^={3,}$/.test(text)) add('page_break');
      else if (text.startsWith('!')) add('action', text.slice(1));
      else if (text.startsWith('=')) add('synopsis', text.slice(1));
      else if (/^#{1,6}\s*\S/.test(text)) add('section', text.replace(/^#+/, ''));
      else if (text.startsWith('~')) add('lyric', text.slice(1));
      else if (/^>.*<$/.test(text)) add('centered', text.slice(1, -1));
      else if (text.startsWith('>')) add('transition', text.slice(1));
      else if (/^\.[^.]/.test(text) || HEADING.test(text)) add('heading', text.replace(/^\./, ''));
      else if (first && lines.length === index + 1 && /TO:$/.test(text) && !/\p{Ll}/u.test(text)) add('transition');
      else {
        const cue = first && lines.slice(index + 1).some((later) => later.trim()) ? cueOf(text) : null;
        if (cue) { speaking = true; add('cue', text.replace(/^@/, ''), cue); } else add('action');
      }
    });
    return out;
  });
}

/** Script text as paragraphs. A line of two or more spaces keeps a speech together, as Fountain has it. */
export function scriptParagraphs(text: string): Incoming[] {
  return text.replace(/\r\n?/g, '\n').replace(/(\S[^\n]*)\n[ \t]{2,}\n(?=\S)/g, '$1\n').split(/\n[ \t]*\n+/).map((part) => part.split('\n').map((line) => line.trimEnd()).join('\n').trim()).filter(Boolean).map((part) => ({ text: part }));
}

/** Pages as a script program would count them, roughly: 55 lines of a page, and about a minute of screen time each. */
export function pageCount(blocks: Array<{ text: string }>): number {
  let lines = 0;
  for (const block of scriptElements(blocks)) {
    const shown = block.filter((one) => !['note', 'section', 'synopsis', 'page_break'].includes(one.kind));
    if (!shown.length) continue;
    lines += 1;
    for (const one of shown) lines += Math.max(1, Math.ceil(one.text.length / (one.kind === 'dialogue' || one.kind === 'lyric' ? 35 : one.kind === 'parenthetical' ? 25 : 60)));
  }
  return Math.round((lines / 55) * 10) / 10;
}

const headingTitle = (text: string): string => text.replace(/\s*#[^#]+#\s*$/, '').trim();
export const firstHeading = (blocks: Array<{ text: string }>): string | null => { const found = scriptElements(blocks).flat().find((one) => one.kind === 'heading'); return found ? headingTitle(found.text) : null; };

/** A Fountain file as acts and scenes. A top-level section starts an act; a scene heading starts a scene. */
export function splitScript(text: string): { title?: string; chapters: Array<{ title?: string; scenes: Array<{ title?: string; blocks: Incoming[] }> }> } {
  let blocks = scriptParagraphs(text.replace(/^\ufeff/, ''));
  const out: ReturnType<typeof splitScript> = { chapters: [] };
  // The title page: "Title: ..." and the like, before the first blank line.
  if (blocks[0] && /^(title|credit|authors?|source|draft date|contact|copyright|notes)\s*:/i.test(blocks[0].text)) {
    const page = /^title\s*:[ \t]*(.*(?:\n[ \t]+.*)*)/im.exec(blocks[0].text)?.[1];
    const title = page?.split('\n').map((line) => line.trim().replace(/^[_*]+|[_*]+$/g, '')).filter(Boolean).join(' ');
    if (title) out.title = title;
    blocks = blocks.slice(1);
  }
  const kinds = scriptElements(blocks);
  let chapter: { title?: string; scenes: Array<{ title?: string; blocks: Incoming[] }> } | null = null;
  // What stands before the first heading, such as FADE IN, goes with the scene it opens.
  let waiting: Incoming[] = [];
  blocks.forEach((block, index) => {
    const first = kinds[index]![0];
    if (first?.kind === 'section' && /^#[^#]/.test(block.text)) {
      const [heading, ...rest] = block.text.split('\n');
      chapter = { title: heading!.replace(/^#\s*/, '').trim(), scenes: [] };
      out.chapters.push(chapter);
      if (rest.join('').trim()) waiting.push({ text: rest.join('\n').trim() });
      return;
    }
    const heading = kinds[index]!.find((one) => one.kind === 'heading');
    if (!heading && !chapter?.scenes.length) { waiting.push(block); return; }
    if (!chapter) { chapter = { scenes: [] }; out.chapters.push(chapter); }
    if (heading) { chapter.scenes.push({ title: headingTitle(heading.text), blocks: [...waiting, block] }); waiting = []; } else chapter.scenes[chapter.scenes.length - 1]!.blocks.push(block);
  });
  if (waiting.length) {
    // Nothing here has a heading: it is one scene.
    const last = out.chapters[out.chapters.length - 1];
    if (last) last.scenes.push({ blocks: waiting }); else out.chapters.push({ scenes: [{ blocks: waiting }] });
  }
  out.chapters = out.chapters.filter((one) => one.scenes.length);
  return out;
}

/** A scene as Fountain. One without a heading gets its title as one, so that it stays a scene of its own. */
export function scriptText(blocks: Block[], title: string): string {
  const text = blocks.map((block) => block.text).join('\n\n');
  return firstHeading(blocks) === null ? `.${title}\n\n${text}` : text;
}

export const SCRIPT_BRIEF = `This scene is a script, written in Fountain. Send it as plain text with a blank line between the parts:
- A scene heading on its own line: INT. KITCHEN - NIGHT (or EXT.; a line that starts with "." is a heading whatever it says, for the stage or for radio).
- Action in the present tense, only what can be seen and heard.
- A speech: the speaker's name in CAPITALS on its own line, then directly under it what is said, with no quotation marks. A direction goes between, on its own line in parentheses. (V.O.) and (O.S.) follow the name.
- A transition on its own line in capitals that ends in TO:, or after ">".
Use for each speaker the name or an alias from the plan. The cue then says who speaks, and no "speaks" connection is needed.`;

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { pointLength, rangeFits, segments, words } from './lib';
import type { Block, Frame, Link } from './types';

export interface Passage { block: string; start: number; end: number }

const SELECTION = '\u0000selection';

/** What a reader of the page hears for a highlighted piece: the words, and what is connected there. */
function describe(text: string, links: Link[]): string {
  const said = links.slice(0, 4).map((link) => `${words(link.relation)} ${link.target_name}, ${link.review === 'automatic' ? 'found by scan' : link.review}${link.validity !== 'current' ? `, ${link.validity}` : ''}`);
  return `“${text}”. ${links.length === 1 ? 'One connection' : `${links.length} connections`}: ${said.join('; ')}${links.length > 4 ? '; and more' : ''}.`;
}

/**
 * The browser's selection as a passage of one paragraph, in code points. The
 * count is taken from the text before the selection, so it does not matter how
 * the paragraph is cut into pieces for highlighting.
 */
export function selectedPassage(root: HTMLElement): Passage | null {
  const selection = window.getSelection();
  if (!selection || selection.isCollapsed || !selection.rangeCount) return null;
  const range = selection.getRangeAt(0);
  const from = (range.startContainer.nodeType === Node.ELEMENT_NODE ? (range.startContainer as Element) : range.startContainer.parentElement)?.closest('[data-text]');
  const paragraph = from && root.contains(from) ? from : [...root.querySelectorAll('[data-text]')].find((one) => range.intersectsNode(one));
  if (!paragraph) return null;
  const all = document.createRange();
  all.selectNodeContents(paragraph);
  // A selection that runs on into the next paragraph is cut at the end of this one.
  const inner = all.cloneRange();
  if (range.compareBoundaryPoints(Range.START_TO_START, all) > 0) inner.setStart(range.startContainer, range.startOffset);
  if (range.compareBoundaryPoints(Range.END_TO_END, all) < 0) inner.setEnd(range.endContainer, range.endOffset);
  const before = all.cloneRange();
  before.setEnd(inner.startContainer, inner.startOffset);
  const picked = inner.toString();
  const lead = picked.length - picked.trimStart().length;
  const text = picked.trim();
  if (!text) return null;
  const start = pointLength(before.toString()) + pointLength(picked.slice(0, lead));
  return { block: (paragraph as HTMLElement).dataset.text!, start, end: start + pointLength(text) };
}

interface ProseProps {
  blocks: Block[];
  links: Link[];
  /** Links drawn as highlights. */
  shown: Set<string>;
  /** Links that go with the selected requirement or connection: drawn strongly. */
  active: Set<string>;
  /** Paragraphs cited as a whole by the selected requirement. */
  activeBlocks: Set<string>;
  selection: Passage | null;
  onSelect: (passage: Passage | null) => void;
  frames: Frame[];
  plain?: boolean;
  /** For a script: what each line is. */
  layout?: Record<string, Array<{ kind: string; start: number }>>;
}

/** A paragraph as its lines, each with where it starts. Prose is one line. */
function linesOf(text: string, layout: Array<{ kind: string; start: number }> | undefined): Array<{ start: number; text: string; kind?: string }> {
  if (!layout) return [{ start: 0, text }];
  let start = 0;
  return text.split('\n').map((line, index, all) => {
    const here = { start, text: index < all.length - 1 ? `${line}\n` : line, kind: layout.find((one) => one.start === start)?.kind ?? 'action' };
    start += pointLength(line) + 1;
    return here;
  });
}

/** The text of a scene, with passages that carry something marked. With `plain`, only the prose. */
export function Prose({ blocks, links, shown, active, activeBlocks, selection, onSelect, frames, plain, layout }: ProseProps) {
  const root = useRef<HTMLDivElement>(null);
  const byId = new Map(links.map((link) => [link.id, link]));
  // A drag ends in a click as well. That click must not drop what the drag just picked.
  const justPicked = useRef(false);
  const pick = (): void => {
    if (plain || !root.current) return;
    const passage = selectedPassage(root.current);
    if (!passage) return;
    window.getSelection()?.removeAllRanges();
    justPicked.current = true;
    window.setTimeout(() => { justPicked.current = false; }, 0);
    onSelect(passage);
  };
  const clickAway = (event: React.MouseEvent): void => {
    if (plain || justPicked.current || !selection) return;
    if ((event.target as HTMLElement).closest('mark, button')) return;
    onSelect(null);
  };
  let lastFrame = 'main';
  return (
    <div ref={root} className={`prose ${plain ? 'prose-plain' : ''} ${layout ? 'prose-script' : ''}`} onMouseUp={pick} onClick={clickAway} onKeyUp={(event) => { if (event.shiftKey || event.key === 'Shift') pick(); }}>
      {blocks.map((block) => {
        const ranges = plain ? [] : links.filter((link) => shown.has(link.id) || active.has(link.id)).flatMap((link) => link.ranges.filter((range) => range.block === block.id && rangeFits(block.text, range)).map((range) => ({ start: range.start, end: range.end, id: link.id })));
        if (!plain && selection && selection.block === block.id) ranges.push({ start: selection.start, end: selection.end, id: SELECTION });
        const frame = block.frame ?? 'main';
        const frameChanged = frame !== lastFrame;
        lastFrame = frame;
        const mode = frames.find((one) => one.id === frame)?.mode;
        return (
          <div key={block.id} className={`para ${activeBlocks.has(block.id) ? 'para-cited' : ''} ${mode && mode !== 'present' ? 'para-aside' : ''}`} data-block={block.id}>
            {plain ? null : (
              <button className="para-id" onClick={() => onSelect({ block: block.id, start: 0, end: pointLength(block.text) })} title={`Show everything connected to paragraph ${block.id}`} aria-label={`Paragraph ${block.id}: show everything connected to it`}>
                {block.id}
              </button>
            )}
            {!plain && frameChanged && mode && mode !== 'present' ? <span className="para-frame">{words(mode)}</span> : null}
            <p data-text={block.id} lang="en">
              {linesOf(block.text, layout?.[block.id]).map((line) => {
                const size = pointLength(line.text);
                const within = ranges.filter((range) => range.start < line.start + size && range.end > line.start).map((range) => ({ ...range, start: Math.max(0, range.start - line.start), end: Math.min(size, range.end - line.start) }));
                const drawn = segments(line.text, within).map((piece) => ({ ...piece, start: piece.start + line.start, end: piece.end + line.start })).map((segment) => {
                const selected = segment.links.includes(SELECTION);
                const here = segment.links.filter((id) => id !== SELECTION).map((id) => byId.get(id)!).filter(Boolean);
                if (!here.length) return <span key={segment.start} className={selected ? 'picked' : undefined}>{segment.text}</span>;
                const strong = here.some((link) => active.has(link.id));
                const waits = here.some((link) => link.review === 'proposed');
                const off = here.some((link) => link.validity !== 'current' || link.review === 'ambiguous');
                return (
                  <mark
                    key={segment.start}
                    className={`hl ${strong ? 'hl-active' : ''} ${selected ? 'picked' : ''} ${off ? 'hl-off' : waits ? 'hl-waits' : ''} ${here.length > 1 ? 'hl-many' : ''}`}
                    data-links={here.map((link) => link.id).join(' ')}
                    tabIndex={0}
                    role="button"
                    aria-pressed={selected}
                    aria-label={describe(segment.text, here)}
                    title={here.map((link) => `${words(link.relation)} ${link.target_name} (${link.review === 'automatic' ? 'found by scan' : link.review}${link.validity !== 'current' ? `, ${link.validity}` : ''})`).join('\n')}
                    onClick={(event) => { if (window.getSelection()?.isCollapsed !== false) { event.stopPropagation(); onSelect({ block: block.id, start: segment.start, end: segment.end }); } }}
                    onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); onSelect({ block: block.id, start: segment.start, end: segment.end }); } }}
                  >
                    {segment.text}
                  </mark>
                );
                });
                return line.kind ? <span key={`line-${line.start}`} className={`script-${line.kind}`}>{drawn}</span> : drawn;
              })}
            </p>
          </div>
        );
      })}
    </div>
  );
}

/** Move the focus to the next or previous highlighted passage, wrapping at the ends. */
export function stepPassage(direction: 1 | -1): void {
  const marks = [...document.querySelectorAll<HTMLElement>('.prose mark.hl')];
  if (!marks.length) return;
  const at = marks.indexOf(document.activeElement as HTMLElement);
  const next = marks[(at + direction + marks.length) % marks.length] ?? marks[0]!;
  next.focus();
  next.scrollIntoView({ block: 'center', behavior: 'smooth' });
}

/** Put the focus on the first passage of a connection, if it is drawn. */
export function focusLink(ids: string[]): boolean {
  for (const id of ids) {
    const mark = [...document.querySelectorAll<HTMLElement>('.prose mark.hl')].find((one) => (one.dataset.links ?? '').split(' ').includes(id));
    if (mark) { mark.focus(); mark.scrollIntoView({ block: 'center', behavior: 'smooth' }); return true; }
  }
  return false;
}

// ---- editing ----

export interface EditBlock { key: number; id?: string; text: string; frame: string }

function Area({ value, onChange, label, autoFocus }: { value: string; onChange: (text: string) => void; label: string; autoFocus?: boolean }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  // The field is as tall as its text, so a paragraph is never read through a slit.
  useLayoutEffect(() => { const area = ref.current; if (area) { area.style.height = 'auto'; area.style.height = `${area.scrollHeight + 2}px`; } }, [value]);
  useEffect(() => { if (autoFocus) ref.current?.focus(); }, [autoFocus]);
  return <textarea ref={ref} className="para-edit" value={value} onChange={(event) => onChange(event.target.value)} aria-label={label} rows={1} spellCheck />;
}

/**
 * The text as paragraphs to edit. Each keeps its id, so that what is connected
 * to a paragraph can follow it into the next revision.
 */
export function ProseEditor({ blocks, frames, onSave, onCancel, busy, script }: { script?: boolean; blocks: Block[]; frames: Frame[]; onSave: (blocks: Array<{ id?: string; text: string; frame?: string }>, note: string) => void; onCancel: () => void; busy: boolean }) {
  const next = useRef(1);
  const [edit, setEdit] = useState<EditBlock[]>(() => (blocks.length ? blocks : [{ id: undefined, text: '', frame: undefined }]).map((block) => ({ key: (next.current += 1), ...(block.id ? { id: block.id } : {}), text: block.text, frame: block.frame ?? 'main' })));
  const [note, setNote] = useState('');
  const original = new Map(blocks.map((block) => [block.id, block]));
  const set = (key: number, change: Partial<EditBlock>): void => setEdit((all) => all.map((one) => (one.key === key ? { ...one, ...change } : one)));
  const addAfter = (key: number): void => setEdit((all) => { const at = all.findIndex((one) => one.key === key); const frame = all[at]?.frame ?? 'main'; return [...all.slice(0, at + 1), { key: (next.current += 1), text: '', frame }, ...all.slice(at + 1)]; });
  const changed = edit.length !== blocks.length || edit.some((one, index) => one.id !== blocks[index]?.id || one.text.trim() !== blocks[index]?.text || one.frame !== (blocks[index]?.frame ?? 'main'));
  // Closing or reloading the page with unsaved text asks first.
  useEffect(() => {
    if (!changed) return undefined;
    const ask = (event: BeforeUnloadEvent): void => { event.preventDefault(); };
    window.addEventListener('beforeunload', ask);
    return () => window.removeEventListener('beforeunload', ask);
  }, [changed]);
  const save = (): void => {
    // A blank line inside a paragraph parts it in two. The first part keeps the id.
    const out = edit.flatMap((one) => one.text.split(/\n\s*\n/).map((text) => (script ? text.replace(/[ \t]+\n/g, '\n') : text.replace(/\s*\n\s*/g, ' ')).trim()).filter(Boolean).map((text, index) => ({ ...(index === 0 && one.id ? { id: one.id } : {}), text, ...(one.frame !== 'main' ? { frame: one.frame } : {}) })));
    onSave(out, note.trim());
  };
  return (
    <form className={`prose prose-editing ${script ? 'editing-script' : ''}`} onSubmit={(event) => { event.preventDefault(); save(); }}>
      {edit.map((block, index) => {
        const before = block.id ? original.get(block.id) : undefined;
        const state = !before ? 'new' : before.text !== block.text.trim() ? 'changed' : null;
        return (
          <div key={block.key} className="para para-editing">
            <span className="para-id" aria-hidden="true">{block.id ?? 'new'}</span>
            <Area value={block.text} onChange={(text) => set(block.key, { text })} label={block.id ? `Paragraph ${block.id}` : 'New paragraph'} autoFocus={index === 0 && !blocks.length} />
            <div className="para-tools">
              {state ? <span className="small muted">{state}</span> : null}
              {frames.length > 1 ? (
                <label className="small">Frame{' '}
                  <select value={block.frame} onChange={(event) => set(block.key, { frame: event.target.value })}>
                    {frames.map((frame) => <option key={frame.id} value={frame.id}>{frame.id === 'main' ? 'main (present)' : `${frame.id} (${frame.mode})`}</option>)}
                  </select>
                </label>
              ) : null}
              <button type="button" className="btn quiet small" onClick={() => addAfter(block.key)}>Add paragraph below</button>
              {edit.length > 1 ? <button type="button" className="btn quiet small" onClick={() => setEdit((all) => all.filter((one) => one.key !== block.key))} aria-label={`Remove paragraph ${block.id ?? ''}`}>Remove</button> : null}
            </div>
          </div>
        );
      })}
      <div className="edit-bar">
        <label className="grow">What changed, for the history<input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional" /></label>
        <button type="submit" className="btn primary" disabled={busy || !changed || !edit.some((one) => one.text.trim())}>Save draft</button>
        <button type="button" className="btn quiet" onClick={onCancel}>Cancel</button>
      </div>
      <p className="small muted">Saving makes a draft. Nothing is published until you publish it. A blank line inside a paragraph parts it in two.{script ? ' This scene is a script in Fountain: a heading such as INT. KITCHEN - NIGHT; a name in capitals with the speech on the lines right under it; anything else is action.' : ''}</p>
    </form>
  );
}

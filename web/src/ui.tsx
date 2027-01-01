import { createContext, useContext, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ApiError, dismiss, useNotices, write } from './api';
import { BASIS_WORDS, SEVERITY_WORDS, href, passageParam, provenance, validityWords, words } from './lib';
import type { Finding, Link, OutlineScene, Project, RecordBrief } from './types';

// ---- what every view knows about the project ----

export interface Plan {
  project: Project | undefined;
  records: RecordBrief[];
  scenes: OutlineScene[];
  /** The name a record or scene goes by, or its id when it has none. */
  name: (id?: string | null) => string;
  sceneLabel: (id?: string | null) => string;
  can: (...roles: string[]) => boolean;
}

export const PlanContext = createContext<Plan>({ project: undefined, records: [], scenes: [], name: (id) => id ?? '', sceneLabel: (id) => id ?? '', can: () => false });
export const usePlan = (): Plan => useContext(PlanContext);

// ---- status, always as a word ----

const GLYPH: Record<string, string> = { pass: '\u2713', fail: '\u2715', unknown: '?', not_applicable: '\u2013' };

/** A result of a check. The word carries it; colour and sign only repeat it. */
export function Outcome({ outcome, waived }: { outcome: string; waived?: boolean }) {
  return (
    <span className={`chip outcome-${outcome}`}>
      <span aria-hidden="true" className="glyph">{GLYPH[outcome] ?? '\u00b7'}</span>
      {words(outcome)}{waived ? ', waived' : ''}
    </span>
  );
}

export function Tag({ kind, children, title }: { kind?: string; children: ReactNode; title?: string }) {
  return <span className={`chip ${kind ? `tag-${kind}` : ''}`} title={title}>{children}</span>;
}

const REVIEW_KIND: Record<string, string> = { accepted: 'good', automatic: 'plain', proposed: 'proposed', rejected: 'bad', ambiguous: 'warn' };
const VALIDITY_KIND: Record<string, string> = { current: 'plain', stale: 'stale', ambiguous: 'warn', deleted: 'bad', dangling: 'bad', pending: 'plain' };
const STATE_KIND: Record<string, string> = {
  supported: 'good', missing: 'bad', unexpected: 'warn', planned: 'plain', stale: 'stale',
  kept: 'good', moved: 'good', changed_meaning: 'stale', ambiguous: 'warn', gone: 'bad', new: 'proposed', changed: 'warn', added: 'proposed', removed: 'bad',
  accepted: 'good', drafting: 'proposed', in_review: 'warn', proposed: 'proposed', superseded: 'plain', inferred: 'warn', unknown: 'warn',
  active: 'good', waiting_for_review: 'proposed', working_from_assumptions: 'warn', blocked: 'bad', needs_reconciliation: 'stale', committed: 'plain', released: 'plain',
  published: 'good', checking: 'warn', drafted: 'proposed',
  applied: 'good', dropped: 'bad', rejected: 'bad',
};

export const ReviewTag = ({ link }: { link: Link }) => <Tag kind={REVIEW_KIND[link.review]}>{link.review === 'automatic' ? 'found by scan' : link.review}</Tag>;
export const ValidityTag = ({ link }: { link: Link }) => <Tag kind={VALIDITY_KIND[link.validity]}>{link.validity}</Tag>;
export const StateTag = ({ state }: { state: string }) => <Tag kind={STATE_KIND[state] ?? 'plain'}>{words(state)}</Tag>;

// ---- small things ----

export function ErrorNote({ error, onRetry }: { error: ApiError | Error | undefined | null; onRetry?: () => void }) {
  if (!error) return null;
  return (
    <div className="note note-bad" role="alert">
      <p>{error.message}</p>
      {onRetry ? <button className="btn small" onClick={onRetry}>Try again</button> : null}
    </div>
  );
}

export const Loading = ({ what = 'Loading' }: { what?: string }) => <p className="muted" role="status">{what}…</p>;

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children}
    </div>
  );
}

/** Runs a change and keeps hold of whether it is under way and how it went wrong. */
export function useAction(): { busy: boolean; error: ApiError | undefined; clear: () => void; run: <T>(work: () => Promise<T>) => Promise<T | undefined> } {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<ApiError>();
  const live = useRef(true);
  useEffect(() => { live.current = true; return () => { live.current = false; }; }, []);
  return {
    busy, error, clear: () => setError(undefined),
    run: async (work) => {
      setBusy(true);
      setError(undefined);
      try { return await work(); } catch (caught) {
        if (live.current) setError(caught instanceof ApiError ? caught : new ApiError('internal', String((caught as Error)?.message ?? caught)));
        return undefined;
      } finally { if (live.current) setBusy(false); }
    },
  };
}

export function Dialog({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { const dialog = ref.current; if (dialog && !dialog.open) dialog.showModal(); }, []);
  return (
    <dialog ref={ref} className={`dialog ${wide ? 'dialog-wide' : ''}`} aria-labelledby={id} onClose={onClose} onClick={(event) => { if (event.target === ref.current) onClose(); }}>
      <header className="dialog-head">
        <h2 id={id}>{title}</h2>
        <button className="btn quiet" onClick={onClose}>Close</button>
      </header>
      <div className="dialog-body">{children}</div>
    </dialog>
  );
}

export function Notices() {
  const notices = useNotices();
  return (
    <div className="notices" aria-live="polite">
      {notices.map((notice) => (
        <div key={notice.id} className={`notice notice-${notice.kind}`}>
          <span>{notice.text}</span>
          <button className="btn quiet small" onClick={() => dismiss(notice.id)} aria-label="Dismiss this message">Dismiss</button>
        </div>
      ))}
    </div>
  );
}

/** A choice among the records of the plan, by name. */
export function RecordPicker({ value, onChange, types, kinds, allowEmpty = true, reader, label, id }: { value: string; onChange: (id: string) => void; types?: string[]; kinds?: string[]; allowEmpty?: boolean; reader?: boolean; label?: string; id?: string }) {
  const plan = usePlan();
  const wanted = plan.records.filter((record) => (!types || types.includes(record.type)) && (!kinds || (record.kind !== undefined && kinds.includes(record.kind))));
  const groups = new Map<string, RecordBrief[]>();
  for (const record of wanted) {
    const group = record.type === 'object' ? record.kind ?? 'other' : record.type;
    groups.set(group, [...(groups.get(group) ?? []), record]);
  }
  return (
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)} aria-label={label}>
      {allowEmpty ? <option value="">Choose…</option> : null}
      {reader ? <option value="reader">The reader</option> : null}
      {value && value !== 'reader' && !wanted.some((record) => record.id === value) ? <option value={value}>{plan.name(value)}</option> : null}
      {[...groups].map(([group, records]) => (
        <optgroup key={group} label={words(group)}>
          {records.map((record) => <option key={record.id} value={record.id}>{plan.name(record.id)}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

export function ScenePicker({ value, onChange, allowEmpty, label, id }: { value: string; onChange: (id: string) => void; allowEmpty?: boolean; label?: string; id?: string }) {
  const plan = usePlan();
  return (
    <select id={id} value={value} onChange={(event) => onChange(event.target.value)} aria-label={label}>
      {allowEmpty ? <option value="">None</option> : null}
      {plan.scenes.map((scene) => <option key={scene.id} value={scene.id}>{plan.sceneLabel(scene.id)}</option>)}
    </select>
  );
}

/** A reason, then the deed. Used wherever a decision is recorded with why. */
export function ReasonForm({ label, verb, onSubmit, onCancel, busy, required = true, placeholder }: { label: string; verb: string; onSubmit: (reason: string) => void; onCancel: () => void; busy?: boolean; required?: boolean; placeholder?: string }) {
  const [reason, setReason] = useState('');
  const id = useId();
  return (
    <form className="reason-form" onSubmit={(event) => { event.preventDefault(); if (!required || reason.trim()) onSubmit(reason.trim()); }}>
      <label htmlFor={id}>{label}</label>
      <textarea id={id} rows={2} value={reason} onChange={(event) => setReason(event.target.value)} placeholder={placeholder} autoFocus />
      <div className="row">
        <button type="submit" className="btn primary small" disabled={busy || (required && !reason.trim())}>{verb}</button>
        <button type="button" className="btn quiet small" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

// ---- a connection, explained ----

const DETAIL_WORDS: Record<string, string> = { who: 'who', from: 'from', to: 'to', place: 'at', audience: 'heard by', channel: 'by', mode: 'as', item: 'item' };

export function linkDetail(link: Link, name: (id?: string) => string): string {
  const detail = link.detail ?? {};
  const parts = Object.entries(detail).filter(([key]) => key !== 'only').map(([key, value]) => `${DETAIL_WORDS[key] ?? key} ${key === 'channel' || key === 'mode' ? String(value) : value === 'reader' ? 'the reader' : name(String(value))}`);
  if (detail.only) parts.push('and in no other way');
  return parts.join(', ');
}

/**
 * One connection between a passage and the plan: what it says, who made it,
 * how it was checked and whether it still applies.
 */
export function LinkCard({ link, onShow, compact, onChanged, selectable }: { link: Link; onShow?: (link: Link) => void; compact?: boolean; onChanged?: () => void; selectable?: ReactNode }) {
  const plan = usePlan();
  const action = useAction();
  const [asking, setAsking] = useState<'reject' | 'ambiguous' | null>(null);
  const review = (disposition: 'accept' | 'reject' | 'ambiguous', reason?: string) => action.run(async () => {
    await write('review_link', { links: [link.id], disposition, ...(reason ? { reason } : {}) });
    setAsking(null);
    onChanged?.();
  });
  const mayReview = plan.can('author', 'coordinator', 'reviewer');
  const scan = link.source === 'alias-scan-v1';
  const detail = linkDetail(link, (id) => plan.name(id));
  const quote = link.ranges.map((range) => range.quote).join(' … ');
  const place = link.ranges[0];
  return (
    <article className={`link-card ${link.counts ? '' : 'link-card-off'}`} aria-label={`${words(link.relation)} ${link.target_name}`}>
      <header className="link-head">
        {selectable}
        <span className="link-what">
          <span className="relation">{words(link.relation)}</span>{' '}
          <a href={href(`plan/${link.target.split('#')[0]}`)} title="Open this record">{link.target_name || link.target}</a>
          {link.item ? <span className="muted"> for item {link.item}</span> : null}
        </span>
        <span className="chips">
          <ReviewTag link={link} />
          <ValidityTag link={link} />
        </span>
      </header>
      {quote ? (
        <p className="quote">
          {onShow && place ? <button className="quote-button" onClick={() => onShow(link)} title="Show this passage in the text">“{quote}”</button> : <>“{quote}”</>}
          {place ? <span className="muted"> {link.ranges.map((range) => range.block).filter((block, index, all) => all.indexOf(block) === index).join(', ')}{link.frame && link.frame !== 'main' ? `, ${link.frame}` : ''}</span> : null}
        </p>
      ) : null}
      {detail ? <p className="small">{detail}.</p> : null}
      {compact && link.validity === 'current' && link.counts ? null : (
        <p className="small">
          {compact ? null : `${provenance(link)} `}
          {link.validity !== 'current' ? `${validityWords(link)} ` : ''}
          {link.counts ? <span className="muted">It counts as evidence.</span> : <strong>It does not count as evidence now.</strong>}
        </p>
      )}
      {link.note ? <p className="small">Note: {link.note}</p> : null}
      {link.moved ? <p className="small muted">The passage moved with its words since it was recorded.</p> : null}
      {mayReview && (link.review === 'proposed' || link.review === 'ambiguous' || (link.review === 'accepted' && !link.counts && link.validity === 'stale') || (scan && link.review === 'automatic' && !compact)) ? (
        <div className="row">
          {link.review !== 'automatic' ? <button className="btn small primary" disabled={action.busy} onClick={() => review('accept')}>{link.review === 'accepted' ? 'Accept again' : scan ? `It is ${link.target_name}` : 'Accept'}</button> : null}
          <button className="btn small" disabled={action.busy} onClick={() => setAsking('reject')}>{scan ? `Not ${link.target_name}` : 'Reject'}</button>
          {!scan && link.review !== 'ambiguous' ? <button className="btn small quiet" disabled={action.busy} onClick={() => setAsking('ambiguous')}>Mark unclear</button> : null}
        </div>
      ) : null}
      {mayReview && link.review === 'accepted' && link.counts && !scan && !compact ? (
        <div className="row"><button className="btn small quiet" disabled={action.busy} onClick={() => setAsking('reject')}>Reject after all</button></div>
      ) : null}
      {asking ? <ReasonForm label={asking === 'reject' ? 'Why is this not so?' : 'What is unclear?'} verb={asking === 'reject' ? 'Reject' : 'Mark unclear'} required={false} busy={action.busy} onCancel={() => setAsking(null)} onSubmit={(reason) => review(asking, reason)} /> : null}
      <ErrorNote error={action.error} />
    </article>
  );
}

/** Where a link stands in the scene workspace. */
export const linkHref = (link: Pick<Link, 'scene' | 'ranges' | 'id' | 'revision'>, revision?: string): string => {
  const first = link.ranges[0];
  return href(`scene/${link.scene}`, { ...(first ? { sel: passageParam(first) } : {}), link: link.id, ...(revision ? { rev: revision } : {}) });
};

// ---- a finding, with what can be done about it ----

function shown(value: unknown, name: (id?: string) => string): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return name(value) || value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (Array.isArray(value)) return value.map((one) => shown(one, name)).join(', ');
  return Object.entries(value as Record<string, unknown>).map(([key, one]) => `${words(key)} ${shown(one, name)}`).join(', ');
}

export function FindingFacts({ finding }: { finding: Finding }) {
  const plan = usePlan();
  const name = (id?: string): string => (id && plan.records.some((record) => record.id === id) ? plan.name(id) : id ?? '');
  return (
    <dl className="facts">
      <dt>Rule</dt><dd>{finding.rule}, checked on {BASIS_WORDS[finding.basis] ?? finding.basis}</dd>
      <dt>Weight</dt><dd>{SEVERITY_WORDS[finding.severity] ?? finding.severity}{finding.blocks ? '. It stands in the way now.' : finding.severity === 'block' && finding.outcome !== 'pass' && finding.outcome !== 'not_applicable' && finding.waiver ? '. Waived, so it does not stand in the way.' : ''}</dd>
      {finding.expected !== undefined ? <><dt>Expected</dt><dd>{shown(finding.expected, name)}</dd></> : null}
      {finding.observed !== undefined ? <><dt>Found</dt><dd>{shown(finding.observed, name)}</dd></> : null}
      {finding.searched ? <><dt>Looked through</dt><dd>{finding.searched}</dd></> : null}
    </dl>
  );
}

/** Waive a finding, note why it stands, or take a waiver back. A waiver never makes it pass. */
export function FindingActions({ finding, change, onChanged }: { finding: Finding; change?: string; onChanged?: () => void }) {
  const plan = usePlan();
  const action = useAction();
  const [asking, setAsking] = useState<'waive' | 'note' | null>(null);
  if (finding.outcome === 'pass' || finding.outcome === 'not_applicable') return null;
  const mayWaive = finding.severity !== 'block' || plan.can(...(plan.project?.policy.waiveBlocking ?? ['author']));
  const decide = (disposition: 'waive' | 'note', reason: string) => action.run(async () => {
    await write('resolve_finding', { finding: finding.key, disposition, reason, ...(change ? { change } : {}) });
    setAsking(null);
    onChanged?.();
  });
  const withdraw = () => action.run(async () => { await write('resolve_finding', { finding: finding.key, withdraw: finding.waiver!.id }); onChanged?.(); });
  return (
    <div className="finding-actions">
      {finding.waiver ? (
        <p className="small">
          {finding.waiver.disposition === 'note' ? 'Noted' : 'Waived'} by {finding.waiver.by}: “{finding.waiver.reason}” The finding stays {words(finding.outcome)}. The decision lapses when what it rests on changes.{' '}
          <button className="btn small quiet" disabled={action.busy} onClick={withdraw}>Take it back</button>
        </p>
      ) : asking ? (
        <ReasonForm label={asking === 'waive' ? 'Why may approval go ahead with this open?' : 'Why does it stand?'} verb={asking === 'waive' ? 'Waive' : 'Record note'} busy={action.busy} onCancel={() => setAsking(null)} onSubmit={(reason) => decide(asking, reason)} />
      ) : (
        <div className="row">
          {finding.severity !== 'info' ? <button className="btn small" disabled={action.busy || !mayWaive} onClick={() => setAsking('waive')} title={mayWaive ? 'Let approval go ahead. The finding stays as it is.' : undefined}>Waive…</button> : null}
          <button className="btn small quiet" disabled={action.busy} onClick={() => setAsking('note')}>Note why it stands…</button>
          {!mayWaive ? <span className="small muted">Only {(plan.project?.policy.waiveBlocking ?? ['author']).join(' or ')} can waive it.</span> : null}
        </div>
      )}
      <ErrorNote error={action.error} />
    </div>
  );
}

/** The keys that work in a view, listed when ? is pressed. */
export function ShortcutHelp({ onClose }: { onClose: () => void }) {
  const rows: Array<[string, string]> = [
    ['?', 'Show or hide this list'],
    ['g then o, s, p, t, n, d, c, i, b, h', 'Go to Overview, Scene, Plan, Timeline, Points, Dialogue, Compare, Inbox, Board, History'],
    ['j or \u2193, k or \u2191', 'Next or previous requirement, finding or row'],
    ['Enter', 'Jump to the passage that goes with it'],
    ['n, p', 'Next or previous highlighted passage in the text'],
    ['Enter or Space on a passage', 'Show what is connected there'],
    ['a', 'Show or hide the highlights'],
    ['r', 'Reading mode: prose only'],
    ['e', 'Edit the text'],
    ['[ and ]', 'Scene before, scene after'],
    ['x', 'In the inbox: leave this one out, or put it back'],
    ['Esc', 'Drop the selection, or leave reading mode'],
  ];
  return (
    <Dialog title="Keys" onClose={onClose}>
      <table className="table keys">
        <tbody>{rows.map(([key, does]) => <tr key={key}><th scope="row"><kbd>{key}</kbd></th><td>{does}</td></tr>)}</tbody>
      </table>
      <p className="small muted">Keys do nothing while you type in a field. Tab reaches every control.</p>
    </Dialog>
  );
}

import { useEffect, useState } from 'react';
import { ApiError, call, say, useLoad, write } from './api';
import { SEVERITY_WORDS, href, isTyping, plural, provenance, when, words } from './lib';
import type { Finding, Link, QueueChange, QueueItem } from './types';
import { Dialog, Empty, ErrorNote, FindingActions, Loading, Outcome, ReasonForm, ReviewTag, Tag, ValidityTag, linkDetail, linkHref, useAction, usePlan } from './ui';

interface Queue { items: QueueItem[]; total: number; changes: QueueChange[]; reread?: Array<{ scene: string; title: string | null; because: string[] }> }
interface Changed { key: string; rule: string; scene?: string; item?: string; was: string | null; now: string; message: string }

function Excerpt({ text }: { text: string | null | undefined }) {
  const found = /^([\s\S]*?)\[([\s\S]*)\]([\s\S]*)$/.exec(text ?? '');
  if (!found) return <>{text}</>;
  return <>{found[1]}<mark className="hl hl-active">{found[2]}</mark>{found[3]}</>;
}

/** The scope of a review of many connections at once, shown before anything is applied. Any of them can be left out. */
function BulkReview({ disposition, items, excluded, onToggle, onClose, onDone }: { disposition: 'accept' | 'reject'; items: QueueItem[]; excluded: Set<string>; onToggle: (id: string) => void; onClose: () => void; onDone: (changed: Changed[]) => void }) {
  const plan = usePlan();
  const action = useAction();
  const [reason, setReason] = useState('');
  const links = items.flatMap((item) => item.links ?? []);
  const included = links.filter((link) => !excluded.has(link.id));
  const scenes = [...new Set(items.map((item) => item.scene))];
  const targets = [...new Set(included.map((link) => link.target_name || link.target))];
  const apply = () => action.run(async () => {
    const answer = await write<{ checks_changed: Changed[] }>('review_link', { links: links.map((link) => link.id), except: [...excluded].filter((id) => links.some((link) => link.id === id)), disposition, ...(reason.trim() ? { reason: reason.trim() } : {}) });
    onDone(answer.checks_changed ?? []);
  });
  return (
    <Dialog title={disposition === 'accept' ? 'Accept connections' : 'Reject connections'} onClose={onClose} wide>
      <p>
        <strong>{plural(included.length, 'connection')}</strong> in {plural(new Set(included.map((link) => link.scene)).size, 'scene')} will be {disposition === 'accept' ? 'accepted and count as evidence from then on' : 'rejected and count for nothing'}.
        {excluded.size && links.length !== included.length ? ` ${links.length - included.length} left out.` : ''}
      </p>
      {included.length ? <p className="small muted">About: {targets.slice(0, 12).join(', ')}{targets.length > 12 ? ' and more' : ''}. Checks in these scenes are worked out again afterwards.</p> : null}
      {scenes.map((scene) => (
        <section key={scene}>
          <h3>{plan.sceneLabel(scene)}</h3>
          <ul className="plain-list bulk-list">
            {items.filter((item) => item.scene === scene).flatMap((item) => (item.links ?? []).map((link) => (
              <li key={link.id}>
                <label className="check block">
                  <input type="checkbox" checked={!excluded.has(link.id)} onChange={() => onToggle(link.id)} />
                  <span>
                    <span className={excluded.has(link.id) ? 'struck' : undefined}><strong>{words(link.relation)} {link.target_name}</strong> <span className="serif"><Excerpt text={item.excerpt} /></span></span>
                    <span className="block small muted">{excluded.has(link.id) ? 'Left out. It stays as it is.' : `${link.by ?? 'Someone'}, as ${link.source}${typeof link.confidence === 'number' ? `, confidence ${Math.round(link.confidence * 100)}%` : ''}${item.draft ? ', in a draft' : ''}`}</span>
                  </span>
                </label>
              </li>
            )))}
          </ul>
        </section>
      ))}
      <form className="form" onSubmit={(event) => { event.preventDefault(); void apply(); }}>
        <label>Why<span className="small muted"> Kept with each of them.</span><input value={reason} onChange={(event) => setReason(event.target.value)} placeholder={disposition === 'accept' ? 'Optional' : 'What is wrong with them'} /></label>
        <ErrorNote error={action.error} />
        <div className="row">
          <button className="btn primary" disabled={!included.length || action.busy}>{disposition === 'accept' ? 'Accept' : 'Reject'} {included.length}</button>
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}

function ChangeRow({ change, onChanged }: { change: QueueChange; onChanged: () => void }) {
  const plan = usePlan();
  const action = useAction();
  const [asking, setAsking] = useState(false);
  const mayApprove = plan.can('author', 'coordinator', 'reviewer');
  const detail = action.error?.detail ?? {};
  const inTheWay: Finding[] = detail.blocking ?? detail.undisposed ?? [];
  const approve = () => action.run(async () => { await write('approve', { change: change.id, verdict: 'approve' }); onChanged(); });
  const commit = () => action.run(async () => { await write('commit_change', { change: change.id }); say(`${change.title}: done.`, 'done'); onChanged(); });
  return (
    <li className="inbox-row" tabIndex={0} data-inbox-row data-href={change.scenes[0] ? href(`scene/${change.scenes[0]}`) : undefined}>
      <div className="inbox-main">
        <p><strong>{change.title}</strong> <span className="small muted">proposed by {change.by}, {when(change.at)}</span></p>
        <p className="small">
          {change.scenes.length ? <>Publishes {change.scenes.map((scene, index) => <span key={scene}>{index ? ', ' : ''}<a href={href(`scene/${scene}`)}>{plan.sceneLabel(scene)}</a></span>)}. </> : 'Changes the plan. '}
          {change.impact ? `${plural(change.impact.new, 'finding')} would be new, ${change.impact.resolved} resolved.${change.impact.needs_review.length ? ` ${change.impact.needs_review.map((scene) => plan.sceneLabel(scene)).join(', ')} would need another look.` : ''}` : ''}
        </p>
        <p className="small">
          {change.approvals.length ? change.approvals.map((approval, index) => <span key={index}><Tag kind={approval.verdict === 'approve' ? 'good' : 'bad'}>{approval.verdict === 'approve' ? 'approved' : 'changes asked'}</Tag> by {approval.by}{approval.note ? `: ${approval.note}` : ''} </span>) : <span className="muted">No verdict yet. A draft by an agent needs {plural(plan.project?.policy.approvals ?? 1, 'approval')}.</span>}
        </p>
        {action.error ? (
          <div className="note note-bad" role="alert">
            <p>{action.error.message}</p>
            {inTheWay.length ? (
              <ul className="plain-list">
                {inTheWay.map((finding) => (
                  <li key={finding.key}>
                    <p><Outcome outcome={finding.outcome} /> <a href={href(`scene/${finding.scene}`, { item: finding.item })}>{finding.item ? `Item ${finding.item}` : finding.rule}</a>: {finding.message}</p>
                    <FindingActions finding={finding} change={change.id} onChanged={() => action.clear()} />
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        {asking ? <ReasonForm label="What should change?" verb="Ask for changes" busy={action.busy} onCancel={() => setAsking(false)} onSubmit={(note) => void action.run(async () => { await write('approve', { change: change.id, verdict: 'request_changes', note }); setAsking(false); onChanged(); })} /> : null}
      </div>
      {mayApprove && !asking ? (
        <div className="inbox-actions">
          <button className="btn small" disabled={action.busy} onClick={() => void approve()}>Approve</button>
          <button className="btn small quiet" disabled={action.busy} onClick={() => setAsking(true)}>Ask for changes…</button>
          <button className="btn small primary" disabled={action.busy} onClick={() => void commit()}>{change.scenes.length ? 'Publish' : 'Commit'}</button>
        </div>
      ) : null}
    </li>
  );
}

function FindingRow({ finding, onChanged }: { finding: Finding; onChanged: () => void }) {
  const plan = usePlan();
  const [open, setOpen] = useState(false);
  const to = finding.scene ? href(`scene/${finding.scene}`, { item: finding.item ?? finding.key }) : undefined;
  return (
    <li className="inbox-row" tabIndex={0} data-inbox-row data-href={to}>
      <div className="inbox-main">
        <p>
          <Outcome outcome={finding.outcome} waived={Boolean(finding.waiver)} /> <Tag>{SEVERITY_WORDS[finding.severity]}</Tag>{' '}
          {to ? <a href={to}>{plan.sceneLabel(finding.scene)}{finding.item ? `, item ${finding.item}` : ''}</a> : null} <span className="small muted">{finding.rule} · {finding.basis} check</span>
        </p>
        <p>{finding.message}</p>
        {finding.waiver && !open ? <p className="small muted">{finding.waiver.disposition === 'note' ? 'Noted' : 'Waived'} by {finding.waiver.by}: “{finding.waiver.reason}”</p> : null}
        {open ? <FindingActions finding={finding} onChanged={onChanged} /> : null}
      </div>
      <div className="inbox-actions">
        <button className="btn small quiet" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? 'Close' : finding.waiver ? 'Decision…' : 'Decide…'}</button>
      </div>
    </li>
  );
}

function EditorialRow({ item, onChanged }: { item: QueueItem; onChanged: () => void }) {
  const plan = usePlan();
  const action = useAction();
  const [verdict, setVerdict] = useState<'pass' | 'concern' | 'fail' | null>(null);
  const finding = item.finding!;
  const to = href(`scene/${item.scene}`, { item: finding.item });
  return (
    <li className="inbox-row" tabIndex={0} data-inbox-row data-href={to}>
      <div className="inbox-main">
        <p><Tag>editorial</Tag> <a href={to}>{plan.sceneLabel(item.scene)}</a></p>
        <p className="serif">{String(finding.expected ?? finding.message)}</p>
        <p className="small muted">Only a person can judge this. Read the scene, then say whether it does.</p>
        {verdict ? <ReasonForm label="Why, for whoever revises" verb="File verdict" busy={action.busy} onCancel={() => setVerdict(null)} onSubmit={(text) => void action.run(async () => { await write('file_report', { kind: 'editorial', scene: item.scene, item: finding.item, verdict, text }); setVerdict(null); onChanged(); })} /> : null}
        <ErrorNote error={action.error} />
      </div>
      {!verdict && plan.can('author', 'coordinator', 'reviewer') ? (
        <div className="inbox-actions">
          <button className="btn small" onClick={() => setVerdict('pass')}>It does</button>
          <button className="btn small" onClick={() => setVerdict('concern')}>Not quite</button>
          <button className="btn small" onClick={() => setVerdict('fail')}>It does not</button>
        </div>
      ) : null}
    </li>
  );
}

function LinkRow({ item, excluded, onToggle, onChanged, bulk }: { item: QueueItem; excluded: Set<string>; onToggle: (id: string) => void; onChanged: (changed: Changed[]) => void; bulk: boolean }) {
  const plan = usePlan();
  const action = useAction();
  const [rejecting, setRejecting] = useState(false);
  const links = item.links ?? [];
  const first = links[0]!;
  const ids = links.map((link) => link.id);
  const out = ids.every((id) => excluded.has(id));
  const review = (disposition: 'accept' | 'reject', which: string[], reason?: string) => action.run(async () => {
    const answer = await write<{ checks_changed: Changed[] }>('review_link', { links: which, disposition, ...(reason ? { reason } : {}) });
    setRejecting(false);
    onChanged(answer.checks_changed ?? []);
  });
  const mayReview = plan.can('author', 'coordinator', 'reviewer');
  // A connection whose passage was cut has no place to show, and cannot be accepted where it was.
  const gone = first.validity === 'deleted' || first.validity === 'dangling';
  const to = gone ? href(`scene/${item.scene}`, { rev: item.draft ? item.revision : undefined }) : linkHref(first, item.draft ? item.revision : undefined);
  return (
    <li className={`inbox-row ${out && bulk ? 'left-out' : ''}`} tabIndex={0} data-inbox-row data-href={to} data-toggle={bulk ? ids.join(' ') : undefined}>
      {bulk ? <input type="checkbox" className="inbox-check" checked={!out} onChange={() => ids.forEach((id) => onToggle(id))} aria-label={`Include in a review of all: ${words(first.relation)} ${first.target_name}`} /> : null}
      <div className="inbox-main">
        {gone ? <p className="serif">“{first.ranges.map((range) => range.quote).join(' … ')}” <span className="small muted">These words are no longer in the text.</span></p>
          : <p className="serif"><a className="excerpt" href={to} title="Open the scene at this passage"><Excerpt text={item.excerpt} /></a></p>}
        {item.kind === 'name' ? (
          <p>This name could be {links.map((link) => link.target_name).join(' or ')}. Until someone says which, it counts for neither.</p>
        ) : (
          <p><strong>{words(first.relation)} <a href={href(`plan/${first.target.split('#')[0]}`)}>{first.target_name}</a></strong>{first.detail ? <span className="muted">, {linkDetail(first, (id) => plan.name(id))}</span> : null} <ReviewTag link={first} /> {first.validity !== 'current' ? <ValidityTag link={first} /> : null}</p>
        )}
        {item.kind === 'recheck' ? <p className="small">{first.why ?? 'The words around it have changed since it was accepted.'} {gone ? 'It counts for nothing. If the text still says it elsewhere, connect that passage in the scene.' : 'It does not count until it is accepted again.'}</p> : null}
        {item.kind === 'proposed' ? links.map((link) => <p key={link.id} className="small muted">{provenance(link)}{link.note ? ` Note: ${link.note}` : ''}</p>) : null}
        <p className="small muted">{plan.sceneLabel(item.scene)}{item.draft ? ' · in a draft, not the published text' : ''}{links.length > 1 && item.kind !== 'name' ? ` · proposed ${links.length} times` : ''}</p>
        {rejecting ? <ReasonForm label="Why is this not so?" verb="Reject" required={false} busy={action.busy} onCancel={() => setRejecting(false)} onSubmit={(reason) => void review('reject', ids, reason)} /> : null}
        <ErrorNote error={action.error} />
      </div>
      {mayReview && !rejecting ? (
        <div className="inbox-actions">
          {item.kind === 'name' ? links.map((link) => <button key={link.id} className="btn small" disabled={action.busy} onClick={() => void review('accept', [link.id])}>It is {link.target_name}</button>) : (
            <>
              {gone ? <a className="btn small" href={to}>Open the scene</a> : <button className="btn small primary" disabled={action.busy} onClick={() => void review('accept', ids)}>{item.kind === 'recheck' ? 'Accept again' : 'Accept'}</button>}
              <button className="btn small" disabled={action.busy} onClick={() => setRejecting(true)}>Reject…</button>
            </>
          )}
        </div>
      ) : null}
    </li>
  );
}

interface Waiting { id: string; type: string; name: string | null; by: string[]; yours: boolean; print: string; reason?: string; gone?: string; was?: Record<string, unknown>; data: Record<string, unknown> }
/** Any field of a record, in words: names for ids, a line for each of several. */
function Shown({ value }: { value: unknown }) {
  const plan = usePlan();
  if (Array.isArray(value)) return <ul>{value.map((one, index) => <li key={index}><Shown value={one} /></li>)}</ul>;
  if (value && typeof value === 'object') return <>{Object.entries(value).filter(([, one]) => one !== null && one !== undefined).map(([key, one]) => <span key={key} className="look-part"><em>{words(key)}:</em> <Shown value={one} /></span>)}</>;
  if (typeof value === 'boolean') return <>{value ? 'yes' : 'no'}</>;
  return <>{typeof value === 'string' ? plan.name(value) || value : String(value)}</>;
}

/** What one agent put in the plan, for somebody else to read. */
function SecondLook({ onChanged }: { onChanged: () => void }) {
  const plan = usePlan();
  const action = useAction();
  const { data, reload } = useLoad<{ wanted: boolean; total: number; waiting: Waiting[] }>('second-look', () => call('second_look', { limit: 100 }));
  if (!data?.total) return null;
  const agree = ({ id, print }: Waiting) => action.run(async () => { await write('second_look', { records: [{ id, print }] }); reload(); onChanged(); });
  const may = plan.can('author', 'coordinator', 'reviewer');
  return (
    <section id="inbox-eyes">
      <h2>For a second pair of eyes <span className="count">{data.total}</span></h2>
      <p className="small muted">Parts of the plan that only the agent who made them has seen. A scene that rests on them is not published until somebody else agrees.</p>
      <ul className="plain-list inbox-list">{data.waiting.map((one) => (
        <li key={one.id} className="inbox-row">
          <details>
            <summary><strong>{one.name ?? String(one.data.finding ?? one.data.reason ?? one.id)}</strong> <span className="small muted">{words(one.type)}, by {one.by.join(', ')}{one.gone ? `, ${one.gone}` : ''}{one.reason ? `: ${one.reason}` : ''}</span></summary>
            <dl className="look small">{Object.entries(one.data).map(([key, value]) => <div key={key}><dt>{words(key)}</dt><dd><Shown value={value} />{one.was && key in one.was ? <span className="block muted">was: <Shown value={one.was[key]} /></span> : null}</dd></div>)}</dl>
          </details>
          {may ? <button className="btn small" disabled={action.busy} onClick={() => void agree(one)}>Agree</button> : null}
        </li>
      ))}</ul>
      <ErrorNote error={action.error} />
    </section>
  );
}

interface ReviewBlock { block: string; kind: string; name: string; flags: number; pieces: number; changed_by: string[]; problems?: Array<{ by: string; note: string }>; because?: string[]; far?: boolean; last_review: { by: string; at: number } | null; claimed_by?: string; yours?: boolean }
interface BlockText { question: string; how: string; read: Array<{ text: string; flag?: 'new' | 'changed' | 'gone'; by?: string[] }>; gone: Array<{ what: string; by: string[] }>; print: string | null; next_cursor?: string }
const BLOCK_WORDS: Record<string, string> = { filed: 'facts recorded', scene: 'scene against plan', facts: 'facts agree', ledger: 'general ledger', plan: 'facts against plan', dialogue: 'dialogue', seam: 'where scenes join', repeats: 'repetition', story: 'facts of the whole story', whole_plan: 'whole plan' };

async function readBlock(block: string): Promise<BlockText> {
  const all = await call<BlockText>('review_board', { block, limit: 400 });
  for (let next = all; next.next_cursor;) { next = await call<BlockText>('review_board', { block, limit: 400, cursor: next.next_cursor }); all.read.push(...next.read); all.print = next.print; }
  return all;
}

function BlockRow({ one, onChanged }: { one: ReviewBlock; onChanged: () => void }) {
  const plan = usePlan();
  const action = useAction();
  const [open, setOpen] = useState(false);
  const [wrong, setWrong] = useState(false);
  const [everything, setEverything] = useState(false);
  const [text, setText] = useState<BlockText | null>(null);
  const load = () => action.run(async () => { const all = await readBlock(one.block); setText(all); setEverything(all.read.length <= 60); setOpen(true); });
  const sign = (verdict: 'holds' | 'problem', note?: string) => action.run(async () => { await write('review_board', { block: one.block, print: text!.print, verdict, ...(note ? { note } : {}) }); onChanged(); });
  const may = plan.can('author', 'coordinator', 'reviewer');
  const shown = text?.read.filter((piece) => everything || piece.flag) ?? [];
  return (
    <li className="inbox-row" tabIndex={0} data-inbox-row>
      <div className="inbox-main">
        <p><Tag>{BLOCK_WORDS[one.kind] ?? one.kind}</Tag> <strong>{one.name}</strong> <span className="small muted">{plural(one.flags, 'flag')}{one.changed_by.length ? `, from ${one.changed_by.join(' and ')}` : ''}. {one.last_review ? `Last read by ${one.last_review.by}, ${when(one.last_review.at)}.` : 'Never read.'}{one.claimed_by ? ` ${one.yours ? 'You are' : `${one.claimed_by} is`} reading it.` : ''}</span></p>
        {one.because?.length ? <p className="small muted">{one.far ? 'A distant change to the plan: ' : 'Because: '}{one.because.join('; ')}.</p> : null}
        {one.problems?.map((problem, index) => <p key={index} className="small"><Tag kind="bad">problem</Tag> {problem.by}: {problem.note}</p>)}
        {open && text ? (
          <>
            <p>{text.question} <span className="small muted">{text.how}</span></p>
            <ul className="small">
              {shown.map((piece, index) => <li key={index}>{piece.flag ? <><Tag>{piece.flag}</Tag>{' '}</> : null}<span className="serif">{piece.text}</span>{piece.by?.length ? <span className="muted"> ({piece.by.join(', ')})</span> : null}</li>)}
              {text.gone.map((piece, index) => <li key={`gone${index}`}><Tag>gone</Tag> {piece.what}{piece.by.length ? <span className="muted"> ({piece.by.join(', ')})</span> : null}</li>)}
            </ul>
            <label className="check small"><input type="checkbox" checked={everything} onChange={(event) => setEverything(event.target.checked)} /> <span>Show all {text.read.length} parts, not only what changed</span></label>
            {wrong ? <ReasonForm label="What is wrong, and where?" verb="Report the problem" busy={action.busy} onCancel={() => setWrong(false)} onSubmit={(note) => void sign('problem', note)} /> : null}
          </>
        ) : null}
        <ErrorNote error={action.error} />
      </div>
      <div className="inbox-actions">
        {open && may && !wrong ? <><button className="btn small primary" disabled={action.busy} onClick={() => void sign('holds')}>It holds</button><button className="btn small quiet" disabled={action.busy} onClick={() => setWrong(true)}>Problem…</button></> : null}
        <button className="btn small quiet" aria-expanded={open} disabled={action.busy} onClick={() => (open ? setOpen(false) : void load())}>{open ? 'Close' : 'Read…'}</button>
      </div>
    </li>
  );
}

/** What has to be read again since something changed, in small blocks. */
function ReviewBoard({ onChanged }: { onChanged: () => void }) {
  const [kind, setKind] = useState('');
  const { data, reload } = useLoad<{ open: number; blocks: ReviewBlock[] }>('review-board', () => call('review_board', { limit: 200 }));
  if (!data?.open) return null;
  const kinds = [...new Set(data.blocks.map((one) => one.kind))];
  const blocks = data.blocks.filter((one) => !kinds.includes(kind) || one.kind === kind);
  return (
    <section id="inbox-board">
      <div className="section-head">
        <h2>To read again since something changed <span className="count">{data.open}</span></h2>
        <span className="grow" />
        <label className="small">Show <select value={kinds.includes(kind) ? kind : ''} onChange={(event) => setKind(event.target.value)}><option value="">everything</option>{kinds.map((one) => <option key={one} value={one}>{BLOCK_WORDS[one] ?? one}</option>)}</select></label>
      </div>
      <p className="small muted">A review is good until something under it changes. Agents take these too, except what they had a hand in themselves.</p>
      <ul className="plain-list inbox-list">{blocks.map((one) => <BlockRow key={one.block} one={one} onChanged={() => { reload(); onChanged(); }} />)}</ul>
      {data.open > data.blocks.length ? <p className="small muted">The first {data.blocks.length} are shown.</p> : null}
    </section>
  );
}

export function Inbox() {
  const plan = usePlan();
  const queue = useLoad<Queue>('queue', () => call('review_queue', { limit: 200 }));
  const findings = useLoad<{ findings: Finding[]; total: number }>('open-findings', () => call('validate', { limit: 200 }));
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [bulk, setBulk] = useState<{ disposition: 'accept' | 'reject'; scene?: string } | null>(null);
  const [changed, setChanged] = useState<Changed[] | null>(null);
  const toggle = (id: string): void => setExcluded((old) => { const next = new Set(old); if (next.has(id)) next.delete(id); else next.add(id); return next; });
  const reload = (): void => { queue.reload(); findings.reload(); };

  // j and k move between rows; Enter opens what the row is about; x leaves a proposed connection out of a review of all.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return;
      const rows = [...document.querySelectorAll<HTMLElement>('[data-inbox-row]')];
      const at = rows.indexOf(document.activeElement as HTMLElement);
      if (event.key === 'j' || event.key === 'k') {
        event.preventDefault();
        const next = rows[at === -1 ? 0 : Math.max(0, Math.min(rows.length - 1, at + (event.key === 'j' ? 1 : -1)))];
        next?.focus();
        next?.scrollIntoView({ block: 'nearest' });
      } else if (event.key === 'Enter' && at !== -1 && event.target === rows[at] && rows[at]!.dataset.href) {
        window.location.hash = rows[at]!.dataset.href!;
      } else if (event.key === 'x' && at !== -1 && rows[at]!.dataset.toggle) {
        for (const id of rows[at]!.dataset.toggle!.split(' ')) toggle(id);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  if (queue.error && !queue.data) return <main className="page"><ErrorNote error={queue.error as ApiError} onRetry={queue.reload} /></main>;
  if (!queue.data) return <main className="page"><Loading /></main>;

  const items = queue.data.items;
  const proposed = items.filter((item) => item.kind === 'proposed');
  const names = items.filter((item) => item.kind === 'name');
  const recheck = items.filter((item) => item.kind === 'recheck');
  const editorial = items.filter((item) => item.kind === 'editorial');
  const open = findings.data?.findings ?? [];
  const blocking = open.filter((finding) => finding.blocks);
  const undecided = open.filter((finding) => !finding.blocks && finding.severity === 'warning' && !finding.waiver);
  const waived = open.filter((finding) => finding.waiver);
  const rest = open.filter((finding) => !finding.blocks && !finding.waiver && finding.severity !== 'warning' && finding.rule !== 'EDIT-01');
  const proposedScenes = [...new Set(proposed.map((item) => item.scene))];
  const proposedLinks = proposed.flatMap((item) => item.links ?? []) as Link[];
  const interpret = proposed.length + names.length + recheck.length + editorial.length;
  const mayReview = plan.can('author', 'coordinator', 'reviewer');
  const nothing = !items.length && !queue.data.changes.length && !open.length;

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>Review inbox</h1>
          <p className="lede">What blocks publication, what needs interpretation and what can be waived?</p>
        </div>
      </header>
      <p className="inbox-sum">
        {([['blocks', blocking.length + queue.data.changes.length, 'in the way of publication'], ['interpret', interpret, 'to interpret'], ['waive', undecided.length, 'to decide or waive'], ['waived', waived.length, 'waived, still open']] as const).map(([id, count, label]) => (
          <button key={id} className="link-button" onClick={() => document.getElementById(`inbox-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><strong>{count}</strong> {label}</button>
        ))}
      </p>
      {nothing ? <Empty title="Nothing waits for review."><p>Proposed connections, unclear names, changes waiting for approval and open findings are listed here as they come.</p></Empty> : null}
      {changed ? (
        <div className="note note-good" role="status">
          <p><strong>Done.</strong> {changed.length ? `${plural(changed.length, 'check')} came out differently:` : 'No check came out differently.'}</p>
          {changed.length ? <ul>{changed.map((one) => <li key={one.key}><a href={href(`scene/${one.scene}`, { item: one.item })}>{plan.sceneLabel(one.scene)}{one.item ? `, item ${one.item}` : ''}</a>: <Outcome outcome={one.was ?? 'unknown'} /> became <Outcome outcome={one.now} /> {one.message}</li>)}</ul> : null}
          <button className="btn quiet small" onClick={() => setChanged(null)}>Dismiss</button>
        </div>
      ) : null}

      <section id="inbox-blocks">
        <h2>In the way of publication</h2>
        {queue.data.changes.length ? (
          <>
            <h3>Changes waiting <span className="count">{queue.data.changes.length}</span></h3>
            <ul className="plain-list inbox-list">{queue.data.changes.map((change) => <ChangeRow key={change.id} change={change} onChanged={reload} />)}</ul>
          </>
        ) : null}
        <h3>Findings that block <span className="count">{blocking.length}</span></h3>
        {blocking.length ? <ul className="plain-list inbox-list">{blocking.map((finding) => <FindingRow key={finding.key} finding={finding} onChanged={reload} />)}</ul> : <p className="muted">No finding blocks the published text.{queue.data.changes.length ? ' A change that is waiting may still have findings of its own; they show when it is published.' : ''}</p>}
        <ErrorNote error={findings.error} />
      </section>

      <section id="inbox-interpret">
        <h2>To interpret</h2>
        {!interpret ? <p className="muted">No connection, name or intention waits for a reviewer.</p> : null}
        {proposed.length ? (
          <>
            <div className="section-head">
              <h3>Proposed connections <span className="count">{proposedLinks.length}</span></h3>
              <span className="grow" />
              {mayReview ? (
                <>
                  <button className="btn small" onClick={() => setBulk({ disposition: 'accept' })}>Accept all…</button>
                  <button className="btn small quiet" onClick={() => setBulk({ disposition: 'reject' })}>Reject all…</button>
                </>
              ) : null}
            </div>
            <p className="small muted">A writer or a model said these passages mean something for the plan. None counts as evidence until accepted. Untick one, or press <kbd>x</kbd> on it, to leave it out of a review of all; you see the whole scope before anything is applied.</p>
            {proposedScenes.map((scene) => (
              <div key={scene}>
                <div className="section-head sub">
                  <h4><a href={href(`scene/${scene}`)}>{plan.sceneLabel(scene)}</a></h4>
                  <span className="grow" />
                  {mayReview && proposedScenes.length > 1 ? <button className="btn small quiet" onClick={() => setBulk({ disposition: 'accept', scene })}>Accept this scene’s…</button> : null}
                </div>
                <ul className="plain-list inbox-list">{proposed.filter((item) => item.scene === scene).map((item) => <LinkRow key={item.links![0]!.id} item={item} excluded={excluded} onToggle={toggle} bulk={mayReview} onChanged={(list) => { setChanged(list); reload(); }} />)}</ul>
              </div>
            ))}
          </>
        ) : null}
        {names.length ? (
          <>
            <h3>Names that could be several things <span className="count">{names.length}</span></h3>
            <ul className="plain-list inbox-list">{names.map((item) => <LinkRow key={item.links![0]!.id} item={item} excluded={excluded} onToggle={toggle} bulk={false} onChanged={(list) => { setChanged(list); reload(); }} />)}</ul>
          </>
        ) : null}
        {recheck.length ? (
          <>
            <h3>Accepted once, changed since <span className="count">{recheck.length}</span></h3>
            <ul className="plain-list inbox-list">{recheck.map((item) => <LinkRow key={item.links![0]!.id} item={item} excluded={excluded} onToggle={toggle} bulk={false} onChanged={(list) => { setChanged(list); reload(); }} />)}</ul>
          </>
        ) : null}
        {editorial.length ? (
          <>
            <h3>Editorial intentions <span className="count">{editorial.length}</span></h3>
            <ul className="plain-list inbox-list">{editorial.map((item) => <EditorialRow key={item.finding!.key} item={item} onChanged={reload} />)}</ul>
          </>
        ) : null}
      </section>

      {queue.data.reread?.length ? (
        <section id="inbox-reread">
          <h2>To read again <span className="count">{queue.data.reread.length}</span></h2>
          <p className="small muted">Published scenes that do not hold any more, mostly because something before them changed.</p>
          <ul className="plain-list inbox-list">{queue.data.reread.map((one) => <li key={one.scene} className="inbox-row"><div className="inbox-main"><a href={href(`scene/${one.scene}`)}><strong>{plan.sceneLabel(one.scene)}</strong></a><ul className="small">{one.because.map((why, index) => <li key={index}>{why}</li>)}</ul></div></li>)}</ul>
        </section>
      ) : null}
      <ReviewBoard onChanged={reload} />
      <SecondLook onChanged={reload} />

      <section id="inbox-waive">
        <h2>To decide or waive</h2>
        <p className="small muted">A warning does not block, but it needs a decision with a reason before a draft is approved. Waiving never turns a finding into a pass.</p>
        {undecided.length ? <ul className="plain-list inbox-list">{undecided.map((finding) => <FindingRow key={finding.key} finding={finding} onChanged={reload} />)}</ul> : <p className="muted">No warning is without a decision.</p>}
        {rest.length ? (
          <>
            <h3>For information <span className="count">{rest.length}</span></h3>
            <ul className="plain-list inbox-list">{rest.map((finding) => <FindingRow key={finding.key} finding={finding} onChanged={reload} />)}</ul>
          </>
        ) : null}
      </section>

      <section id="inbox-waived">
        <h2>Waived, still open <span className="count">{waived.length}</span></h2>
        {waived.length ? <ul className="plain-list inbox-list">{waived.map((finding) => <FindingRow key={finding.key} finding={finding} onChanged={reload} />)}</ul> : <p className="muted">Nothing is waived.</p>}
      </section>

      {bulk ? (
        <BulkReview
          disposition={bulk.disposition} items={proposed.filter((item) => !bulk.scene || item.scene === bulk.scene)} excluded={excluded} onToggle={toggle} onClose={() => setBulk(null)}
          onDone={(list) => { setBulk(null); setExcluded(new Set()); setChanged(list); reload(); }}
        />
      ) : null}
    </main>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, call, say, useLoad, write } from './api';
import { ContractEditor } from './ContractEditor';
import { EvidencePane, SignDialog } from './Evidence';
import { BASIS_WORDS, SECTION_WORDS, SEVERITY_WORDS, go, href, isTyping, itemWords, parsePassage, passageParam, plural, rangeFits, useRoute, when, words, type Params } from './lib';
import { Prose, ProseEditor, focusLink, stepPassage, type Passage } from './Prose';
import { ScenePointsNote } from './Points';
import type { CompareAnswer, CoverageItem, Finding, Link, SceneAnswer, SceneCoverageAnswer } from './types';
import { Empty, ErrorNote, FindingActions, FindingFacts, Loading, Outcome, ReasonForm, StateTag, Tag, useAction, usePlan } from './ui';

interface Proposed {
  change: string;
  head?: string;
  impact?: {
    findings: { new: Finding[]; resolved: Array<{ key: string; rule: string; scene?: string; message: string }> };
    scenes: Array<{ scene: string; connections: { kept: number; moved: number; stale: string[]; lost: string[]; ambiguous: string[] } }>;
    needs_review: string[];
    assignments: Array<{ id: string; actor: string; scope: string[] }>;
  };
}

/** A row of the left pane: a contract item with its result, or a finding that belongs to no item. */
interface Row { id: string; finding: Finding; item?: CoverageItem }

export function SceneWorkspace({ sceneId }: { sceneId: string }) {
  const route = useRoute();
  const plan = usePlan();
  const params = route.params;
  const rev = params.rev;
  const mode = params.view;
  const overlays = params.marks !== 'off';
  const setParams = (change: Params, replace = true): void => go(`scene/${sceneId}`, { ...params, ...change }, replace);

  const scene = useLoad<SceneAnswer>(`scene/${sceneId}/${rev ?? ''}`, () => call('read_scene', { scene: sceneId, links: true, layout: true, ...(rev ? { revision: rev } : {}) }));
  const coverage = useLoad<SceneCoverageAnswer>(`coverage/${sceneId}/${rev ?? ''}`, () => call('get_coverage', { scene: sceneId, ...(rev ? { revision: rev } : {}) }));
  const open = useLoad<{ findings: Finding[] }>(`open/${sceneId}/${rev ?? ''}`, () => call('validate', { scenes: [sceneId], limit: 200, ...(rev ? { revision: rev } : {}) }));

  const data = scene.data;
  const revision = data?.revision ?? null;
  const published = revision ? revision.published : !rev;
  const links = useMemo(() => data?.links ?? [], [data]);
  const blocks = data?.blocks ?? [];
  const frames = data?.scene.frames ?? [];

  const rows = useMemo<Row[]>(() => {
    const items = (coverage.data?.items ?? []).map((item) => ({ id: item.item ?? item.key, finding: item as Finding, item }));
    const keys = new Set((coverage.data?.items ?? []).map((item) => item.key));
    return [...items, ...(open.data?.findings ?? []).filter((finding) => !keys.has(finding.key)).map((finding) => ({ id: finding.key, finding }))];
  }, [coverage.data, open.data]);
  const selectedRow = rows.find((row) => row.id === params.item);

  const linkById = useMemo(() => new Map(links.map((link) => [link.id, link])), [links]);
  const fits = (link: Link | undefined): link is Link => Boolean(link && link.ranges.some((range) => { const block = blocks.find((one) => one.id === range.block); return block && rangeFits(block.text, range); }));
  const picked = fits(linkById.get(params.link ?? '')) ? linkById.get(params.link!)! : undefined;
  const selection: Passage | null = parsePassage(params.sel) ?? (picked ? picked.ranges[0]! : null);

  const active = useMemo(() => {
    const ids = new Set<string>();
    for (const evidence of selectedRow?.finding.evidence ?? []) if (evidence.link) ids.add(evidence.link);
    if (params.link) ids.add(params.link);
    return ids;
  }, [selectedRow, params.link]);
  const activeBlocks = useMemo(() => new Set((selectedRow?.finding.evidence ?? []).filter((one) => !one.link && one.block).map((one) => one.block!)), [selectedRow]);
  const shown = useMemo(() => new Set(overlays ? links.filter((link) => link.review !== 'rejected' && link.validity !== 'deleted' && link.validity !== 'dangling').map((link) => link.id) : []), [links, overlays]);

  const [tab, setTab] = useState<'contract' | 'text' | 'evidence'>('text');
  const [signing, setSigning] = useState(false);
  const [editingContract, setEditingContract] = useState(false);
  const save = useAction();
  const publish = useAction();
  const [proposed, setProposed] = useState<Proposed | null>(null);
  const [done, setDone] = useState<{ label: string; needs_review: string[]; assignments: Array<{ id: string; actor: string }> } | null>(null);

  const reloadAll = (): void => { scene.reload(); coverage.reload(); open.reload(); };
  const selectItem = (id: string | undefined): void => setParams({ item: id, sel: undefined, link: undefined });
  const selectPassage = (passage: Passage | null, link?: string): void => {
    setParams({ sel: passage ? passageParam(passage) : undefined, link: passage ? link : undefined });
    if (passage) setTab('evidence');
  };
  const showEvidence = (row: Row): void => {
    const ids = row.finding.evidence.map((one) => one.link).filter((id): id is string => Boolean(id));
    setTab('text');
    // The text pane may have been hidden; wait for it to be drawn.
    window.setTimeout(() => { if (!focusLink(ids)) { const block = row.finding.evidence.find((one) => one.block)?.block; document.querySelector(`[data-block="${block}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }); } }, 30);
  };

  const order = plan.scenes.map((one) => one.id);
  const at = order.indexOf(sceneId);
  const neighbour = (step: number): string | undefined => order[at + step];

  // ---- keys ----
  const keys = useRef<(event: KeyboardEvent) => void>(() => undefined);
  keys.current = (event) => {
    if (event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return;
    if (event.key === 'Escape') {
      if (isTyping(event.target)) return;
      if (mode === 'read') setParams({ view: undefined });
      else if (selection) selectPassage(null);
      else if (params.item) selectItem(undefined);
      return;
    }
    if (isTyping(event.target) || mode === 'edit') return;
    const inList = Boolean((event.target as HTMLElement | null)?.closest?.('.contract-list'));
    const step = event.key === 'j' || (inList && event.key === 'ArrowDown') ? 1 : event.key === 'k' || (inList && event.key === 'ArrowUp') ? -1 : 0;
    if (step && rows.length && mode !== 'read') {
      event.preventDefault();
      const now = rows.findIndex((row) => row.id === params.item);
      const next = rows[now === -1 ? (step === 1 ? 0 : rows.length - 1) : (now + step + rows.length) % rows.length]!;
      selectItem(next.id);
      setTab('contract');
      window.setTimeout(() => document.querySelector<HTMLElement>(`[data-row="${CSS.escape(next.id)}"]`)?.focus(), 0);
      return;
    }
    const onControl = Boolean((event.target as HTMLElement | null)?.closest?.('a, button:not([data-row]), mark, select, summary'));
    if (event.key === 'Enter' && selectedRow && !onControl && mode !== 'read') { event.preventDefault(); showEvidence(selectedRow); return; }
    if (event.key === 'n' || event.key === 'p') { if (mode !== 'read') { event.preventDefault(); setTab('text'); window.setTimeout(() => stepPassage(event.key === 'n' ? 1 : -1), 30); } return; }
    if (event.key === 'a') setParams({ marks: overlays ? 'off' : undefined });
    else if (event.key === 'r') setParams({ view: mode === 'read' ? undefined : 'read' });
    else if (event.key === 'e' && mode !== 'read') { event.preventDefault(); setParams({ view: 'edit', sel: undefined, link: undefined }); } else if (event.key === '[' && neighbour(-1)) go(`scene/${neighbour(-1)}`, { b: params.b, view: mode === 'read' ? 'read' : undefined });
    else if (event.key === ']' && neighbour(1)) go(`scene/${neighbour(1)}`, { b: params.b, view: mode === 'read' ? 'read' : undefined });
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => keys.current(event);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // A connection named in the address is brought into view once the text is there.
  const scrolled = useRef('');
  useEffect(() => {
    const wanted = `${params.link ?? ''}|${params.sel ?? ''}`;
    if (!data || mode === 'read' || mode === 'edit' || wanted === '|' || scrolled.current === wanted) return;
    scrolled.current = wanted;
    const target = document.querySelector('.prose .picked') ?? (selection ? document.querySelector(`[data-block="${selection.block}"]`) : null);
    target?.scrollIntoView({ block: 'center' });
  }, [data, params.link, params.sel, mode, selection]);

  // ---- saving and publishing ----
  const saveDraft = (edited: Array<{ id?: string; text: string; frame?: string }>, note: string) => save.run(async () => {
    const answer = await write<{ revision: string; label: string; unchanged?: boolean; checks?: { blocking: number; fail: number; unknown: number }; connections?: { stale: string[]; lost: string[]; ambiguous: string[] } }>('submit_draft', { scene: sceneId, blocks: edited, ...(revision ? { base: revision.id } : {}), ...(note ? { note } : {}) });
    if (answer.unchanged) { say('Nothing changed, so no draft was made.'); setParams({ view: undefined }); return; }
    const off = (answer.connections?.stale.length ?? 0) + (answer.connections?.lost.length ?? 0) + (answer.connections?.ambiguous.length ?? 0);
    say(`Draft ${answer.label} is saved. Nothing is published.${off ? ` ${plural(off, 'connection')} of the published text ${off === 1 ? 'does' : 'do'} not hold in it.` : ''}`, 'done');
    setProposed(null);
    publish.clear();
    setParams({ view: undefined, rev: answer.revision, sel: undefined, link: undefined }, false);
  });

  const commit = (change: Proposed) => publish.run(async () => {
    const answer = await write<{ published: Array<{ label: string }>; needs_review: string[]; assignments_to_reconcile: Array<{ id: string; actor: string }> }>('commit_change', { change: change.change, ...(change.head ? { expected_head: change.head } : {}) });
    setProposed(null);
    setDone({ label: answer.published[0]?.label ?? '', needs_review: answer.needs_review ?? [], assignments: answer.assignments_to_reconcile ?? [] });
    setParams({ rev: undefined, sel: undefined, link: undefined, view: undefined }, false);
  });
  const startPublish = () => publish.run(async () => {
    if (!revision) return;
    setDone(null);
    // The change is proposed first, so that a finding in its way can be waived for exactly this change.
    const made = proposed ?? await write<Proposed>('propose_change', { scene: sceneId, revision: revision.id, title: `Publish ${data?.scene.title ?? sceneId} ${revision.label}` });
    setProposed(made);
    await commit(made);
  });

  if (scene.error && !data) {
    return (
      <main className="page">
        <ErrorNote error={scene.error} onRetry={scene.reload} />
        {rev ? <p><a href={href(`scene/${sceneId}`)}>Open the published text of this scene</a></p> : <p><a href={href('')}>Back to the overview</a></p>}
      </main>
    );
  }
  if (!data) return <main className="page"><Loading what="Opening the scene" /></main>;

  const title = data.scene.title ?? sceneId;
  const chapter = plan.project?.chapters.find((one) => one.id === data.scene.chapter);

  if (mode === 'read') {
    return (
      <main className="reading">
        <p className="reading-leave"><a href={href(`scene/${sceneId}`, { ...params, view: undefined })}>Leave reading mode</a> <kbd>Esc</kbd></p>
        <article className="reading-page">
          {chapter?.title ? <p className="reading-chapter">{chapter.title}</p> : null}
          <h1>{title}</h1>
          {blocks.length ? <Prose blocks={blocks} links={[]} shown={new Set()} active={new Set()} activeBlocks={new Set()} selection={null} onSelect={() => undefined} frames={frames} plain layout={data.layout} /> : <p className="muted">This scene has no text yet.</p>}
          <nav className="reading-nav" aria-label="Scenes">
            {neighbour(-1) ? <a href={href(`scene/${neighbour(-1)}`, { view: 'read' })}>← {plan.sceneLabel(neighbour(-1))}</a> : <span />}
            {neighbour(1) ? <a href={href(`scene/${neighbour(1)}`, { view: 'read' })}>{plan.sceneLabel(neighbour(1))} →</a> : <span />}
          </nav>
        </article>
      </main>
    );
  }

  const summary = coverage.data;
  const drafts = data.drafts ?? [];
  const canWrite = plan.can('author', 'coordinator', 'writer');
  const canPlan = plan.can('author', 'coordinator', 'planner');
  const canReview = plan.can('author', 'coordinator', 'reviewer');
  // Findings that belong to no contract item can block as well, so the count is taken over all of them.
  const blockingNow = rows.filter((row) => row.finding.blocks).length;
  const itemRows = rows.filter((row) => row.item);
  const otherRows = rows.filter((row) => !row.item);
  const sections = ['entry', 'required', 'exit', 'prohibited'].map((section) => ({ section, rows: itemRows.filter((row) => (row.item!.definition?.section ?? 'required') === section) })).filter((group) => group.rows.length);

  const rowView = (row: Row) => {
    const { finding, item } = row;
    const isSelected = params.item === row.id;
    const definition = item?.definition;
    return (
      <li key={row.id} className={`contract-item ${isSelected ? 'selected' : ''}`}>
        <button className="contract-row" data-row={row.id} aria-expanded={isSelected} onClick={() => selectItem(isSelected ? undefined : row.id)}>
          <span className="item-id" aria-hidden="true">{item ? definition?.id ?? item.item : '\u2013'}</span>
          <span className="item-text">
            <span className="item-title">{definition?.rationale ?? (definition ? itemWords(definition, (id) => plan.name(id)) : finding.message)}</span>
            {definition?.rationale ? <span className="item-sub">{itemWords(definition, (id) => plan.name(id))}</span> : null}
            <span className="item-meta"><Outcome outcome={finding.outcome} waived={Boolean(finding.waiver)} /> {item ? '' : `${finding.rule} · `}{words(finding.basis)} check · {SEVERITY_WORDS[finding.severity]}{finding.blocks ? ' now' : ''}</span>
          </span>
        </button>
        {isSelected ? (
          <div className="item-detail">
            <p>{finding.message}</p>
            <FindingFacts finding={finding} />
            <p className="small muted">Basis: {BASIS_WORDS[finding.basis]}.{finding.outcome === 'unknown' ? ' Unknown means the evidence is missing or no longer holds. It is not a fail.' : ''}</p>
            <div className="row">
              {finding.evidence.some((one) => one.link || one.block) ? <button className="btn small" onClick={() => showEvidence(row)}>Show in the text <kbd>Enter</kbd></button> : null}
              {finding.actions.includes('correct_prose') && canWrite && mode !== 'edit' ? <button className="btn small quiet" onClick={() => setParams({ view: 'edit', sel: undefined, link: undefined })}>Correct the text</button> : null}
              {finding.actions.includes('propose_plan_change') && finding.target ? <a className="btn small quiet" href={href(`plan/${finding.target}`)}>Open {plan.name(finding.target)} in the plan</a> : null}
            </div>
            {definition?.predicate === 'editorial' && canReview && published ? <EditorialVerdict sceneId={sceneId} item={row.id} onDone={reloadAll} /> : null}
            {published || proposed ? <FindingActions finding={finding} change={!published ? proposed?.change : undefined} onChanged={reloadAll} />
              : finding.outcome !== 'pass' && finding.outcome !== 'not_applicable' ? <p className="small muted">To waive a finding of a draft, choose Publish first. The decision is then recorded for exactly that change.</p> : null}
          </div>
        ) : null}
      </li>
    );
  };

  return (
    <main className="workspace" data-tab={tab}>
      <div className="workspace-tabs" role="tablist" aria-label="Panes">
        {(['contract', 'text', 'evidence'] as const).map((one) => <button key={one} role="tab" aria-selected={tab === one} className="tab" onClick={() => setTab(one)}>{one === 'contract' ? `Contract${summary ? ` (${summary.pass}/${summary.items.length})` : ''}` : one === 'text' ? 'Text' : 'Evidence'}</button>)}
      </div>

      <aside className="pane pane-contract" aria-label="Contract">
        <div className="pane-body">
          <header className="pane-head">
            <h2>Contract</h2>
            {canPlan ? <button className="btn quiet small" onClick={() => setEditingContract(true)}>{data.contract ? 'Edit' : 'Write one'}</button> : null}
          </header>
          {summary && summary.items.length ? (
            <p className="tally" aria-label="Results">
              <Outcome outcome="pass" /> {summary.pass} <Outcome outcome="fail" /> {summary.fail} <Outcome outcome="unknown" /> {summary.unknown}
              {summary.not_applicable ? <> <Outcome outcome="not_applicable" /> {summary.not_applicable}</> : null}
            </p>
          ) : null}
          {rows.length ? <p className={blockingNow ? 'verdict verdict-blocked' : 'verdict'}>{blockingNow ? `${plural(blockingNow, 'finding')} ${blockingNow === 1 ? 'blocks' : 'block'} approval${published ? '' : ' of this draft'}.` : `Nothing blocks approval${published ? '' : ' of this draft'}.`}</p> : null}
          {!published ? <p className="small muted">Worked out as if this draft were the published text.</p> : null}
          <ErrorNote error={coverage.error} onRetry={coverage.reload} />
          {!data.contract && coverage.data ? <Empty title="This scene has no contract."><p>A contract lists what the scene must do. Each item is then checked against the text and its connections.</p></Empty> : null}
          <div className="contract-list">
            {sections.map((group) => (
              <section key={group.section}>
                {sections.length > 1 || group.section !== 'required' ? <h3>{SECTION_WORDS[group.section]}</h3> : null}
                <ul className="plain-list">{group.rows.map(rowView)}</ul>
              </section>
            ))}
            {otherRows.length ? (
              <section>
                <h3>Other findings <span className="count">{otherRows.length}</span></h3>
                <ul className="plain-list">{otherRows.map(rowView)}</ul>
              </section>
            ) : null}
          </div>
          <ScenePointsNote sceneId={sceneId} revision={rev} />
          {data.contract?.freedoms.length ? <section><h3>Left to the writer</h3><ul>{data.contract.freedoms.map((text, index) => <li key={index}>{text}</li>)}</ul></section> : null}
          {data.contract?.cast ? (
            <section>
              <h3>Cast</h3>
              {data.contract.cast.expected?.length ? <p className="small">Expected: {data.contract.cast.expected.map((id) => plan.name(id)).join(', ')}.</p> : null}
              {data.contract.cast.forbidden?.length ? <p className="small">Must not appear: {data.contract.cast.forbidden.map((id) => plan.name(id)).join(', ')}.</p> : null}
              {data.contract.cast.closed ? <p className="small">Nobody else may appear.</p> : null}
            </section>
          ) : null}
          {canReview && published && revision ? (
            <section>
              <button className="btn small" onClick={() => setSigning(true)}>Sign a review…</button>
              <p className="small muted">For what only a person can know: that the cast is complete, or that a reader would not learn the secret.</p>
            </section>
          ) : null}
        </div>
      </aside>

      <section className="pane pane-text" aria-label="Text">
        <header className="scene-head">
          <p className="scene-where">
            {neighbour(-1) ? <a href={href(`scene/${neighbour(-1)}`)} title="Scene before ([)" aria-label={`Scene before: ${plan.sceneLabel(neighbour(-1))}`}>←</a> : null}
            <span>{chapter?.title ? `${chapter.title} · ` : ''}Scene {at + 1} of {order.length}</span>
            {neighbour(1) ? <a href={href(`scene/${neighbour(1)}`)} title="Scene after (])" aria-label={`Scene after: ${plan.sceneLabel(neighbour(1))}`}>→</a> : null}
          </p>
          <h1>{title}</h1>
          <p className="scene-meta">
            {data.scene.pov ? <>Told by {plan.name(data.scene.pov)} · </> : null}
            {data.scene.location ? <>{plan.name(data.scene.location)} · </> : null}
            {plural(data.words, 'word')} · {data.format === 'script' ? <>script{data.pages ? `, about ${plural(data.pages, 'page')}` : ''} · </> : null}<StateTag state={data.scene.state} />
          </p>
          <div className="scene-tools">
            {revision || drafts.length ? (
              <select aria-label="Which revision of the scene is shown" value={rev && !published ? rev : ''} onChange={(event) => { setProposed(null); publish.clear(); setParams({ rev: event.target.value || undefined, sel: undefined, link: undefined, view: undefined }, false); }}>
                <option value="">{published && revision ? `${revision.label}, published` : 'Published text'}</option>
                {!published && revision && !drafts.some((draft) => draft.id === revision.id) ? <option value={revision.id}>{revision.label}, by {revision.by}</option> : null}
                {drafts.map((draft) => <option key={draft.id} value={draft.id}>{draft.label}, draft by {draft.by}, {when(draft.at)}</option>)}
              </select>
            ) : null}
            <label className="check small"><input type="checkbox" checked={overlays} onChange={() => setParams({ marks: overlays ? 'off' : undefined })} /> Highlights</label>
            <a className="btn small quiet" href={href(`scene/${sceneId}`, { ...params, view: 'read', sel: undefined, link: undefined })}>Reading mode</a>
            {revision?.parent || drafts.length ? <a className="btn small quiet" href={href(`compare/${sceneId}`, { to: published ? undefined : revision?.id })}>Compare</a> : null}
            {canPlan && mode !== 'edit' && !blocks.length ? <button className="btn small quiet" disabled={save.busy} onClick={() => void save.run(() => write('put_records', { records: [{ id: sceneId, format: data.format === 'script' ? 'prose' : 'script' }], reason: 'Changed how the scene is written' }))}>{data.format === 'script' ? 'Write as prose instead' : 'Write as a script instead'}</button> : null}
            {canWrite && mode !== 'edit' ? <button className="btn small" onClick={() => setParams({ view: 'edit', sel: undefined, link: undefined })}>{blocks.length ? 'Edit' : 'Write'}</button> : null}
          </div>
        </header>

        {!published && revision ? (
          <DraftBar sceneId={sceneId} revision={revision} canPublish={canWrite || canReview} busy={publish.busy} onPublish={() => void startPublish()} />
        ) : null}
        {publish.error && proposed ? <Refusal error={publish.error} proposed={proposed} sceneId={sceneId} busy={publish.busy} onRetry={() => void commit(proposed)} onShow={(finding) => selectItem(finding.item ?? finding.key)} onChanged={reloadAll} onDismiss={() => publish.clear()} /> : <ErrorNote error={publish.error} />}
        {done ? (
          <div className="note note-good" role="status">
            <p><strong>Published as {done.label}.</strong> {done.needs_review.length ? `Because of it, ${done.needs_review.length === 1 ? 'another scene needs' : 'other scenes need'} another look:` : 'No other scene is affected.'}</p>
            {done.needs_review.length ? <ul>{done.needs_review.map((id) => <li key={id}><a href={href(`scene/${id}`)}>{plan.sceneLabel(id)}</a></li>)}</ul> : null}
            {done.assignments.length ? <p>Work in progress that read this scene: {done.assignments.map((one) => one.actor).join(', ')}. <a href={href('board')}>See the board.</a></p> : null}
            <button className="btn quiet small" onClick={() => setDone(null)}>Dismiss</button>
          </div>
        ) : null}
        <ErrorNote error={save.error} />

        {mode === 'edit' ? (
          <ProseEditor key={revision?.id ?? 'new'} blocks={blocks} frames={frames} busy={save.busy} script={data.format === 'script'} onSave={(edited, note) => void saveDraft(edited, note)} onCancel={() => setParams({ view: undefined })} />
        ) : blocks.length ? (
          <Prose blocks={blocks} links={links} shown={shown} active={active} activeBlocks={activeBlocks} selection={selection} onSelect={(passage) => selectPassage(passage)} frames={frames} layout={data.layout} />
        ) : (
          <Empty title="This scene has no text yet.">
            {drafts.length ? <p>There {drafts.length === 1 ? 'is a draft' : `are ${drafts.length} drafts`} of it. <a href={href(`scene/${sceneId}`, { rev: drafts[0]!.id })}>Open the latest draft</a>.</p> : null}
            {canWrite ? <p><button className="btn primary" onClick={() => setParams({ view: 'edit' })}>Write it here</button></p> : null}
            <p className="small muted">An agent can also draft it: claim the scene, get its context, submit a draft.</p>
          </Empty>
        )}
        {mode !== 'edit' && blocks.length ? <p className="prose-foot small muted">{overlays ? 'Underlined words are connected to the plan. A dashed line waits for review; a wavy one no longer holds.' : 'Highlights are off.'} Press <kbd>?</kbd> for the keys.</p> : null}
      </section>

      <aside className="pane pane-evidence" aria-label="Evidence">
        <EvidencePane
          sceneId={sceneId} revisionId={revision?.id ?? null} published={published} blocks={blocks} links={links} frames={frames} coverage={coverage.data?.items ?? []}
          selection={mode === 'edit' ? null : selection} selectedLink={params.link} item={selectedRow?.item}
          onSelectItem={(id) => { selectItem(id); if (id) setTab('contract'); }} onSelectPassage={(passage, link) => { selectPassage(passage, link); if (passage) setTab('text'); }} onChanged={reloadAll}
        />
      </aside>

      {signing && revision ? <SignDialog sceneId={sceneId} frames={frames} links={links} label={`${title} ${revision.label}`} onClose={() => setSigning(false)} onDone={() => { setSigning(false); reloadAll(); }} /> : null}
      {editingContract ? <ContractEditor sceneId={sceneId} contract={data.contract} frames={frames} onClose={() => setEditingContract(false)} onDone={() => { setEditingContract(false); reloadAll(); }} /> : null}
    </main>
  );
}

function DraftBar({ sceneId, revision, canPublish, busy, onPublish }: { sceneId: string; revision: NonNullable<SceneAnswer['revision']>; canPublish: boolean; busy: boolean; onPublish: () => void }) {
  const against = useLoad<CompareAnswer>(revision.parent ? `draftbar/${sceneId}/${revision.id}` : null, () => call('compare_revisions', { scene: sceneId, to: revision.id }));
  const sum = against.data?.summary;
  const off = sum ? (sum.changed_meaning ?? 0) + (sum.ambiguous ?? 0) + (sum.gone ?? 0) : 0;
  return (
    <div className="draft-bar" role="status">
      <p>
        <Tag kind="proposed">draft</Tag> <strong>{revision.label}</strong> by {revision.by}, {when(revision.at)}. Not published.
        {sum && against.data ? <> Against {against.data.from.label}: {plural((sum.kept ?? 0) + (sum.moved ?? 0), 'connection')} still {((sum.kept ?? 0) + (sum.moved ?? 0)) === 1 ? 'holds' : 'hold'}{off ? <>, <strong>{off} {off === 1 ? 'does' : 'do'} not</strong></> : null}{sum.new ? `, ${sum.new} new` : ''}. <a href={href(`compare/${sceneId}`, { to: revision.id })}>Compare</a></> : null}
      </p>
      <div className="row">
        {canPublish ? <button className="btn primary small" disabled={busy} onClick={onPublish}>Publish</button> : null}
        <a className="btn quiet small" href={href(`scene/${sceneId}`)}>Back to the published text</a>
      </div>
    </div>
  );
}

/** Why a draft was not published, in the engine's own words, with what can be done about each thing in the way. */
function Refusal({ error, proposed, sceneId, busy, onRetry, onShow, onChanged, onDismiss }: { error: ApiError; proposed: Proposed; sceneId: string; busy: boolean; onRetry: () => void; onShow: (finding: Finding) => void; onChanged: () => void; onDismiss: () => void }) {
  const plan = usePlan();
  const approve = useAction();
  const detail = error.detail ?? {};
  const gate: string | undefined = detail.gate;
  const findings: Finding[] = detail.blocking ?? detail.undisposed ?? [];
  // A finding that was waived since stays listed until the next try, marked as decided.
  const [decided, setDecided] = useState<string[]>([]);
  const impact = proposed.impact;
  const elsewhere = (impact?.findings.new ?? []).filter((finding) => finding.scene && finding.scene !== sceneId);
  const connections = impact?.scenes.find((one) => one.scene === sceneId)?.connections;
  const heading = gate === 'findings' || gate === 'warnings' || gate === 'approval' || gate === 'review' || gate === 'assumptions' ? 'Not published. The draft is kept.' : error.code === 'conflict' || error.code === 'stale_input' ? 'Not published. Something changed underneath it.' : 'Not published.';
  return (
    <div className="refusal" role="alert">
      <h2>{heading}</h2>
      <p>{error.message}</p>
      {findings.length ? (
        <ul className="plain-list refusal-list">
          {findings.map((finding) => (
            <li key={finding.key}>
              <p>
                <Outcome outcome={finding.outcome} waived={decided.includes(finding.key)} /> <Tag>{SEVERITY_WORDS[finding.severity]}</Tag>{' '}
                <button className="link-button" onClick={() => onShow(finding)}>{finding.item ? `Item ${finding.item}` : finding.rule}</button>
              </p>
              <p>{finding.message}</p>
              {decided.includes(finding.key) ? <p className="small">A decision is recorded. It stays {words(finding.outcome)}; it no longer stands in the way.</p>
                : <FindingActions finding={finding} change={proposed.change} onChanged={() => { setDecided((all) => [...all, finding.key]); onChanged(); }} />}
            </li>
          ))}
        </ul>
      ) : null}
      {gate === 'approval' ? (
        <p>
          It needs {plural(Number(detail.required ?? 1), 'approval')}{detail.approved?.length ? `, and has one from ${detail.approved.join(', ')}` : ''}. It waits in the <a href={href('inbox')}>inbox</a>.{' '}
          {plan.can('author', 'coordinator', 'reviewer') ? <button className="btn small" disabled={approve.busy} onClick={() => void approve.run(async () => { await write('approve', { change: proposed.change, verdict: 'approve' }); onRetry(); })}>Approve and publish</button> : null}
        </p>
      ) : null}
      {gate === 'review' ? <ul>{(detail.objections ?? []).map((one: { by: string; note: string }, index: number) => <li key={index}>{one.by}: {one.note}</li>)}</ul> : null}
      {gate === 'assumptions' ? <ul>{(detail.assumptions ?? []).map((one: Record<string, any>, index: number) => <li key={index}>{assumptionWords(one, (id) => plan.name(id))} {one.why ? <span className="muted">{one.why}</span> : null}</li>)}</ul> : null}
      {error.code === 'conflict' || error.code === 'stale_input' ? (
        <>
          {(detail.differences ?? []).flatMap((one: { blocks: Array<{ block: string; theirs: string | null; yours: string | null }> }) => one.blocks).map((block: { block: string; theirs: string | null; yours: string | null }) => (
            <div key={block.block} className="conflict">
              <p className="small muted">{block.block}</p>
              <p><Tag>published now</Tag> {block.theirs ?? 'Removed.'}</p>
              <p><Tag kind="proposed">your draft</Tag> {block.yours ?? 'Removed.'}</p>
            </div>
          ))}
          <p className="small">Open the published text, look at what changed, and save a new draft from it.</p>
        </>
      ) : null}
      {impact && (elsewhere.length || impact.needs_review.length || impact.assignments.length || (connections && (connections.stale.length || connections.lost.length || connections.ambiguous.length))) ? (
        <div className="impact">
          <h3>If it were published</h3>
          <ul>
            {connections && (connections.stale.length || connections.lost.length || connections.ambiguous.length) ? <li>{plural(connections.stale.length + connections.lost.length + connections.ambiguous.length, 'connection')} of the published text would stop counting: {connections.stale.length} need another look, {connections.lost.length} lose their passage{connections.ambiguous.length ? `, ${connections.ambiguous.length} could be in more than one place` : ''}. {connections.kept + connections.moved} stay.</li> : null}
            {impact.needs_review.map((id) => <li key={id}><a href={href(`scene/${id}`)}>{plan.sceneLabel(id)}</a> would need another look.</li>)}
            {elsewhere.map((finding) => <li key={finding.key}><Outcome outcome={finding.outcome} /> {finding.scene ? `${plan.sceneLabel(finding.scene)}: ` : ''}{finding.message}</li>)}
            {impact.assignments.map((one) => <li key={one.id}>{one.actor} is working on {one.scope.map((id) => plan.sceneLabel(id)).join(', ')} and read something that would change.</li>)}
          </ul>
        </div>
      ) : null}
      <ErrorNote error={approve.error} />
      <div className="row">
        <button className="btn primary small" disabled={busy} onClick={onRetry}>Try to publish again</button>
        <button className="btn quiet small" onClick={onDismiss}>Close</button>
      </div>
    </div>
  );
}

export function assumptionWords(one: Record<string, any>, name: (id?: string) => string): string {
  const expected = typeof one.expected === 'string' ? name(one.expected) : String(one.expected);
  const [scene, edge] = String(one.at ?? '').split(':');
  const at = one.at ? ` ${edge === 'entry' ? 'on entry to' : edge === 'exit' ? 'at the end of' : 'in'} ${name(scene)}` : one.scene ? ` in ${name(one.scene)}` : '';
  const said = one.q === 'holder' ? `${expected} holds ${name(one.item)}${at}` : one.q === 'location' ? `${name(one.who)} is at ${expected}${at}` : one.q === 'knows' ? `${name(one.who)} ${one.expected === false ? 'does not know' : 'knows'} ${name(one.what)}${at}` : one.q === 'present' ? `${name(one.who)} is ${one.expected === false ? 'not ' : ''}present${at}` : JSON.stringify(one);
  return `${said}. ${one.holds === true ? 'This holds.' : one.holds === false ? 'This does not hold.' : 'Not established yet.'}`;
}

function EditorialVerdict({ sceneId, item, onDone }: { sceneId: string; item: string; onDone: () => void }) {
  const action = useAction();
  const [verdict, setVerdict] = useState<'pass' | 'concern' | 'fail' | null>(null);
  if (!verdict) {
    return (
      <div className="row">
        <span className="small">Your verdict:</span>
        <button className="btn small" onClick={() => setVerdict('pass')}>It does</button>
        <button className="btn small" onClick={() => setVerdict('concern')}>Not quite</button>
        <button className="btn small" onClick={() => setVerdict('fail')}>It does not</button>
      </div>
    );
  }
  return (
    <>
      <ReasonForm label={`Why${verdict === 'pass' ? ' it does' : verdict === 'fail' ? ' it does not' : ' not quite'}, for whoever revises`} verb="File verdict" busy={action.busy} onCancel={() => setVerdict(null)} onSubmit={(text) => void action.run(async () => { await write('file_report', { kind: 'editorial', scene: sceneId, item, verdict, text }); setVerdict(null); onDone(); })} />
      <ErrorNote error={action.error} />
    </>
  );
}

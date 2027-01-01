import { useState } from 'react';
import { call, useLoad, write } from './api';
import { href, number, plural, when, words } from './lib';
import { assumptionWords } from './SceneWorkspace';
import type { Assignment, Spend } from './types';
import { Empty, ErrorNote, Loading, ReasonForm, StateTag, Tag, useAction, usePlan } from './ui';
import { VoiceNote } from './Voice';

interface Work {
  assignments: Assignment[];
  total: number;
  changes: Array<{ id: string; title: string; by: string; scenes: string[]; at: number; approved: string[]; objections: Array<{ by: string; note: string }>; required: number }>;
  review_queue: Array<{ scene: string; links: number }>;
  spent: Spend;
  budget: { tokens?: number; cost?: number; rounds?: number } | null;
}

interface Todo {
  total: number;
  by_kind: Record<string, number>;
  tasks: Array<{ task: string; do: string; what: string; scene?: string; because?: string[]; taken_by?: string }>;
  waits_for_the_author?: string[];
  team?: string;
}
const DOES: Record<string, string> = { plan: 'to plan', audition: 'for the voice', draft: 'to write', forward: 'to put forward', mend: 'to mend', reread: 'to read again', check: 'to check', agree: 'to agree', approve: 'to approve', commit: 'to make', read: 'to read' };

/** The list that every agent gets its next piece of work from. */
function ToDo() {
  const plan = usePlan();
  const [all, setAll] = useState(false);
  const list = useLoad<Todo>('todo', () => call('next_task', { list: true, limit: 200 }));
  if (list.error && !list.data) return <ErrorNote error={list.error} onRetry={list.reload} />;
  if (!list.data) return null;
  const { total, by_kind: kinds, tasks, waits_for_the_author: yours } = list.data;
  const shown = all ? tasks : tasks.slice(0, 12);
  return (
    <section id="board-todo">
      <h2>What there is to do <span className="count">{total}</span></h2>
      {yours?.length ? <><h3>Waits for you</h3><ul className="tight">{yours.map((one, index) => <li key={index}>{one}</li>)}</ul>{plan.project && !plan.project.voice?.chosen ? <VoiceNote project={plan.project} /> : null}</> : null}
      <p className="small muted">{total ? `${Object.entries(kinds).map(([kind, count]) => `${count} ${DOES[kind] ?? kind}`).join(', ')}. ` : 'Nothing is open. '}Agents take the next piece from this list, one at a time, and never what they made themselves. Any change brings up what it touches.</p>
      {shown.length ? (
        <table className="table">
          <thead><tr><th scope="col">Work</th><th scope="col">What</th><th scope="col">Why</th><th scope="col">Who has it</th></tr></thead>
          <tbody>{shown.map((one) => <tr key={one.task}><td><Tag>{DOES[one.do] ?? one.do}</Tag></td><th scope="row">{one.scene ? <a href={href(`scene/${one.scene}`)}>{one.what}</a> : one.what}</th><td className="small">{one.because?.slice(0, 2).join(' ') ?? ''}{(one.because?.length ?? 0) > 2 ? ` And ${one.because!.length - 2} more.` : ''}</td><td className="small">{one.taken_by ?? <span className="muted">nobody yet</span>}</td></tr>)}</tbody>
        </table>
      ) : null}
      {tasks.length > 12 ? <button className="btn small quiet" onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${tasks.length === total ? `all ${total}` : `the first ${tasks.length}`}`}</button> : null}
    </section>
  );
}

const STATES: Array<{ id: string; label: string; says: string }> = [
  { id: 'needs_reconciliation', label: 'Needs another look', says: 'Something this work read has changed since. The draft is kept; it has to be checked against what is there now.' },
  { id: 'blocked', label: 'Blocked', says: 'Given back as unable to go on until something else happens.' },
  { id: 'working_from_assumptions', label: 'Working from assumptions', says: 'Drafting goes ahead on something not established yet. Approval waits until it holds.' },
  { id: 'waiting_for_review', label: 'Waiting for review', says: 'A draft is in. It waits for a reviewer.' },
  { id: 'active', label: 'Active', says: 'Reserved and being worked on.' },
  { id: 'committed', label: 'Published', says: 'Done and in the book.' },
  { id: 'released', label: 'Given back', says: 'Ended without publishing. The drafts stay.' },
];

function readWords(query: Record<string, any>, name: (id?: string) => string): string {
  if (query.q === 'text') return `the text of ${name(query.scene)}`;
  if (query.q === 'record') return `the record ${name(query.id)}`;
  if (query.q === 'holder') return `who holds ${name(query.item)}`;
  if (query.q === 'location') return `where ${name(query.who)} is`;
  if (query.q === 'knows') return `what ${name(query.who)} knows`;
  return words(String(query.q ?? 'something'));
}

function Spent({ spent, budget }: { spent: Spend; budget?: { tokens?: number; rounds?: number } | null }) {
  const reported = spent.reported.input + spent.reported.output;
  return (
    <span>
      {number(spent.tokens)} tokens{budget?.tokens ? ` of ${number(budget.tokens)}` : ''}
      <span className="block small muted">{reported ? `${number(reported)} reported by the provider` : 'estimated; nothing reported'}{spent.reported.cost ? `, cost ${spent.reported.cost.toFixed(2)}` : ''}</span>
    </span>
  );
}

function Row({ work, onChanged }: { work: Assignment; onChanged: () => void }) {
  const plan = usePlan();
  const action = useAction();
  const [releasing, setReleasing] = useState(false);
  const done = work.state === 'committed' || work.state === 'released';
  const over = work.budget?.tokens ? work.spent.tokens >= work.budget.tokens : false;
  return (
    <tr>
      <th scope="row">
        {work.title}
        <span className="block small muted">{work.actor?.name ?? 'Nobody'}{work.actor?.kind ? `, ${work.actor.kind === 'agent' ? 'an agent' : 'a person'}` : ''} · {work.kind} · since {when(work.at)}</span>
      </th>
      <td>{work.scope.map((scene, index) => <span key={scene}>{index ? ', ' : ''}<a href={href(`scene/${scene}`, { rev: work.drafts[scene] })}>{plan.sceneLabel(scene)}</a>{work.drafts[scene] ? <span className="small muted"> draft</span> : null}</span>)}</td>
      <td>
        <StateTag state={work.state} />
        {work.inputs_changed?.length ? <ul className="tight small">{work.inputs_changed.map((read, index) => <li key={index}>Changed since it was read: {readWords(read.query, (id) => plan.name(id))}.</li>)}</ul> : null}
        {work.assumptions?.length ? <ul className="tight small">{work.assumptions.map((one, index) => <li key={index}>Assumes: {assumptionWords(one, (id) => plan.name(id))}</li>)}</ul> : null}
        {work.notes ? <span className="block small">Note: {work.notes}</span> : null}
        {work.next ? <span className="block small">Next: {work.next}</span> : null}
      </td>
      <td className="small">{work.lease ? (work.lease.live ? `Reserved until ${when(work.lease.until)}` : <span className="muted">Reservation ended {when(work.lease.until)}</span>) : <span className="muted">Not reserved</span>}</td>
      <td className="small">{plural(work.rounds, 'round')}{work.budget?.rounds ? ` of ${work.budget.rounds}` : ''}</td>
      <td className="small"><Spent spent={work.spent} budget={work.budget} />{over ? <Tag kind="bad">over its cap</Tag> : null}</td>
      <td>
        {!done && plan.can('author', 'coordinator') && !releasing ? <button className="btn small quiet" onClick={() => setReleasing(true)}>Give back…</button> : null}
        {releasing ? <ReasonForm label="A note for whoever takes it next" verb="Give back" required={false} busy={action.busy} onCancel={() => setReleasing(false)} onSubmit={(notes) => void action.run(async () => { await write('release_work', { assignment: work.id, ...(notes ? { notes } : {}) }); setReleasing(false); onChanged(); })} /> : null}
        <ErrorNote error={action.error} />
      </td>
    </tr>
  );
}

export function Board() {
  const plan = usePlan();
  const [all, setAll] = useState(false);
  const work = useLoad<Work>(`work/${all}`, () => call('list_work', { limit: 100, ...(all ? { all: true } : {}) }));
  if (work.error && !work.data) return <main className="page"><ErrorNote error={work.error} onRetry={work.reload} /></main>;
  if (!work.data) return <main className="page"><Loading /></main>;
  const { assignments, changes, review_queue: waiting, spent, budget } = work.data;
  const groups = STATES.map((state) => ({ ...state, rows: assignments.filter((one) => one.state === state.id) })).filter((group) => group.rows.length);
  const share = budget?.tokens ? Math.min(100, Math.round((spent.tokens / budget.tokens) * 100)) : null;
  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>Production board</h1>
          <p className="lede">Which agents are active, waiting, blocked or working from assumptions, and what have they spent?</p>
        </div>
        <label className="check small"><input type="checkbox" checked={all} onChange={(event) => setAll(event.target.checked)} /> Also show finished work</label>
      </header>

      <ToDo />

      <section className="board-sum">
        <div>
          <h2>Spent</h2>
          <p className="figure">{number(spent.tokens)} <span className="small muted">tokens{budget?.tokens ? ` of ${number(budget.tokens)}` : ', no cap set'}</span></p>
          {share !== null ? <div className="meter" role="img" aria-label={`${share}% of the cap is spent`}><span style={{ width: `${share}%` }} /></div> : null}
          <p className="small muted">Estimated by the engine: {number(spent.estimated.input)} in, {number(spent.estimated.output)} out. Reported by providers: {number(spent.reported.input)} in, {number(spent.reported.output)} out{spent.reported.cost ? `, cost ${spent.reported.cost.toFixed(2)}` : ''}. The two are kept apart.</p>
        </div>
        <div>
          <h2>Waiting to be published <span className="count">{changes.length}</span></h2>
          {changes.length ? (
            <ul className="tight">
              {changes.map((change) => (
                <li key={change.id}>{change.title}, by {change.by}. {change.approved.length} of {change.required} {change.required === 1 ? 'approval' : 'approvals'}{change.objections.length ? `; ${change.objections[0]!.by} asked for changes` : ''}.</li>
              ))}
            </ul>
          ) : <p className="muted">No change waits.</p>}
          {changes.length ? <p className="small"><a href={href('inbox')}>Approve or publish them in the inbox</a></p> : null}
        </div>
        <div>
          <h2>Connections waiting for review</h2>
          {waiting.length ? <ul className="tight">{waiting.map((one) => <li key={one.scene}><a href={href(`scene/${one.scene}`)}>{plan.sceneLabel(one.scene)}</a>: {one.links}</li>)}</ul> : <p className="muted">None.</p>}
        </div>
      </section>

      <section>
        <h2>Work <span className="count">{work.data.total}</span></h2>
        {!assignments.length ? (
          <Empty title={all ? 'No work has been taken on yet.' : 'Nobody is working on anything now.'}>
            <p>An agent takes on a scene with next_task. It then shows here with what it reserved, what it assumes, what it has drafted and what it has spent.</p>
          </Empty>
        ) : (
          <table className="table board">
            <thead><tr><th scope="col">Work</th><th scope="col">Scenes</th><th scope="col">State</th><th scope="col">Reservation</th><th scope="col">Rounds</th><th scope="col">Spent</th><th scope="col" /></tr></thead>
            {groups.map((group) => (
              <tbody key={group.id}>
                <tr className="group-row"><th colSpan={7} scope="rowgroup">{group.label} <span className="count">{group.rows.length}</span> <span className="small muted">{group.says}</span></th></tr>
                {group.rows.map((one) => <Row key={one.id} work={one} onChanged={work.reload} />)}
              </tbody>
            ))}
          </table>
        )}
      </section>
    </main>
  );
}

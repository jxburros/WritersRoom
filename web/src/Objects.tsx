import { useEffect, useMemo, useState } from 'react';
import { call, useLoad, write } from './api';
import { KIND_PLURAL, go, href, isTyping, plural, useRoute, when, words } from './lib';
import type { ObjectCoverage, Passage, RecordBrief, RecordFull } from './types';
import { Dialog, Empty, ErrorNote, Loading, RecordPicker, ReviewTag, ScenePicker, StateTag, Tag, ValidityTag, linkHref, useAction, usePlan } from './ui';

const OBJECT_KINDS = ['person', 'place', 'item', 'group', 'rule', 'theme', 'clue', 'secret', 'promise', 'arc', 'thread', 'subplot', 'motif', 'system', 'narrator', 'other'];
const TRUTH = ['unknown', 'inferred', 'proposed', 'planned', 'accepted', 'superseded'];
const AUTHORITY = ['fixed', 'protected', 'preferred', 'flexible', 'open'];
const GROUP_ORDER = [...OBJECT_KINDS, 'event', 'fact', 'relationship'];

// ---- making and changing records ----

interface Field { key: string; label: string; kind: 'text' | 'area' | 'select' | 'record' | 'scene' | 'learned' | 'lines' | 'json' | 'check'; options?: string[]; hint?: string; kinds?: string[]; types?: string[]; only?: (values: Record<string, any>) => boolean; placeholder?: string; reader?: boolean }

const STATUS: Field = { key: 'status', label: 'How true it is', kind: 'select', options: TRUTH, hint: 'Only what is accepted counts as the case.' };
const AUTH: Field = { key: 'authority', label: 'Who may change it', kind: 'select', options: AUTHORITY, hint: 'Fixed: only the author.' };
const PLOT = (values: Record<string, any>): boolean => ['promise', 'thread', 'subplot', 'arc', 'clue', 'secret'].includes(values.kind);
const SYSTEM = (values: Record<string, any>): boolean => values.kind === 'system';
const DOMAINS = ['magic', 'technology', 'power', 'money', 'belief', 'everyday', 'history', 'nature', 'other'];

const FIELDS: Record<string, Field[]> = {
  object: [
    { key: 'kind', label: 'Kind', kind: 'select', options: OBJECT_KINDS },
    { key: 'name', label: 'Name', kind: 'text' },
    { key: 'aliases', label: 'Also called', kind: 'lines', hint: 'One a line. The scanner finds these in the text as whole words.' },
    { key: 'description', label: 'Description', kind: 'area' },
    { key: 'scanName', label: 'Look for the name itself in the text', kind: 'check', hint: 'Turn off for a name that is an ordinary phrase, such as The kitchen.' },
    { key: 'coverage', label: 'On the page', kind: 'select', options: ['required', 'optional', 'background', 'hidden', 'retired'], hint: 'Background: need not appear. Hidden: kept from the reader until a scene.' },
    { key: 'revealAfter', label: 'The reader must not be told before', kind: 'scene', only: (values) => values.coverage === 'hidden' || values.kind === 'secret' },
    { key: 'plot.question', label: 'The question it asks', kind: 'text', only: PLOT },
    { key: 'plot.stakes', label: 'What is at stake', kind: 'text', only: PLOT },
    { key: 'plot.state', label: 'Where it stands', kind: 'select', options: ['open', 'fulfilled', 'subverted', 'unresolved', 'retired'], only: PLOT },
    { key: 'plot.next', label: 'What comes next', kind: 'text', only: PLOT },
    { key: 'plot.by', label: 'To be settled by', kind: 'scene', only: PLOT },
    { key: 'narrator.mode', label: 'How it is told', kind: 'select', options: ['first', 'second', 'limited', 'omniscient', 'objective', 'document'], hint: 'Limited: third person, over one character\u2019s shoulder. Objective: no thoughts at all.', only: (values) => values.kind === 'narrator' },
    { key: 'narrator.who', label: 'The character who tells it', kind: 'record', kinds: ['person'], types: ['object'], only: (values) => values.kind === 'narrator' },
    { key: 'narrator.knows', label: 'What they know, and what they cannot', kind: 'area', hint: 'The same in every scene they tell.', only: (values) => values.kind === 'narrator' },
    { key: 'narrator.unreliable', label: 'Not to be trusted', kind: 'select', options: ['mistaken', 'lies', 'withholds', 'deluded', 'too_young', 'cannot_know'], only: (values) => values.kind === 'narrator' },
    { key: 'narrator.how', label: 'In what way', kind: 'area', only: (values) => values.kind === 'narrator' },
    { key: 'voice.manner', label: 'How they speak', kind: 'area', only: (values) => values.kind === 'person' },
    { key: 'voice.says', label: 'Words typical of them', kind: 'lines', hint: 'One a line.', only: (values) => values.kind === 'person' },
    { key: 'voice.never', label: 'Words they would never use', kind: 'lines', hint: 'One a line. A line of theirs that has one is not published.', only: (values) => values.kind === 'person' },
    { key: 'voice.own', label: 'Phrases that are theirs alone', kind: 'lines', hint: 'One a line. Pointed out in anybody else\u2019s mouth.', only: (values) => values.kind === 'person' },
    { key: 'voice.contractions', label: 'Contractions, such as don\u2019t', kind: 'select', options: ['always', 'some', 'never'], only: (values) => values.kind === 'person' },
    { key: 'tracked', label: 'Keep track of it: where it is and who has it, in every scene that names it', kind: 'check', only: (values) => values.kind === 'item' },
    { key: 'power.does', label: 'What it can do', kind: 'area', only: (values) => values.kind === 'item' },
    { key: 'power.cost', label: 'What that costs', kind: 'text', only: (values) => values.kind === 'item' },
    { key: 'power.limits', label: 'What it cannot do', kind: 'text', only: (values) => values.kind === 'item' },
    { key: 'power.uses', label: 'How often in all', kind: 'text', only: (values) => values.kind === 'item' },
    { key: 'system.domain', label: 'Which part of the world', kind: 'select', options: DOMAINS, only: SYSTEM },
    { key: 'system.works', label: 'How it works', kind: 'area', only: SYSTEM },
    { key: 'system.cost', label: 'What it costs', kind: 'area', only: SYSTEM },
    { key: 'system.limits', label: 'What it cannot do', kind: 'area', only: SYSTEM },
    { key: 'system.who', label: 'Who has it, and who does not', kind: 'text', only: SYSTEM },
    { key: 'system.everyday', label: 'How it shows on an ordinary day', kind: 'text', only: SYSTEM },
    STATUS, AUTH,
    { key: 'visibility', label: 'Who may see it', kind: 'select', options: ['open', 'restricted', 'secret'] },
  ],
  fact: [
    { key: 'subject', label: 'About', kind: 'record' },
    { key: 'predicate', label: 'What is said', kind: 'text', hint: 'The checks understand holder, location and knows. Anything else is kept as given.', placeholder: 'holder' },
    { key: 'object', label: 'Which record', kind: 'record', hint: 'For holder: who. For location: where.' },
    { key: 'value', label: 'Or a value in words', kind: 'text' },
    { key: 'from', label: 'From', kind: 'scene' },
    { key: 'until', label: 'Until', kind: 'scene' },
    { key: 'perspective', label: 'True for', kind: 'record', kinds: ['person', 'group'], types: ['object'], reader: true, hint: 'Leave empty for the world. A character: what they believe.' },
    STATUS, AUTH,
  ],
  event: [
    { key: 'title', label: 'What happens', kind: 'text' },
    { key: 'description', label: 'Description', kind: 'area' },
    { key: 'where', label: 'Where it happens', kind: 'select', options: ['page', 'offstage', 'backstory'], hint: 'Page: in a scene. Offstage: while the story runs, and no scene shows it. Backstory: before it began.' },
    { key: 'scene', label: 'Planned in', kind: 'scene', only: (values) => !['offstage', 'backstory'].includes(values.where) },
    { key: 'during', label: 'While this scene happens', kind: 'scene', only: (values) => values.where === 'offstage' },
    { key: 'when', label: 'When, in words', kind: 'text', placeholder: 'five years before' },
    { key: 'learned', label: 'The reader finds out in', kind: 'learned' },
    { key: 'threads', label: 'Subplots it moves', kind: 'lines', hint: 'Ids, one a line.' },
    { key: 'knownBy', label: 'Who knows of it', kind: 'lines', hint: 'Ids, one a line.' },
    { key: 'participants', label: 'Who takes part', kind: 'json', placeholder: '[{"id": "char-cal", "role": "giver"}]' },
    { key: 'effects', label: 'What it changes', kind: 'json', hint: 'transfer {item, from, to}, move {who, to} or learn {who, what}.', placeholder: '[{"kind": "transfer", "item": "letter", "from": "char-cal", "to": "jamie"}]' },
    { key: 'prerequisites', label: 'Must come after', kind: 'lines', hint: 'Ids of events, one a line.' },
    { key: 'before', label: 'Must come before', kind: 'lines', hint: 'Ids of events, one a line.' },
    STATUS, AUTH,
  ],
  relationship: [
    { key: 'from', label: 'From', kind: 'record', types: ['object'] },
    { key: 'to', label: 'To', kind: 'record', types: ['object'] },
    { key: 'dimension', label: 'In what respect', kind: 'text', placeholder: 'trust' },
    { key: 'state', label: 'How things stand, in words', kind: 'area' },
    { key: 'reason', label: 'Why', kind: 'text' },
    { key: 'scene', label: 'Since', kind: 'scene' },
    STATUS,
  ],
};

const getPath = (data: Record<string, any>, key: string): any => key.split('.').reduce((at, part) => at?.[part], data);

function toForm(type: string, data: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const field of FIELDS[type] ?? []) {
    const value = getPath(data, field.key);
    if (field.key === 'aliases') out[field.key] = (value ?? []).map((alias: { text: string } | string) => (typeof alias === 'string' ? alias : alias.text)).join('\n');
    else if (field.key === 'visibility') out[field.key] = value?.level ?? '';
    else if (field.key === 'scanName') out[field.key] = value !== false;
    else if (field.kind === 'lines') out[field.key] = (value ?? []).join('\n');
    else if (field.kind === 'json') out[field.key] = value === undefined ? '' : JSON.stringify(value, null, 1);
    else out[field.key] = value ?? '';
  }
  return out;
}

function fromForm(type: string, values: Record<string, any>, before: Record<string, any> | undefined): Record<string, any> {
  const out: Record<string, any> = {};
  for (const field of FIELDS[type] ?? []) {
    if (field.only && !field.only(values) && !field.key.startsWith('plot.')) { if (before && !field.key.includes('.') && before[field.key] !== undefined && ['scene', 'during'].includes(field.key)) out[field.key] = null; continue; }
    let value: any = values[field.key];
    if (field.key === 'aliases') {
      // An alias keeps its settings (exact case, common word) when its text stays.
      const old = new Map<string, any>((before?.aliases ?? []).map((alias: any) => [typeof alias === 'string' ? alias : alias.text, alias]));
      value = String(value).split('\n').map((line) => line.trim()).filter(Boolean).map((text) => old.get(text) ?? { text });
    } else if (field.kind === 'lines') value = String(value).split('\n').map((line) => line.trim()).filter(Boolean);
    else if (field.kind === 'json') value = String(value).trim() ? JSON.parse(String(value)) : [];
    else if (field.key === 'scanName') value = value ? undefined : false;
    if (field.key.includes('.')) {
      const [group, key] = field.key.split('.') as [string, string];
      if (value !== '' || before?.[group]) out[group] = { ...(before?.[group] ?? {}), ...(out[group] ?? {}), [key]: value === '' ? undefined : value };
      continue;
    }
    // A new record leaves out what was not filled in. A changed one sends empty fields, so that they are cleared.
    if (!before && (value === '' || value === undefined || (Array.isArray(value) && !value.length))) continue;
    out[field.key] = value === undefined ? null : value;
  }
  return out;
}

export function RecordForm({ type, record, defaults, onClose, onDone }: { type: string; record?: RecordFull; defaults?: Record<string, any>; onClose: () => void; onDone: (id: string) => void }) {
  const plan = usePlan();
  const action = useAction();
  const [values, setValues] = useState<Record<string, any>>(() => ({ ...toForm(type, record?.data ?? {}), ...(record ? {} : { kind: 'person', ...defaults }) }));
  const [bad, setBad] = useState<string>();
  const set = (key: string, value: any): void => setValues((old) => ({ ...old, [key]: value }));
  const save = () => action.run(async () => {
    let fields: Record<string, any>;
    try { fields = fromForm(type, values, record?.data); } catch { setBad('One of the fields in brackets is not valid JSON.'); return; }
    setBad(undefined);
    const answer = await write<{ records: Array<{ id: string }> }>('put_records', { records: [{ type, ...(record ? { id: record.id } : {}), ...fields }], reason: record ? `Changed ${record.data.name ?? record.data.title ?? record.id}` : `Added a ${type === 'object' ? values.kind : type}` });
    onDone(answer.records[0]?.id ?? record?.id ?? '');
  });
  const remove = () => action.run(async () => {
    if (!record || !window.confirm(`Remove ${record.data.name ?? record.data.title ?? record.id} from the plan? Its history is kept.`)) return;
    await write('put_records', { records: [{ id: record.id, delete: true }], reason: 'Removed' });
    onDone('');
  });
  return (
    <Dialog title={record ? `Change ${record.data.name ?? record.data.title ?? record.id}` : `New ${type === 'object' ? 'record' : type}`} onClose={onClose}>
      <form className="form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        {(FIELDS[type] ?? []).filter((field) => !field.only || field.only(values)).map((field, index) => (
          <label key={field.key} className={field.kind === 'check' ? 'check' : undefined}>
            {field.kind === 'check' ? <input type="checkbox" checked={Boolean(values[field.key])} onChange={(event) => set(field.key, event.target.checked)} /> : null}
            {field.label}
            {field.hint ? <span className="small muted"> {field.hint}</span> : null}
            {field.kind === 'text' ? <input value={values[field.key]} onChange={(event) => set(field.key, event.target.value)} placeholder={field.placeholder} autoFocus={index === (type === 'object' ? 1 : 0)} />
              : field.kind === 'area' || field.kind === 'lines' ? <textarea rows={field.kind === 'area' ? 3 : 2} value={values[field.key]} onChange={(event) => set(field.key, event.target.value)} />
                : field.kind === 'json' ? <textarea rows={3} className="mono" value={values[field.key]} onChange={(event) => set(field.key, event.target.value)} placeholder={field.placeholder} spellCheck={false} />
                  : field.kind === 'select' ? (
                    <select value={values[field.key]} onChange={(event) => set(field.key, event.target.value)}>
                      {field.key === 'kind' ? null : <option value="">Not set</option>}
                      {field.options!.map((option) => <option key={option} value={option}>{words(option)}</option>)}
                    </select>
                  ) : field.kind === 'record' ? <RecordPicker value={values[field.key]} onChange={(value) => set(field.key, value)} kinds={field.kinds} types={field.types} reader={field.reader} />
                    : field.kind === 'learned' ? (
                      <select value={values[field.key]} onChange={(event) => set(field.key, event.target.value)}>
                        <option value="">Not said</option><option value="later">Later, in a part not outlined yet</option><option value="never">Never</option>
                        {plan.scenes.map((scene) => <option key={scene.id} value={scene.id}>{plan.sceneLabel(scene.id)}</option>)}
                      </select>
                    ) : field.kind === 'scene' ? <ScenePicker value={values[field.key]} onChange={(value) => set(field.key, value)} allowEmpty /> : null}
          </label>
        ))}
        {bad ? <p className="note note-bad" role="alert">{bad}</p> : null}
        <ErrorNote error={action.error} />
        <div className="row">
          <button className="btn primary" disabled={action.busy}>{record ? 'Save' : 'Add'}</button>
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
          <span className="grow" />
          {record ? <button type="button" className="btn quiet danger" disabled={action.busy} onClick={() => void remove()}>Remove from the plan</button> : null}
        </div>
      </form>
    </Dialog>
  );
}

// ---- the view ----

export function Objects({ id }: { id?: string }) {
  const plan = usePlan();
  const route = useRoute();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState<string | null>(null);
  const kind = route.params.kind ?? '';
  const groupOf = (record: RecordBrief): string => (record.type === 'object' ? record.kind ?? 'other' : record.type);
  const wanted = query.trim().toLowerCase();
  const listed = useMemo(() => plan.records.filter((record) => (!kind || groupOf(record) === kind) && (!wanted || plan.name(record.id).toLowerCase().includes(wanted) || record.id.toLowerCase().includes(wanted))), [plan, kind, wanted]);
  const groups = GROUP_ORDER.map((group) => ({ group, records: listed.filter((record) => groupOf(record) === group) })).filter((one) => one.records.length);
  const flat = groups.flatMap((group) => group.records);
  const canPlan = plan.can('author', 'coordinator', 'planner', 'writer');

  // j and k step through the list.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey || document.querySelector('dialog[open]')) return;
      const step = event.key === 'j' ? 1 : event.key === 'k' ? -1 : 0;
      if (!step || !flat.length) return;
      const at = flat.findIndex((record) => record.id === id);
      const next = flat[at === -1 ? 0 : (at + step + flat.length) % flat.length]!;
      go(`plan/${next.id}`, { kind: kind || undefined }, true);
      window.setTimeout(() => document.querySelector(`[data-record="${CSS.escape(next.id)}"]`)?.scrollIntoView({ block: 'nearest' }), 0);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <main className="split">
      <aside className="split-list" aria-label="Records of the plan">
        <div className="list-tools">
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find by name" aria-label="Find a record by name" />
          <select value={kind} onChange={(event) => go(id ? `plan/${id}` : 'plan', { kind: event.target.value || undefined }, true)} aria-label="Only this kind">
            <option value="">Everything</option>
            {GROUP_ORDER.map((group) => <option key={group} value={group}>{KIND_PLURAL[group] ?? group}</option>)}
          </select>
        </div>
        {canPlan ? (
          <div className="row list-add">
            <button className="btn small" onClick={() => setAdding('object')}>Add a record</button>
            <button className="btn small quiet" onClick={() => setAdding('fact')}>Fact</button>
            <button className="btn small quiet" onClick={() => setAdding('event')}>Event</button>
            <button className="btn small quiet" onClick={() => setAdding('relationship')}>Relationship</button>
          </div>
        ) : null}
        {!plan.records.length ? <Empty title="The plan is empty."><p>Add the people, places and things of the story. Their names are then found in the text.</p></Empty> : null}
        {plan.records.length && !groups.length ? <p className="muted pad">Nothing by that name.</p> : null}
        <nav aria-label="Records">
          {groups.map(({ group, records }) => (
            <section key={group}>
              <h2 className="list-group">{KIND_PLURAL[group] ?? group} <span className="count">{records.length}</span></h2>
              <ul className="plain-list">
                {records.map((record) => (
                  <li key={record.id}>
                    <a className="list-row" data-record={record.id} href={href(`plan/${record.id}`, { kind: kind || undefined })} aria-current={record.id === id ? 'true' : undefined}>
                      <span>{plan.name(record.id)}</span>
                      {record.status && record.status !== 'accepted' ? <StateTag state={record.status} /> : null}
                    </a>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </nav>
      </aside>
      <section className="split-detail" aria-label="Record">
        {id ? <RecordDetail key={id} id={id} /> : (
          <div className="page-narrow">
            <h1>The plan</h1>
            <p className="lede">Where was this character named, present, speaking, remembered or expected but missing?</p>
            <p>Choose a record on the left. For each one you see where the plan expects it, where the manuscript has it, and what is missing, unplanned or no longer holding. A record that nothing points at is shown too.</p>
          </div>
        )}
      </section>
      {adding ? <RecordForm type={adding} defaults={adding === 'object' && OBJECT_KINDS.includes(kind) ? { kind } : undefined} onClose={() => setAdding(null)} onDone={(made) => { setAdding(null); if (made) go(`plan/${made}`); }} /> : null}
    </main>
  );
}

interface HistoryAnswer {
  record: RecordFull;
  versions: Array<{ rev: string; version: number; branch: string; by: string; at: number; reason?: string; deleted?: boolean; made?: boolean; changed?: Record<string, { from: unknown; to: unknown }> }>;
  total: number;
  connections?: ObjectCoverage;
}

function short(value: unknown): string {
  if (value === null || value === undefined || value === '') return 'nothing';
  const text = typeof value === 'string' ? value : JSON.stringify(value);
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}

interface FiledFact { does: string; about: string; value: string; quote?: string; carry?: boolean; scene: string; now: boolean }
/** What the scenes themselves have said of it. */
function OnRecord({ id }: { id: string }) {
  const plan = usePlan();
  const found = useLoad<{ facts: FiledFact[] }>(`record/${id}`, () => call('get_continuity', { subject: id }));
  if (!found.data?.facts.length) return null;
  return (
    <section>
      <h2>On record <span className="count">{found.data.facts.length}</span></h2>
      <p className="small muted">Every fact that a scene has filed here. What no longer holds is greyed.</p>
      <table className="table">
        <thead><tr><th scope="col">What</th><th scope="col">How it stands</th><th scope="col">Words</th><th scope="col">Scene</th></tr></thead>
        <tbody>{found.data.facts.map((one, index) => (
          <tr key={index} className={one.now ? undefined : 'row-off'}>
            <th scope="row">{words(one.about)}</th><td>{one.value}{one.does === 'changes' ? <span className="small muted"> changed here</span> : null}</td>
            <td className="serif">{one.quote ? `“${one.quote}”` : ''}</td><td className="nowrap"><a href={href(`scene/${one.scene}`)}>{plan.sceneLabel(one.scene)}</a></td>
          </tr>
        ))}</tbody>
      </table>
    </section>
  );
}

function RecordDetail({ id }: { id: string }) {
  const plan = usePlan();
  const [editing, setEditing] = useState(false);
  const history = useLoad<HistoryAnswer>(`history/${id}`, () => call('get_history', { id, connections: true, limit: 50 }));
  const passages = useLoad<{ passages: Passage[]; total: number }>(`passages/${id}`, () => call('find_passages', { target: id, limit: 100 }));
  if (history.error && !history.data) return <div className="page-narrow"><ErrorNote error={history.error} onRetry={history.reload} /><p><a href={href('plan')}>Back to the plan</a></p></div>;
  if (!history.data) return <Loading />;
  const { record, versions, connections } = history.data;
  const data = record.data;
  const isObject = record.type === 'object';
  const title = isObject ? data.name : plan.name(id);
  const canEdit = plan.can('author', 'coordinator', 'planner') && Boolean(FIELDS[record.type]);
  return (
    <article className="record">
      <header className="page-head">
        <div>
          <p className="small muted">{isObject ? data.kind : record.type} · <code>{record.id}</code> · version {record.version}</p>
          <h1>{title}</h1>
          {data.description ? <p className="lede">{data.description}</p> : null}
          {data.status || data.authority || data.lifecycle || (data.visibility?.level && data.visibility.level !== 'open') ? (
            <p className="chips">
              {data.status ? <StateTag state={data.status} /> : null}
              {data.authority ? <Tag title="Who may change it">{data.authority}</Tag> : null}
              {data.visibility?.level && data.visibility.level !== 'open' ? <Tag kind="warn">{data.visibility.level}</Tag> : null}
              {data.lifecycle ? <Tag>{data.lifecycle}</Tag> : null}
            </p>
          ) : null}
        </div>
        {canEdit ? <button className="btn small" onClick={() => setEditing(true)}>Change</button> : null}
      </header>

      {isObject && data.aliases?.length ? <p>Also called: {data.aliases.map((alias: { text: string; note?: string; retired?: boolean }) => `${alias.text}${alias.note ? ` (${alias.note})` : ''}${alias.retired ? ' (retired)' : ''}`).join(', ')}.</p> : null}
      {!isObject ? <RecordFields record={record} /> : null}
      {isObject && data.plot ? (
        <dl className="facts">
          {data.plot.question ? <><dt>Question</dt><dd>{data.plot.question}</dd></> : null}
          {data.plot.stakes ? <><dt>Stakes</dt><dd>{data.plot.stakes}</dd></> : null}
          {data.plot.state ? <><dt>Stands</dt><dd>{data.plot.state}</dd></> : null}
          {data.plot.by ? <><dt>To be settled by</dt><dd>{plan.sceneLabel(data.plot.by)}</dd></> : null}
        </dl>
      ) : null}

      {isObject ? <OnRecord id={id} /> : null}

      {connections ? <Connections coverage={connections} /> : null}

      <section>
        <h2>Passages <span className="count">{passages.data?.total ?? ''}</span></h2>
        <ErrorNote error={passages.error} />
        {passages.data && !passages.data.passages.length ? <p className="muted">No passage of the manuscript is connected to this.</p> : null}
        {passages.data?.passages.length ? (
          <table className="table">
            <thead><tr><th scope="col">Scene</th><th scope="col">Passage</th><th scope="col">Says</th><th scope="col">How</th><th scope="col">Standing</th></tr></thead>
            <tbody>
              {passages.data.passages.map((passage) => (
                <tr key={`${passage.id}/${passage.path}`} className={passage.counts ? undefined : 'row-off'}>
                  <td className="nowrap"><a href={href(`scene/${passage.scene}`)}>{plan.sceneLabel(passage.scene)}</a></td>
                  <td>{passage.validity === 'deleted' || passage.validity === 'dangling'
                    ? <span className="serif">“{passage.ranges.map((range) => range.quote).join(' … ')}” <span className="small muted">no longer in the text</span></span>
                    : <a className="excerpt" href={linkHref(passage)} title="Open the scene at this passage"><Excerpt text={passage.excerpt} /></a>}
                  </td>
                  <td>{words(passage.relation)}</td>
                  <td>{passage.path === 'direct' ? 'direct' : <>indirect, through {passage.via?.map((one) => one.name || one.id).join(', ')}</>}</td>
                  <td><ReviewTag link={passage} /> <ValidityTag link={passage} />{passage.counts ? '' : <span className="small muted"> not counted</span>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : null}
        {passages.data && passages.data.total > passages.data.passages.length ? <p className="small muted">The first {passages.data.passages.length} of {passages.data.total}.</p> : null}
      </section>

      {isObject ? <State id={id} kind={data.kind} /> : null}

      <section>
        <h2>Versions <span className="count">{history.data.total}</span></h2>
        <ol className="versions">
          {versions.map((version) => (
            <li key={version.rev}>
              <p><strong>Version {version.version}</strong> by {version.by}, {when(version.at)}{version.branch !== 'main' ? `, on ${version.branch}` : ''}{version.deleted ? '. Removed.' : ''}{version.reason ? <span className="muted"> · {version.reason}</span> : null}</p>
              {version.made ? <p className="small muted">Made.</p> : null}
              {version.changed && Object.keys(version.changed).length ? (
                <ul className="small changes">
                  {Object.entries(version.changed).map(([key, change]) => <li key={key}><strong>{words(key)}</strong>: <span className="was">{short(change.from)}</span> became <span className="now">{short(change.to)}</span></li>)}
                </ul>
              ) : null}
            </li>
          ))}
        </ol>
      </section>
      {editing ? <RecordForm type={record.type} record={record} onClose={() => setEditing(false)} onDone={(made) => { setEditing(false); if (!made) go('plan'); else history.reload(); }} /> : null}
    </article>
  );
}

/** An excerpt as the engine gives it, with the passage itself between square brackets. */
function Excerpt({ text }: { text: string }) {
  const found = /^([\s\S]*?)\[([\s\S]*)\]([\s\S]*)$/.exec(text);
  if (!found) return <>{text}</>;
  return <>{found[1]}<mark className="hl hl-active">{found[2]}</mark>{found[3]}</>;
}

function RecordFields({ record }: { record: RecordFull }) {
  const plan = usePlan();
  const data = record.data;
  const ref = (id: unknown) => (typeof id === 'string' && id ? <a href={href(`plan/${id}`)}>{plan.name(id)}</a> : null);
  if (record.type === 'fact') {
    return (
      <dl className="facts">
        <dt>About</dt><dd>{ref(data.subject)}</dd>
        <dt>Says</dt><dd>{data.predicate} {data.object ? ref(data.object) : String(data.value ?? '')}</dd>
        {data.from ? <><dt>From</dt><dd>{plan.sceneLabel(data.from)}</dd></> : null}
        {data.until ? <><dt>Until</dt><dd>{plan.sceneLabel(data.until)}</dd></> : null}
        <dt>True for</dt><dd>{!data.perspective || data.perspective === 'world' ? 'the world' : data.perspective === 'reader' ? 'the reader' : <>{ref(data.perspective)}, as a belief</>}</dd>
      </dl>
    );
  }
  if (record.type === 'event') {
    return (
      <dl className="facts">
        {data.scene ? <><dt>Planned in</dt><dd><a href={href(`scene/${data.scene}`)}>{plan.sceneLabel(data.scene)}</a></dd></> : null}
        {data.participants?.length ? <><dt>Takes part</dt><dd>{data.participants.map((one: { id: string; role?: string }, index: number) => <span key={one.id}>{index ? ', ' : ''}{ref(one.id)}{one.role ? ` (${one.role})` : ''}</span>)}</dd></> : null}
        {data.effects?.length ? <><dt>Changes</dt><dd>{data.effects.map((effect: Record<string, string>, index: number) => <span key={index}>{index ? '; ' : ''}{effectWords(effect, (id) => plan.name(id))}</span>)}</dd></> : null}
        {[...(data.prerequisites ?? []), ...(data.after ?? [])].length ? <><dt>Comes after</dt><dd>{[...(data.prerequisites ?? []), ...(data.after ?? [])].map((one: string, index: number) => <span key={one}>{index ? ', ' : ''}{ref(one)}</span>)}</dd></> : null}
        {data.before?.length ? <><dt>Comes before</dt><dd>{data.before.map((one: string, index: number) => <span key={one}>{index ? ', ' : ''}{ref(one)}</span>)}</dd></> : null}
        <dt>See also</dt><dd><a href={href('timeline', { event: record.id })}>On the timeline</a></dd>
      </dl>
    );
  }
  if (record.type === 'relationship') {
    return (
      <dl className="facts">
        <dt>From</dt><dd>{ref(data.from)}</dd><dt>To</dt><dd>{ref(data.to)}</dd>
        <dt>{words(data.dimension)}</dt><dd>{data.state}</dd>
        {data.reason ? <><dt>Why</dt><dd>{data.reason}</dd></> : null}
        {data.scene ? <><dt>Since</dt><dd>{plan.sceneLabel(data.scene)}</dd></> : null}
      </dl>
    );
  }
  return <pre className="mono small">{JSON.stringify(data, null, 1)}</pre>;
}

export function effectWords(effect: Record<string, string>, name: (id?: string) => string): string {
  if (effect.kind === 'transfer') return `${name(effect.item)} goes${effect.from ? ` from ${name(effect.from)}` : ''} to ${name(effect.to)}`;
  if (effect.kind === 'move') return `${name(effect.who)} goes to ${name(effect.to)}`;
  if (effect.kind === 'learn') return `${effect.who === 'reader' ? 'The reader' : name(effect.who)} learns ${name(effect.what)}`;
  return JSON.stringify(effect);
}

const STATE_SAYS: Record<string, string> = {
  supported: 'Evidence in the text counts for it here.',
  missing: 'The plan expects it here, and nothing reviewed shows it.',
  unexpected: 'It appears here, and the contract does not plan it.',
  planned: 'Expected here. The scene is not written yet.',
  stale: 'It had evidence here that no longer holds.',
};

function Connections({ coverage }: { coverage: ObjectCoverage }) {
  const plan = usePlan();
  const totals = coverage.totals;
  return (
    <section>
      <h2>In the manuscript</h2>
      <p className="small muted">On the page: {coverage.policy}.{totals ? ` Planned in ${plural(totals.planned, 'scene')}, supported in ${totals.supported}, missing in ${totals.missing}, unplanned in ${totals.unexpected}, stale in ${totals.stale}. Named ${plural(totals.mentions, 'time')}.` : ''}</p>
      {coverage.notes.map((note, index) => <p key={index} className="note">{note}</p>)}
      {coverage.scenes.length ? (
        <table className="table">
          <thead><tr><th scope="col">Scene</th><th scope="col">Standing</th><th scope="col">Why the plan expects it</th><th scope="col">What the text has</th></tr></thead>
          <tbody>
            {coverage.scenes.map((scene) => {
              const seen = Object.entries(scene.observed).map(([relation, count]) => `${words(relation)}${count > 1 ? ` ${count} times` : ''}`);
              return (
                <tr key={scene.scene}>
                  <th scope="row"><a href={href(`scene/${scene.scene}`)}>{plan.sceneLabel(scene.scene)}</a>{scene.written ? '' : <span className="small muted"> not written</span>}</th>
                  <td><StateTag state={scene.state} /><span className="small muted block">{STATE_SAYS[scene.state]}</span></td>
                  <td>{scene.planned.length ? <ul className="tight">{scene.planned.map((why, index) => <li key={index}>{why}</li>)}</ul> : <span className="muted">Not planned here.</span>}</td>
                  <td>
                    {seen.length ? seen.join(', ') : <span className="muted">Nothing that counts.</span>}
                    {scene.indirect ? <span className="block small">{plural(scene.indirect, 'indirect connection')}, through an event or fact.</span> : null}
                    {scene.waiting ? <span className="block small"><Tag kind="proposed">proposed</Tag> {scene.waiting} waiting for review.</span> : null}
                    {scene.stale.length ? <span className="block small"><Tag kind="stale">stale</Tag> {scene.stale.length} no longer holding.</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : null}
    </section>
  );
}

interface StateAnswer {
  at: string | null;
  note?: string;
  facts: Array<{ id: string; subject: string; predicate: string; value: unknown; perspective: string; status?: string; from?: string; until?: string; applies?: boolean }>;
  holder?: { id: string | null; name: string | null; certainty: string; issues: string[]; evidence: StateEvidence[]; planned?: string };
  location?: { id: string | null; name: string | null; certainty: string; evidence: StateEvidence[] };
  holds?: Array<{ id: string; name: string; certainty: string }>;
  knows?: Array<{ what: string; name: string; state: string; scene?: string }>;
  relationships?: Array<{ id: string; from: string; to: string; dimension: string; state: string; status: string | null }>;
  planned?: Array<{ kind: string; subject: string; value: string; value_name: string | null; scene?: string; from?: string }>;
}
interface StateEvidence { scene?: string; value: string; value_name: string | null; from?: string; basis: string; standing: string; links?: string[]; record?: string; why?: string; mode?: string }

function EvidenceLines({ evidence }: { evidence: StateEvidence[] }) {
  const plan = usePlan();
  if (!evidence.length) return null;
  return (
    <ul className="tight small">
      {evidence.map((one, index) => (
        <li key={index}>
          {one.scene ? `${plan.sceneLabel(one.scene)}: ` : ''}{one.value_name || one.value || 'at a place that is not recorded'}{one.from ? `, before that ${plan.name(one.from)}` : ''}{one.mode ? `, ${one.mode}` : ''}. Rests on {one.basis === 'link' ? 'a passage' : `a ${one.basis}`} <StateTag state={one.standing} />{' '}
          {one.links?.[0] && one.scene ? <a href={href(`scene/${one.scene}`, { link: one.links[0] })}>Show the passage</a> : one.record ? <a href={href(`plan/${one.record}`)}>Show the record</a> : null}
        </li>
      ))}
    </ul>
  );
}

function State({ id, kind }: { id: string; kind: string }) {
  const plan = usePlan();
  const route = useRoute();
  const at = route.params.at ?? '';
  const as = route.params.as ?? 'world';
  const state = useLoad<StateAnswer>(`state/${id}/${at}/${as}`, () => call('get_state', { object: id, ...(at ? { at } : {}), perspective: as }));
  const set = (change: Record<string, string | undefined>): void => go(`plan/${id}`, { ...route.params, ...change }, true);
  const people = plan.records.filter((record) => record.type === 'object' && record.kind === 'person');
  const data = state.data;
  const nothing = data && !data.facts.length && !data.holder && !data.location && !data.holds?.length && !data.knows?.length && !data.relationships?.length && !data.planned?.length;
  return (
    <section>
      <h2>How things stand</h2>
      <div className="row">
        <label className="small">At{' '}
          <select value={at} onChange={(event) => set({ at: event.target.value || undefined })}>
            <option value="">the end of the last written scene</option>
            {plan.scenes.flatMap((scene) => [<option key={`${scene.id}:entry`} value={`${scene.id}:entry`}>{plan.sceneLabel(scene.id)}, on entry</option>, <option key={`${scene.id}:exit`} value={`${scene.id}:exit`}>{plan.sceneLabel(scene.id)}, at the end</option>])}
          </select>
        </label>
        <label className="small">As seen by{' '}
          <select value={as} onChange={(event) => set({ as: event.target.value === 'world' ? undefined : event.target.value })}>
            <option value="world">the world: what is true</option>
            <option value="reader">the reader</option>
            {people.map((person) => <option key={person.id} value={person.id}>{person.name}: what they believe</option>)}
          </select>
        </label>
      </div>
      <ErrorNote error={state.error} />
      {data?.note ? <p className="muted">{data.note}</p> : null}
      {data ? (
        <dl className="facts wide">
          {data.holder ? (
            <>
              <dt>Held by</dt>
              <dd>{data.holder.name ?? 'Nobody known'} <Tag kind={data.holder.certainty === 'known' ? 'good' : 'warn'}>{data.holder.certainty}</Tag>{data.holder.issues.map((issue, index) => <span key={index} className="block small">{issue}</span>)}<EvidenceLines evidence={data.holder.evidence} /></dd>
            </>
          ) : null}
          {data.location ? (
            <>
              <dt>Where</dt>
              <dd>{data.location.name ?? 'Not known'} <Tag kind={data.location.certainty === 'known' ? 'good' : 'warn'}>{data.location.certainty}</Tag><EvidenceLines evidence={data.location.evidence} /></dd>
            </>
          ) : null}
          {data.holds?.length ? <><dt>Holds</dt><dd>{data.holds.map((one, index) => <span key={one.id}>{index ? ', ' : ''}<a href={href(`plan/${one.id}`)}>{one.name}</a> ({one.certainty})</span>)}</dd></> : null}
          {data.knows?.length ? <><dt>Knows</dt><dd><ul className="tight">{data.knows.map((one) => <li key={one.what}><a href={href(`plan/${one.what}`)}>{one.name}</a>, {words(one.state)}{one.scene ? `, since ${plan.sceneLabel(one.scene)}` : ''}</li>)}</ul></dd></> : null}
          {data.relationships?.length ? <><dt>Relationships</dt><dd><ul className="tight">{data.relationships.map((one) => <li key={one.id}><a href={href(`plan/${one.id}`)}>{plan.name(one.from)} to {plan.name(one.to)}</a>, {one.dimension}: {one.state}</li>)}</ul></dd></> : null}
          {data.facts.length ? (
            <>
              <dt>Facts</dt>
              <dd><ul className="tight">{data.facts.map((fact) => <li key={fact.id} className={fact.applies === false ? 'muted' : undefined}><a href={href(`plan/${fact.id}`)}>{plan.name(fact.subject)}: {fact.predicate} {typeof fact.value === 'string' ? plan.name(fact.value) : String(fact.value ?? '')}</a> {fact.status ? <StateTag state={fact.status} /> : null}{fact.from ? ` from ${plan.sceneLabel(fact.from)}` : ''}{fact.applies === false ? ' · does not apply at this point' : ''}</li>)}</ul></dd>
            </>
          ) : null}
          {data.planned?.length ? (
            <>
              <dt>Only planned</dt>
              <dd><ul className="tight">{data.planned.map((one, index) => <li key={index}>{plan.name(one.subject)}: {words(one.kind)} {one.value_name ?? one.value}{one.scene ? `, in ${plan.sceneLabel(one.scene)}` : ''} <Tag>planned, not the case</Tag></li>)}</ul></dd>
            </>
          ) : null}
        </dl>
      ) : state.loading ? <Loading /> : null}
      {nothing ? <p className="muted">Nothing is recorded about {kind === 'person' ? 'them' : 'it'} at this point.</p> : null}
    </section>
  );
}

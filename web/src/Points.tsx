import { useState } from 'react';
import { call, useLoad, write } from './api';
import { go, href, plural, useRoute, words } from './lib';
import { Dialog, Empty, ErrorNote, Loading, Tag, useAction, usePlan } from './ui';

export interface Bound { min?: number; max?: number }
type Bounds = Record<string, Bound>;
type Sum = Record<string, number>;
interface Gap { category: string; have: number; possible: number; min?: number; max?: number; state: 'short' | 'waiting' | 'over'; wanted: string }
interface Row { scene: string; title: string | null; position: number; written: boolean; want: Bounds; earned: Sum; if_accepted?: Sum; planned?: Sum; gaps: Gap[] }
export interface Technique { id: string; name: string; about: string; points: Sum; custom?: boolean }
interface Anchor { at: number; want: Bounds }
export interface PointsAnswer {
  on: boolean; scenes: Row[]; too_long_without: Array<{ category: string; scene: string; since: number; most: number; waiting: boolean }>;
  categories?: Record<string, string>; techniques?: Technique[]; preset?: string | null; curve?: Anchor[]; every?: Record<string, number>; severity?: string; planned_scenes?: number | null; presets?: Array<{ id: string; says: string }>;
}
interface SceneDetail extends Row { on: boolean; uses: Array<{ technique: string; name: string; review: string; points: Sum; worth?: number; link?: string; block?: string; quote?: string; note?: string }>; planned_not_found?: string[]; would_help?: Record<string, string[]>; worn_out: string[] }

const boundWords = (bound: Bound | undefined): string => (!bound ? 'nothing asked' : bound.min !== undefined && bound.max !== undefined ? `${bound.min} to ${bound.max}` : bound.min !== undefined ? `at least ${bound.min}` : `at most ${bound.max}`);
const sumWords = (points: Sum): string => Object.entries(points).filter(([category, value]) => value && category !== 'total').map(([category, value]) => `${words(category)} ${value}`).join(', ');
const titled = (category: string): string => (category === 'total' ? 'All together' : words(category).replace(/^./, (letter) => letter.toUpperCase()));

/** One category over the whole story: a bar per scene, on the band that is wanted there. */
function Strip({ category, rows, about, selected }: { category: string; rows: Row[]; about?: string; selected?: string }) {
  const plan = usePlan();
  const [over, setOver] = useState<number | null>(null);
  const slot = 26;
  const height = 74;
  const parts = rows.map((row) => {
    const sure = Math.max(0, row.planned ? 0 : row.earned[category] ?? 0);
    const possible = Math.max(sure, (row.planned ?? row.if_accepted ?? row.earned)[category] ?? 0);
    return { row, sure, possible, bound: row.want[category] };
  });
  const top = Math.max(4, ...parts.map((one) => Math.max(one.possible, one.bound?.max ?? 0, (one.bound?.min ?? 0) + 1)));
  const y = (value: number): number => height - (value / top) * (height - 4);
  const bar = (x: number, from: number, to: number, cls: string) => { const [a, b] = [y(from), y(to)]; const r = Math.min(3, Math.max(0, a - b)); return to > from ? <path className={cls} d={`M${x},${a} V${b + r} Q${x},${b} ${x + r},${b} H${x + 12 - r} Q${x + 12},${b} ${x + 12},${b + r} V${a} Z`} /> : null; };
  const said = (at: number): string => { const { row, sure, possible, bound } = parts[at]!; return `${plan.sceneLabel(row.scene)}: ${row.planned ? `${possible} planned` : `${sure}${possible > sure ? `, ${possible} with what waits for review` : ''}`}; ${bound ? `${boundWords(bound)} wanted` : 'nothing asked'}.`; };
  return (
    <figure className="strip">
      <figcaption><strong>{titled(category)}</strong> <span className="small muted" aria-live="polite">{over !== null && parts[over] ? said(over) : about ?? ''}</span></figcaption>
      <div className="strip-scroll">
        <span className="strip-axis small muted" aria-hidden="true"><span>{Math.round(top)}</span><span>0</span></span>
        <svg width={rows.length * slot} height={height + 16} role="group" aria-label={`${titled(category)}, scene by scene`}>
          <line className="strip-base" x1={0} x2={rows.length * slot} y1={height} y2={height} />
          {parts.map(({ row, sure, possible, bound }, index) => (
            <a key={row.scene} href={href('points', { scene: row.scene })} aria-label={said(index)} onMouseEnter={() => setOver(index)} onMouseLeave={() => setOver(null)} onFocus={() => setOver(index)} onBlur={() => setOver(null)}>
              <rect className={`strip-hit ${row.scene === selected ? 'strip-selected' : ''}`} x={index * slot} y={0} width={slot} height={height + 16} />
              {bound ? <rect className="strip-band" x={index * slot} width={slot} y={y(bound.max ?? top)} height={Math.max(0, y(bound.min ?? 0) - y(bound.max ?? top))} /> : null}
              {bar(index * slot + 7, 0, sure, 'strip-bar')}
              {bar(index * slot + 7, sure ? sure + (2 * top) / height : 0, possible, 'strip-waits')}
              {rows.length <= 40 || index % 5 === 4 ? <text x={index * slot + slot / 2} y={height + 12} textAnchor="middle">{plan.scenes.find((one) => one.id === row.scene)?.order ?? index + 1}</text> : null}
            </a>
          ))}
        </svg>
      </div>
    </figure>
  );
}

const GapTags = ({ row }: { row: Row }) => (
  <>{row.gaps.map((gap) => <span key={gap.category}><Tag kind={gap.state === 'waiting' ? 'proposed' : 'warn'} title={`${gap.have} now, ${gap.wanted} wanted`}>{gap.category === 'total' ? 'total' : words(gap.category)} {gap.have}, {gap.wanted} wanted{gap.state === 'waiting' ? '; waits for review' : ''}</Tag> </span>)}</>
);

export function Points() {
  const plan = usePlan();
  const { params } = useRoute();
  const [editing, setEditing] = useState(false);
  const story = useLoad<PointsAnswer>('points', () => call('get_points', { catalog: true }));
  const start = useAction();
  const data = story.data;
  const mayEdit = plan.can('author', 'coordinator');
  if (story.error && !data) return <main className="page"><ErrorNote error={story.error} onRetry={story.reload} /></main>;
  if (!data) return <main className="page"><Loading /></main>;
  const used = (category: string): boolean => data.scenes.some((row) => row.want[category] || (row.planned ?? row.if_accepted ?? row.earned)[category]) || Boolean(data.every?.[category]);
  const shown = ['total', ...Object.keys(data.categories ?? {})].filter(used);
  const off = data.scenes.filter((row) => row.gaps.length);
  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>Points</h1>
          <p className="lede">Tropes and techniques bring points. Each stage of the story asks for some. Where the bars stay under the band, it goes flat.</p>
        </div>
        {mayEdit && data.on ? <button className="btn small" onClick={() => setEditing(true)}>Change what is wanted</button> : null}
      </header>
      {!data.on ? (
        <Empty title="No points are asked for yet.">
          <p>Choose a shape for the story. Agents are then told, before they draft a scene, what it should bring, and every draft is checked against it. All the numbers can be changed.</p>
          {mayEdit ? <ul className="starts">{(data.presets ?? []).map((one) => <li key={one.id}><button className="btn" disabled={start.busy} onClick={() => void start.run(() => write('put_records', { reason: 'Turned on points for interest', records: [{ type: 'project', scoring: { on: true, preset: one.id } }] }))}>{titled(one.id)}</button><span>{one.says}.</span></li>)}</ul> : <p>The author or a coordinator turns it on.</p>}
          <ErrorNote error={start.error} />
        </Empty>
      ) : null}
      {!data.scenes.length ? <Empty title="No scenes yet."><p>Add scenes on the <a href={href('')}>overview</a>. Techniques can be planned for them before they are written.</p></Empty> : shown.length ? (
        <section>
          <h2>Scene by scene</h2>
          <p className="strip-legend small"><span><i className="key key-bar" /> accepted</span><span><i className="key key-waits" /> waiting for review, or planned for a scene not written yet</span>{data.on ? <span><i className="key key-band" /> wanted</span> : null}</p>
          <div className={`strips ${data.scenes.length <= 20 ? 'strips-short' : ''}`}>{shown.map((category) => <Strip key={category} category={category} rows={data.scenes} about={category === 'total' ? 'every category added up' : data.categories?.[category]} selected={params.scene} />)}</div>
        </section>
      ) : null}
      {params.scene && data.scenes.some((row) => row.scene === params.scene) ? <SceneDetailView key={params.scene} sceneId={params.scene} techniques={data.techniques ?? []} /> : null}
      {data.on && data.scenes.length ? (
        <section>
          <h2>Outside what is wanted <span className="count">{off.length}</span></h2>
          {data.too_long_without.map((one) => <p key={`${one.category}${one.scene}`}><Tag kind="warn">{words(one.category)}</Tag> None in {one.since} written scenes in a row up to {plan.sceneLabel(one.scene)}; at most {one.most} are wanted without.</p>)}
          {!off.length ? <p className="muted">Every scene brings what is wanted of it.</p> : (
            <table className="table">
              <thead><tr><th scope="col">Scene</th><th scope="col">Stands at</th><th scope="col">Has</th><th scope="col">Is wanted</th></tr></thead>
              <tbody>{off.map((row) => (
                <tr key={row.scene}>
                  <th scope="row"><a href={href('points', { scene: row.scene })}>{plan.sceneLabel(row.scene)}</a>{row.written ? null : <span className="small muted"> not written</span>}</th>
                  <td className="nowrap">{Math.round(row.position * 100)}%</td><td>{sumWords(row.planned ?? row.earned) || 'nothing'}{row.planned ? <span className="small muted"> planned</span> : null}</td><td><GapTags row={row} /></td>
                </tr>
              ))}</tbody>
            </table>
          )}
        </section>
      ) : null}
      <section>
        <h2>What things are worth <span className="count">{data.techniques?.length ?? 0}</span></h2>
        <p className="small muted">Select a passage in a scene and connect it as “uses technique” to give it. The same one again within a few scenes brings half as much each time.</p>
        <details>
          <summary>Show all of them</summary>
          <table className="table">
            <thead><tr><th scope="col">Technique</th><th scope="col">Points</th><th scope="col">What it is</th></tr></thead>
            <tbody>{(data.techniques ?? []).map((one) => <tr key={one.id}><th scope="row">{one.name}{one.custom ? <span className="small muted"> changed here</span> : null}</th><td>{sumWords(one.points)}</td><td>{one.about}</td></tr>)}</tbody>
          </table>
        </details>
      </section>
      {editing ? <Settings data={data} onClose={() => setEditing(false)} /> : null}
    </main>
  );
}

function SceneDetailView({ sceneId, techniques }: { sceneId: string; techniques: Technique[] }) {
  const plan = usePlan();
  const found = useLoad<SceneDetail>(`points/${sceneId}`, () => call('get_points', { scene: sceneId }));
  const action = useAction();
  const record = useLoad<{ records: Array<{ data: Record<string, any> }> }>(`points/record/${sceneId}`, () => call('get_records', { ids: [sceneId] }));
  const data = found.data;
  if (!data) return found.error ? <ErrorNote error={found.error} /> : <Loading />;
  const planned: Array<{ technique: string; note?: string }> = record.data?.records[0]?.data.techniques ?? [];
  const setPlanned = (next: typeof planned) => action.run(() => write('put_records', { reason: 'Planned techniques', records: [{ id: sceneId, techniques: next }] }));
  const name = (id: string): string => techniques.find((one) => one.id === id)?.name ?? words(id);
  return (
    <section className="scene-points">
      <div className="section-head"><h2>{plan.sceneLabel(sceneId)}</h2><a className="small" href={href(`scene/${sceneId}`)}>Open the scene</a><span className="grow" /><button className="btn quiet small" onClick={() => go('points', {}, true)}>Close</button></div>
      <p><GapTags row={data} />{!data.gaps.length && data.on ? <span className="muted">It brings what is wanted of it.</span> : null}</p>
      {data.uses.length ? (
        <table className="table"><thead><tr><th scope="col">Technique</th><th scope="col">Brings</th><th scope="col">Where</th></tr></thead>
          <tbody>{data.uses.map((use, index) => <tr key={use.link ?? index}><th scope="row">{use.name}</th><td>{sumWords(use.points) || 'nothing'}{use.worth ? <span className="small muted"> less, because it was used shortly before</span> : null}</td><td>{use.link ? <><a className="serif" href={href(`scene/${sceneId}`, { link: use.link })}>“{use.quote}”</a> {use.review === 'proposed' ? <Tag kind="proposed">waits for review</Tag> : null}</> : <span className="muted">planned{use.note ? `: ${use.note}` : ''}</span>}</td></tr>)}</tbody></table>
      ) : <p className="muted">Nothing here brings points yet.</p>}
      {data.planned_not_found?.length ? <p>Planned, and connected to no passage: {data.planned_not_found.map(name).join(', ')}.</p> : null}
      {Object.entries(data.would_help ?? {}).filter(([, ids]) => ids.length).map(([category, ids]) => <p key={category} className="small">Would bring {words(category)}, and was not used lately: {ids.map(name).join(', ')}.</p>)}
      {plan.can('author', 'coordinator', 'planner') && record.data ? (
        <p className="row"><span className="small">Planned:</span>
          {planned.map((one, index) => <span key={index} className="chip">{name(one.technique)} <button className="link-button" disabled={action.busy} onClick={() => void setPlanned(planned.filter((_, at) => at !== index))} aria-label={`Take ${name(one.technique)} out of the plan`}>×</button></span>)}
          <select value="" disabled={action.busy} aria-label="Plan a technique for this scene" onChange={(event) => { if (event.target.value) void setPlanned([...planned, { technique: event.target.value }]); }}><option value="">Plan one…</option>{techniques.map((one) => <option key={one.id} value={one.id}>{one.name} ({sumWords(one.points)})</option>)}</select>
        </p>
      ) : null}
      <ErrorNote error={action.error} />
    </section>
  );
}

/** For the scene workspace: where this scene stands. Nothing if the project asks for no points. */
export function ScenePointsNote({ sceneId, revision }: { sceneId: string; revision?: string }) {
  const found = useLoad<SceneDetail>(`points/${sceneId}/${revision ?? ''}`, () => call('get_points', { scene: sceneId, ...(revision ? { revision } : {}) }));
  const data = found.data;
  if (!data?.on) return null;
  const categories = Object.keys(data.want);
  const have = data.planned ?? data.earned;
  return (
    <section>
      <h3>Points</h3>
      <dl className="facts">{categories.map((category) => { const gap = data.gaps.find((one) => one.category === category); return [<dt key={category}>{words(category)}</dt>, <dd key={`${category}-v`}>{have[category] ?? 0} <span className="muted">({boundWords(data.want[category])})</span> {gap ? <Tag kind={gap.state === 'waiting' ? 'proposed' : 'warn'}>{gap.state === 'waiting' ? 'waits for review' : gap.state === 'over' ? 'too much' : 'short'}</Tag> : null}</dd>]; })}</dl>
      <p className="small"><a href={href('points', { scene: sceneId })}>Where they come from</a></p>
    </section>
  );
}

// ---- changing what is wanted ----

const cell = (bound: Bound | undefined): string => (!bound ? '' : bound.max === undefined ? `${bound.min ?? 0}` : `${bound.min ?? 0}-${bound.max}`);
/** "3" is at least 3; "3-8" is 3 to 8. */
function parseCell(text: string): Bound | null | undefined {
  if (!text.trim()) return undefined;
  const found = /^(-?\d+(?:\.\d+)?)(?:\s*(?:-|–|to)\s*(\d+(?:\.\d+)?))?$/.exec(text.trim());
  return found ? { min: Number(found[1]), ...(found[2] === undefined ? {} : { max: Number(found[2]) }) } : null;
}

function Settings({ data, onClose }: { data: PointsAnswer; onClose: () => void }) {
  const action = useAction();
  const categories = Object.keys(data.categories ?? {});
  const [preset, setPreset] = useState(data.preset ?? 'custom');
  const [curve, setCurve] = useState(() => (data.curve ?? []).map((one) => ({ at: String(Math.round(one.at * 100)), want: Object.fromEntries(['total', ...categories].map((category) => [category, cell(one.want[category])])) })));
  const [every, setEvery] = useState<Record<string, string>>(() => Object.fromEntries(categories.map((category) => [category, data.every?.[category] ? String(data.every[category]) : ''])));
  const [severity, setSeverity] = useState(data.severity ?? 'warning');
  const [scenes, setScenes] = useState(data.planned_scenes ? String(data.planned_scenes) : '');
  const [technique, setTechnique] = useState('');
  const [name, setName] = useState('');
  const [worth, setWorth] = useState<Record<string, string>>({});
  const custom = preset === 'custom' || preset === data.preset;
  const wrong = curve.some((one) => one.at.trim() === '' || !(Number(one.at) >= 0 && Number(one.at) <= 100) || Object.values(one.want).some((text) => parseCell(text) === null));
  const save = () => action.run(async () => {
    const shape = custom ? { curve: curve.map((one) => ({ at: Number(one.at) / 100, want: Object.fromEntries(Object.entries(one.want).map(([category, text]) => [category, parseCell(text)]).filter(([, bound]) => bound)) })), every: Object.fromEntries(Object.entries(every).filter(([, most]) => most.trim()).map(([category, most]) => [category, Number(most)])) } : { preset };
    const id = technique === '+' ? name.trim() : technique;
    const points = Object.fromEntries(Object.entries(worth).filter(([, value]) => value.trim() && Number(value)).map(([category, value]) => [category, Number(value)]));
    await write('put_records', { reason: 'Changed the points wanted', records: [{ type: 'project', scoring: { ...shape, severity, scenes: scenes.trim() ? Number(scenes) : null, ...(id ? { techniques: { [id]: { ...(technique === '+' ? { name: name.trim() } : {}), points } } } : {}) } }] });
    onClose();
  });
  const pick = (id: string): void => { setTechnique(id); const points = data.techniques?.find((one) => one.id === id)?.points ?? {}; setWorth(Object.fromEntries(categories.map((category) => [category, points[category] ? String(points[category]) : '']))); };
  const setRow = (index: number, change: Partial<(typeof curve)[number]>): void => setCurve(curve.map((one, at) => (at === index ? { ...one, ...change } : one)));
  return (
    <Dialog title="What is wanted" onClose={onClose} wide>
      <form className="form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <div className="grid">
          <label>Shape of the story<select value={preset} onChange={(event) => setPreset(event.target.value)}>{data.preset === 'custom' ? <option value="custom">Your own</option> : null}{(data.presets ?? []).map((one) => <option key={one.id} value={one.id}>{titled(one.id)}: {one.says}</option>)}</select></label>
          <label>A scene outside it is<select value={severity} onChange={(event) => setSeverity(event.target.value)}><option value="info">for information only</option><option value="warning">a warning, which needs a decision</option><option value="block">a block to approval</option></select></label>
          <label>How many scenes a book will have<input type="number" min={1} value={scenes} onChange={(event) => setScenes(event.target.value)} placeholder="As many as are planned now" /></label>
        </div>
        {custom ? (
          <fieldset>
            <legend>Points per scene <span className="muted">3 means at least 3; 3-8 means 3 to 8; empty asks nothing. In between, the numbers move in a straight line.</span></legend>
            <div className="points-grid">
              <table className="table">
                <thead><tr><th scope="col">Through the story</th>{['total', ...categories].map((category) => <th key={category} scope="col">{words(category)}</th>)}<th scope="col"><span className="small">Remove</span></th></tr></thead>
                <tbody>
                  {curve.map((one, index) => (
                    <tr key={index}>
                      <td><input value={one.at} inputMode="numeric" aria-label="Percent of the way through" onChange={(event) => setRow(index, { at: event.target.value })} /> %</td>
                      {['total', ...categories].map((category) => <td key={category}><input value={one.want[category] ?? ''} aria-invalid={parseCell(one.want[category] ?? '') === null} aria-label={`${words(category)} at ${one.at}%`} onChange={(event) => setRow(index, { want: { ...one.want, [category]: event.target.value } })} /></td>)}
                      <td>{curve.length > 1 ? <button type="button" className="btn quiet small" aria-label={`Remove the row at ${one.at}%`} onClick={() => setCurve(curve.filter((_, at) => at !== index))}>×</button> : null}</td>
                    </tr>
                  ))}
                  <tr><td className="small">Scenes that may pass without</td><td />{categories.map((category) => <td key={category}><input value={every[category] ?? ''} inputMode="numeric" aria-label={`Scenes that may pass without ${words(category)}`} onChange={(event) => setEvery({ ...every, [category]: event.target.value })} /></td>)}<td /></tr>
                </tbody>
              </table>
            </div>
            <button type="button" className="btn quiet small" onClick={() => setCurve([...curve, { at: '', want: {} }])}>Add a stage</button>
          </fieldset>
        ) : <p className="note">Saving replaces the stages with those of this shape. What techniques are worth stays.</p>}
        <fieldset>
          <legend>What one technique is worth <span className="muted">optional</span></legend>
          <select value={technique} aria-label="Technique" onChange={(event) => pick(event.target.value)}><option value="">Change none</option><option value="+">Add one of your own</option>{(data.techniques ?? []).map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}</select>
          {technique === '+' ? <label>Its name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="locked room" /></label> : null}
          {technique ? <div className="checks points-worth">{categories.map((category) => <label key={category}>{words(category)}<input type="number" min={-10} max={10} step="any" value={worth[category] ?? ''} onChange={(event) => setWorth({ ...worth, [category]: event.target.value })} /></label>)}</div> : null}
        </fieldset>
        {wrong ? <p className="note note-warn">A stage needs a percentage from 0 to 100, and each field is empty, a number such as 3, or a range such as 3-8.</p> : null}
        <ErrorNote error={action.error} />
        <div className="row">
          <button className="btn primary" disabled={action.busy || (custom && wrong) || (technique === '+' && !name.trim())}>Save</button>
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button><span className="grow" />
          <button type="button" className="btn quiet" disabled={action.busy} onClick={() => void action.run(async () => { await write('put_records', { reason: 'Turned off points for interest', records: [{ type: 'project', scoring: { on: false } }] }); onClose(); })}>Ask for no points</button>
        </div>
      </form>
    </Dialog>
  );
}

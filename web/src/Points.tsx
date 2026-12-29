import { useState } from 'react';
import { call, useLoad, write } from './api';
import { ShapePicker, sumWords, TechniqueSelect, TechniqueTable, useShapes, VisionForm, type Beat } from './Craft';
import { go, href, plural, useRoute, words } from './lib';
import { Dialog, Empty, ErrorNote, Loading, Tag, useAction, usePlan } from './ui';

export interface Bound { min?: number; max?: number }
type Bounds = Record<string, Bound>;
export type Sum = Record<string, number>;
interface Gap { category: string; have: number; possible: number; min?: number; max?: number; state: 'short' | 'waiting' | 'over'; wanted: string }
interface Row { scene: string; title: string | null; position: number; written: boolean; want: Bounds; earned: Sum; if_accepted?: Sum; planned?: Sum; gaps: Gap[] }
export interface Technique { id: string; name: string; about: string; points: Sum; group?: string; custom?: boolean; avoid?: boolean; favor?: boolean }
interface Anchor { at: number; want: Bounds }
interface BeatRow extends Beat { book: string | null; scene: string | null; planned: boolean; state: 'landed' | 'waiting' | 'missing' | 'ahead'; landings?: Array<{ scene: string; link: string; accepted: boolean; quote: string }> }
interface Expected { key: string; genre: string; name: string; by: number; book: string | null; met: boolean; waiting: boolean; subverted: boolean; due: boolean; scene: string | null; any_of: string[] }
interface TropeRow { asked?: string | null; level: 'scene' | 'chapter' | 'book'; of: string; technique: string; name: string; state: string; note?: string; why?: string; inverted?: boolean; due: string | null; uses: Array<{ scene: string; stage: string | null; accepted: boolean; link: string; quote: string }> }
interface ScoringSettings { preset: string | null; adjusted: boolean; curve: Anchor[]; beats: Beat[]; path: string; genres: string[]; every: Sum; severity: string; scenes: number | null; demand: number; ground: Sum; world: string | null }
export interface PointsAnswer {
  on: boolean; scenes: Row[]; too_long_without: Array<{ category: string; scene: string; since: number; most: number; waiting: boolean }>;
  shapes: Array<{ book: string | null; name: string; every: Sum }>; beats: BeatRow[]; tropes: TropeRow[]; expectations: Expected[]; variety: { uses: number; different: number; most_used: Array<{ technique: string; count: number }> };
  categories?: Record<string, string>; techniques?: Technique[]; settings?: ScoringSettings;
}
interface SceneDetail extends Row { on: boolean; free?: boolean; intent?: string; beats?: BeatRow[]; uses: Array<{ technique: string; name: string; review: string; points: Sum; worth?: number; link?: string; block?: string; quote?: string; note?: string }>; planned_not_found?: string[]; would_help?: Record<string, string[]>; worn_out: string[] }

const boundWords = (bound: Bound | undefined): string => (!bound ? 'nothing asked' : bound.min !== undefined && bound.max !== undefined ? `${bound.min} to ${bound.max}` : bound.min !== undefined ? `at least ${bound.min}` : `at most ${bound.max}`);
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
  const [open, setOpen] = useState<'settings' | 'shape' | 'vision' | null>(null);
  const shapes = useShapes();
  const story = useLoad<PointsAnswer>('points', () => call('get_points', { catalog: true, limit: 1000 }));
  const start = useAction();
  const data = story.data;
  const mayEdit = plan.can('author', 'coordinator');
  if (story.error && !data) return <main className="page"><ErrorNote error={story.error} onRetry={story.reload} /></main>;
  if (!data) return <main className="page"><Loading /></main>;
  const used = (category: string): boolean => data.scenes.some((row) => row.want[category] || (row.planned ?? row.if_accepted ?? row.earned)[category]) || data.shapes.some((one) => one.every[category]);
  const shown = ['total', ...Object.keys(data.categories ?? {})].filter(used);
  const off = data.scenes.filter((row) => row.gaps.length);
  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>Points</h1>
          <p className="lede">Tropes and techniques bring points. Each stage of the story asks for some. Where the bars stay under the band, it goes flat.</p>
        </div>
        <div className="row head-actions">
          {plan.can('author') ? <button className="btn small" onClick={() => setOpen('vision')}>Your vision</button> : null}
          {mayEdit && data.on ? <><button className="btn small" onClick={() => setOpen('shape')}>Choose a shape</button><button className="btn small" onClick={() => setOpen('settings')}>Change what is wanted</button></> : null}
        </div>
      </header>
      {data.on ? <p>{data.shapes.map((one) => <span key={one.book ?? ''}><strong>{one.name}</strong>{data.shapes.length > 1 ? ` in ${one.book ? plan.project?.books.find((book) => book.id === one.book)?.title ?? one.book : 'scenes in no book'}` : ''}. </span>)}{data.settings?.genres.length ? <>For readers of {data.settings.genres.map(words).join(' and ')}. </> : null}{data.variety.uses ? <span className="muted">{plural(data.variety.different, 'different technique')} in {plural(data.variety.uses, 'use')}{data.variety.most_used.length ? `; most often ${data.variety.most_used.map((one) => `${words(one.technique)} (${one.count})`).join(', ')}` : ''}.</span> : null}</p> : (
        <Empty title="No points are asked for yet.">
          <p>Choose a shape for the story: a general one, or a path with named beats to follow or to change. Agents are then told, before they draft a scene, what it should bring, and every draft is checked against it. All the numbers can be changed.</p>
          {mayEdit ? <button className="btn primary" onClick={() => setOpen('shape')}>Choose a shape</button> : <p>The author or a coordinator turns it on.</p>}
        </Empty>
      )}
      {!data.scenes.length ? <Empty title="No scenes yet."><p>Add scenes on the <a href={href('')}>overview</a>. Techniques can be planned for them before they are written.</p></Empty> : shown.length ? (
        <section>
          <h2>Scene by scene</h2>
          <p className="strip-legend small"><span><i className="key key-bar" /> accepted</span><span><i className="key key-waits" /> waiting for review, or planned for a scene not written yet</span>{data.on ? <span><i className="key key-band" /> wanted</span> : null}</p>
          <div className={`strips ${data.scenes.length <= 20 ? 'strips-short' : ''}`}>{shown.map((category) => <Strip key={category} category={category} rows={data.scenes} about={category === 'total' ? 'every category added up' : data.categories?.[category]} selected={params.scene} />)}</div>
        </section>
      ) : null}
      {params.scene && data.scenes.some((row) => row.scene === params.scene) ? <SceneDetailView key={params.scene} sceneId={params.scene} beats={data.settings?.beats ?? []} techniques={data.techniques ?? []} /> : null}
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
      {data.tropes.length ? <Tropes rows={data.tropes} /> : null}
      {data.on && data.scenes.length ? <PathView data={data} /> : null}
      <section>
        <h2>What things are worth <span className="count">{data.techniques?.length ?? 0}</span></h2>
        <p className="small muted">Select a passage in a scene and connect it as “uses technique” to give it. The same one again within a few scenes brings half as much each time.</p>
        <details>
          <summary>Look through them</summary>
          <TechniqueTable techniques={data.techniques ?? []} />
        </details>
      </section>
      {open === 'settings' ? <Settings data={data} shapeName={shapes.data?.shapes.find((one) => one.id === data.settings?.preset)?.name} genreList={shapes.data?.genres ?? []} onClose={() => setOpen(null)} /> : null}
      {open === 'vision' ? <VisionForm techniques={data.techniques ?? []} categories={Object.keys(data.categories ?? {})} genres={data.settings?.genres ?? []} onClose={() => setOpen(null)} /> : null}
      {open === 'shape' ? <ShapePicker now={data.on ? data.settings?.preset : null} taking={start.busy} onClose={() => setOpen(null)} onTake={(id) => {
        if (data.settings?.adjusted && data.on && !window.confirm('The stages and beats you changed will be replaced by those of this shape. Go on?')) return;
        void start.run(async () => { await write('put_records', { reason: `Took the shape ${id}`, records: [{ type: 'project', scoring: { on: true, preset: id, reset: true } }] }); setOpen(null); });
      }} /> : null}
      <ErrorNote error={start.error} />
    </main>
  );
}

const BEAT_STATE: Record<string, [string, string]> = { landed: ['good', 'lands'], waiting: ['proposed', 'waits for review'], missing: ['warn', 'not found'], ahead: ['plain', 'not written yet'] };

/** The beats of the path, and what readers of the genre come for. */
const TROPE_STATE: Record<string, string> = { done: 'lands', waiting: 'waits for review', missing: 'not there', under_way: 'under way', ahead: 'still to come', dropped: 'dropped' };
/** What was planned, at the size it is meant at, and where each part of it is. */
function Tropes({ rows }: { rows: TropeRow[] }) {
  const plan = usePlan();
  const whose = (row: TropeRow): string => (row.level === 'scene' ? plan.sceneLabel(row.of) : [...(plan.project?.chapters ?? []), ...(plan.project?.books ?? [])].find((one) => one.id === row.of)?.title ?? row.of);
  return (
    <section>
      <h2>Planned tropes <span className="count">{rows.length}</span></h2>
      <p className="small muted">For the whole book, for a chapter or for a scene. Each has to land by its place, or be dropped with a reason that somebody else agrees to.</p>
      <table className="table">
        <thead><tr><th scope="col">Trope</th><th scope="col">For</th><th scope="col">Stands</th><th scope="col">Where</th><th scope="col">Due by</th></tr></thead>
        <tbody>{(['book', 'chapter', 'scene'] as const).flatMap((level) => rows.filter((row) => row.level === level)).map((row) => (
          <tr key={`${row.of}.${row.technique}`}>
            <th scope="row">{row.name}{row.inverted ? <span className="small muted"> turned over</span> : null}{row.note ?? row.why ? <span className="block small muted">{row.note ?? row.why}</span> : null}{row.asked ? <span className="block small muted">Asked to drop it, waiting for a second look: {row.asked}</span> : null}</th>
            <td>{row.level === 'book' ? 'The book' : row.level === 'chapter' ? `Chapter: ${whose(row)}` : whose(row)}</td>
            <td><Tag kind={row.state === 'missing' ? 'warn' : row.state === 'done' ? 'plain' : 'proposed'}>{TROPE_STATE[row.state] ?? row.state}</Tag></td>
            <td>{row.uses.map((use) => <span key={use.link} className="block small"><a href={href(`scene/${use.scene}`, { link: use.link })}>{plan.sceneLabel(use.scene)}</a>{use.stage ? `, ${{ setup: 'set up', build: 'built on', payoff: 'paid off' }[use.stage] ?? use.stage}` : ''}{use.accepted ? '' : ', not reviewed'}</span>)}</td>
            <td className="small">{row.due ? plan.sceneLabel(row.due) : 'the end'}</td>
          </tr>
        ))}</tbody>
      </table>
    </section>
  );
}

function PathView({ data }: { data: PointsAnswer }) {
  const plan = usePlan();
  const books = [...new Set(data.beats.map((one) => one.book))];
  if (!data.beats.length && !data.expectations.length) return null;
  const bookName = (book: string | null): string => plan.project?.books.find((one) => one.id === book)?.title ?? '';
  return (
    <>
      {data.beats.length ? (
        <section>
          <h2>The path</h2>
          <p className="small muted">{data.settings?.path === 'follow' ? 'The manuscript is checked for every beat, and for their order.' : 'A guide: writers are told of it, and nothing is checked.'} A beat falls to the scene nearest its place, or to the one you give it to.</p>
          {books.map((book) => (
            <div key={book ?? ''}>
              {books.length > 1 ? <h3>{bookName(book)}</h3> : null}
              <table className="table">
                <thead><tr><th scope="col">At</th><th scope="col">Beat</th><th scope="col">Scene</th><th scope="col">In the text</th></tr></thead>
                <tbody>{data.beats.filter((one) => one.book === book).map((beat) => (
                  <tr key={beat.id}>
                    <td className="nowrap">{Math.round(beat.at * 100)}%</td><th scope="row">{beat.name}<span className="block small muted">{beat.about}</span></th>
                    <td>{beat.scene ? <a href={href('points', { scene: beat.scene })}>{plan.sceneLabel(beat.scene)}</a> : ''}{beat.planned ? <span className="small muted"> given</span> : null}</td>
                    <td><Tag kind={BEAT_STATE[beat.state]![0]}>{BEAT_STATE[beat.state]![1]}</Tag> {beat.landings?.map((one) => <a key={one.link} className="serif" href={href(`scene/${one.scene}`, { link: one.link })}>“{one.quote}”</a>)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ))}
        </section>
      ) : null}
      {data.expectations.length ? (
        <section>
          <h2>What readers expect</h2>
          <table className="table">
            <thead><tr><th scope="col">Genre</th><th scope="col">Expectation</th><th scope="col">By</th><th scope="col">Stands</th></tr></thead>
            <tbody>{data.expectations.map((one) => (
              <tr key={`${one.book}${one.key}`}>
                <td>{words(one.genre)}{books.length > 1 ? <span className="small muted"> {bookName(one.book)}</span> : null}</td><th scope="row">{one.name}<span className="block small muted">one of {one.any_of.map(words).join(', ')}</span></th><td>{Math.round(one.by * 100)}%</td>
                <td>{one.subverted ? <Tag>broken on purpose</Tag> : one.met ? <Tag kind="good">met</Tag> : one.waiting ? <Tag kind="proposed">waits for review</Tag> : one.due ? <Tag kind="warn">not met</Tag> : <Tag kind="plain">still to come</Tag>}</td>
              </tr>
            ))}</tbody>
          </table>
        </section>
      ) : null}
    </>
  );
}

function SceneDetailView({ sceneId, techniques, beats }: { sceneId: string; techniques: Technique[]; beats: Beat[] }) {
  const plan = usePlan();
  const found = useLoad<SceneDetail>(`points/${sceneId}`, () => call('get_points', { scene: sceneId }));
  const action = useAction();
  const record = useLoad<{ records: Array<{ data: Record<string, any> }> }>(`points/record/${sceneId}`, () => call('get_records', { ids: [sceneId] }));
  const data = found.data;
  const planned: Array<{ technique: string; note?: string }> = record.data?.records[0]?.data.techniques ?? [];
  const setPlanned = (next: typeof planned) => action.run(() => write('put_records', { reason: 'Planned techniques', records: [{ id: sceneId, techniques: next }] }));
  const scene = record.data?.records[0]?.data;
  const [intent, setIntent] = useState<string>();
  const saveIntent = () => action.run(async () => { await write('put_records', { reason: 'What the author means with the scene', records: [{ id: sceneId, intent: intent ?? '' }] }); setIntent(undefined); });
  const name = (id: string): string => techniques.find((one) => one.id === id)?.name ?? words(id);
  if (!data) return found.error ? <ErrorNote error={found.error} /> : <Loading />;
  const own = scene?.beats as string[] | undefined;
  const byPlace = (data.beats ?? []).filter((one) => !one.planned && one.scene === sceneId);
  return (
    <section className="scene-points">
      <div className="section-head"><h2>{plan.sceneLabel(sceneId)}</h2><a className="small" href={href(`scene/${sceneId}`)}>Open the scene</a><span className="grow" /><button className="btn quiet small" onClick={() => go('points', {}, true)}>Close</button></div>
      <p><GapTags row={data} />{data.free ? <span className="muted">You want it as it is. No points are asked of it.</span> : !data.gaps.length && data.on ? <span className="muted">It brings what is wanted of it.</span> : null}</p>
      {plan.can('author') && scene ? (
        <form className="form scene-intent" onSubmit={(event) => { event.preventDefault(); void saveIntent(); }}>
          <label>What you mean with this scene <span className="small muted">Told to whoever writes it. Only you can change it.</span><textarea rows={2} value={intent ?? scene.intent ?? ''} onChange={(event) => setIntent(event.target.value)} /></label>
          <div className="row">{intent !== undefined && intent !== (scene.intent ?? '') ? <button className="btn small primary" disabled={action.busy}>Save</button> : null}
            <label className="check"><input type="checkbox" checked={scene.free === true} disabled={action.busy} onChange={() => void action.run(() => write('put_records', { reason: 'Whether points are asked of the scene', records: [{ id: sceneId, free: scene.free !== true }] }))} /> Leave this scene as it is: ask no points of it</label></div>
        </form>
      ) : scene?.intent ? <p>The author means: {scene.intent}</p> : null}
      {data.beats?.map((beat) => <p key={beat.id}>On the path: <strong>{beat.name}</strong>, {beat.about}. <Tag kind={BEAT_STATE[beat.state]![0]}>{BEAT_STATE[beat.state]![1]}</Tag></p>)}
      {data.uses.length ? (
        <table className="table"><thead><tr><th scope="col">Technique</th><th scope="col">Brings</th><th scope="col">Where</th></tr></thead>
          <tbody>{data.uses.map((use, index) => <tr key={use.link ?? index}><th scope="row">{use.name}</th><td>{sumWords(use.points) || 'nothing'}{use.worth ? <span className="small muted"> less, because it was used shortly before</span> : null}</td><td>{use.link ? <><a className="serif" href={href(`scene/${sceneId}`, { link: use.link })}>“{use.quote}”</a> {use.review === 'proposed' ? <Tag kind="proposed">waits for review</Tag> : null}</> : <span className="muted">planned{use.note ? `: ${use.note}` : ''}</span>}</td></tr>)}</tbody></table>
      ) : <p className="muted">Nothing here brings points yet.</p>}
      {data.planned_not_found?.length ? <p>Planned, and connected to no passage: {data.planned_not_found.map(name).join(', ')}.</p> : null}
      {Object.entries(data.would_help ?? {}).filter(([, ids]) => ids.length).map(([category, ids]) => <p key={category} className="small">Would bring {words(category)}, and was not used lately: {ids.map(name).join(', ')}.</p>)}
      {plan.can('author', 'coordinator', 'planner') && record.data ? (
        <p className="row"><span className="small">Planned:</span>
          {planned.map((one, index) => <span key={index} className="chip">{name(one.technique)} <button className="link-button" disabled={action.busy} onClick={() => void setPlanned(planned.filter((_, at) => at !== index))} aria-label={`Take ${name(one.technique)} out of the plan`}>×</button></span>)}
          <TechniqueSelect techniques={techniques.filter((one) => !one.avoid)} value="" disabled={action.busy} label="Plan a technique for this scene" first="Plan a technique…" onChange={(id) => { if (id) void setPlanned([...planned, { technique: id }]); }} />
          {beats.length ? <>
            {(own ?? []).map((id) => <span key={id} className="chip">{beats.find((one) => one.id === id)?.name ?? words(id)} <button className="link-button" disabled={action.busy} aria-label="Take this beat off the scene" onClick={() => void action.run(() => write('put_records', { reason: 'Moved a beat', records: [{ id: sceneId, beats: own!.filter((one) => one !== id) }] }))}>×</button></span>)}
            <select value="" disabled={action.busy} aria-label="Give this scene a beat of the path" onChange={(event) => { if (event.target.value) void action.run(() => write('put_records', { reason: 'Moved a beat', records: [{ id: sceneId, beats: [...(own ?? []), event.target.value] }] })); }}><option value="">{byPlace.length ? 'Give it another beat…' : 'Give it a beat…'}</option>{beats.filter((one) => !own?.includes(one.id)).map((one) => <option key={one.id} value={one.id}>{one.name}</option>)}</select>
          </> : null}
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

function Settings({ data, shapeName, genreList, onClose }: { data: PointsAnswer; shapeName?: string; genreList: Array<{ id: string; name: string; says: string }>; onClose: () => void }) {
  const action = useAction();
  const now = data.settings!;
  const categories = Object.keys(data.categories ?? {});
  const [curve, setCurve] = useState(() => now.curve.map((one) => ({ at: String(Math.round(one.at * 100)), want: Object.fromEntries(['total', ...categories].map((category) => [category, cell(one.want[category])])) })));
  const [beats, setBeats] = useState(() => now.beats.map((one) => ({ ...one, at: String(Math.round(one.at * 100)) })));
  const [path, setPath] = useState(now.path);
  const [genres, setGenres] = useState(now.genres);
  const [every, setEvery] = useState<Record<string, string>>(() => Object.fromEntries(categories.map((category) => [category, now.every[category] ? String(now.every[category]) : ''])));
  const [severity, setSeverity] = useState(now.severity);
  const [scenes, setScenes] = useState(now.scenes ? String(now.scenes) : '');
  const [demand, setDemand] = useState(String(now.demand));
  const [ground, setGround] = useState<Record<string, string>>(() => Object.fromEntries(['character', 'setting', 'world'].map((one) => [one, String(now.ground[one] ?? 0)])));
  const [technique, setTechnique] = useState('');
  const [name, setName] = useState('');
  const [worth, setWorth] = useState<Record<string, string>>({});
  const badPlace = (text: string): boolean => text.trim() === '' || !(Number(text) >= 0 && Number(text) <= 100);
  const wrong = curve.some((one) => badPlace(one.at) || Object.values(one.want).some((text) => parseCell(text) === null)) || beats.some((one) => badPlace(one.at) || !one.name.trim());
  const save = () => action.run(async () => {
    const id = technique === '+' ? name.trim() : technique;
    const points = Object.fromEntries(Object.entries(worth).filter(([, value]) => value.trim() && Number(value)).map(([category, value]) => [category, Number(value)]));
    await write('put_records', { reason: 'Changed the points wanted', records: [{ type: 'project', scoring: {
      curve: curve.map((one) => ({ at: Number(one.at) / 100, want: Object.fromEntries(Object.entries(one.want).map(([category, text]) => [category, parseCell(text)]).filter(([, bound]) => bound)) })),
      every: Object.fromEntries(Object.entries(every).filter(([, most]) => most.trim()).map(([category, most]) => [category, Number(most)])),
      beats: beats.map((one) => ({ ...(one.id ? { id: one.id } : {}), name: one.name.trim(), at: Number(one.at) / 100, about: one.about, ...(one.optional ? { optional: true } : {}) })), path, genres, severity, scenes: scenes.trim() ? Number(scenes) : null, ...(Number(demand) !== now.demand ? { demand: Number(demand) } : {}), ...(Object.entries(ground).some(([one, least]) => Number(least) !== (now.ground[one] ?? 0)) ? { ground: Object.fromEntries(Object.entries(ground).map(([one, least]) => [one, Number(least) || 0])) } : {}),
      ...(id ? { techniques: { [id]: { ...(technique === '+' ? { name: name.trim() } : {}), points } } } : {}),
    } }] });
    onClose();
  });
  const pick = (id: string): void => { setTechnique(id); const points = data.techniques?.find((one) => one.id === id)?.points ?? {}; setWorth(Object.fromEntries(categories.map((category) => [category, points[category] ? String(points[category]) : '']))); };
  const setRow = (index: number, change: Partial<(typeof curve)[number]>): void => setCurve(curve.map((one, at) => (at === index ? { ...one, ...change } : one)));
  const setBeat = (index: number, change: Partial<(typeof beats)[number]>): void => setBeats(beats.map((one, at) => (at === index ? { ...one, ...change } : one)));
  return (
    <Dialog title="What is wanted" onClose={onClose} wide>
      <form className="form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <p>{shapeName ?? 'Your own shape'}{now.adjusted ? ', changed by you' : ''}. {now.adjusted && shapeName ? <button type="button" className="link-button" disabled={action.busy} onClick={() => void action.run(async () => { await write('put_records', { reason: 'Back to the shape as it was', records: [{ type: 'project', scoring: { preset: now.preset, reset: true } }] }); onClose(); })}>Put it back as it was</button> : null}</p>
        <div className="grid">
          <label>The path is<select value={path} onChange={(event) => setPath(event.target.value)}><option value="guide">a guide: writers are told of its beats</option><option value="follow">to be followed: every beat is checked for</option><option value="off">not used</option></select></label>
          <label>A scene outside what is wanted is<select value={severity} onChange={(event) => setSeverity(event.target.value)}><option value="info">for information only</option><option value="warning">a warning, which needs a decision</option><option value="block">a block to approval</option></select></label>
          <label>How many scenes a book will have<input type="number" min={1} value={scenes} onChange={(event) => setScenes(event.target.value)} placeholder="As many as are planned now" /></label>
          <label>How much of the shape is asked<input type="number" min={0.25} max={4} step={0.25} value={demand} onChange={(event) => setDemand(event.target.value)} /><span className="small muted">1.5 asks for one and a half times what the table below says.</span></label>
          {['character', 'setting', 'world'].map((one) => <label key={one}>Of {one === 'character' ? 'its people' : one === 'setting' ? 'its place' : 'how the world works'}, in every scene<input type="number" min={0} value={ground[one]} onChange={(event) => setGround({ ...ground, [one]: event.target.value })} /></label>)}
        </div>
        <fieldset>
          <legend>Genres <span className="muted">each brings what its readers expect; a story can have several</span></legend>
          <div className="checks">{genreList.map((one) => <label key={one.id} className="check" title={one.says}><input type="checkbox" checked={genres.includes(one.id)} onChange={() => setGenres(genres.includes(one.id) ? genres.filter((id) => id !== one.id) : [...genres, one.id])} /> {one.name}</label>)}</div>
        </fieldset>
        <fieldset>
          <legend>Beats of the path <span className="muted">yours to change</span></legend>
          {beats.map((beat, index) => (
            <div key={index} className="beat-edit">
              <span><input value={beat.at} inputMode="numeric" aria-label={`Where ${beat.name || 'this beat'} falls, in percent`} aria-invalid={badPlace(beat.at)} onChange={(event) => setBeat(index, { at: event.target.value })} /> %</span>
              <input value={beat.name} aria-label="Name of the beat" aria-invalid={!beat.name.trim()} placeholder="Name" onChange={(event) => setBeat(index, { name: event.target.value })} />
              <input value={beat.about} aria-label={`What happens in ${beat.name || 'this beat'}`} placeholder="What happens" onChange={(event) => setBeat(index, { about: event.target.value })} />
              <button type="button" className="btn quiet small" aria-label={`Remove ${beat.name || 'this beat'}`} onClick={() => setBeats(beats.filter((_, at) => at !== index))}>×</button>
            </div>
          ))}
          <button type="button" className="btn quiet small" onClick={() => setBeats([...beats, { id: '', name: '', at: '', about: '' }])}>Add a beat</button>
        </fieldset>
        <fieldset>
          <legend>Points per scene <span className="muted">3 means at least 3; 3-8 means 3 to 8; empty asks nothing. In between, the numbers move in a straight line.</span></legend>
          <div className="points-grid">
            <table className="table">
              <thead><tr><th scope="col">At</th>{['total', ...categories].map((category) => <th key={category} scope="col">{words(category)}</th>)}<th scope="col"><span className="small">Remove</span></th></tr></thead>
              <tbody>
                {curve.map((one, index) => (
                  <tr key={index}>
                    <td className="nowrap"><input value={one.at} inputMode="numeric" aria-label="Percent of the way through" onChange={(event) => setRow(index, { at: event.target.value })} /> %</td>
                    {['total', ...categories].map((category) => <td key={category}><input value={one.want[category] ?? ''} aria-invalid={parseCell(one.want[category] ?? '') === null} aria-label={`${words(category)} at ${one.at}%`} onChange={(event) => setRow(index, { want: { ...one.want, [category]: event.target.value } })} /></td>)}
                    <td>{curve.length > 1 ? <button type="button" className="btn quiet small" aria-label={`Remove the row at ${one.at}%`} onClick={() => setCurve(curve.filter((_, at) => at !== index))}>×</button> : null}</td>
                  </tr>
                ))}
                <tr><td className="small">May pass without</td><td />{categories.map((category) => <td key={category}><input value={every[category] ?? ''} inputMode="numeric" aria-label={`Scenes that may pass without ${words(category)}`} onChange={(event) => setEvery({ ...every, [category]: event.target.value })} /></td>)}<td /></tr>
              </tbody>
            </table>
          </div>
          <button type="button" className="btn quiet small" onClick={() => setCurve([...curve, { at: '', want: {} }])}>Add a stage</button>
        </fieldset>
        <fieldset>
          <legend>What one technique is worth <span className="muted">optional</span></legend>
          <div className="row"><TechniqueSelect techniques={data.techniques ?? []} value={technique === '+' ? '' : technique} label="Technique" first={technique === '+' ? 'One of your own' : 'Change none'} onChange={pick} /><button type="button" className="btn quiet small" onClick={() => pick('+')}>Add one of your own</button></div>
          {technique === '+' ? <label>Its name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="the empty chair" /></label> : null}
          {technique ? <div className="checks points-worth">{categories.map((category) => <label key={category}>{words(category)}<input type="number" min={-10} max={10} step="any" value={worth[category] ?? ''} onChange={(event) => setWorth({ ...worth, [category]: event.target.value })} /></label>)}</div> : null}
        </fieldset>
        {wrong ? <p className="note note-warn">Each stage and beat needs a percentage from 0 to 100, each beat a name, and each other field is empty, a number such as 3, or a range such as 3-8.</p> : null}
        <ErrorNote error={action.error} />
        <div className="row">
          <button className="btn primary" disabled={action.busy || wrong || (technique === '+' && !name.trim())}>Save</button>
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button><span className="grow" />
          <button type="button" className="btn quiet" disabled={action.busy} onClick={() => void action.run(async () => { await write('put_records', { reason: 'Turned off points for interest', records: [{ type: 'project', scoring: { on: false } }] }); onClose(); })}>Ask for no points</button>
        </div>
      </form>
    </Dialog>
  );
}

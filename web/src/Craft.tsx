import { useMemo, useState } from 'react';
import { call, useLoad, write } from './api';
import { words } from './lib';
import type { Bound, Sum, Technique } from './Points';
import { Dialog, ErrorNote, Loading, Tag, useAction, usePlan } from './ui';

/** Choosing a shape for the story, and saying what the author means with it. */

export interface Beat { id: string; name: string; at: number; about: string; optional?: boolean }
interface ShapeBrief { id: string; name: string; says: string; of?: string; beats: number }
interface GenreBrief { id: string; name: string; says: string }
interface ShapeFull { id: string; name: string; says: string; of?: string; curve: Array<{ at: number; want: Record<string, Bound> }>; every: Sum; beats: Beat[] }
interface GenreFull extends GenreBrief { expects: Array<{ id: string; name: string; by: number; any: string[] }>; every: Sum }

export const useShapes = () => useLoad<{ shapes: ShapeBrief[]; genres: GenreBrief[] }>('shapes', () => call('get_shapes'));
export const sumWords = (points: Sum): string => Object.entries(points).filter(([category, value]) => value && category !== 'total').map(([category, value]) => `${words(category)} ${value}`).join(', ');

/** A choice among the techniques, by what they are about. */
export function TechniqueSelect({ techniques, value, onChange, first, label, disabled, without = [] }: { techniques: Technique[]; value: string; onChange: (id: string) => void; first: string; label?: string; disabled?: boolean; without?: string[] }) {
  const groups = [...new Set(techniques.map((one) => one.group ?? 'Your own'))];
  return (
    <select value={value} disabled={disabled} aria-label={label} onChange={(event) => onChange(event.target.value)}>
      <option value="">{first}</option>
      {groups.map((group) => <optgroup key={group} label={group}>{techniques.filter((one) => (one.group ?? 'Your own') === group && !without.includes(one.id)).map((one) => <option key={one.id} value={one.id}>{one.name} ({sumWords(one.points)})</option>)}</optgroup>)}
    </select>
  );
}

/** Techniques as a list of names that can be added to and taken from. */
function TechniqueList({ label, hint, techniques, value, onChange, without }: { label: string; hint: string; techniques: Technique[]; value: string[]; onChange: (ids: string[]) => void; without?: string[] }) {
  return (
    <fieldset>
      <legend>{label} <span className="muted">{hint}</span></legend>
      <div className="row">
        {value.map((id) => { const name = techniques.find((one) => one.id === id)?.name ?? words(id); return <span key={id} className="chip">{name} <button type="button" className="link-button" aria-label={`Take out ${name}`} onClick={() => onChange(value.filter((one) => one !== id))}>×</button></span>; })}
        <TechniqueSelect techniques={techniques} value="" onChange={(id) => { if (id) onChange([...value, id]); }} first="Add one…" label={`${label}: add a technique`} without={[...value, ...(without ?? [])]} />
      </div>
    </fieldset>
  );
}

/** Every shape and the paths inside it, with a look at one before it is taken. */
export function ShapePicker({ now, taking, onTake, onClose }: { now?: string | null; taking: boolean; onTake: (id: string) => void; onClose: () => void }) {
  const list = useShapes();
  const [find, setFind] = useState('');
  const [chosen, setChosen] = useState(now && now !== 'custom' ? now : 'three_act');
  const full = useLoad<{ shape: ShapeFull }>(`shape/${chosen}`, () => call('get_shapes', { shape: chosen }));
  const all = list.data?.shapes ?? [];
  const wanted = find.toLowerCase().trim();
  const hits = (one: ShapeBrief): boolean => !wanted || `${one.name} ${one.says}`.toLowerCase().includes(wanted);
  const families = all.filter((one) => !one.of).map((family) => { const paths = all.filter((one) => one.of === family.id); return { family, paths: hits(family) && wanted ? paths : paths.filter(hits), shown: hits(family) || paths.some(hits) }; }).filter((one) => one.shown);
  const shape = full.data?.shape;
  const item = (one: ShapeBrief, path: boolean) => (
    <button key={one.id} type="button" className={`list-row shape-row ${path ? 'shape-path' : ''}`} aria-current={one.id === chosen} onClick={() => setChosen(one.id)}>{one.name}{one.id === now ? <span className="small muted">in use</span> : null}</button>
  );
  return (
    <Dialog title="Choose a shape" onClose={onClose} wide>
      <div className="shapes">
        <div className="shapes-list">
          <input type="search" value={find} onChange={(event) => setFind(event.target.value)} placeholder="heist, second chance, Campbell…" aria-label="Find a shape" />
          <div className="shapes-scroll">
            {!list.data ? <Loading /> : families.map(({ family, paths }) => <div key={family.id}>{item(family, false)}{paths.map((one) => item(one, true))}</div>)}
            {list.data && !families.length ? <p className="muted pad">None with these words.</p> : null}
          </div>
        </div>
        <div className="shapes-look">
          {shape ? (
            <>
              <h3>{shape.name}</h3>
              <p>{shape.says}.</p>
              {shape.of ? <p className="small muted">A path of “{all.find((one) => one.id === shape.of)?.name}”.</p> : <p className="small muted">A shape. It has {all.filter((one) => one.of === shape.id).length} more definite paths, listed under it.</p>}
              <ol className="beats">{shape.beats.map((beat) => <li key={beat.id}><span className="beat-at">{Math.round(beat.at * 100)}%</span><span><strong>{beat.name}</strong>{beat.optional ? <span className="small muted"> may be left out</span> : null}<span className="block small">{beat.about}</span></span></li>)}</ol>
              <button type="button" className="btn primary" disabled={taking} onClick={() => onTake(shape.id)}>Use {shape.name}</button>
              <p className="small muted">Everything in it can be changed afterwards. What techniques are worth, your vision and the targets of single scenes stay as they are.</p>
            </>
          ) : <Loading />}
          <ErrorNote error={list.error ?? full.error} />
        </div>
      </div>
    </Dialog>
  );
}

interface VisionData { statement?: string; names?: string[]; tone?: string[]; favor?: string[]; avoid?: string[]; must?: string[]; subverts?: string[]; emphasis?: Record<string, number> }
const EMPHASIS: Array<[string, string]> = [['0', 'none at all'], ['0.5', 'half'], ['1', 'as the shape has it'], ['1.5', 'half as much again'], ['2', 'twice'], ['3', 'three times']];

/** What the author means. It stands over shapes, genres and numbers, and nobody else can change it. */
export function VisionForm({ techniques, categories, genres, onClose }: { techniques: Technique[]; categories: string[]; genres: string[]; onClose: () => void }) {
  const plan = usePlan();
  const action = useAction();
  const now: VisionData = plan.project?.project?.vision ?? {};
  const [statement, setStatement] = useState(now.statement ?? '');
  const [tone, setTone] = useState((now.tone ?? []).join('\n'));
  const [names, setNames] = useState((now.names ?? []).join('\n'));
  const [favor, setFavor] = useState(now.favor ?? []);
  const [avoid, setAvoid] = useState(now.avoid ?? []);
  const [must, setMust] = useState(now.must ?? []);
  const [subverts, setSubverts] = useState(now.subverts ?? []);
  const [emphasis, setEmphasis] = useState<Record<string, number>>(now.emphasis ?? {});
  const expects = useLoad<GenreFull[]>(genres.length ? `genres/${genres.join()}` : null, () => Promise.all(genres.map((genre) => call<{ genre: GenreFull }>('get_shapes', { genre }).then((answer) => answer.genre))));
  const save = () => action.run(async () => {
    await write('put_records', { reason: 'Changed the vision', records: [{ type: 'project', vision: { statement, names: names.split('\n').map((one) => one.trim()).filter(Boolean), tone: tone.split('\n').map((one) => one.trim()).filter(Boolean), favor, avoid, must, subverts, emphasis: { ...Object.fromEntries(Object.keys(now.emphasis ?? {}).map((category) => [category, null])), ...emphasis } } }] });
    onClose();
  });
  return (
    <Dialog title="Your vision" onClose={onClose} wide>
      <form className="form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <p>Everybody who works on a scene is told this first. It comes before any shape, genre or number, and only you can change it.</p>
        <label>What this story is, and what it must not turn into<textarea rows={4} value={statement} onChange={(event) => setStatement(event.target.value)} placeholder="A quiet book about a loud family. Nobody is a villain. The letter is never explained." autoFocus /></label>
        <label>Tone <span className="small muted">One a line.</span><textarea rows={2} value={tone} onChange={(event) => setTone(event.target.value)} placeholder={'dry, never cruel\nplain words'} /></label>
        <label>Banned names I want anyway <span className="small muted">One a line. Names that AI models fall back on, such as Elara or Eldoria, are kept out unless you ask for them here or use them yourself.</span><textarea rows={2} value={names} onChange={(event) => setNames(event.target.value)} /></label>
        <TechniqueList label="I like to use" hint="suggested first" techniques={techniques} value={favor} onChange={setFavor} without={avoid} />
        <TechniqueList label="Never in this story" hint="not suggested; a scene that uses one is blocked" techniques={techniques} value={avoid} onChange={setAvoid} without={[...favor, ...must]} />
        <TechniqueList label="Has to be somewhere" hint="reported if the story ends without it" techniques={techniques} value={must} onChange={setMust} without={avoid} />
        {expects.data?.length ? (
          <fieldset>
            <legend>What readers expect, and this story breaks on purpose</legend>
            {expects.data.map((genre) => <div key={genre.id}><p className="small muted">{genre.name}</p><div className="checks">{genre.expects.map((one) => { const id = `${genre.id}.${one.id}`; return <label key={id} className="check"><input type="checkbox" checked={subverts.includes(id)} onChange={() => setSubverts(subverts.includes(id) ? subverts.filter((other) => other !== id) : [...subverts, id])} /> {one.name}</label>; })}</div></div>)}
          </fieldset>
        ) : null}
        <fieldset>
          <legend>More or less of <span className="muted">whatever shape is used</span></legend>
          <div className="emphasis">{categories.map((category) => <label key={category}>{words(category)}<select value={String(emphasis[category] ?? 1)} onChange={(event) => { const { [category]: _old, ...rest } = emphasis; setEmphasis(event.target.value === '1' ? rest : { ...rest, [category]: Number(event.target.value) }); }}>{EMPHASIS.some(([value]) => value === String(emphasis[category] ?? 1)) ? null : <option value={String(emphasis[category])}>{emphasis[category]} times</option>}{EMPHASIS.map(([value, says]) => <option key={value} value={value}>{says}</option>)}</select></label>)}</div>
        </fieldset>
        <ErrorNote error={action.error} />
        <div className="row"><button className="btn primary" disabled={action.busy}>Save</button><button type="button" className="btn quiet" onClick={onClose}>Cancel</button></div>
      </form>
    </Dialog>
  );
}

/** What techniques there are, and what each is worth, to look through. */
export function TechniqueTable({ techniques }: { techniques: Technique[] }) {
  const [find, setFind] = useState('');
  const [group, setGroup] = useState('');
  const groups = useMemo(() => [...new Set(techniques.map((one) => one.group ?? 'Your own'))], [techniques]);
  const wanted = find.toLowerCase().trim();
  const shown = techniques.filter((one) => (!group || (one.group ?? 'Your own') === group) && (!wanted || `${one.name} ${one.about} ${Object.keys(one.points).join(' ')}`.toLowerCase().includes(wanted)));
  return (
    <>
      <div className="row"><input type="search" value={find} onChange={(event) => setFind(event.target.value)} placeholder="Find by name or category" aria-label="Find a technique" /><select value={group} onChange={(event) => setGroup(event.target.value)} aria-label="Only of one kind"><option value="">All kinds</option>{groups.map((one) => <option key={one}>{one}</option>)}</select><span className="small muted">{shown.length} shown</span></div>
      <table className="table">
        <thead><tr><th scope="col">Technique</th><th scope="col">Points</th><th scope="col">What it is</th></tr></thead>
        <tbody>{shown.map((one) => <tr key={one.id}><th scope="row">{one.name} {one.avoid ? <Tag kind="bad">never here</Tag> : one.favor ? <Tag kind="good">you like it</Tag> : null}{one.custom ? <span className="small muted"> changed here</span> : null}</th><td>{sumWords(one.points)}</td><td>{one.about}</td></tr>)}</tbody>
      </table>
    </>
  );
}

import { useState } from 'react';
import { call, downloadPackage, say, write } from './api';
import { go, href, number, plural, saveFile, words } from './lib';
import type { OutlineScene } from './types';
import { Dialog, Empty, ErrorNote, RecordPicker, StateTag, Tag, useAction, usePlan } from './ui';
import { VoiceNote } from './Voice';

/** The example from the specification, made through the same operations anyone else uses. */
async function loadExample(): Promise<void> {
  await write('put_records', {
    reason: 'The example scene',
    records: [
      { type: 'project', title: 'The Blue Seal', brief: 'A made-up book, used as an example.', pov: 'First person, Jamie, past tense.', protected: ['Nobody but Jamie reads the letter before the last chapter.'] },
      { type: 'book', id: 'book1', title: 'Book one' },
      { type: 'chapter', id: 'ch3', title: 'Three', book: 'book1' },
      { type: 'object', id: 'char-cal', kind: 'person', name: 'Cal', description: 'Jamie\u2019s older brother. Says less than he knows.' },
      { type: 'object', id: 'char-noah', kind: 'person', name: 'Noah', description: 'Away at the coast. Talked about more than seen.' },
      { type: 'object', id: 'jamie', kind: 'person', name: 'Jamie', description: 'The narrator.' },
      { type: 'object', id: 'kitchen', kind: 'place', name: 'The kitchen', scanName: false },
      { type: 'object', id: 'letter', kind: 'item', name: 'The letter', scanName: false, aliases: ['letter'] },
      { type: 'object', id: 'seal-clue', kind: 'clue', name: 'The blue seal', scanName: false },
      { type: 'object', id: 'seal-maker', kind: 'secret', name: 'Who made the seal', scanName: false },
      { type: 'scene', id: 's14', title: 'The letter', chapter: 'ch3', order: 14, pov: 'jamie', location: 'kitchen', frames: [{ id: 'kitchen-now', mode: 'present', location: 'kitchen' }] },
      { type: 'fact', id: 'cal-has-letter', subject: 'letter', predicate: 'holder', object: 'char-cal', status: 'accepted' },
      { type: 'event', id: 'ev-handoff', title: 'Cal hands Jamie the letter', participants: [{ id: 'char-cal', role: 'giver' }, { id: 'jamie', role: 'receiver' }], scene: 's14', effects: [{ kind: 'transfer', item: 'letter', from: 'char-cal', to: 'jamie' }], status: 'planned' },
      {
        type: 'contract', scene: 's14', requirements: [
          { id: 'a', target: 'char-cal', predicate: 'name_count', min: 1, severity: 'warning', rationale: 'Name Cal.' },
          { id: 'b', target: 'char-cal', predicate: 'physically_present', scope: 'kitchen-now', rationale: 'Put Cal in the room.' },
          { id: 'c', target: 'char-noah', predicate: 'physically_absent', scope: 'kitchen-now', rationale: 'Keep Noah offsite.' },
          { id: 'd', target: 'letter', predicate: 'holder_at_exit', equals: 'jamie', rationale: 'Jamie receives the letter.' },
          { id: 'e', target: 'seal-clue', predicate: 'sets_up', rationale: 'Plant the seal clue.' },
          { id: 'f', target: 'seal-maker', predicate: 'reader_not_told', rationale: 'Conceal the maker.' },
        ], editorial: ['Make Cal\u2019s silence hurt.'],
      },
    ],
  });
  const draft = await write<{ revision: string }>('submit_draft', {
    scene: 's14',
    blocks: [{ text: '\u201cNoah would have told me.\u201d', frame: 'kitchen-now' }, { text: 'Cal slid the envelope across the kitchen table. I slipped it into my coat, careful of the blue wax.', frame: 'kitchen-now' }],
    links: [
      { target: 'char-cal', relation: 'acts', block: 'p2', quote: 'Cal slid the envelope across the kitchen table' },
      { target: 'ev-handoff', relation: 'transfers', ranges: [{ block: 'p2', quote: 'slid the envelope across' }, { block: 'p2', quote: 'I slipped it into my coat' }] },
      { target: 'letter', relation: 'referred_to', block: 'p2', quote: 'envelope' },
      { target: 'seal-clue', relation: 'sets_up', block: 'p2', quote: 'blue wax' },
    ],
  });
  // What the scene cannot show yet is waived with a reason, and stays unknown.
  const proposed = await write<{ change: string; checks: { blocking: Array<{ key: string }> } }>('propose_change', { scene: 's14', revision: draft.revision, title: 'Publish the example scene' });
  for (const finding of proposed.checks.blocking) await write('resolve_finding', { finding: finding.key, change: proposed.change, reason: 'Left open in the example, to show what an unknown looks like.' });
  await write('commit_change', { change: proposed.change });
}

function Lines({ label, value, onChange, hint }: { label: string; value: string; onChange: (text: string) => void; hint?: string }) {
  return <label>{label}{hint ? <span className="small muted"> {hint}</span> : null}<textarea rows={3} value={value} onChange={(event) => onChange(event.target.value)} /></label>;
}
const lengthFrom = (text: string): unknown => { const found = /^\s*([\d,. ]+)\s*(?:[-–]|to)\s*([\d,. ]+)\s*$/.exec(text); const read = (one: string) => Number(one.replace(/[^\d]/g, '')); return found ? { min: read(found[1]!), max: read(found[2]!) } : text.trim() ? { words: read(text) } : null; };
const lines = (text: string): string[] => text.split('\n').map((line) => line.trim()).filter(Boolean);

function ProjectForm({ onClose, creating }: { onClose: () => void; creating?: boolean }) {
  const plan = usePlan();
  const action = useAction();
  const now: Record<string, any> = plan.project?.project ?? {};
  const [title, setTitle] = useState<string>(now.title ?? '');
  const [brief, setBrief] = useState<string>(now.brief ?? '');
  const [genre, setGenre] = useState<string>(now.genre ?? '');
  const [audience, setAudience] = useState<string>(now.audience ?? '');
  const [length, setLength] = useState<string>(now.length?.words ? String(now.length.words) : now.length?.min && now.length?.max ? `${now.length.min}-${now.length.max}` : '');
  const [world, setWorld] = useState<string>(now.world?.kind ?? '');
  const [pov, setPov] = useState<string>(now.pov ?? '');
  const [kept, setKept] = useState<string>((now.protected ?? []).join('\n'));
  const [questions, setQuestions] = useState<string>((now.questions ?? []).join('\n'));
  const [format, setFormat] = useState<string>(now.format ?? 'prose');
  const [tokens, setTokens] = useState<string>(now.budget?.tokens ? String(now.budget.tokens) : '');
  const save = () => action.run(async () => {
    await write('put_records', { reason: creating ? 'Started the project' : 'Changed the brief', records: [{ type: 'project', title, brief, genre, audience, pov, format, length: lengthFrom(length), ...(world || now.world ? { world: world ? { ...(now.world ?? {}), kind: world } : null } : {}), protected: lines(kept), questions: lines(questions), ...(tokens.trim() ? { budget: { ...(now.budget ?? {}), tokens: Number(tokens) } } : {}) }] });
    onClose();
  });
  return (
    <Dialog title={creating ? 'Start a project' : 'The brief'} onClose={onClose}>
      <form className="form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <label>Title<input value={title} onChange={(event) => setTitle(event.target.value)} autoFocus required /></label>
        <label>What the book is<textarea rows={3} value={brief} onChange={(event) => setBrief(event.target.value)} /></label>
        <div className="grid">
          <label>Genre<input value={genre} onChange={(event) => setGenre(event.target.value)} /></label>
          <label>Who it is for<input value={audience} onChange={(event) => setAudience(event.target.value)} /></label>
        </div>
        <label>How long the book should be, in words
          <input value={length} inputMode="numeric" onChange={(event) => setLength(event.target.value)} placeholder={plan.project?.length && plan.project.length.from !== 'author' ? `Advised: ${number(plan.project.length.min)} to ${number(plan.project.length.max)}` : '90000, or 80000-100000'} />
          <span className="small muted">{plan.project?.length?.says ?? 'Left empty, it is advised from the genre.'} Scenes and chapters are as long as they need to be.</span>
        </label>
        <label>The world it is set in
          <select value={world} onChange={(event) => setWorld(event.target.value)}>
            <option value="">Not said: the genres decide</option><option value="modern">Ours, now</option><option value="historical">Ours, long ago</option><option value="altered">Ours, with something added</option><option value="future">To come</option><option value="invented">Invented</option>
          </select>
          <span className="small muted">In any world but ours and now, scenes also have to show how it works.</span>
        </label>
        <label>Point of view and tense<input value={pov} onChange={(event) => setPov(event.target.value)} placeholder="First person, past tense." /></label>
        <label>Written as
          <select value={format} onChange={(event) => setFormat(event.target.value)}>
            <option value="prose">Prose</option>
            <option value="script">A script, for film, television, stage or audio</option>
          </select>
          <span className="small muted">A single scene can differ from this. Text that is already there is not changed.</span>
        </label>
        <Lines label="Outcomes that must not change" hint="One a line. Only the author changes these." value={kept} onChange={setKept} />
        <Lines label="Open questions" hint="One a line." value={questions} onChange={setQuestions} />
        <label>A cap on tokens for the whole project<input type="number" min={0} value={tokens} onChange={(event) => setTokens(event.target.value)} placeholder="None" /></label>
        <ErrorNote error={action.error} />
        <div className="row">
          <button className="btn primary" disabled={!title.trim() || action.busy}>{creating ? 'Start project' : 'Save'}</button>
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}

function ImportForm({ onClose }: { onClose: () => void }) {
  const action = useAction();
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const plan = usePlan();
  const [format, setFormat] = useState<string>(plan.project?.project?.format === 'script' ? 'fountain' : 'markdown');
  const readFile = async (file: File | undefined): Promise<void> => {
    if (!file) return;
    setText(await file.text());
    if (/\.(fountain|spmd)$/i.test(file.name)) setFormat('fountain');
    if (!title) setTitle(file.name.replace(/\.[^.]+$/, ''));
  };
  const run = () => action.run(async () => {
    const answer = await write<{ chapters: number; scenes: Array<{ id: string }> }>('import_text', { text, format, ...(title.trim() ? { title: title.trim() } : {}), reason: 'Imported a manuscript' });
    say(`Brought in ${plural(answer.scenes.length, 'scene')} in ${plural(answer.chapters, 'chapter')}, as published text.`, 'done');
    onClose();
  });
  return (
    <Dialog title="Import a manuscript" onClose={onClose} wide>
      <p>Markdown or plain text. A first- or second-level heading starts a chapter. A third-level heading, or a line of <code>***</code> or <code>---</code>, starts a scene. A script comes in as Fountain: each scene heading starts a scene, and a line such as <code># Act One</code> starts an act. The text comes in as published scenes; names from the plan are found in it at once.</p>
      <form className="form" onSubmit={(event) => { event.preventDefault(); void run(); }}>
        <label>A file<input type="file" accept=".md,.markdown,.txt,.fountain,.spmd,text/plain,text/markdown" onChange={(event) => void readFile(event.target.files?.[0])} /></label>
        <label>Or paste it here<textarea rows={12} value={text} onChange={(event) => setText(event.target.value)} className="mono" /></label>
        <label>What it is
          <select value={format} onChange={(event) => setFormat(event.target.value)}><option value="markdown">Prose, as Markdown or plain text</option><option value="fountain">A script, as Fountain</option></select>
        </label>
        <label>Title of the book, if it has no heading of its own<input value={title} onChange={(event) => setTitle(event.target.value)} /></label>
        <ErrorNote error={action.error} />
        <div className="row">
          <button className="btn primary" disabled={!text.trim() || action.busy}>Import</button>
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}

function AddForm({ what, onClose }: { what: 'chapter' | 'scene'; onClose: () => void }) {
  const plan = usePlan();
  const action = useAction();
  const chapters = plan.project?.chapters ?? [];
  const [title, setTitle] = useState('');
  const [chapter, setChapter] = useState(chapters[chapters.length - 1]?.id ?? '');
  const [pov, setPov] = useState('');
  const [location, setLocation] = useState('');
  const run = () => action.run(async () => {
    const book = plan.project?.books[0]?.id;
    const records: Array<Record<string, unknown>> = [];
    if (!book) records.push({ type: 'book', id: 'book1', title: plan.project?.project?.title ?? 'Book one' });
    if (what === 'chapter') records.push({ type: 'chapter', title, book: book ?? 'book1' });
    else records.push({ type: 'scene', title, ...(chapter ? { chapter } : {}), book: book ?? 'book1', ...(pov ? { pov } : {}), ...(location ? { location } : {}) });
    const answer = await write<{ records: Array<{ id: string; type: string }> }>('put_records', { records, reason: `Added a ${what}` });
    onClose();
    const made = answer.records.find((one) => one.type === 'scene');
    if (made) go(`scene/${made.id}`);
  });
  return (
    <Dialog title={what === 'chapter' ? 'Add a chapter' : 'Add a scene'} onClose={onClose}>
      <form className="form" onSubmit={(event) => { event.preventDefault(); void run(); }}>
        <label>Title<input value={title} onChange={(event) => setTitle(event.target.value)} autoFocus /></label>
        {what === 'scene' ? (
          <>
            <label>Chapter
              <select value={chapter} onChange={(event) => setChapter(event.target.value)}>
                <option value="">None</option>
                {chapters.map((one) => <option key={one.id} value={one.id}>{one.title ?? one.id}</option>)}
              </select>
            </label>
            <label>Told by<RecordPicker value={pov} onChange={setPov} kinds={['person']} types={['object']} /></label>
            <label>Where<RecordPicker value={location} onChange={setLocation} kinds={['place']} types={['object']} /></label>
            <p className="small muted">The scene goes at the end of its chapter. Its contract and text are written in the scene workspace.</p>
          </>
        ) : null}
        <ErrorNote error={action.error} />
        <div className="row">
          <button className="btn primary" disabled={action.busy || (what === 'chapter' && !title.trim())}>Add</button>
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}

export function Overview() {
  const plan = usePlan();
  const project = plan.project;
  const [dialog, setDialog] = useState<'project' | 'import' | 'chapter' | 'scene' | null>(null);
  const action = useAction();
  const dialogs = (
    <>
      {dialog === 'project' ? <ProjectForm creating={!project?.exists} onClose={() => setDialog(null)} /> : null}
      {dialog === 'import' ? <ImportForm onClose={() => setDialog(null)} /> : null}
      {dialog === 'chapter' || dialog === 'scene' ? <AddForm what={dialog} onClose={() => setDialog(null)} /> : null}
    </>
  );

  if (!project?.exists) {
    return (
      <main className="page page-narrow">
        <h1>This folder has no project yet</h1>
        <p>Writers Room keeps a book as a plan, a manuscript and the connections between them. Start in one of three ways.</p>
        <ul className="starts">
          <li>
            <button className="btn primary" onClick={() => setDialog('project')}>Start a project</button>
            <span>Give it a title and a brief. Then add people, places and scenes.</span>
          </li>
          <li>
            <button className="btn" onClick={() => setDialog('import')}>Import a manuscript</button>
            <span>Bring in Markdown or plain text. Headings become chapters and scenes.</span>
          </li>
          <li>
            <button className="btn" disabled={action.busy} onClick={() => void action.run(async () => { await loadExample(); go('scene/s14'); })}>Load the example</button>
            <span>One scene with its contract and connections, to see how it fits together.</span>
          </li>
        </ul>
        <ErrorNote error={action.error} />
        {dialogs}
      </main>
    );
  }

  const data: Record<string, any> = project.project ?? {};
  const scenes = project.scenes;
  const total = scenes.reduce((sum, scene) => sum + scene.words, 0);
  const blocking = scenes.reduce((sum, scene) => sum + (scene.blocking ?? 0), 0);
  const groups: Array<{ id: string | null; title: string; scenes: OutlineScene[] }> = [
    ...project.chapters.map((chapter) => ({ id: chapter.id, title: chapter.title ?? chapter.id, scenes: scenes.filter((scene) => scene.chapter === chapter.id) })),
    ...(scenes.some((scene) => !scene.chapter) ? [{ id: null, title: 'Not in a chapter', scenes: scenes.filter((scene) => !scene.chapter) }] : []),
  ];
  const canPlan = plan.can('author', 'coordinator', 'planner');
  const canImport = plan.can('author', 'coordinator');
  const exportText = (format: 'markdown' | 'text' | 'fountain') => action.run(async () => {
    const answer = await call<{ text: string; cut?: boolean; skipped?: string[] }>('export', { format });
    if (answer.skipped?.length) say(`${plural(answer.skipped.length, 'scene')} in prose ${answer.skipped.length === 1 ? 'is' : 'are'} not in the script.`);
    if (answer.cut) {
      const saved = await write<{ file: string }>('export', { format, to_folder: true });
      say(`The manuscript is long, so it was saved as a file in the project folder: ${saved.file}`, 'done');
      return;
    }
    saveFile(`${String(data.title ?? 'manuscript').replace(/[^\w -]+/g, '').trim() || 'manuscript'}.${format === 'text' ? 'txt' : format === 'fountain' ? 'fountain' : 'md'}`, answer.text, format === 'markdown' ? 'text/markdown' : 'text/plain');
  });
  const takePackage = () => action.run(async () => { saveFile('writers-room-package.json', await downloadPackage()); });

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>{data.title ?? 'Untitled'}</h1>
          {data.brief ? <p className="lede">{data.brief}</p> : <p className="muted">No brief yet.</p>}
        </div>
        {plan.can('author', 'coordinator') ? <button className="btn small" onClick={() => setDialog('project')}>Edit the brief</button> : null}
      </header>

      <div className="overview">
        <section className="overview-main" aria-label="Outline">
          {project.story ? <p className={project.story.done ? 'verdict' : 'verdict verdict-blocked'}>{project.story.done ? 'Done: everything that was asked for is written, no check is open, and it has been read blind as it stands.' : `Not done: ${project.story.missing.join('; ')}.`} <a href={href('board')}>What there is to do</a></p> : null}
          <VoiceNote project={project} />
          <div className="section-head">
            <h2>Outline</h2>
            <p className="small muted">{plural(scenes.length, 'scene')}, {number(total)} words{project.length ? ` of ${number(project.length.min)} to ${number(project.length.max)}${project.length.from === 'author' ? '' : ' advised'}` : ''}{blocking ? `, ${plural(blocking, 'finding')} blocking` : ', nothing blocking'}</p>
            <span className="grow" />
            {canPlan ? <button className="btn small" onClick={() => setDialog('chapter')}>Add chapter</button> : null}
            {canPlan ? <button className="btn small" onClick={() => setDialog('scene')}>Add scene</button> : null}
          </div>
          {!scenes.length ? (
            <Empty title="No scenes yet.">
              <p>Add a scene and write it here, or import a manuscript you already have.</p>
            </Empty>
          ) : (
            <table className="table outline">
              <thead>
                <tr><th scope="col" className="num">No.</th><th scope="col">Scene</th><th scope="col">State</th><th scope="col">Text</th><th scope="col" className="num">Words</th><th scope="col">Contract</th><th scope="col">Open</th></tr>
              </thead>
              {groups.map((group) => (
                <tbody key={group.id ?? 'none'}>
                  <tr className="group-row"><th colSpan={7} scope="rowgroup">{group.title}</th></tr>
                  {group.scenes.length ? group.scenes.map((scene) => (
                    <tr key={scene.id}>
                      <td className="num">{scene.order}</td>
                      <th scope="row"><a href={href(`scene/${scene.id}`)}>{scene.title ?? 'Untitled'}</a> <span className="muted small">{scene.id}</span></th>
                      <td>{scene.standing ?? scene.state ? <StateTag state={(scene.standing ?? scene.state)!} /> : null}</td>
                      <td>{scene.revision ? `${scene.revision}, in the book` : <span className="muted">{scene.standing === 'drafted' ? 'a draft' : 'no text'}</span>}</td>
                      <td className="num">{scene.words ? number(scene.words) : ''}</td>
                      <td>{scene.has_contract ? 'yes' : <span className="muted">none</span>}</td>
                      <td>
                        {scene.blocking ? <Tag kind="bad">{scene.blocking} blocking</Tag> : null}{' '}
                        {scene.warnings ? <Tag kind="warn">{plural(scene.warnings, 'warning')} undecided</Tag> : null}
                        {scene.checks ? <Tag kind="warn">{plural(scene.checks, 'check')}</Tag> : null}
                        {!scene.blocking && !scene.warnings && !scene.checks ? <span className="muted">nothing</span> : null}
                      </td>
                    </tr>
                  )) : <tr><td /><td colSpan={6} className="muted">No scenes in this chapter.</td></tr>}
                </tbody>
              ))}
            </table>
          )}
        </section>

        <aside className="overview-side">
          <section>
            <h2>Rules of the book</h2>
            <dl className="facts">
              {data.pov ? <><dt>Point of view</dt><dd>{data.pov}</dd></> : null}
              {data.genre ? <><dt>Genre</dt><dd>{data.genre}</dd></> : null}
              {data.audience ? <><dt>For</dt><dd>{data.audience}</dd></> : null}
              <dt>Approvals</dt><dd>A draft by an agent needs {plural(project.policy.approvals, 'approval')}. The author publishes directly.</dd>
              <dt>Waivers</dt><dd>Only {project.policy.waiveBlocking.join(' or ')} can waive a blocking finding.</dd>
            </dl>
            {data.protected?.length ? (
              <>
                <h3>Must not change</h3>
                <ul>{data.protected.map((text: string, index: number) => <li key={index}>{text}</li>)}</ul>
              </>
            ) : null}
            {data.questions?.length ? (
              <>
                <h3>Open questions</h3>
                <ul>{data.questions.map((text: string, index: number) => <li key={index}>{text}</li>)}</ul>
              </>
            ) : null}
          </section>
          <section>
            <h2>In the plan</h2>
            <p>
              {Object.entries(project.objects).map(([kind, count]) => <a key={kind} className="count-link" href={href('plan', { kind })}>{count} {words(count === 1 ? kind : kind === 'person' ? 'people' : `${kind}s`)}</a>)}
              <a className="count-link" href={href('plan', { kind: 'fact' })}>{plural(project.counts.facts, 'fact')}</a>
              <a className="count-link" href={href('plan', { kind: 'event' })}>{plural(project.counts.events, 'event')}</a>
            </p>
            {project.counts.links !== undefined ? <p className="small muted">{plural(project.counts.links, 'recorded connection')} between passages and the plan.</p> : null}
          </section>
          <section>
            <h2>In and out</h2>
            <div className="stack">
              {canImport ? <button className="btn small" onClick={() => setDialog('import')}>Import a manuscript…</button> : null}
              <button className="btn small" disabled={action.busy} onClick={() => void exportText('fountain')}>Export the script as Fountain</button>
              <a className="btn small" href={href('dialogue')}>Take out only the dialogue</a>
              <button className="btn small" disabled={action.busy} onClick={() => void exportText('markdown')}>Export as Markdown</button>
              <button className="btn small" disabled={action.busy} onClick={() => void exportText('text')}>Export as plain text</button>
              {plan.can('author') ? <button className="btn small" disabled={action.busy} onClick={() => void takePackage()}>Download the whole project</button> : null}
            </div>
            <p className="small muted">The export is clean prose with nothing added. The project download holds every id, passage, decision and version, for a round trip without loss.</p>
            <ErrorNote error={action.error} />
          </section>
          {project.journal.problems.length ? (
            <section className="note note-bad">
              <h2>Problems in the project folder</h2>
              <ul>{project.journal.problems.map((one) => <li key={one.file}>{one.file}: {one.problem}</li>)}</ul>
            </section>
          ) : null}
        </aside>
      </div>
      {dialogs}
    </main>
  );
}

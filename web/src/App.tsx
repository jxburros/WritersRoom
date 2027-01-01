import { useEffect, useMemo, useRef, useState } from 'react';
import { call, getBranch, getSession, setBranch, startPolling, useLoad, write, type Session } from './api';
import { Board } from './Board';
import { Compare } from './Compare';
import { Dialogue } from './Dialogue';
import { HistoryLog } from './HistoryLog';
import { Inbox } from './Inbox';
import { go, href, isTyping, useRoute } from './lib';
import { Objects } from './Objects';
import { Overview } from './Overview';
import { Points } from './Points';
import { SceneWorkspace } from './SceneWorkspace';
import { Timeline } from './Timeline';
import type { Project, RecordBrief } from './types';
import { Dialog, ErrorNote, Loading, Notices, PlanContext, ShortcutHelp, useAction, type Plan } from './ui';
import { Voice } from './Voice';

const VIEWS: Array<{ path: string; label: string; key: string; asks: string }> = [
  { path: '', label: 'Overview', key: 'o', asks: 'The book, its scenes and how far each is' },
  { path: 'scene', label: 'Scene', key: 's', asks: 'Which exact lines satisfy this scene\u2019s requirements?' },
  { path: 'plan', label: 'Plan', key: 'p', asks: 'Where was this character named, present, speaking, remembered or expected but missing?' },
  { path: 'timeline', label: 'Timeline', key: 't', asks: 'Which events depend on this decision, and when does the reader find out?' },
  { path: 'points', label: 'Points', key: 'n', asks: 'Does every part of the story give the reader enough, and where does it go flat?' },
  { path: 'dialogue', label: 'Dialogue', key: 'd', asks: 'What does everybody say, and what does one character say from beginning to end?' },
  { path: 'compare', label: 'Compare', key: 'c', asks: 'Which links survived, what changed meaning and who needs to revisit their work?' },
  { path: 'inbox', label: 'Inbox', key: 'i', asks: 'What blocks publication, what needs interpretation and what can be waived?' },
  { path: 'board', label: 'Board', key: 'b', asks: 'Which agents are active, waiting, blocked or working from assumptions, and what have they spent?' },
  { path: 'history', label: 'History', key: 'h', asks: 'Who changed what, when and why' },
];

const LAST_SCENE = 'writers-room.last-scene';

async function allRecords(): Promise<RecordBrief[]> {
  const out: RecordBrief[] = [];
  let cursor: string | undefined;
  for (let pages = 0; pages < 10; pages += 1) {
    const answer = await call<{ records: RecordBrief[]; next_cursor?: string }>('get_records', { limit: 200, ...(cursor ? { cursor } : {}) });
    out.push(...answer.records);
    if (!answer.next_cursor) break;
    cursor = answer.next_cursor;
  }
  return out;
}

export function App() {
  const route = useRoute();
  // The branch is part of the address. It is set before any view asks for anything.
  setBranch(route.params.b ?? 'main');
  const [session, setSession] = useState<Session>();
  const [sessionError, setSessionError] = useState<Error>();
  const [help, setHelp] = useState(false);
  const [branching, setBranching] = useState(false);
  useEffect(() => { getSession().then((got) => { setSession(got); startPolling(); }, setSessionError); }, []);

  const project = useLoad<Project>(session ? 'project' : null, () => call('get_project'));
  const records = useLoad<RecordBrief[]>(session && project.data?.exists ? 'records' : null, allRecords);

  const plan = useMemo<Plan>(() => {
    const byId = new Map((records.data ?? []).map((record) => [record.id, record]));
    const scenes = project.data?.scenes ?? [];
    const sceneById = new Map(scenes.map((scene) => [scene.id, scene]));
    const chapters = new Map((project.data?.chapters ?? []).map((chapter) => [chapter.id, chapter]));
    const name = (id?: string | null): string => {
      if (!id) return '';
      if (id === 'reader') return 'the reader';
      const bare = id.split('#')[0]!;
      const record = byId.get(bare);
      if (record?.name) return record.name;
      if (record?.type === 'fact') return `${name(record.subject)}: ${record.predicate} ${typeof record.value === 'string' ? name(record.value) : String(record.value ?? '')}`.trim();
      const scene = sceneById.get(bare);
      if (scene) return scene.title ? `${scene.id} ${scene.title}` : scene.id;
      return chapters.get(bare)?.title ?? id;
    };
    const roles = project.data?.you.roles ?? session?.you.roles ?? [];
    return {
      project: project.data, records: records.data ?? [], scenes, name,
      sceneLabel: (id) => { const scene = id ? sceneById.get(id) : undefined; return scene ? `${scene.order}. ${scene.title ?? `Untitled (${scene.id})`}` : id ?? ''; },
      can: (...wanted) => roles.some((role) => wanted.includes(role)),
    };
  }, [project.data, records.data, session]);

  const view = route.path[0] ?? '';
  useEffect(() => { if (view === 'scene' && route.path[1]) window.localStorage.setItem(LAST_SCENE, route.path[1]); }, [view, route.path]);
  const sceneTarget = (): string => {
    const scenes = project.data?.scenes ?? [];
    const last = window.localStorage.getItem(LAST_SCENE);
    const scene = scenes.find((one) => one.id === last) ?? scenes.find((one) => one.has_contract) ?? scenes[0];
    return scene ? `scene/${scene.id}` : '';
  };
  const target = (path: string): string => (path === 'scene' ? sceneTarget() : path === 'compare' ? `compare/${sceneTarget().split('/')[1] ?? ''}` : path);

  // Keys that work everywhere: ? for the list, g and a letter to change view.
  const pendingG = useRef(0);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (isTyping(event.target) || event.metaKey || event.ctrlKey || event.altKey) return;
      if (document.querySelector('dialog[open]') && event.key !== '?') return;
      if (event.key === '?') { event.preventDefault(); setHelp((open) => !open); return; }
      if (event.key === 'g') { pendingG.current = Date.now(); return; }
      if (Date.now() - pendingG.current < 1500) {
        const found = VIEWS.find((one) => one.key === event.key);
        pendingG.current = 0;
        if (found) { event.preventDefault(); go(target(found.path)); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  useEffect(() => {
    const title = project.data?.project?.title;
    document.title = title ? `${title} · Writers Room` : 'Writers Room';
  }, [project.data]);

  if (sessionError) return <main className="page"><ErrorNote error={sessionError} /></main>;
  if (!session || (!project.data && !project.error)) return <main className="page"><Loading what="Opening the project" /></main>;

  const exists = project.data?.exists === true;
  const branches = project.data?.branches ?? [];
  const reading = view === 'scene' && route.params.view === 'read';
  let body;
  if (project.error && !project.data) body = <main className="page"><ErrorNote error={project.error} onRetry={project.reload} /></main>;
  else if (!exists || view === '') body = <Overview />;
  else if (view === 'scene') body = route.path[1] ? <SceneWorkspace key={`${getBranch()}/${route.path[1]}`} sceneId={route.path[1]} /> : <SceneChooser />;
  else if (view === 'plan') body = <Objects id={route.path[1]} />;
  else if (view === 'timeline') body = <Timeline />;
  else if (view === 'points') body = <Points />;
  else if (view === 'dialogue') body = <Dialogue />;
  else if (view === 'compare') body = <Compare sceneId={route.path[1]} />;
  else if (view === 'inbox') body = <Inbox />;
  else if (view === 'board') body = <Board />;
  else if (view === 'voice') body = <Voice />;
  else if (view === 'history') body = <HistoryLog />;
  else body = <main className="page"><p>There is nothing at this address. <a href={href('')}>Go to the overview.</a></p></main>;

  return (
    <PlanContext.Provider value={plan}>
      <a className="skip" href="#main">Skip to the content</a>
      {reading ? null : (
        <header className="top">
          <a className="wordmark" href={href('')}>Writers Room</a>
          {exists ? <span className="book-title" title={session.folder}>{project.data?.project?.title ?? 'Untitled'}</span> : null}
          {exists ? (
            <nav className="nav" aria-label="Views">
              {VIEWS.map((one) => (
                <a key={one.path} href={href(target(one.path))} aria-current={view === one.path ? 'page' : undefined} title={`${one.asks} (g then ${one.key})`}>{one.label}</a>
              ))}
            </nav>
          ) : <span className="nav" />}
          {exists ? (
            <label className="branch">
              <span className="small muted">Branch</span>
              <select value={getBranch()} onChange={(event) => { if (event.target.value === '+') setBranching(true); else go(route.path.join('/'), { ...route.params, b: event.target.value === 'main' ? undefined : event.target.value }); }}>
                {branches.map((branch) => <option key={branch.name} value={branch.name}>{branch.name}</option>)}
                {!branches.some((branch) => branch.name === getBranch()) ? <option value={getBranch()}>{getBranch()}</option> : null}
                <option value="+">New branch…</option>
              </select>
            </label>
          ) : null}
          <span className="you small" title={`You are signed in as ${session.you.name}`}>{session.you.name}, {(project.data?.you.roles ?? session.you.roles).join(' and ')}</span>
          <button className="btn quiet small" onClick={() => setHelp(true)} aria-label="Show the keys that work here">Keys <kbd>?</kbd></button>
        </header>
      )}
      {getBranch() !== 'main' && !reading ? <p className="branch-bar">You are on the branch <strong>{getBranch()}</strong>, an alternate version of the story. Nothing here changes main until it is merged. <a href={href(route.path.join('/'), { ...route.params, b: undefined })}>Back to main</a></p> : null}
      <div id="main" className="main">{body}</div>
      <Notices />
      {help ? <ShortcutHelp onClose={() => setHelp(false)} /> : null}
      {branching ? <NewBranch from={getBranch()} onClose={() => setBranching(false)} onMade={(name) => { setBranching(false); go(route.path.join('/'), { ...route.params, b: name }); }} /> : null}
    </PlanContext.Provider>
  );
}

function SceneChooser() {
  return (
    <main className="page">
      <h1>Scenes</h1>
      <p>There is no scene yet. <a href={href('')}>Add one on the overview</a>, or import a manuscript there.</p>
    </main>
  );
}

function NewBranch({ from, onClose, onMade }: { from: string; onClose: () => void; onMade: (name: string) => void }) {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const action = useAction();
  const clean = name.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^-+|-+$/g, '');
  return (
    <Dialog title="Start a branch" onClose={onClose}>
      <p>A branch is an alternate version of the story, started from {from} as it is now. Work on it changes nothing elsewhere. Merging it back is reviewed like any other change.</p>
      <form className="form" onSubmit={(event) => { event.preventDefault(); void action.run(async () => { await write('branches', { action: 'create', name: clean, from, ...(note.trim() ? { note: note.trim() } : {}) }); onMade(clean); }); }}>
        <label>Name<input value={name} onChange={(event) => setName(event.target.value)} placeholder="cal-keeps-the-letter" autoFocus /></label>
        <label>What it is for<input value={note} onChange={(event) => setNote(event.target.value)} /></label>
        <div className="row">
          <button className="btn primary" disabled={!clean || action.busy}>Start branch</button>
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
        </div>
        <ErrorNote error={action.error} />
      </form>
    </Dialog>
  );
}

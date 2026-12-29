import { useEffect, useState } from 'react';
import { call, say, useLoad, write } from './api';
import { go, href, number, passageParam, plural, saveFile, useRoute } from './lib';
import { Empty, ErrorNote, Loading, RecordPicker, Tag, useAction, usePlan } from './ui';

interface Line { scene: string; scene_title: string | null; block: string; start: number; end: number; text: string; speaker: string | null; speaker_name: string | null; how: string | null; extension?: string }
interface Answer { lines: Line[]; total: number; words: number; guessed: number; unattributed: number; speakers: Array<{ id: string; name: string; lines: number; words: number; guessed: number }>; next_cursor?: string }

const HOW: Record<string, { word: string; why: string }> = {
  proposed: { word: 'proposed', why: 'Somebody connected this speaker, and no reviewer has accepted it yet.' },
  tag: { word: 'read from the text', why: 'Read from words such as "said Cal", or from the same paragraph.' },
  beat: { word: 'guess', why: 'Read from what somebody does in the same paragraph.' },
};
const NOBODY = '?';

/** Only what is said: all of it, or one character's lines from beginning to end. */
export function Dialogue() {
  const plan = usePlan();
  const { params } = useRoute();
  const { who, scene } = params;
  const sure = params.sure === '1';
  const set = (change: Record<string, string | undefined>): void => go('dialogue', { ...params, ...change }, true);
  const input = { ...(who === NOBODY ? { unknown: true } : who ? { speakers: [who] } : {}), ...(scene ? { scenes: [scene] } : {}), ...(sure ? { sure } : {}) };
  const key = `dialogue/${who ?? ''}/${scene ?? ''}/${sure}`;
  const first = useLoad<Answer>(key, () => call('extract_dialogue', { ...input, limit: 200 }));
  const [more, setMore] = useState<{ key: string; lines: Line[]; next?: string }>({ key, lines: [] });
  // Once the story changes, pages fetched before no longer fit together.
  useEffect(() => { setMore({ key, lines: [] }); }, [first.data, key]);
  const action = useAction();
  const data = first.data;
  const later = more.key === key ? more : { key, lines: [] as Line[], next: undefined };
  const lines = [...(data?.lines ?? []), ...later.lines];
  const next = later.lines.length ? later.next : data?.next_cursor;
  const loadMore = () => action.run(async () => { const page = await call<Answer>('extract_dialogue', { ...input, limit: 200, cursor: next }); setMore({ key, lines: [...later.lines, ...page.lines], next: page.next_cursor }); });
  const save = () => action.run(async () => {
    const answer = await call<{ text: string; cut?: boolean }>('extract_dialogue', { ...input, format: 'text' });
    if (answer.cut) { const saved = await call<{ file: string }>('extract_dialogue', { ...input, to_folder: true }); say(`It is long, so it was saved in the project folder: ${saved.file}`, 'done'); return; }
    saveFile(`dialogue${who && who !== NOBODY ? `-${plan.name(who).replace(/[^\p{L}\p{N}]+/gu, '-')}` : ''}.md`, answer.text, 'text/markdown');
  });
  const name = who === NOBODY ? 'Lines nobody is given to' : who ? plan.name(who) : 'Everybody';
  const groups: Array<{ scene: string; lines: Line[] }> = [];
  for (const line of lines) { const last = groups[groups.length - 1]; if (last?.scene === line.scene) last.lines.push(line); else groups.push({ scene: line.scene, lines: [line] }); }

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>Dialogue</h1>
          <p className="lede">Only what is said, in the order it is read. Choose a character to hear one voice from beginning to end.</p>
        </div>
        <button className="btn small" disabled={action.busy || !data?.total} onClick={() => void save()}>Save as a file</button>
      </header>
      <div className="row dialogue-pick">
        <label>Who <select value={who ?? ''} onChange={(event) => set({ who: event.target.value || undefined })}>
          <option value="">Everybody</option>
          {who && who !== NOBODY && !data?.speakers.some((one) => one.id === who) ? <option value={who}>{plan.name(who)}</option> : null}
          {data?.speakers.map((one) => <option key={one.id} value={one.id}>{one.name} ({plural(one.lines, 'line')})</option>)}
          {data?.unattributed || who === NOBODY ? <option value={NOBODY}>Not known ({plural(data?.unattributed ?? 0, 'line')})</option> : null}
        </select></label>
        <label>In <select value={scene ?? ''} onChange={(event) => set({ scene: event.target.value || undefined })}>
          <option value="">the whole story</option>
          {plan.scenes.map((one) => <option key={one.id} value={one.id}>{plan.sceneLabel(one.id)}</option>)}
        </select></label>
        <label className="check"><input type="checkbox" checked={sure} onChange={() => set({ sure: sure ? undefined : '1' })} /> Leave out guesses</label>
      </div>
      <ErrorNote error={first.error} onRetry={first.reload} />
      <ErrorNote error={action.error} />
      {!data && first.loading ? <Loading /> : null}
      {data ? (
        <section>
          <div className="section-head"><h2>{name}</h2><p className="small muted">{plural(data.total, 'line')}, {number(data.words)} words{data.guessed ? `; the speaker of ${data.guessed} is read from the text and not reviewed` : ''}</p></div>
          {!lines.length ? <Empty title="No lines here."><p>In prose, speech is what stands in double quotation marks. In a script it is what follows a name in capitals.</p></Empty> : null}
          {groups.map((group) => (
            <div key={group.scene} className="dialogue-scene">
              <h3><a href={href(`scene/${group.scene}`)}>{plan.sceneLabel(group.scene)}</a></h3>
              {group.lines.map((line) => <Row key={`${line.block}.${line.start}`} line={line} alone={Boolean(who) && who !== NOBODY} />)}
            </div>
          ))}
          {next ? <button className="btn" disabled={action.busy} onClick={() => void loadMore()}>Show more</button> : null}
        </section>
      ) : null}
    </main>
  );
}

function Row({ line, alone }: { line: Line; alone: boolean }) {
  const plan = usePlan();
  const action = useAction();
  const [asking, setAsking] = useState(false);
  const how = line.how ? HOW[line.how] : undefined;
  const settle = (target: string) => action.run(async () => {
    const answer = await write<{ links: Array<{ review: string }>; unresolved: Array<{ error: string }>; skipped: Array<{ why: string }> }>('add_links', { scene: line.scene, links: [{ target, relation: 'speaks', block: line.block, start: line.start, end: line.end }] });
    const wrong = answer.unresolved[0]?.error ?? answer.skipped[0]?.why;
    say(wrong ?? (answer.links[0]?.review === 'accepted' ? `${plan.name(target)} says this.` : 'Proposed. It counts once a reviewer accepts it.'), wrong ? 'error' : 'done');
    setAsking(false);
  });
  return (
    <div className="dialogue-line">
      {alone ? null : <span className="dialogue-who">{line.speaker_name ?? <span className="muted">not known</span>}{line.extension ? <span className="small muted"> ({line.extension})</span> : null}</span>}
      <a className="serif dialogue-text" href={href(`scene/${line.scene}`, { sel: passageParam(line) })} title="Open the scene at this line">{line.text}</a>
      <span className="dialogue-how">
        {how ? <Tag kind={line.how === 'beat' ? 'warn' : 'proposed'} title={how.why}>{how.word}</Tag> : null}
        {asking ? <span className="row"><RecordPicker value="" onChange={(id) => { if (id) void settle(id); }} types={['object']} kinds={['person', 'group']} label="Who says this" /><button className="btn quiet small" onClick={() => setAsking(false)}>Cancel</button></span>
          : <>
            {how && line.speaker ? <button className="btn quiet small" disabled={action.busy} onClick={() => void settle(line.speaker!)} aria-label={`Confirm that ${line.speaker_name} says this`}>Confirm</button> : null}
            {how || !line.speaker ? <button className="btn quiet small" onClick={() => setAsking(true)}>{line.speaker ? 'Someone else…' : 'Who says this?'}</button> : null}
          </>}
        <ErrorNote error={action.error} />
      </span>
    </div>
  );
}

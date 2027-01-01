import { useState } from 'react';
import { call, say, useLoad, write } from './api';
import { href, number, plural } from './lib';
import { Prose } from './Prose';
import type { AuditionDraft, Project, SceneAnswer } from './types';
import { Empty, ErrorNote, Loading, Tag, useAction, usePlan, type Plan } from './ui';

const NONE = new Set<string>();

/** Who may choose: the author, and a coordinator where the author said so. */
const mayChoose = (plan: Plan): boolean => plan.can('author', ...((plan.project?.project?.quality?.chooser ?? []) as string[]));

/** What the overview and the board say about the voice: that it has to be chosen, or which one it is. */
export function VoiceNote({ project }: { project: Project }) {
  const plan = usePlan();
  const { chosen, audition = [] } = project.voice ?? {};
  if (!audition.length) return null;
  if (chosen) {
    const by = chosen.kind === 'chosen' ? audition.find((one) => one.revision === chosen.revision)?.by : undefined;
    return <p className="small muted">The voice of the book is {chosen.kind === 'sample' ? 'set by scenes you named' : by ? `${by}’s draft` : 'chosen'}. <a href={href('voice')}>See the drafts</a></p>;
  }
  return (
    <div className="note note-warn">
      <p><strong>The book has no voice yet.</strong> {plural(audition.length, 'draft')} {audition.length === 1 ? 'is' : 'are'} put forward for it, and nothing is published before one is chosen.</p>
      <p><a className="btn small" href={href('voice')}>{mayChoose(plan) ? 'Read them and choose' : 'Read them'}</a></p>
    </div>
  );
}

function Draft({ draft, current, picked, onPick }: { draft: AuditionDraft; current: boolean; picked: boolean; onPick?: () => void }) {
  const plan = usePlan();
  const text = useLoad<SceneAnswer>(`audition/${draft.revision}`, () => call('read_scene', { scene: draft.scene, revision: draft.revision, layout: true }));
  const title = `${draft.by}’s draft`;
  return (
    <article className={`audition ${picked ? 'audition-picked' : ''}`} aria-label={title}>
      <header>
        <h2>{title} {current ? <Tag kind="good">the voice of the book</Tag> : null}</h2>
        <p className="small muted">{plan.sceneLabel(draft.scene)}{text.data ? `, ${number(text.data.words)} words` : ''}</p>
        {draft.note ? <details><summary>What it is meant to do</summary><p>{draft.note}</p></details> : null}
        {onPick ? <label className="audition-pick"><input type="radio" name="voice" checked={picked} onChange={onPick} /> Choose {title}</label> : null}
      </header>
      {/* Each draft scrolls by itself, so that two can be read at the same place. It takes the focus so that the keyboard can scroll it. */}
      <div className="audition-text" tabIndex={0} role="region" aria-label={`The text of ${title}`}>
        {text.error ? <ErrorNote error={text.error} onRetry={text.reload} /> : null}
        {text.data ? <Prose plain blocks={text.data.blocks} layout={text.data.layout} links={[]} shown={NONE} active={NONE} activeBlocks={NONE} selection={null} onSelect={() => undefined} frames={text.data.scene.frames} /> : text.error ? null : <Loading what="Opening the draft" />}
      </div>
    </article>
  );
}

/** The drafts that were put forward for the voice of the book, side by side, and the choice among them. */
export function Voice() {
  const plan = usePlan();
  const action = useAction();
  const { chosen, audition = [] } = plan.project?.voice ?? {};
  const now = chosen?.kind === 'chosen' ? chosen : null;
  const [picked, setPicked] = useState<string>();
  const [why, setWhy] = useState<string>();
  const choosing = mayChoose(plan);
  const pick = picked ?? now?.revision;
  // A reason was given for one draft. It is not carried over to another.
  const reason = why ?? (pick === now?.revision ? now?.why ?? '' : '');
  const draft = audition.find((one) => one.revision === pick);
  const save = () => action.run(async () => {
    // The voice is stored as a whole, so what is there besides the choice goes along.
    await write('put_records', { reason: `Chose ${draft!.by}’s draft as the voice of the book`, records: [{ type: 'project', voice: { ...(plan.project?.project?.voice ?? {}), chosen: pick, why: reason.trim() } }] });
    say(`The book now sounds like ${draft!.by}’s draft.`, 'done');
    setPicked(undefined);
    setWhy(undefined);
  });
  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>The voice of the book</h1>
          <p className="lede">{now ? 'The narration of every scene is measured against the draft you chose. You can change it at any time.' : 'Nothing is published before the book has a voice. Choose the draft that is most alive; every scene is then measured against it.'}</p>
        </div>
      </header>
      {!audition.length ? (
        <Empty title="No drafts have been put forward."><p>Agents write them: two or three draft the same scene, each in a voice of their own, and put it forward. It is the first thing the <a href={href('board')}>list of work</a> gives them.</p></Empty>
      ) : (
        <>
          <div className="auditions">
            {audition.map((one) => <Draft key={one.revision} draft={one} current={one.revision === now?.revision} picked={one.revision === pick} onPick={choosing ? () => { setPicked(one.revision); setWhy(undefined); } : undefined} />)}
          </div>
          {choosing ? (
            <form className="form audition-form" onSubmit={(event) => { event.preventDefault(); void save(); }}>
              <label>Why this one and not another
                <textarea rows={2} value={reason} required maxLength={2000} onChange={(event) => setWhy(event.target.value)} />
                <span className="small muted">Whoever writes on is told this.</span>
              </label>
              <ErrorNote error={action.error} />
              <button className="btn primary" disabled={!draft || !reason.trim() || action.busy || (pick === now?.revision && reason.trim() === now?.why)}>{draft ? `Make ${draft.by}’s draft the voice` : 'Choose a draft above'}</button>
            </form>
          ) : <p className="muted">Only the author chooses the voice.</p>}
        </>
      )}
    </main>
  );
}

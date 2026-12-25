import { call, useLoad } from './api';
import { go, href, itemWords, plural, useRoute, when, wordDiff, words } from './lib';
import type { CompareAnswer, SceneAnswer, SceneCoverageAnswer } from './types';
import { Empty, ErrorNote, Loading, Outcome, ReviewTag, ScenePicker, StateTag, linkDetail, linkHref, usePlan } from './ui';

const FATES: Array<{ id: string; label: string; says: string }> = [
  { id: 'changed_meaning', label: 'changed meaning', says: 'The words may still be there, but what stands around them changed. Each needs another look before it counts again.' },
  { id: 'ambiguous', label: 'ambiguous', says: 'The quoted words now stand in more than one place. Someone has to say which is meant.' },
  { id: 'gone', label: 'gone', says: 'The passage is no longer in the text. The connection is kept as history and counts for nothing.' },
  { id: 'moved', label: 'moved', says: 'The passage moved with its words. It still counts.' },
  { id: 'new', label: 'new', says: 'Recorded on the later revision.' },
  { id: 'kept', label: 'kept', says: 'Unchanged. It still counts.' },
];

interface SceneHistory { versions: Array<{ by: string; at: number; changed?: Record<string, { from: unknown; to: unknown }> }> }

export function Compare({ sceneId }: { sceneId?: string }) {
  const plan = usePlan();
  const route = useRoute();
  const { from, to } = route.params;
  const set = (change: Record<string, string | undefined>, scene = sceneId): void => go(`compare/${scene ?? ''}`, { ...route.params, ...change }, true);

  const scene = useLoad<SceneAnswer>(sceneId ? `compare-scene/${sceneId}` : null, () => call('read_scene', { scene: sceneId }));
  const history = useLoad<SceneHistory>(sceneId ? `compare-history/${sceneId}` : null, () => call('get_history', { id: sceneId, limit: 100 }));
  // With nothing chosen: the published text against the one before it, or, where there is none before it, the latest draft against the published text.
  const first = scene.data && !to && !from && !scene.data.revision?.parent;
  const latest = first ? scene.data?.drafts?.[0]?.id : undefined;
  const target = to ?? latest;
  const nothing = Boolean(first && !latest);
  const compared = useLoad<CompareAnswer>(sceneId && scene.data && !nothing ? `compare/${sceneId}/${from ?? ''}/${target ?? ''}` : null, () => call('compare_revisions', { scene: sceneId, ...(from ? { from } : {}), ...(target ? { to: target } : {}) }));
  const data = compared.data;
  const before = useLoad<SceneCoverageAnswer>(data ? `compare-cov/${sceneId}/${data.from.id}` : null, () => call('get_coverage', { scene: sceneId, revision: data!.from.id }));
  const after = useLoad<SceneCoverageAnswer>(data ? `compare-cov/${sceneId}/${data.to.id}` : null, () => call('get_coverage', { scene: sceneId, revision: data!.to.id }));

  // Every revision there is a way to name: the published one, the drafts, and what was published before.
  const options: Array<{ id: string; label: string }> = [];
  const published = scene.data?.revision;
  if (published) options.push({ id: published.id, label: `${published.label}, published` });
  for (const draft of scene.data?.drafts ?? []) options.push({ id: draft.id, label: `${draft.label}, draft by ${draft.by}, ${when(draft.at)}` });
  for (const version of history.data?.versions ?? []) {
    const earlier = version.changed?.revision?.from;
    if (typeof earlier === 'string' && !options.some((one) => one.id === earlier)) options.push({ id: earlier, label: `published until ${when(version.at)}` });
  }
  for (const revision of scene.data?.revisions ?? []) if (!options.some((one) => one.id === revision.id)) options.push({ id: revision.id, label: `${revision.label}, ${revision.earlier ? 'published earlier' : 'draft'}, by ${revision.by}, ${when(revision.at)}` });
  for (const known of [data?.from, data?.to]) if (known && !options.some((one) => one.id === known.id)) options.push({ id: known.id, label: `${known.label}, by ${known.by}` });

  const changedChecks = (after.data?.items ?? []).map((item) => ({ item, was: before.data?.items.find((one) => one.key === item.key) })).filter(({ item, was }) => was && was.outcome !== item.outcome);

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>Compare revisions</h1>
          <p className="lede">Which links survived, what changed meaning and who needs to revisit their work?</p>
        </div>
      </header>
      <div className="row compare-pick">
        <label className="small">Scene <ScenePicker value={sceneId ?? ''} onChange={(value) => go(`compare/${value}`, { b: route.params.b }, true)} /></label>
        {sceneId ? (
          <>
            <label className="small">From{' '}
              <select value={from ?? ''} onChange={(event) => set({ from: event.target.value || undefined })}>
                <option value="">the one it was written from</option>
                {options.map((one) => <option key={one.id} value={one.id}>{one.label}</option>)}
              </select>
            </label>
            <label className="small">To{' '}
              <select value={target ?? ''} onChange={(event) => set({ to: event.target.value || undefined, from: undefined })}>
                <option value="">the published text</option>
                {options.filter((one) => one.id !== published?.id).map((one) => <option key={one.id} value={one.id}>{one.label}</option>)}
              </select>
            </label>
          </>
        ) : null}
      </div>
      {!sceneId ? <Empty title="Choose a scene to compare two of its revisions." /> : null}
      <ErrorNote error={scene.error} />
      {nothing ? <Empty title="There is nothing to compare yet."><p>This scene has {scene.data?.revision ? 'one revision and no draft' : 'no text'}. Edit the scene and save a draft; the draft can then be set against the published text here.</p><p><a href={href(`scene/${sceneId}`)}>Open the scene</a></p></Empty> : null}
      {compared.error ? <ErrorNote error={compared.error} onRetry={compared.reload} /> : null}
      {sceneId && !data && compared.loading ? <Loading /> : null}
      {data ? (
        <>
          <p className="compare-sum" aria-label="What became of the connections">
            {FATES.map((fate) => <span key={fate.id}><StateTag state={fate.id} /> {data.summary[fate.id] ?? 0}</span>)}
          </p>

          <section>
            <h2>The text</h2>
            <table className="table compare-text">
              <thead>
                <tr>
                  <th scope="col" />
                  <th scope="col">{data.from.label} <span className="small muted">by {data.from.by}, {when(data.from.at)}</span></th>
                  <th scope="col">{data.to.label} <span className="small muted">by {data.to.by}, {when(data.to.at)}{data.to.published ? ' · published' : ' · draft'}</span> <a className="small" href={href(`scene/${sceneId}`, { rev: data.to.published ? undefined : data.to.id })}>Open</a></th>
                </tr>
              </thead>
              <tbody>
                {data.blocks.map((block) => {
                  const diff = block.state === 'changed' && block.before !== undefined && block.text !== undefined ? wordDiff(block.before, block.text) : null;
                  return (
                    <tr key={block.id} className={`block-${block.state}`}>
                      <th scope="row"><span className="para-id-static">{block.id}</span><StateTag state={block.state} />{block.frame_before ? <span className="block small muted">frame was {block.frame_before}, now {block.frame ?? 'main'}</span> : null}</th>
                      <td className="serif">{block.state === 'added' ? null : diff ? diff.filter((part) => part.kind !== 'new').map((part, index) => (part.kind === 'gone' ? <del key={index}>{part.text}</del> : <span key={index}>{part.text}</span>)) : block.before ?? block.text}</td>
                      <td className="serif">{block.state === 'removed' ? null : diff ? diff.filter((part) => part.kind !== 'gone').map((part, index) => (part.kind === 'new' ? <ins key={index}>{part.text}</ins> : <span key={index}>{part.text}</span>)) : block.text}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>

          <section>
            <h2>What became of each connection <span className="count">{data.links.length}</span></h2>
            {!data.links.length ? <p className="muted">Nothing was connected to this scene in either revision.</p> : null}
            {FATES.filter((fate) => data.links.some((link) => link.fate === fate.id)).map((fate) => (
              <div key={fate.id} className="fate">
                <h3><StateTag state={fate.id} /> <span className="count">{data.links.filter((link) => link.fate === fate.id).length}</span></h3>
                <p className="small muted">{fate.says}</p>
                <table className="table">
                  <thead><tr><th scope="col">Connection</th><th scope="col">Was on</th><th scope="col">Now</th><th scope="col">Review</th></tr></thead>
                  <tbody>
                    {data.links.filter((link) => link.fate === fate.id).map((link) => (
                      <tr key={link.id}>
                        <th scope="row">{words(link.relation)} <a href={href(`plan/${link.target.split('#')[0]}`)}>{link.target_name || link.target}</a>{link.detail ? <span className="block small muted">{linkDetail(link, (id) => plan.name(id))}</span> : null}</th>
                        <td className="serif small">{(link.before ?? (fate.id === 'new' ? [] : link.ranges)).map((range) => `“${range.quote}” (${range.block})`).join(' … ')}</td>
                        <td className="small">
                          {fate.id === 'gone' ? <span className="muted">Not in the text.</span> : <a className="serif" href={linkHref(link, data.to.published ? undefined : data.to.id)}>{link.ranges.map((range) => `“${range.quote}” (${range.block})`).join(' … ')}</a>}
                          {link.why ? <span className="block">{link.why}</span> : null}
                        </td>
                        <td><ReviewTag link={link} />{link.counts ? '' : <span className="block small muted">not counted</span>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </section>

          <section>
            <h2>Checks that come out differently <span className="count">{changedChecks.length}</span></h2>
            {before.data && after.data && !changedChecks.length ? <p className="muted">Every item of the contract comes out the same in both.</p> : null}
            {changedChecks.length ? (
              <table className="table">
                <thead><tr><th scope="col">Requirement</th><th scope="col">In {data.from.label}</th><th scope="col">In {data.to.label}</th><th scope="col">Why</th></tr></thead>
                <tbody>
                  {changedChecks.map(({ item, was }) => (
                    <tr key={item.key}>
                      <th scope="row"><a href={href(`scene/${sceneId}`, { item: item.item, rev: data.to.published ? undefined : data.to.id })}>{item.definition?.rationale ?? itemWords(item.definition, (id) => plan.name(id))}</a></th>
                      <td><Outcome outcome={was!.outcome} waived={Boolean(was!.waiver)} /></td>
                      <td><Outcome outcome={item.outcome} waived={Boolean(item.waiver)} />{item.blocks ? <span className="block small">blocks approval</span> : null}</td>
                      <td className="small">{item.message}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
          </section>

          <section>
            <h2>Who needs to revisit their work</h2>
            {data.to_revisit.length ? (
              <ul>{data.to_revisit.map((one) => <li key={one.assignment}>{one.actor}, working on {one.scope.map((id) => plan.sceneLabel(id)).join(', ')}, read this scene. <a href={href('board')}>See the board</a></li>)}</ul>
            ) : <p className="muted">No work in progress on another scene read this one. {plural(data.links.filter((link) => ['changed_meaning', 'ambiguous', 'gone'].includes(link.fate)).length, 'connection')} here {data.links.filter((link) => ['changed_meaning', 'ambiguous', 'gone'].includes(link.fate)).length === 1 ? 'needs' : 'need'} a reviewer.</p>}
          </section>
        </>
      ) : null}
    </main>
  );
}

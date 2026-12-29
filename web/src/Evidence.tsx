import { useId, useState } from 'react';
import { call, say, useLoad, write } from './api';
import { TechniqueSelect } from './Craft';
import type { PointsAnswer } from './Points';
import { RELATION_GROUPS, href, itemWords, passageParam, plural, pointSlice, relationFields, when, words } from './lib';
import type { Passage } from './Prose';
import type { Block, CoverageItem, Frame, Link, PassageAnswer, RecordFull } from './types';
import { Dialog, ErrorNote, LinkCard, Loading, Outcome, RecordPicker, StateTag, useAction, usePlan } from './ui';

/** A record of the plan in a line: what it says, and how true it is held to be. */
export function RecordLine({ record }: { record: RecordFull }) {
  const plan = usePlan();
  const data = record.data;
  let said: string;
  if (record.type === 'fact') said = `${plan.name(data.subject)}: ${data.predicate} ${data.object ? plan.name(data.object) : String(data.value ?? '')}${data.from ? `, from ${plan.sceneLabel(data.from)}` : ''}${data.until ? ` until ${plan.sceneLabel(data.until)}` : ''}`;
  else if (record.type === 'event') said = String(data.title ?? record.id);
  else if (record.type === 'relationship') said = `${plan.name(data.from)} to ${plan.name(data.to)}, ${data.dimension}: ${data.state}`;
  else said = String(data.name ?? data.title ?? record.id);
  return (
    <p className="record-line">
      <span className="muted small">{record.type === 'object' ? data.kind : record.type}</span>{' '}
      <a href={href(`plan/${record.id}`)}>{said}</a>{' '}
      {data.status ? <StateTag state={data.status} /> : null}
    </p>
  );
}

const CHANNELS = ['physical', 'phone', 'letter', 'video', 'memory'];
const MODES = ['knowledge', 'belief', 'guess', 'lie'];

/** Connect a passage to a record of the plan. */
export function ConnectForm({ sceneId, revisionId, passage, quote, onDone, onCancel, defaultTarget }: { sceneId: string; revisionId: string; passage: Passage; quote: string; onDone: () => void; onCancel: () => void; defaultTarget?: string }) {
  const plan = usePlan();
  const action = useAction();
  const id = useId();
  const [target, setTarget] = useState(defaultTarget ?? '');
  const [relation, setRelation] = useState('referred_to');
  const [detail, setDetail] = useState<Record<string, string>>({});
  const [only, setOnly] = useState(false);
  const [note, setNote] = useState('');
  const [result, setResult] = useState<string>();
  const fields = relationFields(relation);
  const craft = relation === 'uses_technique' || relation === 'lands_beat';
  const [beat, setBeat] = useState('');
  const lands = relation === 'lands_beat';
  const [technique, setTechnique] = useState('');
  const catalog = useLoad<PointsAnswer>(craft ? 'points/catalog' : null, () => call('get_points', { catalog: true, limit: 1000 }));
  const book = plan.scenes.find((one) => one.id === sceneId)?.book ?? null;
  const beats = (catalog.data?.beats ?? []).filter((one) => one.book === book);
  const chosen = catalog.data?.techniques?.find((one) => one.id === technique);
  const human = plan.project?.you.kind === 'human' && plan.can('author', 'coordinator', 'reviewer');
  const submit = () => action.run(async () => {
    const link: Record<string, unknown> = { ...(target ? { target } : {}), relation, ...(lands ? { beat } : craft ? { technique } : {}), block: passage.block, start: passage.start, end: passage.end, quote, ...(note.trim() ? { note: note.trim() } : {}) };
    for (const field of fields) if (field !== 'only' && detail[field]) link[field] = detail[field];
    if (fields.includes('only') && only) link.only = true;
    const answer = await write<{ links: Array<{ id: string; review: string }>; unresolved: Array<{ error: string }>; skipped: Array<{ why: string }> }>('add_links', { scene: sceneId, revision: revisionId, links: [link] });
    if (answer.unresolved.length) { setResult(answer.unresolved[0]!.error); return; }
    if (answer.skipped.length) { setResult(answer.skipped[0]!.why); return; }
    say(answer.links[0]?.review === 'accepted' ? 'Connected. It counts as evidence at once, because a reviewer made it.' : 'Connected as a proposal. It counts once a reviewer accepts it.', 'done');
    onDone();
  });
  return (
    <form className="form connect" onSubmit={(event) => { event.preventDefault(); void submit(); }}>
      <p className="quote">“{quote}” <span className="muted">{passage.block}</span></p>
      <label htmlFor={`${id}-relation`}>This passage</label>
      <select id={`${id}-relation`} value={relation} onChange={(event) => { setRelation(event.target.value); setResult(undefined); }}>
        {RELATION_GROUPS.map((group) => (
          <optgroup key={group.label} label={group.label}>
            {group.relations.map((one) => <option key={one.id} value={one.id}>{words(one.id)}: {one.says}</option>)}
          </optgroup>
        ))}
      </select>
      {lands ? (
        <label>Which beat
          <select value={beat} onChange={(event) => { setBeat(event.target.value); setResult(undefined); }}>
            <option value="">{catalog.data && !beats.length ? 'This book has no path' : 'Choose…'}</option>
            {beats.map((one) => <option key={one.id} value={one.id}>{Math.round(one.at * 100)}% {one.name}</option>)}
          </select>
          {beat ? <span className="small muted">{beats.find((one) => one.id === beat)?.about}</span> : null}
        </label>
      ) : craft ? (
        <label>Which one
          <TechniqueSelect techniques={catalog.data?.techniques ?? []} value={technique} first="Choose…" onChange={(value) => { setTechnique(value); setResult(undefined); }} />
          {chosen ? <span className="small muted">{chosen.about}</span> : null}
        </label>
      ) : null}
      <label htmlFor={`${id}-target`}>{craft ? 'What it is done with (may stay empty)' : 'What it is about'}</label>
      <RecordPicker id={`${id}-target`} value={target} onChange={(value) => { setTarget(value); setResult(undefined); }} />
      {fields.filter((field) => field !== 'only').map((field) => (
        <label key={field}>
          {field === 'who' ? 'Who' : field === 'from' ? (relation === 'conceals' ? 'From whom' : 'From') : field === 'to' ? 'To' : field === 'place' ? 'Where' : field === 'audience' ? 'Who hears it' : field === 'channel' ? 'How they take part' : 'As'}
          {field === 'channel' ? (
            <select value={detail.channel ?? ''} onChange={(event) => setDetail({ ...detail, channel: event.target.value })}>
              <option value="">in person</option>
              {CHANNELS.slice(1).map((channel) => <option key={channel} value={channel}>by {channel}</option>)}
            </select>
          ) : field === 'mode' ? (
            <select value={detail.mode ?? ''} onChange={(event) => setDetail({ ...detail, mode: event.target.value })}>
              <option value="">not said</option>
              {MODES.map((mode) => <option key={mode} value={mode}>{mode}</option>)}
            </select>
          ) : (
            <RecordPicker value={detail[field] ?? ''} onChange={(value) => setDetail({ ...detail, [field]: value })} reader={field === 'who' && ['learns', 'suspects', 'believes'].includes(relation)} kinds={field === 'place' ? ['place'] : undefined} types={['object']} />
          )}
        </label>
      ))}
      {fields.includes('only') ? <label className="check"><input type="checkbox" checked={only} onChange={(event) => setOnly(event.target.checked)} /> They take part in no other way</label> : null}
      <label>Note<input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional" /></label>
      <p className="small muted">{human ? 'Your own connection counts as evidence at once.' : 'It is saved as a proposal and counts once a reviewer accepts it.'}</p>
      {result ? <p className="note note-warn" role="alert">{result}</p> : null}
      <ErrorNote error={action.error} />
      <div className="row">
        <button className="btn primary small" disabled={(lands ? !beat : craft ? !technique : !target) || action.busy}>Connect</button>
        <button type="button" className="btn quiet small" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function NoteForm({ sceneId, passage, quote, whole, onDone, onCancel }: { sceneId: string; passage?: Passage; quote?: string; whole?: boolean; onDone: () => void; onCancel: () => void }) {
  const action = useAction();
  const [text, setText] = useState('');
  const [kind, setKind] = useState('note');
  return (
    <form className="form" onSubmit={(event) => { event.preventDefault(); void action.run(async () => { await write('discuss', { about: sceneId, scene: sceneId, text, kind, ...(passage ? { block: passage.block, ...(quote && !whole ? { quote } : {}) } : {}) }); onDone(); }); }}>
      <label>Note<textarea rows={3} value={text} onChange={(event) => setText(event.target.value)} autoFocus /></label>
      <label>Kind
        <select value={kind} onChange={(event) => setKind(event.target.value)}>
          <option value="note">note</option><option value="question">question</option><option value="decision">decision</option><option value="handoff">handoff</option>
        </select>
      </label>
      <ErrorNote error={action.error} />
      <div className="row">
        <button className="btn primary small" disabled={!text.trim() || action.busy}>Leave note</button>
        <button type="button" className="btn quiet small" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  );
}

function Notes({ notes }: { notes: RecordFull[] }) {
  if (!notes.length) return null;
  return (
    <section>
      <h3>Notes</h3>
      <ul className="plain-list">
        {notes.map((note) => (
          <li key={note.id} className="note-item">
            <p>{note.data.text}</p>
            <p className="small muted">{words(note.data.kind)}{note.data.open ? ', open' : ''} · {note.by}, {when(note.at)}{note.data.block ? ` · ${note.data.block}` : ''}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

const EFFECT_WORDS: Record<string, string> = { holder: 'is held by', presence: 'is at', location: 'is at', knows: 'knows', exposure: 'reader is shown' };

interface PaneProps {
  sceneId: string;
  revisionId: string | null;
  published: boolean;
  blocks: Block[];
  links: Link[];
  frames: Frame[];
  coverage: CoverageItem[];
  selection: Passage | null;
  selectedLink: string | undefined;
  item: CoverageItem | undefined;
  onSelectItem: (id: string | undefined) => void;
  onSelectPassage: (passage: Passage | null, link?: string) => void;
  onChanged: () => void;
}

/** The right pane: what is connected to the selected passage, or what supports the selected requirement. */
export function EvidencePane(props: PaneProps) {
  if (props.selection && props.revisionId) return <PassageEvidence {...props} selection={props.selection} revisionId={props.revisionId} />;
  if (props.item) return <ItemEvidence {...props} item={props.item} />;
  return <SceneEvidence {...props} />;
}

function PassageEvidence({ sceneId, revisionId, published, blocks, selection, selectedLink, coverage, onSelectItem, onSelectPassage, onChanged }: PaneProps & { selection: Passage; revisionId: string }) {
  const plan = usePlan();
  const [form, setForm] = useState<'connect' | 'note' | null>(null);
  const key = `passage/${sceneId}/${revisionId}/${passageParam(selection)}`;
  const found = useLoad<PassageAnswer>(key, () => call('inspect_passage', { scene: sceneId, revision: revisionId, block: selection.block, start: selection.start, end: selection.end }));
  const block = blocks.find((one) => one.id === selection.block);
  const quote = block ? pointSlice(block.text, selection.start, selection.end) : '';
  const whole = block ? selection.start === 0 && quote === block.text : false;
  const data = found.data;
  // A connection recorded on an earlier text is answered by its old place, which may be other words now. Those are kept apart.
  const here = (link: Link): boolean => link.ranges.some((range) => range.block === selection.block && Boolean(block) && pointSlice(block!.text, range.start, range.end) === range.quote);
  // The connection that was asked for by address comes first.
  const ordered = data ? data.links.filter(here).sort((a, b) => Number(b.id === selectedLink) - Number(a.id === selectedLink)) : [];
  const former = data ? [...data.links.filter((link) => !here(link)), ...(data.formerly ?? [])] : [];
  const outcome = new Map(coverage.map((one) => [one.item, one]));
  return (
    <div className="pane-body">
      <header className="pane-head">
        <h2>Passage</h2>
        <button className="btn quiet small" onClick={() => onSelectPassage(null)}>Clear</button>
      </header>
      <p className="quote quote-main">{whole ? <>All of paragraph {selection.block}</> : <>“{quote}”</>} <span className="muted">{whole ? '' : selection.block}</span></p>
      {found.error ? <ErrorNote error={found.error} onRetry={found.reload} /> : null}
      {!data && found.loading ? <Loading /> : null}
      {data ? (
        <>
          <section>
            <h3>Connected here</h3>
            {ordered.length ? ordered.map((link) => <LinkCard key={link.id} link={link} onChanged={onChanged} onShow={(one) => onSelectPassage(one.ranges[0] ?? null, one.id)} />) : <p className="muted">Nothing is connected to these words. A name is found by the scanner; anything else has to be connected by someone.</p>}
          </section>
          {former.length ? (
            <section>
              <h3>Was here in an earlier text</h3>
              <p className="small muted">Recorded on words that are no longer at this place. They count for nothing in this revision.</p>
              {former.map((link) => <LinkCard key={link.id} link={link} compact onChanged={onChanged} />)}
            </section>
          ) : null}
          {data.state_effects.length ? (
            <section>
              <h3>What it changes in the story</h3>
              <ul className="plain-list">
                {data.state_effects.map((effect, index) => (
                  <li key={index}>
                    <a href={href(`plan/${effect.subject}`)}>{effect.subject_name}</a> {EFFECT_WORDS[effect.kind] ?? words(effect.kind)} <a href={href(`plan/${effect.value}`)}>{effect.value_name || effect.value}</a>
                    {effect.from ? <>, before that {plan.name(effect.from)}</> : null}{effect.mode ? `, ${effect.mode}` : ''} <StateTag state={effect.standing} />
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {data.contract_items.length ? (
            <section>
              <h3>Requirements that rest on it</h3>
              <ul className="plain-list">
                {data.contract_items.map((item) => (
                  <li key={item.id}>
                    <button className="link-button" onClick={() => onSelectItem(item.id)}>{item.rationale ?? itemWords(item, (id) => plan.name(id))}</button>{' '}
                    {outcome.get(item.id) ? <Outcome outcome={outcome.get(item.id)!.outcome} waived={Boolean(outcome.get(item.id)!.waiver)} /> : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {data.plan.length ? (
            <section>
              <h3>In the plan</h3>
              <ul className="plain-list">
                {data.plan.map((record) => (
                  <li key={record.id}><span className="muted small">{record.kind ?? record.type}</span> <a href={href(`plan/${record.id}`)}>{record.name || record.id}</a> {record.status ? <StateTag state={record.status} /> : null}</li>
                ))}
              </ul>
            </section>
          ) : null}
          {!published ? <p className="small muted">This is a draft. What it would change in the story is worked out when it is published.</p> : null}
          <Notes notes={data.notes} />
        </>
      ) : null}
      <section>
        {form === 'connect' ? <ConnectForm sceneId={sceneId} revisionId={revisionId} passage={selection} quote={quote} onCancel={() => setForm(null)} onDone={() => { setForm(null); found.reload(); onChanged(); }} />
          : form === 'note' ? <NoteForm sceneId={sceneId} passage={selection} quote={quote} whole={whole} onCancel={() => setForm(null)} onDone={() => { setForm(null); found.reload(); }} />
            : (
              <div className="row">
                <button className="btn small" onClick={() => setForm('connect')}>Connect to the plan…</button>
                <button className="btn small quiet" onClick={() => setForm('note')}>Leave a note…</button>
              </div>
            )}
      </section>
    </div>
  );
}

function ItemEvidence({ item, links, onSelectItem, onSelectPassage, onChanged }: PaneProps & { item: CoverageItem }) {
  const plan = usePlan();
  const byId = new Map(links.map((link) => [link.id, link]));
  const cited = item.evidence.filter((one) => one.link).map((one) => byId.get(one.link!)).filter((link): link is Link => Boolean(link));
  const missing = item.evidence.filter((one) => one.link && !byId.has(one.link));
  const loose = item.evidence.filter((one) => !one.link && !one.record && (one.block || one.note));
  const recordIds = [...new Set(item.evidence.map((one) => one.record).filter((id): id is string => Boolean(id)))];
  const records = useLoad<{ records: RecordFull[] }>(recordIds.length ? `records/${recordIds.join(',')}` : null, () => call('get_records', { ids: recordIds }));
  // Connections about the same thing that do not count: often the reason a check is not a pass.
  const near = links.filter((link) => !cited.includes(link) && link.source !== 'alias-scan-v1' && (link.target.split('#')[0] === item.target || (item.definition?.equals && link.detail && Object.values(link.detail).includes(item.definition.equals))) && !link.counts);
  return (
    <div className="pane-body">
      <header className="pane-head">
        <h2>Evidence</h2>
        <button className="btn quiet small" onClick={() => onSelectItem(undefined)}>Clear</button>
      </header>
      <p className="item-title">{item.definition?.rationale ?? itemWords(item.definition, (id) => plan.name(id))} <Outcome outcome={item.outcome} waived={Boolean(item.waiver)} /></p>
      <p>{item.message}</p>
      <section>
        <h3>{item.outcome === 'pass' ? 'Passages that count' : 'What the check looked at'}</h3>
        {cited.length ? cited.map((link) => <LinkCard key={link.id} link={link} onChanged={onChanged} onShow={(one) => onSelectPassage(one.ranges[0] ?? null, one.id)} />) : <p className="muted">{item.outcome === 'pass' ? 'This check does not rest on a passage.' : 'No passage counts as evidence for this now.'}</p>}
        {missing.length ? <p className="small muted">{plural(missing.length, 'connection')} cited here {missing.length === 1 ? 'is' : 'are'} not in this revision.</p> : null}
        {loose.map((one, index) => <p key={index} className="small">{one.note ?? `Paragraph ${one.block}`}{one.quote ? `: “${one.quote}”` : ''}</p>)}
      </section>
      {recordIds.length ? (
        <section>
          <h3>Records it rests on</h3>
          {records.data ? records.data.records.map((record) => <RecordLine key={record.id} record={record} />) : <Loading />}
          <ErrorNote error={records.error} />
        </section>
      ) : null}
      {near.length ? (
        <section>
          <h3>About the same thing, not counted</h3>
          {near.map((link) => <LinkCard key={link.id} link={link} onChanged={onChanged} onShow={(one) => onSelectPassage(one.ranges[0] ?? null, one.id)} />)}
        </section>
      ) : null}
      {item.target ? <p className="small"><a href={href(`plan/${item.target}`)}>Everywhere {item.target_name || item.target} is in the manuscript</a></p> : null}
    </div>
  );
}

function SceneEvidence({ sceneId, links, published, revisionId, onSelectPassage, onChanged }: PaneProps) {
  const [form, setForm] = useState(false);
  const notes = useLoad<{ records: RecordFull[] }>(`notes/${sceneId}`, () => call('get_records', { type: 'comment', about: sceneId, limit: 50 }).then(async (list: { records: Array<{ id: string }> }) => (list.records.length ? call('get_records', { ids: list.records.map((one) => one.id) }) : { records: [] })));
  const groups: Array<{ title: string; hint?: string; links: Link[] }> = [
    { title: 'Waiting for review', hint: 'Proposed, and not counted until a reviewer accepts them.', links: links.filter((link) => link.review === 'proposed') },
    { title: 'Could be more than one thing', links: links.filter((link) => link.review === 'ambiguous') },
    { title: 'No longer holding', hint: 'Accepted once. The text has changed since.', links: links.filter((link) => link.review === 'accepted' && !link.counts) },
    { title: 'Accepted', links: links.filter((link) => link.review === 'accepted' && link.counts) },
    { title: 'Names found by the scanner', links: links.filter((link) => link.review === 'automatic') },
    { title: 'Rejected', links: links.filter((link) => link.review === 'rejected') },
  ].filter((group) => group.links.length);
  return (
    <div className="pane-body">
      <header className="pane-head"><h2>Evidence</h2></header>
      <p className="muted">Select a requirement to see the passages that support it. Click a highlight, or select words in the text, to see what is connected there.</p>
      {!links.length ? <p>Nothing in this {published ? 'scene' : 'draft'} is connected to the plan yet.</p> : null}
      {groups.map((group) => (
        <section key={group.title}>
          <h3>{group.title} <span className="count">{group.links.length}</span></h3>
          {group.hint ? <p className="small muted">{group.hint}</p> : null}
          {group.links.map((link) => <LinkCard key={link.id} link={link} compact onChanged={onChanged} onShow={(one) => onSelectPassage(one.ranges[0] ?? null, one.id)} />)}
        </section>
      ))}
      <Notes notes={notes.data?.records ?? []} />
      {revisionId ? (
        <section>
          {form ? <NoteForm sceneId={sceneId} onCancel={() => setForm(false)} onDone={() => { setForm(false); notes.reload(); }} /> : <button className="btn small quiet" onClick={() => setForm(true)}>Leave a note on the scene…</button>}
        </section>
      ) : null}
    </div>
  );
}

// ---- signing ----

const SIGN_KINDS: Array<{ id: string; label: string; says: string }> = [
  { id: 'complete_cast', label: 'The cast is complete', says: 'The people named as present are everyone who is physically there in that frame. Those named as remote take part only from afar. With this signed, someone not on the list is known to be absent.' },
  { id: 'reader_review', label: 'Read as a reader would', says: 'The scene gives away nothing it should not. With this signed, a secret that has no recorded reveal counts as kept.' },
  { id: 'continuity_review', label: 'Read against how things stand', says: 'The scene agrees with the scenes before it and with itself, and its continuity log leaves out nothing that a later scene could get wrong.' },
  { id: 'voice_review', label: 'Every voice heard', says: 'The narration is the narrator’s throughout, and no line could be given to somebody else.' },
  { id: 'complete_review', label: 'Every passage that matters is connected', says: 'What is not recorded is not there.' },
];

/** Sign what only a person can know. The signature is for the exact text and lapses when it changes. */
export function SignDialog({ sceneId, frames, links, label, onClose, onDone }: { sceneId: string; frames: Frame[]; links: Link[]; label: string; onClose: () => void; onDone: () => void }) {
  const plan = usePlan();
  const action = useAction();
  const [kind, setKind] = useState('complete_cast');
  const [frame, setFrame] = useState(frames.find((one) => one.id !== 'main' && one.mode === 'present')?.id ?? 'main');
  const people = plan.records.filter((record) => record.type === 'object' && (record.kind === 'person' || record.kind === 'group'));
  // Start from who the accepted connections already put there.
  const seen = (remote: boolean): string[] => [...new Set(links.filter((link) => link.counts && link.frame === frame && ['present', 'enters', 'exits', 'acts', 'speaks', 'addressed'].includes(link.relation) && (Boolean(link.detail?.channel && link.detail.channel !== 'physical') === remote)).map((link) => link.target))];
  const [present, setPresent] = useState<string[]>(() => seen(false));
  const [remote, setRemote] = useState<string[]>(() => seen(true));
  const [note, setNote] = useState('');
  const toggle = (list: string[], set: (next: string[]) => void, id: string): void => set(list.includes(id) ? list.filter((one) => one !== id) : [...list, id]);
  return (
    <Dialog title="Sign a review" onClose={onClose}>
      <p>You sign for the published text, {label}, as it is now. Any later change to it makes the signature void.</p>
      <form className="form" onSubmit={(event) => { event.preventDefault(); void action.run(async () => { await write('sign_review', { scene: sceneId, kind, ...(kind === 'complete_cast' ? { frame, present, remote } : {}), ...(note.trim() ? { note: note.trim() } : {}) }); say('Signed.', 'done'); onDone(); }); }}>
        <fieldset>
          <legend>What you sign</legend>
          {SIGN_KINDS.map((one) => (
            <label key={one.id} className="check block">
              <input type="radio" name="kind" checked={kind === one.id} onChange={() => setKind(one.id)} />
              <span><strong>{one.label}.</strong> {one.says}</span>
            </label>
          ))}
        </fieldset>
        {kind === 'complete_cast' ? (
          <>
            {frames.length > 1 ? (
              <label>Frame
                <select value={frame} onChange={(event) => setFrame(event.target.value)}>
                  {frames.map((one) => <option key={one.id} value={one.id}>{one.id} ({one.mode})</option>)}
                </select>
              </label>
            ) : null}
            <fieldset>
              <legend>Physically there</legend>
              <div className="checks">{people.map((person) => <label key={person.id} className="check"><input type="checkbox" checked={present.includes(person.id)} onChange={() => toggle(present, setPresent, person.id)} /> {person.name}</label>)}</div>
            </fieldset>
            <fieldset>
              <legend>Taking part only from afar</legend>
              <div className="checks">{people.map((person) => <label key={person.id} className="check"><input type="checkbox" checked={remote.includes(person.id)} onChange={() => toggle(remote, setRemote, person.id)} /> {person.name}</label>)}</div>
            </fieldset>
          </>
        ) : null}
        <label>Note<input value={note} onChange={(event) => setNote(event.target.value)} placeholder="Optional" /></label>
        <ErrorNote error={action.error} />
        <div className="row">
          <button className="btn primary" disabled={action.busy}>Sign</button>
          <button type="button" className="btn quiet" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  );
}


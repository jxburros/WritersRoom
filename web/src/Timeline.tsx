import { call, useLoad } from './api';
import { go, href, plural, useRoute, words } from './lib';
import { effectWords } from './Objects';
import { Empty, ErrorNote, Loading, ScenePicker, StateTag, Tag, usePlan } from './ui';

interface TimelineScene { id: string; title: string | null; chapter: string | null; reading: number; story_rank: number | null; time: unknown; location: string | null; pov: string | null; written: boolean; frames: Array<{ id: string; mode: string }> }
interface Shown { scene: string; relation: string; link: string }
interface TimelineEvent { id: string; title: string; status: string; authority: string | null; scene: string | null; participants: Array<{ id: string; role?: string }>; after: string[]; before: string[]; causes: string[]; effects: Array<Record<string, string>>; shown_in: Shown[]; description?: string; where: 'page' | 'offstage' | 'backstory'; during: string | null; when: string | null; threads: string[]; known_by: string[]; learned: string | null; reader: string }
interface Subplot { id: string; name: string; kind: string; state: string; question: string | null; next: string | null; steps: string[]; moves: Array<{ scene: string; where: string }>; at_most_quiet: number; quiet: Array<{ scene: string; since: number }> }
interface Thread { id: string; name: string; kind: string; state: string; question: string | null; stakes: string | null; by: string | null; reveal_after: string | null; moves: Shown[]; last: string | null }
interface Turn { scene: string | null; event?: string; event_title?: string; when?: string | null; about: string; value: string; quote?: string; who?: string }
interface Kept { id: string; name: string; description: string | null; power: { does?: string; cost?: string; limits?: string } | null; with: string | null; place: string | null; state: string | null; used: number; left: number | null; turns: Turn[] }
interface TimelineAnswer { items: Kept[]; scenes: TimelineScene[]; events: TimelineEvent[]; order: string[]; subplots: Subplot[]; threads: Thread[] }
interface Exposure { subject: string; name: string; kind: string; scene: string; links: string[] }

const EXPOSURE_WORDS: Record<string, string> = { named: 'first named', clue: 'set up as a clue', revealed: 'told outright', reveal: 'told outright', setup: 'set up', payoff: 'paid off' };

const READER_WORDS: Record<string, string> = { known: 'the reader knows', waiting: 'the reader learns', overdue: 'the reader should know by now', early: 'told too soon', never: 'the reader never learns' };

/** Everything that cannot happen unless this event has: the events that name it as coming before them, and theirs in turn. */
function dependents(events: TimelineEvent[], id: string): Set<string> {
  const needs = new Map<string, Set<string>>();
  const need = (later: string, earlier: string): void => { needs.set(later, (needs.get(later) ?? new Set()).add(earlier)); };
  for (const event of events) {
    for (const earlier of [...event.after, ...event.causes]) need(event.id, earlier);
    for (const later of event.before) need(later, event.id);
  }
  const found = new Set<string>();
  const walk = (at: string): void => { for (const [later, earlier] of needs) if (earlier.has(at) && !found.has(later)) { found.add(later); walk(later); } };
  walk(id);
  return found;
}

/** Reading order on the left, story order on the right. Lines that cross are scenes told out of the order they happen in. */
function Orders({ scenes }: { scenes: TimelineScene[] }) {
  const plan = usePlan();
  const { readAt, storyAt } = orders(scenes);
  const row = 26;
  const height = scenes.length * row + 8;
  return (
    <svg className="orders" viewBox={`0 0 120 ${height}`} width="120" height={height} role="img" aria-label="Reading order against story order. Crossing lines are scenes told out of order.">
      {scenes.map((scene, index) => {
        const to = storyAt.get(scene.id);
        const y1 = index * row + row / 2 + 4;
        if (to === undefined) return <circle key={scene.id} cx="10" cy={y1} r="3.5" className="orders-dot orders-unknown"><title>{plan.sceneLabel(scene.id)}: where it falls in the story is not known</title></circle>;
        const y2 = (to - 1) * row + row / 2 + 4;
        return (
          <g key={scene.id} className={to !== readAt.get(scene.id) ? 'orders-moved' : undefined}>
            <line x1="10" y1={y1} x2="110" y2={y2} />
            <circle cx="10" cy={y1} r="3.5" className="orders-dot" />
            <circle cx="110" cy={y2} r="3.5" className="orders-dot" />
            <title>{plan.sceneLabel(scene.id)}: read as number {index + 1}, happens as number {to}</title>
          </g>
        );
      })}
    </svg>
  );
}

/** Each scene's place among those whose place in the story is known: once as read, once as it happens. */
function orders(scenes: TimelineScene[]): { readAt: Map<string, number>; storyAt: Map<string, number> } {
  const known = scenes.filter((scene) => scene.story_rank !== null);
  const ranked = [...known].sort((a, b) => a.story_rank! - b.story_rank! || a.reading - b.reading);
  return { readAt: new Map(known.map((scene, index) => [scene.id, index + 1])), storyAt: new Map(ranked.map((scene, index) => [scene.id, index + 1])) };
}

interface TellingAnswer {
  narrators: Array<{ id: string; name: string; means: string | null; unreliable?: string; how?: string; knows?: string }>; scenes: Array<{ scene: string; title: string | null; narrator: string | null; focus: string | null }>;
  shares: Array<{ who: string; name: string; scenes: number; words: number; share: number; away: number; want: { min?: number; max?: number; every?: number } | null; off: string[] }>;
  slips: Array<{ scene: string; quote: string; kind: string; whom?: string }>; claims: Array<{ id: string; teller_name: string; subject_name: string; scene: string | null; about: string; says: string; truth: string; quote: string | null; learned: string | null; wrong: string[] }>;
}
/** Who tells it, how much of it is whose, and what an unreliable teller says beside what happened. */
function Telling() {
  const plan = usePlan();
  const { data } = useLoad<TellingAnswer>('narrator', () => call('get_narrator', {}));
  if (!data || (!data.narrators.length && !data.shares.length)) return null;
  const percent = (value: number): string => `${Math.round(value * 100)}%`;
  return (
    <section>
      <h2>Who tells it</h2>
      {data.narrators.map((one) => <p key={one.id}><a href={href(`plan/${one.id}`)}><strong>{one.name}</strong></a>: {one.means}. {one.unreliable ? <Tag kind="proposed">not to be trusted: {words(one.unreliable)}</Tag> : null}{one.knows ? <span className="block small muted">{one.knows}</span> : null}</p>)}
      {data.shares.length ? (
        <table className="table">
          <thead><tr><th scope="col">Seen through</th><th scope="col" className="num">Scenes</th><th scope="col" className="num">Words</th><th scope="col">Share of the book</th><th scope="col">Planned</th><th scope="col">Last</th></tr></thead>
          <tbody>{data.shares.map((one) => (
            <tr key={one.who}><th scope="row"><a href={href(`plan/${one.who}`)}>{one.name}</a></th><td className="num">{one.scenes}</td><td className="num">{one.words}</td><td><progress max={1} value={one.share} aria-label={`${one.name}: ${percent(one.share)}`} /> {percent(one.share)}{one.off.map((off) => <Tag key={off} kind="warn">{off === 'little' ? 'too little' : off === 'much' ? 'too much' : 'away too long'}</Tag>)}</td>
              <td>{one.want ? `${one.want.min !== undefined ? percent(one.want.min) : '0%'} to ${one.want.max !== undefined ? percent(one.want.max) : '100%'}` : ''}</td><td>{one.scenes ? (one.away ? `${plural(one.away, 'scene')} ago` : 'the last scene') : 'never'}</td></tr>
          ))}</tbody>
        </table>
      ) : null}
      {data.slips.length ? <><h3>Where the telling leaves its place</h3><ul>{data.slips.map((one, index) => <li key={index}><a href={href(`scene/${one.scene}`)}>{plan.sceneLabel(one.scene)}</a>: “{one.quote}”{one.whom ? ` (${plan.name(one.whom)})` : ''}</li>)}</ul></> : null}
      {data.claims.length ? (
        <>
          <h3>What is said, and what happened <span className="count">{data.claims.length}</span></h3>
          <table className="table">
            <thead><tr><th scope="col">Scene</th><th scope="col">Of</th><th scope="col">The telling says</th><th scope="col">What happened</th><th scope="col">The reader finds out</th></tr></thead>
            <tbody>{data.claims.map((one) => (
              <tr key={one.id}><td className="nowrap">{one.scene ? <a href={href(`scene/${one.scene}`)}>{plan.sceneLabel(one.scene)}</a> : ''}</td><td><a href={href(`plan/${one.id}`)}>{one.subject_name}, {words(one.about)}</a></td><td>{one.says}{one.quote ? <span className="block small serif">“{one.quote}”</span> : null}</td><td>{one.truth}{one.wrong.length ? <Tag kind="warn">{one.wrong.map(words).join(', ')}</Tag> : null}</td><td>{one.learned === 'later' ? 'later' : one.learned === 'never' ? 'never' : one.learned ? plan.sceneLabel(one.learned) : <span className="muted">not said</span>}</td></tr>
            ))}</tbody>
          </table>
        </>
      ) : null}
    </section>
  );
}

interface Compared { subject: string; name: string; about: string; plan: string | null; prose: string | null; scene: string | null; quote?: string; verdict: 'agrees' | 'expands' | 'contradicts' | 'missing' | 'not_yet' }
const VERDICTS: Array<[Compared['verdict'], string]> = [['contradicts', 'goes against the plan'], ['missing', 'planned, not on record'], ['agrees', 'agrees'], ['expands', 'adds to the plan'], ['not_yet', 'not in the prose yet']];
/** The plan on one side, the facts of the prose on the other. */
function PlanAndProse() {
  const plan = usePlan();
  const found = useLoad<{ counts: Record<Compared['verdict'], number>; compared: Compared[]; total: number }>('compared', () => call('get_continuity', { limit: 1000 }));
  if (!found.data?.total) return null;
  const { counts, compared } = found.data;
  return (
    <section>
      <h2>The plan and the prose <span className="count">{found.data.total}</span></h2>
      <p className="small muted">The facts of the prose may add to the plan. They may not go against it, or against each other.</p>
      {VERDICTS.filter(([verdict]) => counts[verdict]).map(([verdict, says]) => (
        <details key={verdict} open={verdict === 'contradicts' || verdict === 'missing'}>
          <summary><Tag kind={verdict === 'contradicts' || verdict === 'missing' ? 'warn' : 'plain'}>{counts[verdict]}</Tag> {says}</summary>
          <table className="table">
            <thead><tr><th scope="col">Of</th><th scope="col">What</th><th scope="col">The plan</th><th scope="col">The prose</th><th scope="col">Scene</th></tr></thead>
            <tbody>{compared.filter((one) => one.verdict === verdict).map((one, index) => (
              <tr key={index}>
                <th scope="row"><a href={href(`plan/${one.subject}`)}>{one.name}</a></th><td>{words(one.about)}</td><td>{one.plan ?? <span className="muted">says nothing</span>}</td>
                <td>{one.prose ?? <span className="muted">nothing</span>}{one.quote ? <span className="block small serif">“{one.quote}”</span> : null}</td><td className="nowrap">{one.scene ? <a href={href(`scene/${one.scene}`)}>{plan.sceneLabel(one.scene)}</a> : ''}</td>
              </tr>
            ))}</tbody>
          </table>
        </details>
      ))}
    </section>
  );
}

export function Timeline() {
  const plan = usePlan();
  const route = useRoute();
  const timeline = useLoad<TimelineAnswer>('timeline', () => call('get_timeline'));
  const written = plan.scenes.filter((scene) => scene.revision);
  const upto = route.params.upto ?? written[written.length - 1]?.id ?? '';
  const exposure = useLoad<{ exposures: Exposure[]; total: number }>(upto ? `exposure/${upto}` : null, () => call('get_reader_exposure', { position: upto, limit: 200 }));
  const selected = route.params.event;
  const set = (change: Record<string, string | undefined>): void => go('timeline', { ...route.params, ...change }, true);

  if (timeline.error && !timeline.data) return <main className="page"><ErrorNote error={timeline.error} onRetry={timeline.reload} /></main>;
  if (!timeline.data) return <main className="page"><Loading /></main>;
  const { scenes, events, threads, order, subplots, items } = timeline.data;
  const named = (id: string | null): string => (id ? plan.name(id) || id : '');
  const eventById = new Map(events.map((event) => [event.id, event]));
  const readingOf = new Map(scenes.map((scene) => [scene.id, scene.reading]));
  const depends = selected ? dependents(events, selected) : new Set<string>();
  const selectedEvent = selected ? eventById.get(selected) : undefined;
  const { readAt, storyAt } = orders(scenes);
  const outOfOrder = scenes.filter((scene) => storyAt.has(scene.id) && storyAt.get(scene.id) !== readAt.get(scene.id));
  const lastWritten = Math.max(0, ...scenes.filter((scene) => scene.written).map((scene) => scene.reading));
  const passage = (shown: Shown) => <a key={shown.link} href={href(`scene/${shown.scene}`, { link: shown.link })} title="Open the scene at this passage">{plan.sceneLabel(shown.scene)}</a>;
  const firstShown = (event: TimelineEvent): Shown | undefined => [...event.shown_in].sort((a, b) => (readingOf.get(a.scene) ?? 0) - (readingOf.get(b.scene) ?? 0))[0];

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>Plot and timeline</h1>
          <p className="lede">Which events depend on this decision, and when does the reader find out?</p>
        </div>
      </header>

      <section>
        <h2>Two orders</h2>
        <p className="small muted">The order the scenes are read in, against the order they happen in. {outOfOrder.length ? `${plural(outOfOrder.length, 'scene')} ${outOfOrder.length === 1 ? 'is' : 'are'} told out of the order of events.` : 'The story is told in the order it happens.'}</p>
        {!scenes.length ? <Empty title="No scenes yet." /> : (
          <div className="orders-wrap">
            <table className="table orders-table">
              <thead><tr><th scope="col" className="num">Read</th><th scope="col">Scene</th><th scope="col" className="num">Happens</th><th scope="col">Where and who</th><th scope="col">Inside it</th></tr></thead>
              <tbody>
                {scenes.map((scene) => (
                  <tr key={scene.id}>
                    <td className="num">{scene.reading}</td>
                    <th scope="row"><a href={href(`scene/${scene.id}`)}>{scene.title ?? scene.id}</a>{scene.written ? '' : <span className="small muted"> not written</span>}</th>
                    <td className="num">{storyAt.get(scene.id) ?? <span className="muted" title="Where it falls in the story is not known">?</span>}{outOfOrder.includes(scene) ? <span className="small"> <Tag kind="warn">out of order</Tag></span> : null}</td>
                    <td className="small">{[scene.location ? plan.name(scene.location) : '', scene.pov ? `told by ${plan.name(scene.pov)}` : '', scene.time ? `time ${typeof scene.time === 'object' ? Object.values(scene.time as object).join(' to ') : String(scene.time)}` : ''].filter(Boolean).join(' · ')}</td>
                    <td className="small">{scene.frames.length ? scene.frames.map((frame) => `${words(frame.mode)} (${frame.id})`).join(', ') : ''}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {scenes.length <= 80 ? (
              <figure className="orders-figure">
                <figcaption className="small muted"><span>as read</span><span>as it happens</span></figcaption>
                <Orders scenes={scenes} />
              </figure>
            ) : null}
          </div>
        )}
      </section>

      <section>
        <h2>Everything that happens <span className="count">{order.length}</span></h2>
        <p className="small muted">In the order it happens, whether or not a scene shows it. {plural(events.filter((event) => event.where !== 'page').length, 'event')} out of sight.</p>
        {order.length ? (
          <ol className="plotline">
            {order.map((id) => {
              const event = eventById.get(id);
              if (!event) return null;
              const at = event.scene ?? event.during;
              return (
                <li key={id} className={`plotline-${event.where}`}>
                  <span className="small muted plotline-when">{event.where === 'backstory' ? event.when ?? 'before the story' : at ? <a href={href(`scene/${at}`)}>{plan.sceneLabel(at)}</a> : 'some time'}</span>
                  <span><a href={href(`plan/${id}`)}>{event.title}</a> {event.where === 'page' ? null : <Tag kind="plain">{event.where === 'offstage' ? 'out of sight' : 'before the story'}</Tag>} {READER_WORDS[event.reader] ? <Tag kind={event.reader === 'overdue' || event.reader === 'early' ? 'warn' : event.reader === 'known' ? 'plain' : 'proposed'}>{READER_WORDS[event.reader]}{event.reader !== 'waiting' || !event.learned ? '' : event.learned === 'later' ? ' later' : ` in ${plan.sceneLabel(event.learned)}`}</Tag> : null}
                    {event.description ? <span className="block small">{event.description}</span> : null}
                    {event.threads.length ? <span className="block small muted">Moves {event.threads.map((one) => plan.name(one)).join(', ')}{event.known_by.length ? `. Known to ${event.known_by.map((one) => plan.name(one)).join(', ')}` : ''}</span> : null}</span>
                </li>
              );
            })}
          </ol>
        ) : <p className="muted">Nothing yet.</p>}
      </section>

      <section>
        <h2>Subplots, scene by scene <span className="count">{subplots.length}</span></h2>
        {!subplots.length ? <p className="muted">None yet. Add a record of the kind subplot, and name it in the events that move it.</p> : (
          <div className="scroll-x"><table className="table subplot-grid">
            <thead><tr><th scope="col">Subplot</th>{scenes.map((scene) => <th key={scene.id} scope="col" className="num"><a href={href(`scene/${scene.id}`)} title={plan.sceneLabel(scene.id)}>{scene.reading}</a></th>)}<th scope="col">Steps</th></tr></thead>
            <tbody>{subplots.map((one) => (
              <tr key={one.id}>
                <th scope="row"><a href={href(`plan/${one.id}`)}>{one.name}</a>{one.next ? <span className="block small muted">Next: {one.next}</span> : null}</th>
                {scenes.map((scene) => { const move = one.moves.find((other) => other.scene === scene.id); const still = one.quiet.find((other) => other.scene === scene.id); return <td key={scene.id} className="num" title={move ? (move.where === 'page' ? 'Moves on the page' : 'Moves out of sight') : still ? `Nothing for ${still.since} scenes` : undefined}>{move ? (move.where === 'page' ? '●' : '○') : still ? <Tag kind="warn">still</Tag> : <span className="muted">·</span>}</td>; })}
                <td className="num">{one.steps.length}</td>
              </tr>
            ))}</tbody>
          </table><p className="small muted">● on the page. ○ out of sight. “still” where nothing has happened for longer than wanted.</p></div>
        )}
      </section>

      <Telling />

      <PlanAndProse />

      {items.length ? (
        <section>
          <h2>Things that matter <span className="count">{items.length}</span></h2>
          {items.map((item) => (
            <details key={item.id} className="kept">
              <summary><strong>{item.name}</strong> <span className="small muted">{[item.with ? `with ${named(item.with)}` : '', item.place ? `at ${named(item.place)}` : '', item.state ?? '', item.left !== null ? `${plural(item.left, 'use')} left` : ''].filter(Boolean).join(' · ') || 'nobody has said where it is'}</span></summary>
              {item.description ? <p>{item.description}</p> : null}
              {item.power ? <dl className="facts">{item.power.does ? <><dt>Can</dt><dd>{item.power.does}</dd></> : null}{item.power.cost ? <><dt>Costs</dt><dd>{item.power.cost}</dd></> : null}{item.power.limits ? <><dt>Cannot</dt><dd>{item.power.limits}</dd></> : null}</dl> : null}
              <ol className="plotline">{item.turns.map((turn, index) => (
                <li key={index} className={turn.scene && !turn.event ? 'plotline-page' : turn.scene ? 'plotline-offstage' : 'plotline-backstory'}>
                  <span className="small muted plotline-when">{turn.scene ? <a href={href(`scene/${turn.scene}`)}>{plan.sceneLabel(turn.scene)}</a> : turn.when ?? 'before the story'}</span>
                  <span>{turn.about === 'use' ? `${named(turn.who ?? null)} uses it: ${turn.value}` : turn.about === 'with' ? `With ${named(turn.value)}` : turn.about === 'place' ? `At ${named(turn.value)}` : `${words(turn.about)}: ${turn.value}`}{turn.event_title ? <span className="small muted"> · {turn.event_title}</span> : null}{turn.quote ? <span className="block small serif">“{turn.quote}”</span> : null}</span>
                </li>
              ))}</ol>
            </details>
          ))}
        </section>
      ) : null}

      <section>
        <h2>Events <span className="count">{events.length}</span></h2>
        {!events.length ? <Empty title="No events are planned."><p>An event says what happens, who takes part and what it changes: who holds what, who is where, who learns what. <a href={href('plan', { kind: 'event' })}>Add one in the plan.</a></p></Empty> : (
          <>
            <p className="small muted">Choose an event to see what cannot happen without it.</p>
            <table className="table">
              <thead><tr><th scope="col">Event</th><th scope="col">Standing</th><th scope="col">Planned in</th><th scope="col">The reader sees it in</th><th scope="col">Needs first</th><th scope="col">Changes</th></tr></thead>
              <tbody>
                {events.map((event) => (
                  <tr key={event.id} className={event.id === selected ? 'row-selected' : depends.has(event.id) ? 'row-marked' : undefined}>
                    <th scope="row">
                      <button className="link-button" aria-pressed={event.id === selected} onClick={() => set({ event: event.id === selected ? undefined : event.id })}>{event.title}</button>
                      {depends.has(event.id) ? <span className="small"> <Tag kind="warn">depends on the chosen one</Tag></span> : null}
                    </th>
                    <td><StateTag state={event.status} />{event.authority ? <span className="small muted"> {event.authority}</span> : null}</td>
                    <td>{event.scene ? <a href={href(`scene/${event.scene}`)}>{plan.sceneLabel(event.scene)}</a> : <span className="muted">nowhere yet</span>}</td>
                    <td>{event.shown_in.length ? event.shown_in.map((shown, index) => <span key={shown.link}>{index ? ', ' : ''}{passage(shown)} <span className="small muted">{words(shown.relation)}</span></span>) : <span className="muted">No reviewed passage shows it.</span>}</td>
                    <td>{event.after.length ? event.after.map((id) => eventById.get(id)?.title ?? id).join('; ') : ''}</td>
                    <td className="small">{event.effects.map((effect) => effectWords(effect, (id) => plan.name(id))).join('; ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {selectedEvent ? (
              <div className="note">
                <p><strong>{selectedEvent.title}</strong> <a className="small" href={href(`plan/${selectedEvent.id}`)}>Open the record</a></p>
                <p>{firstShown(selectedEvent) ? <>The reader finds out in {passage(firstShown(selectedEvent)!)}.</> : 'No reviewed passage shows it yet, so the reader has not been told.'}</p>
                {depends.size ? (
                  <>
                    <p>{plural(depends.size, 'event')} cannot happen without it:</p>
                    <ul>{[...depends].map((id) => { const event = eventById.get(id); const shown = event ? firstShown(event) : undefined; return <li key={id}><a href={href(`plan/${id}`)}>{event?.title ?? id}</a>{event?.scene ? `, planned in ${plan.sceneLabel(event.scene)}` : ''}{shown ? <>, shown in {passage(shown)}</> : ', not shown yet'}</li>; })}</ul>
                  </>
                ) : <p className="muted">No other event is recorded as depending on it. Its effects on who holds what and who is where are checked scene by scene.</p>}
              </div>
            ) : null}
          </>
        )}
      </section>

      <section>
        <h2>Threads, clues and secrets <span className="count">{threads.length}</span></h2>
        {!threads.length ? <p className="muted">None in the plan yet. A promise, thread, clue or secret is added in the plan like any other record.</p> : (
          <table className="table">
            <thead><tr><th scope="col">What</th><th scope="col">Stands</th><th scope="col">Where it moved</th><th scope="col">Last moved</th><th scope="col">Limits</th></tr></thead>
            <tbody>
              {threads.map((thread) => {
                const gap = thread.last ? lastWritten - (readingOf.get(thread.last) ?? lastWritten) : null;
                return (
                  <tr key={thread.id}>
                    <th scope="row"><a href={href(`plan/${thread.id}`)}>{thread.name}</a> <span className="small muted">{thread.kind}</span>{thread.question ? <span className="block small">{thread.question}</span> : null}</th>
                    <td><Tag kind={thread.state === 'open' ? 'proposed' : 'plain'}>{thread.state}</Tag></td>
                    <td>{thread.moves.length ? thread.moves.map((move, index) => <span key={move.link}>{index ? ', ' : ''}{passage(move)} <span className="small muted">{words(move.relation)}</span></span>) : <span className="muted">No reviewed passage moves it.</span>}</td>
                    <td>{thread.last ? <>{plan.sceneLabel(thread.last)}{gap ? <span className="small muted"> · {plural(gap, 'scene')} ago</span> : null}</> : <span className="muted">never</span>}</td>
                    <td className="small">{[thread.reveal_after ? `Not to be told before ${plan.sceneLabel(thread.reveal_after)}` : '', thread.by ? `To be settled by ${plan.sceneLabel(thread.by)}` : ''].filter(Boolean).join('. ')}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2>What the reader has met</h2>
        {!written.length ? <p className="muted">Nothing is published yet, so the reader has met nothing.</p> : (
          <>
            <label className="small">Having read up to the end of <ScenePicker value={upto} onChange={(value) => set({ upto: value })} /></label>
            <ErrorNote error={exposure.error} />
            {exposure.data && !exposure.data.exposures.length ? <p className="muted">Nothing from the plan has been named, set up or told by then.</p> : null}
            {exposure.data?.exposures.length ? (
              <table className="table">
                <thead><tr><th scope="col">What</th><th scope="col">How</th><th scope="col">First in</th></tr></thead>
                <tbody>
                  {exposure.data.exposures.map((one, index) => (
                    <tr key={index}>
                      <th scope="row"><a href={href(`plan/${one.subject}`)}>{one.name}</a></th>
                      <td>{EXPOSURE_WORDS[one.kind] ?? words(one.kind)}</td>
                      <td><a href={href(`scene/${one.scene}`, { link: one.links[0] })}>{plan.sceneLabel(one.scene)}</a></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : null}
            <p className="small muted">This lists what was shown. What a reader might guess from it is a matter for a reader review.</p>
          </>
        )}
      </section>
    </main>
  );
}

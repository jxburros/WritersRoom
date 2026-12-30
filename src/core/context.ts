import { has, type Visibility } from './access.js';
import { checkAssumption, readOf, type Assumption, type Query, type Read } from './deps.js';
import { continuity, trackedItems } from './continuity.js';
import { craftBrief } from './craft/catalog.js';
import { certain, speeches } from './dialogue.js';
import type { ActorRef } from './journal.js';
import { passagesFor, sceneLinks, type LinkView } from './links.js';
import { lengthOf } from './length.js';
import { plainText } from './manuscript.js';
import type { Model } from './model.js';
import { namesBrief } from './names.js';
import { narratorBrief, viewOf } from './narrator.js';
import { pointsBrief, storyPoints, visionBrief } from './points.js';
import { contractItems, validate, type Item } from './rules.js';
import { formatOf, SCRIPT_BRIEF } from './script.js';
import { wordsOf } from './text.js';
import { estimateTokens, RoomError } from './util.js';
import { subplotsOf, plotLine } from './subplots.js';
import { tropesBrief } from './tropes.js';
import { narration, tellerKey, TRAITS, type Trait } from './voice.js';
import { holderOf, locationOf } from './world.js';

/**
 * What a writer is given before drafting a scene. What must be known (the
 * brief, the contract, how things stand on entry, what is unresolved, what must
 * hold later) always goes in. The rest is added by rank while it fits the
 * budget, and whatever was left out is listed. Nothing is chosen by similarity.
 */

export interface Section { id: string; title: string; mandatory: boolean; rank: number; tokens: number; text: string; sources: string[] }

export interface Context {
  scene: string;
  budget: number;
  used: number;
  sections: Section[];
  omitted: Array<{ id: string; title: string; tokens: number }>;
  dependencies: { records: Array<{ id: string; rev: string }>; reads: Read[] };
  assumptions: Array<Assumption & { holds: boolean | null; now: unknown }>;
}

export interface Sees { sees: (id: string | undefined | null) => boolean; text: (scene: string) => boolean; finding: (finding: any) => boolean; link: (link: LinkView) => boolean; full: boolean }

const itemLine = (model: Model, item: Item): string => {
  const target = item.target ? `${model.name(item.target) || item.target} [${item.target}]` : '';
  const bounds = [item.min !== undefined ? `at least ${item.min}` : '', item.max !== undefined ? `at most ${item.max}` : '', item.equals ? `= ${model.name(item.equals) || item.equals} [${item.equals}]` : '', item.phrase ? `"${item.phrase}"` : '', item.what ? `what: ${model.name(item.what) || item.what}` : ''].filter(Boolean).join(', ');
  return `- ${item.id} (${item.section ?? 'required'}, ${item.severity ?? (item.predicate === 'editorial' ? 'editorial' : 'block')}): ${item.predicate === 'editorial' ? item.text : `${item.negate ? 'not ' : ''}${item.predicate} ${target}`}${bounds ? ` — ${bounds}` : ''}${item.scope && item.scope !== 'scene' ? ` — in ${item.scope}` : ''}${item.rationale ? ` — ${item.rationale}` : ''}`;
};

export function buildContext(model: Model, view: Sees, actor: ActorRef, sceneId: string, budget: number, options: { assumptions?: Assumption[]; draft?: string } = {}): Context {
  const scene = model.needScene(sceneId);
  const sections: Section[] = [];
  const records = new Map<string, string>();
  const reads: Read[] = [];
  const cite = (id: string | undefined | null) => { const version = model.get(id); if (version) records.set(version.id, version.rev); };
  const ask = (query: Query) => { const read = readOf(model, query); if (!reads.some((one) => JSON.stringify(one.query) === JSON.stringify(query))) reads.push(read); };
  const add = (id: string, title: string, mandatory: boolean, rank: number, text: string, sources: string[] = []) => {
    if (!text.trim()) return;
    for (const source of sources) cite(source);
    sections.push({ id, title, mandatory, rank, tokens: estimateTokens(text), text: text.trim(), sources });
  };

  const project = model.project();
  cite('project');
  add('brief', 'The brief', true, 0, [
    project.title ? `Title: ${project.title}` : '', project.brief ?? '', project.genre ? `Genre: ${project.genre}` : '', project.audience ? `Audience: ${project.audience}` : '', project.pov ? `Point of view: ${project.pov}` : '',
    project.protected?.length ? `Protected outcomes (these must stay possible):\n${project.protected.map((one: string) => `- ${one}`).join('\n')}` : '',
    project.freedoms?.length ? `Where you are free:\n${project.freedoms.map((one: string) => `- ${one}`).join('\n')}` : '',
  ].filter(Boolean).join('\n'), ['project']);

  add('vision', 'What the author means', true, 0, visionBrief(model, scene), ['project']);
  add('names', 'Names', true, 0, namesBrief(model), ['project']);

  const length = lengthOf(model, scene.book);
  if (length) add('length', 'Length', true, 0, `${length.says} ${length.written.toLocaleString('en')} are written. That is for the book. This scene is as long or as short as it needs to be, and its chapter has as many scenes as it needs.`, ['project']);

  const usual = narration(model).usual.get(tellerKey(model, scene));
  if (usual || project.voice?.manner) add('voice', 'How the narration sounds', true, 0, [project.voice?.manner ?? '', usual && !scene.data.apart ? `So far, for this teller: ${Object.entries(TRAITS).map(([trait, { says }]) => `${usual[trait as Trait]} ${says}`).join('; ')}. Keep to the voice and not to the numbers; a scene that is far off is looked at.` : '', scene.data.apart ? `This scene is meant to sound otherwise: ${scene.data.apart}` : ''].filter(Boolean).join('\n'), ['project']);

  add('narrator', 'Who tells it, and what they can know', true, 0, narratorBrief(model, scene, (id) => view.sees(id)), [scene.id]);

  const frames = model.frames(scene.id);
  add('scene', `Scene ${scene.id}${scene.data.title ? `: ${scene.data.title}` : ''}`, true, 0, [
    scene.data.summary ?? '', scene.data.pov && view.sees(scene.data.pov) ? `Narrated by: ${model.name(scene.data.pov)} [${scene.data.pov}]` : '', scene.data.location && view.sees(scene.data.location) ? `Place: ${model.name(scene.data.location)} [${scene.data.location}]` : '',
    scene.data.time ? `Time: ${JSON.stringify(scene.data.time)}` : '', frames.length > 1 ? `Frames: ${frames.map((frame) => `${frame.id} (${frame.mode})`).join(', ')}` : '',
  ].filter(Boolean).join('\n'), [scene.id]);

  // What the plan has happen here, and what it leaves behind: without them the scene is not published.
  const here = model.all('event').filter((event) => event.data.scene === scene.id && (event.data.where ?? 'page') === 'page' && !['superseded', 'proposed', 'unknown', 'inferred'].includes(event.data.status) && view.sees(event.id));
  add('events', 'What happens here', true, 0, here.map((event) => `- ${event.data.title} [${event.id}]${['optional', 'background', 'hidden'].includes(event.data.coverage) ? ' (may be left out)' : ''}${event.data.description ? `: ${event.data.description}` : ''}${(event.data.participants ?? []).length ? ` With ${event.data.participants.filter((one: any) => view.sees(one.id)).map((one: any) => model.name(one.id)).join(', ')}.` : ''}${(event.data.leaves ?? []).filter((one: any) => view.sees(one.subject)).map((one: any) => ` Afterwards ${model.name(one.subject)}, ${String(one.about).replace(/_/g, ' ')}: "${one.value}"; log it in these words.`).join('')}`).concat(here.length ? ['Connect the passage that shows each with depicts.'] : []).join('\n'), here.map((event) => event.id));
  const place = model.get(scene.data.location);
  if (place && view.sees(place.id)) add('place', `The place: ${model.name(place.id)}`, true, 0, [place.data.description ?? '', ...Object.entries(place.data.profile ?? {}).map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)].filter(Boolean).join('\n'), [place.id]);

  const contract = model.get(scene.data.contract);
  const items = contractItems(contract?.data).filter((item) => [item.target, item.equals, item.who, item.what].every((id) => !id || view.sees(id)));
  if (contract) {
    add('contract', `The contract (revision ${contract.data.revision})`, true, 0, [
      ...items.map((item) => itemLine(model, item)),
      contract.data.cast?.expected?.length ? `Expected in the scene: ${contract.data.cast.expected.filter((id: string) => view.sees(id)).map((id: string) => model.name(id)).join(', ')}${contract.data.cast.closed && contract.data.cast.expected.every((id: string) => view.sees(id)) ? ' (and nobody else)' : ''}` : '',
      contract.data.freedoms?.length ? `Free here:\n${contract.data.freedoms.map((one: string) => `- ${one}`).join('\n')}` : '',
      ...(Array.isArray(contract.data.strategies) ? contract.data.strategies.filter((one: any) => view.sees(one.who)).map((one: any) => `What ${model.name(one.who)} is after: ${[one.goal, one.withholds ? `keeps back: ${one.withholds}` : '', one.fears ? `fears: ${one.fears}` : '', one.concedes ? `might give way on: ${one.concedes}` : ''].filter(Boolean).join('; ')}`) : []),
    ].filter(Boolean).join('\n'), [contract.id]);
    ask({ q: 'contract', scene: scene.id });
  }

  if (formatOf(model, scene.id) === 'script') add('format', 'How to write it', true, 0, SCRIPT_BRIEF);
  // The scenes that come later are not written with this one in mind, so nothing of their points is told here.
  add('points', 'Points to reach', true, 0, pointsBrief(model, storyPoints(model, view.full ? undefined : (link) => view.link(link)), scene));

  add('tropes', 'Tropes larger than this scene', true, 0, tropesBrief(model, scene), [scene.chapter, scene.book].filter((id): id is string => Boolean(id)));

  // How things stand on entry, for whatever the contract is about.
  // Whoever the contract names, and whoever is already in the text.
  const inText = (model.revision(options.draft) ?? model.published(scene.id)) ? sceneLinks(model, scene.id, options.draft ?? undefined).links.filter((link) => link.qualifies && model.get(link.target)?.data.kind === 'person').map((link) => link.target) : [];
  const subjects = [...new Set([scene.data.pov, viewOf(model, scene).focus, ...items.flatMap((item) => [item.target, item.equals, item.who]), ...(contract?.data.cast?.expected ?? []), ...inText].filter((id): id is string => typeof id === 'string' && view.sees(id)))];
  const entry: string[] = [];
  for (const id of subjects) {
    const record = model.get(id);
    if (record?.type !== 'object') continue;
    cite(id);
    if (record.data.kind === 'item') {
      const held = holderOf(model, id, { scene: scene.id, edge: 'entry' });
      ask({ q: 'holder', item: id, at: `${scene.id}:entry` });
      entry.push(`- ${record.data.name} [${id}]: ${held.certainty === 'known' && view.sees(held.holder) ? `held by ${model.name(held.holder) || 'nobody'}` : held.certainty === 'conflict' ? `the record contradicts itself: ${held.issues.join(' ')}` : `holder not known${held.issues.length ? ` (${held.issues.join(' ')})` : ''}`}${held.planned !== undefined && held.certainty !== 'known' && view.sees(held.planned) ? `; planned: ${model.name(held.planned)}` : ''}`);
    } else if (record.data.kind === 'person') {
      const located = locationOf(model, id, { scene: scene.id, edge: 'entry' });
      ask({ q: 'location', who: id, at: `${scene.id}:entry` });
      if (located.certainty === 'known' && view.sees(located.place)) entry.push(`- ${record.data.name} [${id}]: last at ${model.name(located.place)}`);
    }
  }
  const assumptions = (options.assumptions ?? []).map((assumption) => ({ ...assumption, ...checkAssumption(model, assumption) }));
  for (const assumption of options.assumptions ?? []) { const { expected: _expected, note: _note, ...query } = assumption; try { ask(query); } catch { /* a question about something that is gone is reported with the assumption */ } }
  add('entry', 'How things stand on entry', true, 0, [
    ...entry,
    ...assumptions.map((one) => `- Assumed: ${JSON.stringify({ ...one, holds: undefined, now: undefined, note: undefined })} — ${one.holds === true ? 'this is the case' : one.holds === false ? `NOT the case now (${JSON.stringify(one.now)})` : 'not established yet; approval waits for it'}${one.note ? ` — ${one.note}` : ''}`),
  ].join('\n'), []);

  const open = validate(model, { scenes: [scene.id], includePassing: false }).filter((finding) => view.finding(finding));
  const notes = model.all('comment').filter((note) => note.data.scene === scene.id && note.data.open !== false && view.sees(note.id));
  add('open', 'Unresolved', true, 0, [
    ...open.filter((finding) => model.published(scene.id)).map((finding) => `- ${finding.rule}${finding.item ? ` ${finding.item}` : ''} ${finding.outcome}${finding.blocks ? ' (blocks approval)' : ''}: ${finding.message}`),
    ...notes.map((note) => `- ${note.data.kind ?? 'note'} from ${note.actor.name}: ${note.data.text}`),
  ].join('\n'), notes.map((note) => note.id));

  // What later scenes and the plan need from this one. Constraints only; no later prose.
  const future: string[] = [];
  for (const later of model.scenes()) {
    if (later.index <= scene.index) continue;
    for (const item of contractItems(model.get(later.data.contract)?.data)) {
      if (item.section !== 'entry' && !item.predicate.endsWith('_at_entry')) continue;
      if (!item.target || !view.sees(item.target) || (item.equals && !view.sees(item.equals))) continue;
      future.push(`- ${later.id} needs on entry: ${item.predicate} ${model.name(item.target)}${item.equals ? ` = ${model.name(item.equals)}` : ''}`);
    }
  }
  for (const thread of model.all('object')) {
    if (!view.sees(thread.id) || !['promise', 'thread', 'arc', 'clue', 'secret'].includes(thread.data.kind)) continue;
    const visibility = thread.data.visibility as Visibility | undefined;
    const until = thread.data.revealAfter ?? visibility?.until;
    if (until && (model.scene(until)?.index ?? -1) > scene.index) future.push(`- ${thread.data.name} [${thread.id}] must not be revealed to the reader before ${until}.`);
    if (thread.data.plot?.by && (thread.data.plot.state ?? 'open') === 'open' && (model.scene(thread.data.plot.by)?.index ?? -1) >= scene.index) future.push(`- ${thread.data.name} [${thread.id}] is open and is to be resolved by ${thread.data.plot.by}.`);
  }
  // How everybody and everything here was left by the scenes before. A writer who does not know it will get it wrong.
  const whose = new Set([...subjects, ...model.all('object').filter((one) => subjects.includes(one.data.parent) || subjects.some((id) => model.get(id)?.data.parent === one.id)).map((one) => one.id)]);
  // If nobody has said who is in the scene, it could be anybody.
  const cast = [...whose].some((id) => model.get(id)?.data.kind === 'person');
  const standing = (continuity(model).entry.get(scene.id) ?? []).filter((one) => view.sees(one.subject) && (!cast || whose.has(one.subject) || one.carry || one.subject === scene.data.location || model.get(one.subject)?.data.kind === 'item') && (!one.scene || view.text(one.scene)));
  const never = model.all('fact').filter((fact) => Array.isArray(fact.data.rulesOut) && view.sees(fact.id) && view.sees(fact.data.subject));
  // In a long book this grows past what anybody can hold. What has to be dealt with comes first, then what is newest; the rest is given as far as there is room, and named if there is none.
  const when = (one: (typeof standing)[number]) => (one.carry ? 1e9 : one.scene ? model.scene(one.scene)?.index ?? 0 : 1e6);
  const sorted = [...standing].sort((a, b) => when(b) - when(a));
  const line1 = (one: (typeof standing)[number]) => `- ${model.name(one.subject)} [${one.subject}], ${one.about}: ${one.value}${one.scene ? ` (since ${one.scene})` : ''}${one.carry ? '; TO BE CARRIED ON: deal with it if they are here' : ''}`;
  let room = budget * 0.4;
  const first: typeof standing = [];
  const rest: typeof standing = [];
  for (const one of sorted) { room -= estimateTokens(line1(one)); (one.carry || room > 0 ? first : rest).push(one); }
  if (rest.length) { const by = new Map<string, string[]>(); for (const one of rest) by.set(one.subject, [...(by.get(one.subject) ?? []), line1(one)]); for (const [id, lines] of by) add(`stands.${id}`, `More of how things stand: ${model.name(id)}`, false, 0, lines.join('\n'), [id]); }
  add('continuity', 'How things stand: keep to it, in these words', true, 0, [
    ...first.map((one) => `- ${model.name(one.subject)} [${one.subject}], ${one.about}: ${one.value}${one.scene ? ` (since ${one.scene})` : ''}${one.carry ? '; TO BE CARRIED ON: deal with it if they are here' : ''}`),
    ...never.map((fact) => `- Never said of ${model.name(fact.data.subject)}: ${fact.data.rulesOut.join(', ')} (${fact.data.predicate}: ${String(fact.data.value ?? model.name(fact.data.object))})`),
    rest.length ? `${rest.length} older facts are in sections of their own, or left out for want of room: raise the budget, or ask get_continuity with this scene and a subject.` : '',
    standing.length || never.length ? 'Send with the draft what it sets, changes and relies on (continuity). What contradicts this list is not published.' : '',
  ].filter(Boolean).join('\n'), []);

  const things = trackedItems(model).filter((one) => view.sees(one.id));
  if (things.length) {
    const entry = new Map((continuity(model).entry.get(scene.id) ?? []).map((one) => [`${one.subject} ${one.about}`, one.value]));
    add('items', 'Things that are kept track of', true, 0, `${things.map((one) => { const { power } = model.get(one.id)!.data; const [holder, place, state] = ['with', 'place', 'state'].map((about) => entry.get(`${one.id} ${about}`)); return `- ${model.name(one.id)} [${one.id}]: ${[holder && `with ${model.name(holder) || holder}`, place && `at ${model.name(place) || place}`, state].filter(Boolean).join(', ') || 'nobody has said where it is'}.${power?.does ? ` It ${power.does}` : ''}${power?.cost ? ` Costs: ${power.cost}` : ''}${power?.limits ? ` Cannot: ${power.limits}` : ''}${one.left !== null ? ` Uses left: ${one.left}.` : ''}`; }).join('\n')}\nIf one is in the scene, the log says where it is afterwards (with, place, state). If somebody uses it, "uses" with who.`, things.map((one) => one.id));
  }

  // The rest of what the scenes have put on record, by whom or what it is about, as far as there is room.
  const other = new Map<string, string[]>();
  for (const one of continuity(model).entry.get(scene.id) ?? []) if (!standing.includes(one) && view.sees(one.subject) && (!one.scene || view.text(one.scene))) other.set(one.subject, [...(other.get(one.subject) ?? []), `- ${one.about}: ${one.value}${one.scene ? ` (since ${one.scene})` : ''}`]);
  for (const [id, lines] of other) add(`record.${id}`, `On record: ${model.name(id)}`, false, ['system', 'place', 'subplot'].includes(model.get(id)?.data.kind) ? 2 : 3, lines.join('\n'), [id]);

  // What goes on around the scene without being in it. The writer knows it, so that people act on it; the reader may not.
  const seesLink = view.full ? undefined : (link: LinkView) => view.link(link);
  const line = plotLine(model, seesLink).filter((step) => view.sees(step.id));
  const told = (step: (typeof line)[number]) => (step.learned === scene.id ? 'THE READER LEARNS OF IT HERE' : step.learned === 'never' ? 'the reader never learns of it' : step.learned === 'later' || (model.scene(step.learned)?.index ?? -1) > scene.index ? 'the reader must not learn of it yet' : step.state === 'known' ? 'the reader knows' : 'nobody has said when the reader learns of it');
  const near = line.filter((step) => step.where !== 'page' && (step.learned === scene.id || (step.where === 'offstage' && step.scene !== null && (model.scene(step.scene)?.index ?? 1e9) <= scene.index && (model.scene(step.scene)?.index ?? -1e9) >= scene.index - 2) || (step.where === 'backstory' && (model.get(step.id)!.data.participants ?? []).some((one: any) => subjects.includes(one.id)))));
  const subplots = subplotsOf(model, seesLink).filter((one) => view.sees(one.id) && ['open', undefined].includes(one.record.data.plot?.state));
  add('unseen', 'What goes on out of sight', true, 0, [
    ...near.slice(0, 24).map((step) => { const event = model.get(step.id)!.data; return `- ${step.where === 'backstory' ? `Before the story${event.when ? ` (${event.when})` : ''}` : step.scene === scene.id ? 'Meanwhile' : `During ${step.scene}`}: ${event.title}.${event.description ? ` ${event.description}` : ''} [${step.id}; ${told(step)}]`; }),
    ...subplots.map((one) => { const last = [...one.moves.keys()].map((id) => model.scene(id)!).filter((other) => other && other.index < scene.index).sort((a, b) => b.index - a.index)[0]; const still = last ? scene.index - last.index - 1 : null; return `- Subplot ${one.record.data.name} [${one.id}]: ${last ? `last moved in ${last.id}` : 'has not moved yet'}${still !== null && still >= one.most ? '; it has to move here, on the page or out of sight' : ''}.${one.record.data.plot?.next ? ` Next: ${one.record.data.plot.next}` : ''}`; }),
  ].join('\n'), near.map((step) => step.id));
  const systems = model.all('object').filter((one) => one.data.kind === 'system' && view.sees(one.id));
  add('world', 'How this world works', false, 1, systems.map((one) => `- ${one.data.name} [${one.id}] (${one.data.system?.domain ?? 'other'}): ${[one.data.system?.works, one.data.system?.cost ? `Costs: ${one.data.system.cost}` : '', one.data.system?.limits ? `Cannot: ${one.data.system.limits}` : '', one.data.system?.everyday ? `Day to day: ${one.data.system.everyday}` : ''].filter(Boolean).join(' ') || one.data.description || ''}`).join('\n'), systems.map((one) => one.id));
  add('future', 'What has to stay possible later', true, 0, future.join('\n'), []);

  const current = model.revision(options.draft) ?? model.published(scene.id);
  if (current) add('text', `The scene as it is (${options.draft ? 'your draft' : 'published'}, r${current.number})`, true, 0, current.blocks.map((block) => `[${block.id}] ${block.text}`).join('\n\n'), [current.id]);
  ask({ q: 'text', scene: scene.id });

  // ---- optional, by rank ----
  const people = subjects.filter((id) => model.get(id)?.data.kind === 'person');
  for (const id of people) {
    const data = model.get(id)!.data;
    const lines = [data.description ?? '', ...Object.entries(data.profile ?? {}).map(([key, value]) => `${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`), ...Object.entries(data.voice ?? {}).map(([key, value]) => `voice, ${key}: ${typeof value === 'string' ? value : JSON.stringify(value)}`)].filter(Boolean);
    add(`person.${id}`, `${data.name}`, false, 1, lines.join('\n'), [id]);
  }
  for (const relationship of model.all('relationship')) {
    if (!people.includes(relationship.data.from) || !people.includes(relationship.data.to) || !view.sees(relationship.id)) continue;
    add(`rel.${relationship.id}`, `${model.name(relationship.data.from)} toward ${model.name(relationship.data.to)} (${relationship.data.dimension})`, false, 1, `${relationship.data.state}${relationship.data.reason ? ` — ${relationship.data.reason}` : ''}`, [relationship.id]);
  }
  const scenes = model.scenes();
  // What the scene before ends on matters whether or not it is written yet.
  const before = scenes[scene.index - 1];
  if (before && view.text(before.id)) ask({ q: 'text', scene: before.id });
  const previous = scenes.slice(0, scene.index).reverse().find((one) => model.published(one.id) && view.text(one.id));
  if (previous) {
    const text = plainText(model.published(previous.id)!.blocks);
    const words = text.split(/\s+/);
    add('previous', `The end of the scene before (${previous.id})`, false, 2, words.length > 260 ? `… ${words.slice(-260).join(' ')}` : text, [previous.id]);
    ask({ q: 'text', scene: previous.id });
  }
  // How each of them has sounded so far. Only from earlier scenes: nothing a later scene says can leak back.
  for (const id of people) {
    const lines: string[] = [];
    for (const earlier of scenes.slice(0, scene.index).reverse()) {
      if (lines.length >= 5 || !view.text(earlier.id)) continue;
      for (const said of speeches(model, earlier.id)) {
        if (lines.length < 5 && said.speaker === id && certain(said) && wordsOf(said.text).length >= 3) lines.push(`- (${earlier.id}) “${said.text}”`);
      }
    }
    add(`voice.${id}`, `How ${model.name(id)} has spoken`, false, 3, lines.join('\n'), [id]);
  }
  for (const id of subjects) {
    const earlier = passagesFor(model, id).filter(({ link }) => link.qualifies && link.relation !== 'named' && (model.scene(link.scene)?.index ?? 1e9) < scene.index && view.text(link.scene)).slice(-3);
    if (!earlier.length) continue;
    add(`history.${id}`, `Earlier passages about ${model.name(id)}`, false, 4, earlier.map(({ link }) => `- (${link.scene}, ${link.relation.replace(/_/g, ' ')}) “${link.ranges.map((range) => range.quote).join(' … ')}”`).join('\n'), [id]);
  }
  add('craft', 'Craft checks', false, 1, craftBrief(model), ['project']);
  if (Array.isArray(project.style)) project.style.forEach((example: string, index: number) => add(`style.${index + 1}`, `Style example ${index + 1}`, false, 5, example, ['project']));

  const mandatory = sections.filter((section) => section.mandatory);
  const needed = mandatory.reduce((sum, section) => sum + section.tokens, 0);
  if (needed > budget) {
    throw new RoomError('budget_exhausted', `What a writer has to be given for ${scene.id} takes about ${needed} tokens, and the budget is ${budget}. Raise the budget, or split the scene.`, { needed, budget, sections: mandatory.map(({ id, title, tokens }) => ({ id, title, tokens })) });
  }
  let used = needed;
  const kept = [...mandatory];
  const omitted: Context['omitted'] = [];
  for (const section of sections.filter((one) => !one.mandatory).sort((a, b) => a.rank - b.rank)) {
    if (used + section.tokens <= budget) { kept.push(section); used += section.tokens; } else omitted.push({ id: section.id, title: section.title, tokens: section.tokens });
  }
  void has;
  void actor;
  return { scene: scene.id, budget, used, sections: kept, omitted, dependencies: { records: [...records].map(([id, rev]) => ({ id, rev })), reads }, assumptions };
}

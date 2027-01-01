import { clearanceOf, has, policyOf } from '../core/access.js';
import { blockName, blocksAround, causes, mayReview, QUESTIONS, reviewed, reviewsOf, roster, wroteMost, type Reviewed } from '../core/blocks.js';
import { requestedScenes, standingOf, storyDone, type StoryDone } from '../core/done.js';
import { secondLook, waiting } from '../core/eyes.js';
import type { ActorRef, Op } from '../core/journal.js';
import { sceneLinks } from '../core/links.js';
import type { Model } from '../core/model.js';
import { auditionOf, baselineOf, notesOf, panelOf, qualityOf, readerReports } from '../core/quality.js';
import { formatOf } from '../core/script.js';
import { gate, openChecks, validate, type Finding } from '../core/rules.js';
import type { Lease, Version } from '../core/state.js';
import { asArray, compare, hashOf, newId, page, plural, RoomError } from '../core/util.js';
import { wantsReading } from '../core/wholebook.js';
import { fromTheBook, latestText, staleReads, waitingChanges } from './forward.js';
import { scopeOf } from './ops-review.js';
import { approvalsOf, heldBy, ownWork } from './ops-work.js';
import { bool, int, object, PAGING, str, type Ctx, type Operation } from './room.js';

/**
 * One list of everything there is to do, in pieces small enough that many can
 * work at once, and a hand that gives each agent the next one. Nothing is kept:
 * the list is worked out from the story as it stands, so a change brings up
 * whatever it makes necessary, and what somebody has done is gone from it.
 * Work goes round: writing and checking take turns, scenes next to each other
 * go to different writers, and a check goes first to whoever had least to do
 * with the scene.
 */

/** Fewer agents than this cannot check one another's work from enough sides. */
export const TEAM = 6;
/** Plan records read in one go. */
const LOOKS = 10;

export const DOES = ['plan', 'audition', 'draft', 'forward', 'mend', 'reread', 'check', 'agree', 'approve', 'commit', 'read'] as const;
type Does = typeof DOES[number];

interface Call { tool: string; action: string; options: Record<string, unknown> }
interface Task {
  key: string; do: Does; what: string; scene?: string; scenes?: string[]; change?: string;
  /** What brought it up. */
  because?: string[];
  how: string; calls: Call[];
  /** Lower comes first. */
  rank: number;
  /** Why this one may not do it, or null. */
  not: (actor: ActorRef) => string | null;
  /** What is reserved while somebody does it. */
  holds: string;
}
interface Work { tasks: Task[]; /** What only a person can settle. */ author: string[]; story: StoryDone | null; unwritten: number }

const call = (tool: string, action: string, options: Record<string, unknown>): Call => ({ tool, action, options });
const MEND = 'If anything can be better, change it: mend takes only the paragraphs or words that change. You do not need leave, and a small gain is reason enough: somebody else checks what you changed. Do not change what is right only to have done something.';

/** Everything there is to do, whoever does it. Worked out once for each state of the project. */
function work(ctx: Ctx): Work {
  const key = `tasks ${ctx.branch} ${ctx.snapshot}`;
  const kept = ctx.room.cache.get(key) as Work | undefined;
  if (kept) return kept;
  const made = gather(ctx);
  if (ctx.room.cache.size > 200) ctx.room.cache.clear();
  ctx.room.cache.set(key, made);
  return made;
}

function gather(ctx: Ctx): Work {
  const { model, branch } = ctx;
  const policy = policyOf(model.project());
  const tasks: Task[] = [];
  const author: string[] = [];
  const own = (test: (actor: ActorRef) => string | null) => (actor: ActorRef): string | null => (actor.kind === 'human' || policy.selfReview ? null : test(actor));
  const writes = (actor: ActorRef) => (has(actor, 'author', 'coordinator', 'planner', 'writer', 'reviewer') ? null : 'It needs somebody who writes.');
  const reviews = (actor: ActorRef) => (has(actor, 'author', 'coordinator', 'reviewer') ? null : 'It needs a reviewer.');
  const both = (...tests: Array<(actor: ActorRef) => string | null>) => (actor: ActorRef): string | null => tests.map((test) => test(actor)).find(Boolean) ?? null;
  const add = (task: Omit<Task, 'holds'> & { holds?: string }): void => { if (!tasks.some((one) => one.key === task.key)) tasks.push({ holds: `task:${branch}:${task.key}`, ...task }); };
  const title = (scene: string): string => { const name = model.name(scene); return name === scene ? scene : `${scene} (${name})`; };
  const notMaker = (revision: string) => own((actor) => (model.get(revision)?.madeBy.id === actor.id ? 'You wrote this text.' : wroteMost(model, revision, actor.id) ? 'Most of this text is yours.' : null));

  /** One block of the review board, of the text that is out or of a draft. */
  const block = (at: Model, one: Reviewed, change: string | undefined, rank: number): void => {
    const { key, kind, about } = one.block;
    const scene = ['filed', 'scene', 'seam'].includes(kind) ? about! : undefined;
    const more = change ? { change } : {};
    const problem = one.problems[one.problems.length - 1];
    add({
      key: change ? `${change}/${key}` : key, do: 'check', what: `${blockName(at, one.block)}${change && !scene ? `, with the draft of ${asArray(model.get(change)?.data.scenes as string[]).join(', ')}` : ''}`, ...(scene ? { scene } : {}), ...(change ? { change } : {}), rank, holds: change ? `task:${branch}:${change}/${key}` : scopeOf(ctx, key),
      because: [...(problem ? [`${problem.by} found: ${problem.note}`] : []), ...(one.last ? one.flags.slice(0, 5).map((flag) => `${flag.what}: ${flag.change}${flag.by.length ? ` by ${flag.by.map((by) => by.name).join(' and ')}` : ''}`) : ['Nobody has read it yet.'])],
      how: `${QUESTIONS[kind].ask} Read all of it, and not only what is flagged: one changed paragraph can change what the rest means. ${kind === 'whole_plan' ? 'If the plan could be better, change it: put_records where no scene is written from it yet, propose_change where one is.' : MEND} Then sign: holds, with a note of what you looked at and what you thought of changing, or problem, if you see what is wrong and not how to mend it. If you mended something, leave the signature to somebody else.`,
      calls: [call('review', 'review_board', { block: key, ...more }), kind === 'whole_plan' ? call('change', 'propose_change', { records: [], rationale: '' }) : call('draft', 'mend', { scene: scene ?? '<the scene>', edits: [], reason: '', check: key }), call('review', 'review_board', { block: key, ...more, print: '<from the last part you read>', verdict: 'holds', note: '' })],
      not: both(reviews, (actor) => (mayReview(at, one, actor) ? null : causes(one).filter((by) => by.kind !== 'human').length > 1 ? 'You had a hand in what changed.' : 'Only your own changes are in it.')),
    });
  };
  const voice = (scene: string, revision: string, change: string | undefined, rank: number): void => add({
    key: `${change ? `${change}/` : ''}voice:${scene}`, do: 'check', what: `${title(scene)}: its voices`, scene, ...(change ? { change } : {}), rank, because: ['Nobody but its writer has read this text for its voices.'],
    how: `Read it aloud in your head beside the voice the book was given and the voice of each speaker. Does the narrator sound like the narrator of the scenes around it? Could any line be given to somebody else? Does a phrase, a rhythm or a joke come too often? ${MEND} If all of it holds, sign.`,
    calls: [call('read', 'read_scene', { scene, revision }), call('read', 'get_voice', { scene }), call('draft', 'mend', { scene, revision, edits: [], reason: '' }), call('review', 'sign_review', { scene, kind: 'voice_review', revision, ...(change ? { change } : {}), note: '' })], not: both(reviews, notMaker(revision)),
  });
  const links = (at: Model, scene: string, revision: string, change: string | undefined, rank: number): void => {
    const open = sceneLinks(at, scene).links.filter((link) => link.stored && link.review === 'proposed' && link.validity === 'current');
    if (!open.length) return;
    const makers = new Set(open.map((link) => model.get(link.id)?.madeBy.id));
    add({
      key: `${change ? `${change}/` : ''}links:${scene}`, do: 'check', what: `${title(scene)}: ${plural(open.length, 'connection')} to the plan`, scene, ...(change ? { change } : {}), rank, because: ['A connection counts as evidence once somebody else has accepted it.'],
      how: `Read each passage in its place. Does it really do to a reader what the connection says? Accept those that do and reject those that do not. Where the scene only almost does it, mend the scene. ${MEND}`,
      calls: [call('read', 'read_scene', { scene, revision, links: true }), call('review', 'review_link', { links: open.slice(0, 60).map((link) => link.id), disposition: 'accept', ...(change ? { change } : {}) })], not: both(reviews, own((actor) => (makers.size === 1 && makers.has(actor.id) ? 'You made these connections.' : null))),
    });
  };
  /** What a reader found, or a check, that only better words, a better log or a decision settles. */
  const mending = (scene: string, found: Array<{ key: string; message: string }>, change: string | undefined, rank: number): void => {
    if (!found.length) return;
    add({
      key: `${change ? `${change}/` : ''}mend:${scene}`, do: 'mend', what: `${title(scene)}: ${plural(found.length, 'thing')} to mend`, scene, ...(change ? { change } : {}), rank, because: found.slice(0, 12).map((one) => `${one.message} [${one.key}]`),
      how: 'Read the whole scene first. Then settle each by what the scene needs: better prose, a corrected log or connection, a fact put on record. Put nothing into the prose only to make a check pass. What is right as it is gets a decision with a reason (resolve_finding), and a note you disagree with is declined (file_report, verdict decline), which somebody else agrees to.',
      calls: [call('read', 'read_scene', { scene, ...(change && latestText(model, scene) ? { revision: latestText(model, scene)!.revision } : {}), links: true }), call('draft', 'mend', { scene, edits: [], continuity: [], reason: '' }), call('review', 'resolve_finding', { finding: found[0]!.key, ...(change ? { change } : {}), reason: '' })], not: writes,
    });
  };
  /** Everything that findings ask for, each as the work it takes. */
  const settle = (at: Model, scene: string, revision: string, found: Finding[], change: string | undefined, rank: number): void => {
    const rest: Finding[] = [];
    for (const one of found) {
      if (one.rule === 'FLAG-01' || one.rule === 'SEEN-01' || one.rule === 'VOICE-04') continue;
      if (one.rule === 'VOICE-03' && one.key.endsWith(':heard')) voice(scene, revision, change, rank);
      else if (one.rule === 'CONT-02' && (one.key.endsWith(':reader') || one.key.endsWith(':reread'))) {
        const filed = reviewed(at).get(`filed:${scene}`);
        if (filed?.open) { block(at, filed, change, rank); continue; }
        const { log } = { log: model.all('continuity').filter((entry) => entry.data.scene === scene && entry.data.revision === revision) };
        add({
          key: `${change ? `${change}/` : ''}continuity:${scene}`, do: 'check', what: `${title(scene)}: its facts against how things stand`, scene, ...(change ? { change } : {}), rank, because: [one.message], how: `${QUESTIONS.filed.ask} ${MEND} If all of it holds, sign.`,
          calls: [call('review', 'get_continuity', { scene, ...(change ? { change } : {}) }), call('read', 'read_scene', { scene, revision }), call('review', 'sign_review', { scene, kind: 'continuity_review', revision, ...(change ? { change } : {}), note: '' })],
          not: both(reviews, own((actor) => (model.get(revision)?.madeBy.id === actor.id || log.some((entry) => entry.madeBy.id === actor.id || asArray(entry.data.hands as string[]).includes(actor.id)) ? 'You had a hand in this text or its log.' : null))),
        });
      } else if (one.rule === 'EDIT-01') add({
        key: `${change ? `${change}/` : ''}judge:${scene}:${one.item ?? one.key}`, do: 'check', what: `${title(scene)}: what it is meant to do to a reader`, scene, ...(change ? { change } : {}), rank, because: [one.message], how: `Only somebody who reads it can say. ${MEND} Then give your verdict.`,
        calls: [call('read', 'read_scene', { scene, revision }), call('review', 'file_report', { kind: 'editorial', scene, item: one.item ?? '', verdict: 'pass', text: '' })], not: both(reviews, notMaker(revision)),
      });
      else rest.push(one);
    }
    // Evidence that only waits to be accepted is no fault of the prose.
    const waits = sceneLinks(at, scene).links.some((link) => link.stored && link.review === 'proposed' && link.validity === 'current');
    if (waits) links(at, scene, revision, change, rank);
    mending(scene, rest.filter((one) => !(waits && one.contract && one.outcome === 'unknown')), change, rank - 1);
  };

  const scenes = model.scenes();
  const asked = requestedScenes(model);
  const left = openChecks(model);
  const baseline = baselineOf(model);

  // ---- the plan ----
  if (!asked.length) add({ key: 'plan', do: 'plan', what: 'The story: plan its first chapters, scene by scene', rank: 1, how: 'Make the people, places, threads, events, chapters and scenes with put_records, scenes small enough for one sitting each, with what has to happen in every one. Several scenes that do not wait for each other can be written at the same time. Others read the plan before prose rests on it.', calls: [call('guide', 'guide', { topic: 'records' }), call('project', 'put_records', { records: [] })], not: (actor) => (has(actor, 'author', 'coordinator', 'planner') ? null : 'It needs a planner.') });
  if (secondLook(model)) {
    const by = new Map<string, Array<ReturnType<typeof waiting>[number]>>();
    for (const one of waiting(model)) { const key = one.by.map((maker) => maker.id).sort().join(' '); by.set(key, [...(by.get(key) ?? []), one]); }
    for (const [makers, records] of by) for (let at = 0; at < records.length; at += LOOKS) {
      const mine = records.slice(at, at + LOOKS);
      add({ key: `look:${hashOf(mine.map((one) => one.record.id)).slice(0, 8)}`, do: 'check', what: `The plan: ${mine.slice(0, 4).map((one) => model.name(one.record.id) || one.record.id).join(', ')}${mine.length > 4 ? ` and ${mine.length - 4} more` : ''}`, rank: 3.5, because: [`Only ${mine[0]!.by.map((one) => one.name).join(' and ')} ${mine[0]!.by.length === 1 ? 'has' : 'have'} seen ${mine.length === 1 ? 'it' : 'them'}.`], how: 'Read each: is it right, does it agree with the rest, is it the most interesting choice? Agree to what is, and change what could be better with put_records: your change then waits for somebody else.', calls: [call('review', 'second_look', { limit: 200 }), call('review', 'second_look', { records: mine.map((one) => ({ id: one.record.id, print: '<from the list>' })), note: '' })], not: both(reviews, (actor) => (actor.kind === 'agent' && makers.split(' ').includes(actor.id) ? 'You had a hand in these records.' : null)) });
    }
  }

  // ---- the voice ----
  const prose = asked.filter((scene) => formatOf(model, scene.id) !== 'script');
  const auditioned = auditionOf(model);
  if (!baseline && prose.length) {
    const scene = auditioned[0]?.scene ?? prose[0]!.id;
    for (let at = auditioned.length; at < 3; at += 1) add({ key: `audition:${at + 1}`, do: 'audition', what: `The voice of the book: draft ${title(scene)} your way`, scene, rank: -20, because: ['Nothing is published before the book has a voice, and a voice is chosen from several.'], how: 'Write it from nothing, without reading what others made of it. Find a voice that only this book could have. Then put your draft forward.', calls: [call('draft', 'get_context', { scene }), call('draft', 'submit_draft', { scene, text: '', continuity: [], links: [] }), call('review', 'file_report', { kind: 'audition', revision: '<your draft>', text: 'what the voice is meant to do' })], not: both(writes, (actor) => (model.all('report').some((one) => one.data.kind === 'audition' && one.madeBy.id === actor.id) ? 'You have put a voice forward already.' : null)) });
    if (auditioned.length >= 2) {
      const { chooser } = qualityOf(model);
      if (chooser.includes('coordinator')) add({ key: 'choose_voice', do: 'check', what: 'The voice of the book: choose one', rank: 0, how: 'Read the drafts side by side and choose the one that is most alive, not the one that is most correct.', calls: [call('project', 'get_project', {}), call('project', 'put_records', { records: [{ type: 'project', voice: { chosen: '<the revision>', why: '' } }] })], not: (actor) => (has(actor, 'author', 'coordinator') ? null : 'It needs a coordinator.') });
      else author.push(`Choose the voice of the book: ${plural(auditioned.length, 'draft')} put forward. Nothing is published before that.`);
    }
  }

  // ---- drafts on their way into the book ----
  const changes = waitingChanges(model);
  const pending = new Set<string>();
  for (const change of changes) {
    const mine = asArray(change.data.scenes as string[]);
    for (const scene of mine) pending.add(scene);
    const { approved, objections } = approvalsOf(model, change);
    const scene = mine[0];
    const at = scene ? { scene } : {};
    let after: Model;
    try { after = ctx.after(change.id); } catch {
      // The book or the plan moved on under it.
      if (scene) add({ key: `${change.id}/rework`, do: 'mend', what: `${title(scene)}: a draft of an older text`, scene, change: change.id, rank: 2, because: ['Something it changes has been changed since.'], how: 'Set the draft beside what is in the book now. Carry over what is better in either, in one text, and send that as the new draft.', calls: [call('read', 'compare_revisions', { scene }), call('draft', 'submit_draft', { scene, base: model.published(scene)?.id, text: '', continuity: [], propose: true })], not: writes });
      else author.push(`${change.data.title}: the plan moved on under this change. Somebody puts it forward again, or it is dropped.`);
      continue;
    }
    if (objections.length) {
      if (scene) mending(scene, objections.map((one) => ({ key: `asked by ${one.by}`, message: one.note })), change.id, 2);
      continue;
    }
    const required = policy.approvals;
    if (mine.length && staleReads(model, change).length) {
      add({ key: `${change.id}/reread`, do: 'reread', what: `${title(mine[0]!)}: written before something around it changed`, scene: mine[0]!, scenes: mine, change: change.id, rank: 2, because: ['What its writer was given is not so any more.'], how: 'Get the context as it is now and read the draft against it. Mend what does not fit. If all of it still holds, call mend without edits and say so in reason: that puts it forward again as it is.', calls: [call('draft', 'get_context', { scene: mine[0]! }), call('draft', 'mend', { scene: mine[0]!, edits: [], reason: '' })], not: writes });
      continue;
    }
    let open = 0;
    const before = tasks.length;
    const all = reviewsOf(model) === 'block' ? reviewed(after) : null;
    for (const id of mine) {
      const revision = after.published(id)!.id;
      const { blocking, undisposed } = gate(validate(after, { scenes: [id] }));
      open += blocking.length + undisposed.length;
      if (all) for (const key of blocksAround(after, id)) { const one = all.get(key)!; if (one.near) block(after, one, key === 'whole_plan' && !change.data.ops.some((op: Op) => op.op !== 'patch' || op.id !== id) ? undefined : change.id, 3); }
      settle(after, id, revision, [...blocking, ...undisposed], change.id, 3);
    }
    if (open || tasks.length > before) continue;
    if (approved.length < required) {
      add({
        key: `${change.id}/approve`, do: 'approve', what: mine.length ? `${mine.map(title).join(', ')}: into the book?` : `A change to the plan: ${change.data.title}`, ...at, change: change.id, rank: mine.length ? 1 : 0.5, because: [change.data.rationale ?? (mine.length ? 'Every check on it is done.' : 'It waits for somebody else.')],
        how: mine.length ? `The checks are done; this is the last reading before it goes in. Is it good, and not only correct? Would a reader want the next page? ${MEND} Approve it, or say what should change.` : 'The prose follows the plan, so ask first whether the prose could be mended instead. Does this make the story better, and does the rest still work with it? Once it is made, every scene is checked against it.',
        calls: [...mine.map((id) => call('read', 'read_scene', { scene: id, revision: after.published(id)!.id })), ...(mine.length ? [] : [call('project', 'get_records', { ids: change.data.ops.map((op: { id?: string }) => op.id).filter(Boolean) })]), call('change', 'approve', { change: change.id, verdict: 'approve', note: '' })],
        not: both(reviews, own((actor) => (!policy.agentApproval ? 'In this project only people approve.' : ownWork(model, change, actor.id) ? 'This change is your own work.' : null))),
      });
      if (!policy.agentApproval) author.push(`Approve: ${change.data.title}.`);
    } else add({ key: `${change.id}/commit`, do: 'commit', what: `${change.data.title}: make it`, ...at, change: change.id, rank: 0, because: ['It is approved, and nothing stands in its way.'], how: 'Make the change. If something has come up since, you are told what.', calls: [call('change', 'commit_change', { change: change.id })], not: writes });
  }

  // Finished drafts that nobody has put forward.
  const entered = new Set(auditioned.map((one) => one.revision));
  for (const one of model.all('assignment').filter((work) => work.data.status === 'submitted')) for (const scene of Object.keys(one.data.drafts ?? {})) {
    const latest = latestText(model, scene);
    if (!latest || latest.change || latest.out || pending.has(scene) || entered.has(latest.revision) || !fromTheBook(model, scene, latest.revision)) continue;
    pending.add(scene);
    add({ key: `forward:${latest.revision}`, do: 'forward', what: `${title(scene)}: a draft that nobody can check yet`, scene, rank: 1, because: [`${one.data.actor?.name ?? 'Somebody'} finished it, and it is not put forward.`], how: 'Put it forward, so that the checks can begin.', calls: [call('change', 'propose_change', { scene, revision: latest.revision})], not: writes });
  }

  // The draft that won the audition is the scene it was written for.
  const won = baseline?.kind === 'chosen' ? baseline : null;
  if (won && !model.published(won.scene) && !pending.has(won.scene)) {
    pending.add(won.scene);
    add({ key: `forward:${won.revision}`, do: 'forward', what: `${title(won.scene)}: the draft whose voice was chosen`, scene: won.scene, rank: 1, because: ['The book sounds like this draft, and it is not in the book.'], how: 'Put it forward, so that the checks can begin.', calls: [call('change', 'propose_change', { scene: won.scene, revision: won.revision })], not: writes });
  }

  // ---- what is in the book ----
  const all = reviewsOf(model) === 'off' ? null : reviewed(model);
  const byKey = new Map(validate(model, { includePassing: false }).map((one) => [one.key, one]));
  const notes = new Map(notesOf(model).map((one) => [one.id, one]));
  for (const scene of scenes) {
    const text = model.published(scene.id);
    if (!text) continue;
    const mine = left.scenes.get(scene.id) ?? [];
    for (const check of mine) if (check.kind === 'review') { const one = all!.get(check.key)!; block(model, one, undefined, one.problems.length ? 2.5 : check.far ? 6 : ['seam', 'repeats'].includes(one.block.kind) ? 5 : 4); }
    // While a mended text waits, its own checks are made on that.
    if (pending.has(scene.id)) continue;
    const found = mine.flatMap((check) => { const one = check.kind === 'finding' ? byKey.get(check.key) : undefined; return one ? [one] : []; });
    const rest: Finding[] = [];
    for (const one of found) {
      const note = one.rule === 'NOTE-01' ? notes.get(one.records[0] ?? '') : undefined;
      if (note && (!note.stands || note.state === 'asked')) agree(note);
      else rest.push(one);
    }
    settle(model, scene.id, text.id, rest, undefined, 4);
  }
  for (const note of notes.values()) if (!tasks.some((one) => one.key === `note:${note.id}`) && note.grade !== 'author' && (note.state === 'asked' || (note.state === 'open' && !note.stands && !pending.has(note.scene)))) agree(note);
  function agree(note: NonNullable<ReturnType<typeof notes.get>>): void {
    const asks = model.all('report').filter((one) => one.data.kind === 'verdict' && one.data.note === note.id && one.data.verdict === 'decline').map((one) => one.actor.id).pop();
    const text = model.published(note.scene);
    add({ key: `note:${note.id}`, do: 'agree', what: `${title(note.scene)}: is this note dealt with?`, scene: note.scene, rank: 2.5, because: [`${note.by.name}: "${note.quote.slice(0, 160)}" ${note.effect.slice(0, 300)}`, note.how ?? ''].filter(Boolean), how: note.state === 'asked' ? 'Somebody wants the note declined. Agree, or reopen it and say why.' : 'Its words are gone. Is what was wrong gone with them? Say that it is fixed, or reopen it.', calls: [call('read', 'read_scene', { scene: note.scene }), call('review', 'file_report', { kind: 'verdict', item: note.id, verdict: note.state === 'asked' ? 'agree' : 'fixed', ...(note.state === 'asked' || !text ? {} : { revision: text.id }), text: '' })], not: both(writes, own((actor) => ((note.state === 'asked' ? asks : text?.version.madeBy.id) === actor.id ? 'You asked for this yourself, or wrote the text that mends it.' : null))) });
  }
  for (const note of notes.values()) if (note.grade === 'author' && note.state === 'open') author.push(`${title(note.scene)}, ${note.by.name}: ${note.effect.slice(0, 300)} [${note.id}]`);
  for (const check of left.story) {
    const one = check.kind === 'review' ? all?.get(check.key) : undefined;
    if (one) block(model, one, undefined, check.key === 'whole_plan' ? 4.5 : 7);
    else if (check.kind === 'finding' && check.rule !== 'CRAFT-03') add({ key: `book:${hashOf(check.key).slice(0, 8)}`, do: 'mend', what: 'The book as a whole', rank: 6.5, because: [`${check.what} [${check.key}]`], how: 'Go through every place it names. Change those that are not worth it, each where it stands, with mend. If what is left is meant, decide so with a reason (resolve_finding).', calls: [call('check', 'validate', { rules: [check.rule] }), call('draft', 'mend', { scene: '<the scene>', edits: [], reason: '' }), call('review', 'resolve_finding', { finding: check.key, reason: '' })], not: writes });
  }

  // ---- scenes to write ----
  const unwritten = asked.filter((scene) => !model.published(scene.id) && !pending.has(scene.id));
  const held = heldBy(ctx);
  const taken = new Set(held.flatMap((one) => asArray(one.data.scope as string[])));
  const busy = new Set(held.filter((one) => one.data.kind === 'draft').flatMap((one) => asArray(one.data.scope as string[]).map((id) => model.scene(id)?.chapter ?? null)));
  const opening = !baseline && prose.length ? auditioned[0]?.scene ?? prose[0]!.id : null;
  const first = new Map<string | null, number>();
  for (const scene of unwritten) {
    // Its text is what the audition is about.
    if (scene.id === opening || taken.has(scene.id)) continue;
    const nth = first.get(scene.chapter) ?? 0;
    first.set(scene.chapter, nth + 1);
    const started = standingOf(model, left, scene.id) === 'drafted';
    add({
      key: `draft:${scene.id}`, do: 'draft', what: `${title(scene.id)}: ${started ? 'finish the draft that somebody began' : 'write it'}`, scene: scene.id, holds: scene.id, rank: 5 + Math.min(0.9, nth / 10 + (busy.has(scene.chapter) ? 0.3 : 0) + scene.index / 10_000),
      how: 'Write this one scene, as well as you can. What you need from a scene that is not written yet goes in assumptions. Send it with its connections and continuity log, and with propose: true, so that others can check it at once. Then it is everybody\'s.',
      calls: [call('draft', 'get_context', { scene: scene.id, assignment: '<from this answer>' }), call('draft', 'submit_draft', { scene: scene.id, assignment: '<from this answer>', text: '', links: [], continuity: [], propose: true })], not: writes,
    });
  }

  // ---- reading ----
  const story = storyDone(model, left);
  const { min } = qualityOf(model).readers;
  if (min > 0) for (const chapter of model.all('chapter')) {
    const mine = scenes.filter((scene) => scene.chapter === chapter.id);
    if (!mine.length || !mine.every((scene) => model.published(scene.id)) || !mine.some((scene) => left.scenes.has(scene.id)) || mine.some((scene) => left.scenes.get(scene.id)?.length || pending.has(scene.id))) continue;
    const last = mine[mine.length - 1]!;
    for (let at = panelOf(model, chapter.id).length; at < min; at += 1) add({
      key: `panel:${chapter.id}:${at + 1}`, do: 'read', what: `${model.name(chapter.id)}: read it as a reader would`, scene: last.id, rank: 8, because: [`${at} of ${min} readers have read it through.`], how: 'Best done by somebody with the role reader, who is given nothing but the prose. If that is you with more than that: read only the prose, in order, and look at nothing else first. Say where you stopped caring, what confused you and what you suspect.',
      calls: [call('read', 'read_scene', { scene: mine[0]!.id }), call('review', 'file_report', { kind: 'reader', through: last.id, read: [], suspicions: [], text: '' })],
      not: own((actor) => (mine.some((scene) => model.published(scene.id)!.version.madeBy.id === actor.id) ? 'You wrote some of it.' : readerReports(model).some((one) => one.by.id === actor.id && one.through >= last.index) ? 'You have read it already.' : null)),
    });
  }
  const wrote = (book: string | null) => { const counts = new Map<string, number>(); const mine = scenes.filter((scene) => scene.book === book && model.published(scene.id)); for (const scene of mine) { const by = model.published(scene.id)!.version.madeBy.id; counts.set(by, (counts.get(by) ?? 0) + 1); } return { counts, of: mine.length }; };
  const whole = (book: string | null, final: boolean): void => {
    const { counts, of } = wrote(book);
    add({
      key: `whole:${book ?? '-'}`, do: 'read', what: `${final ? 'The last check: everything' : 'The whole book'} written so far, read blind from beginning to end`, rank: final ? 9 : 7.5, because: [final ? 'Everything that was asked for is written and no check is left. Nothing is done before somebody has read all of it as it stands.' : 'Much of it is new since anybody read it whole.'],
      how: 'Read only the prose, in order and all of it, before you look at the plan, a log or a check. Read for two things at once: does it hold together (who, where, when, what they know, what they carry), and is it good (does it pull, does it repeat itself, does it sound like one book)? Then answer every question and file what you found, heavy for whatever a reader would stumble over. What is filed is mended, its checks are made again, and everything is read once more.',
      calls: [call('project', 'export', { ...(book ? { book } : {}), to_folder: true }), call('read', 'read_book', { ...(book ? { book } : {}) }), call('read', 'read_book', { ...(book ? { book } : {}), answers: [], problems: [] })], not: both(writes, own((actor) => ((counts.get(actor.id) ?? 0) * 2 > of ? 'You wrote most of it.' : null))),
    });
  };
  if (story?.final_reading === 'due' && !pending.size) for (const book of story.books_to_read) whole(book, true);
  else for (const book of new Set(scenes.map((scene) => scene.book))) if (wantsReading(model, book)) whole(book, false);

  return { tasks, author, story, unwritten: unwritten.length };
}

const live = (ctx: Ctx, lease: Lease): boolean => lease.released === undefined && lease.until > ctx.now;

/** What somebody did last: wrote a scene, or looked at other people's. */
function wroteLast(ctx: Ctx, actor: string): boolean {
  let last: Version | undefined;
  for (const type of ['revision', 'assertion', 'approval', 'report']) for (const one of ctx.model.all(type)) if (one.madeBy.id === actor && (!last || one.madeAt >= last.madeAt)) last = one;
  return last?.type === 'revision' && ctx.model.all('assignment').some((one) => one.data.actor?.id === actor && Object.values(one.data.drafts ?? {}).includes(last!.id));
}

/** How much somebody has had to do with each scene already. */
function touched(ctx: Ctx, actor: string): Map<string, number> {
  const out = new Map<string, number>();
  for (const type of ['revision', 'assertion', 'report']) for (const one of ctx.model.all(type)) if (one.madeBy.id === actor && typeof one.data.scene === 'string') out.set(one.data.scene, (out.get(one.data.scene) ?? 0) + (type === 'revision' ? 2 : 1));
  return out;
}

/** The tasks in the order this one would be given them. */
function inOrder(ctx: Ctx, found: Work, tasks: Task[]): Task[] {
  const { model, actor } = ctx;
  const mine = touched(ctx, actor.id);
  const wrote = new Set(model.all('revision').filter((one) => one.madeBy.id === actor.id).map((one) => String(one.data.scene)));
  const writers = heldBy(ctx).filter((one) => one.data.kind === 'draft' && one.data.actor?.id !== actor.id).length;
  const team = Math.max(roster(model).length, 1);
  const waits = waitingChanges(model).filter((one) => asArray(one.data.scenes as string[]).length).length;
  // At least half of the team writes as long as there are scenes to write and what is written is not piling up unread. Nobody writes twice running.
  const write = found.unwritten > 0 && has(actor, 'author', 'coordinator', 'planner', 'writer') && !wroteLast(ctx, actor.id) && writers < Math.max(2, Math.ceil(team / 2)) && waits <= team;
  const score = (task: Task): number => {
    const near = task.scene ? model.scene(task.scene)?.index ?? -9 : -9;
    // Scenes side by side are written by different hands, and read by others again.
    if (task.do === 'draft') return (write ? -10 : 0) + task.rank + ([near - 1, near + 1].some((index) => wrote.has(model.scenes()[index]?.id ?? '')) ? 0.5 : 0);
    return task.rank + Math.min(0.9, 0.2 * (mine.get(task.scene ?? '') ?? 0));
  };
  // Agents on copies that have not met yet ask at the same moment. Each leans to another of two that matter as much.
  const lean = (task: Task): string => hashOf([actor.id, task.key]);
  const level = (task: Task): number => { const at = score(task); return task.do === 'draft' ? Math.floor(at * 5) / 5 : Math.floor(at / 1.5) * 1.5; };
  return tasks.map((task) => ({ task, at: level(task), lean: lean(task) })).sort((a, b) => compare(a.at, b.at) || compare(a.lean, b.lean)).map((one) => one.task);
}

const shown = (task: Task): Record<string, unknown> => ({ task: task.key, do: task.do, what: task.what, ...(task.scene ? { scene: task.scene } : {}), ...(task.change ? { change: task.change } : {}), ...(task.because?.length ? { because: task.because } : {}) });
const counted = (tasks: Task[]): Record<string, number> => Object.fromEntries(DOES.map((one) => [one, tasks.filter((task) => task.do === one).length] as const).filter(([, count]) => count));

export const taskOperations: Operation[] = [
  {
    name: 'next_task',
    description: 'Your next piece of work, out of one list for everybody: a scene to write, a draft or a scene in the book to check, something to mend, a change to approve, a chapter to read. Gives one, reserves it for you, and says why it came up, how to go about it and which calls to make. Writing and checking take turns, and you are given what others made. Call it again when you have done it: the list is worked out afresh, so whatever your change touched is on it. With list: everything there is to do, who has it, and how far the story is from done.',
    input: object({ skip: str('Give back what you have, or pass over the task with this key, and take another.'), task: str('Take this one, by its key from the list.'), only: str('Only work of this kind.', { enum: [...DOES] }), minutes: int('How long to reserve it. Default 60, at most 240.'), list: bool('Show the whole list and take nothing.'), ...PAGING }),
    writes: true,
    run: (ctx, input) => {
      if (clearanceOf(ctx.actor) !== 'full') throw new RoomError('forbidden', 'The list is for those who may see the whole story. Work on what you were given.');
      const found = work(ctx);
      const { model } = ctx;
      const leases = [...ctx.engine.state.leases.values()].filter((lease) => live(ctx, lease));
      const holder = (task: Task) => leases.find((lease) => lease.scope.includes(task.holds));
      const scene = (task: Task) => (task.scene ? leases.find((lease) => lease.scope.includes(task.scene!) && lease.actor.id !== ctx.actor.id) : undefined);
      const team = roster(model);
      const story = found.story ? { done: found.story.done, scenes: found.story.scenes, checks_left: found.story.checks, final_reading: found.story.final_reading, ...(found.story.missing.length ? { missing: found.story.missing } : {}) } : null;
      const also = { story, ...(found.author.length ? { waits_for_the_author: found.author.slice(0, 20) } : {}), ...(ctx.actor.kind === 'agent' && team.length > 0 && team.length < TEAM ? { team: `${plural(team.length, 'agent')} at work. This is made for ${TEAM} or more, besides the readers: with fewer, work waits for somebody who may check it.` } : {}) };

      if (input.list === true) {
        const order = inOrder(ctx, found, found.tasks);
        const paged = page(order, input.cursor, input.limit, 200);
        const writing = heldBy(ctx).map((one) => ({ do: one.data.kind, scene: one.data.scope, by: one.data.actor?.name, until: ctx.engine.state.leases.get(one.data.lease)!.until }));
        return { total: found.tasks.length, by_kind: counted(found.tasks), being_written: writing, tasks: paged.items.map((task) => { const who = holder(task); const not = task.not(ctx.actor); return { ...shown(task), ...(who ? { taken_by: who.actor.name, until: who.until } : {}), ...(not ? { not_yours: not } : {}) }; }), ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}), ...also, snapshot: ctx.snapshot };
      }

      const until = ctx.now + Math.min(240, Math.max(5, Number(input.minutes) || 60)) * 60_000;
      const prefix = [`task:${ctx.branch}:`, `review:${ctx.branch}:`];
      const mine = leases.filter((lease) => lease.actor.id === ctx.actor.id && lease.scope.some((one) => prefix.some((start) => one.startsWith(start))));
      const writing = heldBy(ctx, ctx.actor.id)[0];
      const give = (task: Task, more: Record<string, unknown> = {}) => ({ ...shown(task), how: task.how, calls: task.calls, ...more, left: { ...counted(found.tasks) }, ...also, snapshot: ctx.snapshot });

      // One thing at a time: what is begun comes first.
      const begun = mine.map((lease) => found.tasks.find((task) => lease.scope.includes(task.holds) && !task.not(ctx.actor))).find(Boolean);
      const skip = typeof input.skip === 'string' ? input.skip : undefined;
      if (skip === undefined && !input.task && begun && (!input.only || begun.do === input.only)) return give(begun, { yours_already: true });
      if (writing && !input.task) {
        const at = asArray(writing.data.scope as string[])[0]!;
        if (skip === undefined) return { task: `draft:${at}`, do: 'draft', what: `${at}: finish it`, scene: at, assignment: writing.id, yours_already: true, calls: [call('draft', 'get_context', { scene: at, assignment: writing.id }), call('draft', 'submit_draft', { scene: at, assignment: writing.id, text: '', links: [], continuity: [], propose: true })], how: 'You have this scene. Submit it with propose: true, or give it back with skip.', ...also, snapshot: ctx.snapshot };
        ctx.room.ops.get('release_work')!.run(ctx, { assignment: writing.id });
      }
      // What is done, or given back, is free for others.
      const back = (): Op[] => mine.map((lease) => ({ op: 'release', id: lease.id }));
      const open = found.tasks.filter((task) => !task.not(ctx.actor) && (!input.only || task.do === input.only) && task.key !== skip && !(skip !== undefined && begun?.key === task.key) && !(skip !== undefined && writing && task.key === `draft:${asArray(writing.data.scope as string[])[0]}`));
      const free = open.filter((task) => { const who = holder(task); return (!who || who.actor.id === ctx.actor.id) && !(['mend', 'reread', 'forward', 'commit', 'draft'].includes(task.do) && scene(task)); });
      let task: Task | undefined;
      if (input.task) {
        task = found.tasks.find((one) => one.key === input.task);
        if (!task) throw new RoomError('not_found', `There is nothing to do under "${String(input.task).slice(0, 120)}" any more.`);
        const not = task.not(ctx.actor);
        if (not) throw new RoomError('missing_authority', `${not} Somebody else takes this one.`);
        if (!free.includes(task)) throw new RoomError('leased', `${holder(task)?.actor.name ?? scene(task)?.actor.name ?? 'Somebody'} has this one.`);
      } else task = inOrder(ctx, found, free)[0];
      if (!task) {
        if (mine.length) ctx.write(back());
        const others = found.tasks.length;
        return { task: null, ...(found.story?.done && !others ? { done: true, message: 'Everything that was asked for is written, no check is left, and it has been read blind as it stands. Nothing is locked: any change brings its checks back.' } : { message: others ? `There is nothing for you at this moment. ${plural(others, 'task')} ${others === 1 ? 'is' : 'are'} with others, or ${others === 1 ? 'waits' : 'wait'} for somebody who had no hand in ${others === 1 ? 'it' : 'them'}. Ask again when something has changed.` : found.author.length ? 'What is left waits for the author.' : 'Nothing is left to do here.' }), ...(others ? { left: counted(found.tasks) } : {}), ...also, snapshot: ctx.snapshot };
      }
      if (task.do === 'draft') {
        if (mine.length) ctx.write(back());
        const taken = ctx.room.ops.get('claim_work')!.run(ctx, { scenes: [task.scene], kind: 'draft', minutes: Math.max(90, Number(input.minutes) || 0) }) as { assignment: { id: string }; reserved_until: number };
        return give({ ...task, calls: task.calls.map((one) => ({ ...one, options: { ...one.options, assignment: taken.assignment.id } })) }, { assignment: taken.assignment.id, until: taken.reserved_until, others_writing: heldBy(ctx).filter((one) => one.id !== taken.assignment.id).map((one) => ({ scene: one.data.scope, by: one.data.actor?.name })) });
      }
      ctx.write([...back(), { op: 'lease', id: newId('lease'), scope: [task.holds], until }], { reason: `Took ${task.what}`.slice(0, 300) });
      return give(task, { until });
    },
  },
];


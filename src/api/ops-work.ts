import { has, policyOf } from '../core/access.js';
import { buildContext } from '../core/context.js';
import { because, changedReads, checkAssumption, type Assumption, type Read } from '../core/deps.js';
import type { Op } from '../core/journal.js';
import { resolveAnchor, type Range } from '../core/manuscript.js';
import { Model } from '../core/model.js';
import { gate, validate, type Finding } from '../core/rules.js';
import { MAIN, type Version } from '../core/state.js';
import { wordCount } from '../core/text.js';
import { asArray, compare, hashOf, isObject, newId, page, RoomError, same } from '../core/util.js';
import { wroteMost } from '../core/blocks.js';
import { guardPlan, planOps } from './ops-plan.js';
import { connectionsAcross, openFindings, summary } from './ops-text.js';
import { record, who } from './present.js';
import { ensureBudget, spendOf, usageOp } from './budget.js';
import { any, bool, int, list, num, object, PAGING, SNAPSHOT, str, strings, Ctx, type Operation } from './room.js';

/** Work in progress: who is doing what, what they were given, and how a change gets in. */

// ---- assignments ----

function assignmentView(ctx: Ctx, version: Version): Record<string, unknown> {
  const { model } = ctx;
  const data = version.data;
  const lease = data.lease ? ctx.engine.state.leases.get(data.lease) : undefined;
  const live = lease && lease.released === undefined && lease.until > ctx.now;
  const done = ['committed', 'released'].includes(data.status);
  const changed = done ? [] : [...changedReads(model, data.reads as Read[]), ...((data.records ?? []) as Array<{ id: string; rev: string }>).filter((one) => model.get(one.id)?.rev !== one.rev).map((one) => ({ query: { q: 'record', id: one.id }, now: model.get(one.id)?.rev ?? null }))];
  const assumptions = ((data.assumptions ?? []) as Assumption[]).map((assumption) => { const checked = checkAssumption(model, assumption); return { ...assumption, ...checked, ...(checked.holds === false ? { because: because(model, assumption) } : {}) }; });
  const waiting = assumptions.some((one) => one.holds !== true);
  return {
    id: version.id, title: data.title, kind: data.kind, scope: data.scope, actor: data.actor, status: data.status,
    state: done ? data.status : data.status === 'blocked' ? 'blocked' : changed.length ? 'needs_reconciliation' : waiting ? 'working_from_assumptions' : data.status === 'submitted' ? 'waiting_for_review' : 'active',
    lease: lease ? { id: lease.id, until: lease.until, live: Boolean(live) } : null, drafts: data.drafts ?? {}, rounds: data.rounds ?? 0, base: data.base,
    ...(changed.length ? { inputs_changed: changed } : {}), ...(assumptions.length ? { assumptions } : {}), ...(data.notes ? { notes: data.notes } : {}), ...(data.next ? { next: data.next } : {}),
    budget: data.budget ?? null, spent: spendOf(model, version.id), change: data.change ?? null, at: version.madeAt,
  };
}

/** The work somebody has reserved scenes for at this moment. Without a name, everybody's. */
export const heldBy = (ctx: Ctx, actor?: string): Version[] => ctx.model.all('assignment').filter((one) => (!actor || one.data.actor?.id === actor) && !['committed', 'released'].includes(one.data.status)).filter((one) => { const lease = ctx.engine.state.leases.get(String(one.data.lease)); return lease && lease.released === undefined && lease.until > ctx.now; });

function needMine(ctx: Ctx, id: unknown): Version {
  const assignment = ctx.need(id, 'assignment');
  if (assignment.data.actor?.id !== ctx.actor.id && !has(ctx.actor, 'author', 'coordinator')) throw new RoomError('forbidden', `That assignment is ${assignment.data.actor?.name}'s.`);
  return assignment;
}

// ---- changes ----

export interface Impact {
  findings: { new: Finding[]; resolved: Array<{ key: string; rule: string; scene?: string; message: string }> };
  scenes: Array<{ scene: string; from: string | null; to: string; connections: ReturnType<typeof connectionsAcross> }>;
  needs_review: string[];
  assignments: Array<{ id: string; actor: string; scope: string[]; changed: unknown[] }>;
  records: string[];
}

/** What a change would do, worked out by making it on the side: which checks change, which connections stop holding, whose work would have to be looked at again. */
export function impactOf(ctx: Ctx, ops: Op[]): { impact: Impact; after: Model } {
  const before = ctx.model;
  const after = ctx.preview(ops);
  const open = (model: Model) => new Map(validate(model, { includePassing: false }).map((finding) => [finding.key, finding]));
  const [was, now] = [open(before), open(after)];
  const fresh = [...now.values()].filter((finding) => was.get(finding.key)?.outcome !== finding.outcome);
  const resolved = [...was.values()].filter((finding) => !now.has(finding.key));
  const published = ops.flatMap((op) => (op.op === 'patch' && typeof op.set.revision === 'string' && before.get(op.id)?.type === 'scene' ? [{ scene: op.id, from: (before.get(op.id)!.data.revision as string | undefined) ?? null, to: op.set.revision }] : []));
  const touched = new Set(published.map((one) => one.scene));
  const assignments = before.all('assignment').filter((one) => !['committed', 'released'].includes(one.data.status) && one.data.actor?.id !== ctx.actor.id).map((one) => {
    const already = new Set(changedReads(before, one.data.reads).map((read) => JSON.stringify(read.query)));
    return { id: one.id, actor: String(one.data.actor?.name ?? ''), scope: one.data.scope ?? [], changed: changedReads(after, one.data.reads).filter((read) => !already.has(JSON.stringify(read.query))) };
  }).filter((one) => one.changed.length);
  return {
    after,
    impact: {
      findings: { new: fresh.filter((finding) => ctx.view.finding(finding)), resolved: resolved.filter((finding) => ctx.view.finding(finding)).map(({ key, rule, scene, message }) => ({ key, rule, ...(scene ? { scene } : {}), message })) },
      scenes: published.map((one) => ({ ...one, connections: connectionsAcross(after, one.scene, one.from ?? undefined, one.to) })),
      needs_review: [...new Set(fresh.filter((finding) => finding.rule !== 'FLAG-01').map((finding) => finding.scene).filter((scene): scene is string => Boolean(scene) && !touched.has(scene!)))],
      assignments, records: [...new Set(ops.flatMap((op) => ('id' in op ? [op.id] : [])))],
    },
  };
}

function compileEdits(ctx: Ctx, input: Record<string, any>): { ops: Op[]; scenes: string[] } {
  const ops: Op[] = [];
  const scenes: string[] = [];
  const publish = asArray(input.publish).filter(isObject);
  if (input.scene && input.revision) publish.push({ scene: input.scene, revision: input.revision });
  for (const one of publish) {
    const scene = ctx.need(one.scene, 'scene');
    const revision = ctx.model.revision(one.revision);
    if (!revision || revision.scene !== scene.id) throw new RoomError('not_found', `Scene ${scene.id} has no revision ${String(one.revision).slice(0, 60)}.`);
    if (scene.data.revision === revision.id) throw new RoomError('invalid', `${scene.id} already has that revision as its text.`);
    ops.push({ op: 'patch', id: scene.id, set: { revision: revision.id, state: 'accepted' }, base: scene.rev });
    scenes.push(scene.id);
  }
  if (asArray(input.records).length) { const made = planOps(ctx, asArray(input.records)).ops; guardPlan(ctx, made, input.rationale); ops.push(...made); }
  if (!ops.length) throw new RoomError('invalid', 'A change needs something to change: a revision to publish, or records.');
  return { ops, scenes };
}

/** Whether a change is this actor's own work: it proposed it, wrote a text it publishes, or wrote most of one that somebody else mended. */
export function ownWork(model: Model, change: Version, actor: string): boolean {
  if (change.madeBy.id === actor) return true;
  return ((change.data.ops ?? []) as Op[]).some((op) => op.op === 'patch' && typeof op.set.revision === 'string' && (model.get(op.set.revision)?.madeBy.id === actor || wroteMost(model, op.set.revision, actor)));
}

export function approvalsOf(model: Model, change: Version): { approved: string[]; objections: Array<{ by: string; note: string }> } {
  const latest = new Map<string, Version>();
  for (const approval of model.all('approval').filter((one) => one.data.change === change.id).sort((a, b) => compare(a.ts, b.ts))) latest.set(approval.actor.id, approval);
  const policy = policyOf(model.project());
  const counts = (approval: Version) => approval.actor.kind === 'human' || policy.selfReview || !ownWork(model, change, approval.actor.id);
  return {
    approved: [...latest.values()].filter((one) => one.data.verdict === 'approve' && counts(one)).map((one) => one.actor.name),
    objections: [...latest.values()].filter((one) => one.data.verdict === 'request_changes').map((one) => ({ by: one.actor.name, note: String(one.data.note ?? '') })),
  };
}

function requiredApprovals(ctx: Ctx): number {
  return ctx.actor.kind === 'human' && has(ctx.actor, 'author') ? 0 : policyOf(ctx.model.project()).approvals;
}

/** What two drafts made of the same text, paragraph by paragraph, where they differ. */
function differences(model: Model, base: string | null, theirs: string | null, yours: string | null): unknown[] {
  const text = (revision: string | null) => new Map((model.revision(revision)?.blocks ?? []).map((block) => [block.id, block.text]));
  const [b, t, y] = [text(base), text(theirs), text(yours)];
  const out: unknown[] = [];
  for (const id of new Set([...b.keys(), ...t.keys(), ...y.keys()])) {
    if (t.get(id) === y.get(id)) continue;
    out.push({ block: id, base: b.get(id) ?? null, theirs: t.get(id) ?? null, yours: y.get(id) ?? null, both_changed: t.get(id) !== b.get(id) && y.get(id) !== b.get(id) });
  }
  return out.slice(0, 40);
}

function commit(ctx: Ctx, change: Version, expectedHead?: string, inOne = false): Record<string, unknown> {
  try {
    return tryCommit(ctx, change, expectedHead, inOne);
  } catch (error) {
    // Whoever is refused has to be able to name the change: to decide on its findings, or to send it again.
    if (!inOne && error instanceof RoomError && (error.detail === undefined || isObject(error.detail))) throw new RoomError(error.code, error.message, { ...(error.detail as object | undefined), change: change.id });
    throw error;
  }
}

function tryCommit(ctx: Ctx, change: Version, expectedHead: string | undefined, inOne: boolean): Record<string, unknown> {
  const { model } = ctx;
  if (change.data.status !== 'proposed') throw new RoomError('invalid', `That change is ${change.data.status}.`);
  const ops = change.data.ops as Op[];
  const assignment = change.data.assignment ? model.get(change.data.assignment) : undefined;
  const required = requiredApprovals(ctx);
  const { approved, objections } = approvalsOf(model, change);
  if (objections.length) throw new RoomError('unresolved_gate', `${objections[0]!.by} asked for changes: ${objections[0]!.note}`, { gate: 'review', objections });
  if (approved.length < required) throw new RoomError('unresolved_gate', `This needs ${required} approval${required === 1 ? '' : 's'} from a reviewer${policyOf(model.project()).selfReview ? '' : ' other than its author'}, and has ${approved.length}.`, { gate: 'approval', required, approved });

  // What it was based on must still be so.
  let after: Model;
  try { after = ctx.preview(ops); } catch (error) {
    if (!(error instanceof RoomError) || error.code !== 'conflict') throw error;
    const changed = ((error.detail as any)?.changed ?? []) as Array<{ id: string; rev?: string; by?: string }>;
    const scenes = (change.data.scenes ?? []) as string[];
    throw new RoomError('conflict', `${error.message} Your draft is kept. Look at what changed, then submit a draft based on the current text or propose the change again.`, {
      changed, draft_kept: ops.flatMap((op) => (op.op === 'patch' && typeof op.set.revision === 'string' ? [op.set.revision] : [])),
      differences: scenes.flatMap((scene) => { const yours = ops.find((op) => op.op === 'patch' && op.id === scene) as Extract<Op, { op: 'patch' }> | undefined; const base = (ctx.engine.state.versionAt(scene, yours?.base ?? null)?.data.revision as string | undefined) ?? null; return [{ scene, base, theirs: model.get(scene)?.data.revision ?? null, yours: yours?.set.revision ?? null, blocks: differences(model, base, model.get(scene)?.data.revision ?? null, (yours?.set.revision as string) ?? null) }]; }),
    });
  }
  const stale = [...changedReads(model, change.data.reads as Read[]), ...changedReads(model, assignment?.data.reads as Read[])];
  if (stale.length) throw new RoomError('stale_input', 'Something this change was written against has changed since. Your draft is kept. Get the context again and check the draft against it.', { changed: stale, draft_kept: ops.flatMap((op) => (op.op === 'patch' && typeof op.set.revision === 'string' ? [op.set.revision] : [])) });

  // What is being published has to stand up.
  const scenes = (change.data.scenes ?? []) as string[];
  const findings = scenes.length ? validate(after, { scenes }) : [];
  const { blocking, undisposed } = gate(findings);
  if (blocking.length) throw new RoomError('unresolved_gate', `${blocking.length} finding${blocking.length === 1 ? ' blocks' : 's block'} approval. The draft is kept.`, { gate: 'findings', blocking: openFindings(ctx, blocking) });
  if (undisposed.length) throw new RoomError('unresolved_gate', `${undisposed.length} warning${undisposed.length === 1 ? ' has' : 's have'} no decision yet. Each needs one, with a reason, before the draft is approved.`, { gate: 'warnings', undisposed: openFindings(ctx, undisposed), how: 'resolve_finding, with this change' });
  const before = new Map(validate(model, { includePassing: false }).map((finding) => [finding.key, finding]));
  const texts = scenes.map((scene) => after.published(scene)).filter((one) => one !== undefined);
  if (texts.some((one) => one.version.madeBy.kind === 'agent')) {
    const opened = validate(after, { includePassing: false }).filter((finding) => !(finding.scene && scenes.includes(finding.scene)));
    // What is right here can be wrong there: a scene that is out already and took the old text for granted.
    const broken = opened.filter((finding) => finding.blocks && finding.scene && !['SEEN-01', 'FLAG-01'].includes(finding.rule) && !before.get(finding.key)?.blocks && after.published(finding.scene)?.version.madeBy.kind === 'agent');
    if (broken.length) throw new RoomError('unresolved_gate', `This would break ${[...new Set(broken.map((finding) => finding.scene))].join(', ')}, which ${broken.length === 1 ? 'is' : 'are'} published. Mend ${broken.length === 1 ? 'it' : 'them'} and publish them in the same change, or keep to what they rest on.`, { gate: 'ripple', blocking: openFindings(ctx, broken) });
    // And what is true of the whole book shows in no one scene: whoever crosses a line is told.
    const whole = opened.filter((finding) => !finding.scene && finding.severity === 'warning' && !finding.waiver && (finding.outcome === 'fail' || finding.outcome === 'unknown') && !before.has(finding.key));
    if (whole.length) throw new RoomError('unresolved_gate', `With this, ${whole.length} warning${whole.length === 1 ? '' : 's'} about the book as a whole ${whole.length === 1 ? 'has' : 'have'} no decision yet. Each needs one, with a reason.`, { gate: 'warnings', undisposed: openFindings(ctx, whole), how: 'resolve_finding, with this change' });
  }
  const assumptions = ([...(assignment?.data.assumptions ?? []), ...(change.data.assumptions ?? [])] as Assumption[]).map((assumption) => ({ ...assumption, ...checkAssumption(after, assumption) })).filter((one) => one.holds !== true);
  if (assumptions.length) throw new RoomError('unresolved_gate', 'This draft was written on an assumption that is not established yet. It is kept, and can be approved once the assumption holds.', { gate: 'assumptions', assumptions });

  const head = ctx.engine.branch(ctx.branch).head;
  // Work on these scenes that led here through somebody else's mending is finished with them.
  const through = model.all('assignment').filter((one) => one.id !== assignment?.id && !['committed', 'released'].includes(one.data.status) && asArray(one.data.scope as string[]).every((scene) => scenes.includes(scene)) && Object.entries((one.data.drafts ?? {}) as Record<string, string>).some(([scene, draft]) => { const text = after.published(scene); return text && scenes.includes(scene) && model.isAncestor(draft, text.id); }));
  // A reservation ends with the draft, or with its holder's own commit. Nobody else's is given back for them.
  const mineToEnd = (one: Version | undefined): Op[] => { const held = ctx.engine.state.leases.get(String(one?.data.lease)); return held && held.released === undefined && held.actor.id === ctx.actor.id ? [{ op: 'release', id: held.id }] : []; };
  const lease = mineToEnd(assignment);
  const written = ctx.write([
    ...ops, inOne ? { op: 'create', type: 'change', id: change.id, data: { ...change.data, status: 'committed', committedBy: who(ctx.actor), approvedBy: approved } } : { op: 'patch', id: change.id, set: { status: 'committed', committedBy: who(ctx.actor), approvedBy: approved } },
    ...(assignment ? [{ op: 'patch' as const, id: assignment.id, set: { status: 'committed' } }] : []), ...through.flatMap((one): Op[] => [{ op: 'patch', id: one.id, set: { status: 'committed' } }, ...mineToEnd(one)]), ...lease,
  ], { reason: change.data.title ?? change.data.rationale });
  const now = ctx.model;
  const fresh = validate(now, { includePassing: false }).filter((finding) => before.get(finding.key)?.outcome !== finding.outcome);
  const others = now.all('assignment').filter((one) => !['committed', 'released'].includes(one.data.status) && changedReads(now, one.data.reads).length);
  return {
    ok: true, change: change.id, tx: written.tx, snapshot: written.snapshot, ...(expectedHead && head && expectedHead !== head ? { rebased: true } : {}),
    published: scenes.map((scene) => ({ scene, revision: now.get(scene)?.data.revision, label: `r${now.published(scene)?.number}` })),
    needs_review: [...new Set(fresh.filter((finding) => finding.rule !== 'FLAG-01').map((finding) => finding.scene).filter((scene): scene is string => Boolean(scene) && !scenes.includes(scene!)))],
    findings_changed: openFindings(ctx, fresh).map(({ key, rule, scene, outcome, message }) => ({ key, rule, scene, outcome, message })),
    assignments_to_reconcile: others.map((one) => ({ id: one.id, actor: one.data.actor?.name, scope: one.data.scope })),
  };
}

// ---- branches ----

function compareBranches(ctx: Ctx, sourceName: string, targetName: string): Record<string, unknown> {
  const source = ctx.engine.branch(sourceName);
  const target = ctx.engine.branch(targetName);
  const [a, b] = [new Model(ctx.engine.state, source), new Model(ctx.engine.state, target)];
  const records: Array<Record<string, unknown>> = [];
  const conflicts: string[] = [];
  const baseOf = (id: string) => {
    // The last version both branches have in common.
    const theirs = new Set<string>();
    for (let at = target.heads.get(id), hops = 0; at && hops < 10_000; at = at.prev && at.prev !== at.rev ? ctx.engine.state.versionAt(id, at.prev) : undefined, hops += 1) theirs.add(at.rev);
    for (let at = source.heads.get(id), hops = 0; at && hops < 10_000; at = at.prev && at.prev !== at.rev ? ctx.engine.state.versionAt(id, at.prev) : undefined, hops += 1) if (theirs.has(at.rev)) return at;
    return undefined;
  };
  for (const id of new Set([...source.heads.keys(), ...target.heads.keys()])) {
    const [mine, theirs] = [source.heads.get(id), target.heads.get(id)];
    if (mine?.rev === theirs?.rev || (mine && theirs && same(mine.data, theirs.data) && Boolean(mine.deleted) === Boolean(theirs.deleted))) continue;
    const version = mine ?? theirs!;
    if (['usage', 'assignment', 'approval', 'change'].includes(version.type) || !ctx.view.sees(id)) continue;
    const base = baseOf(id);
    const changedHere = mine?.rev !== base?.rev;
    const changedThere = theirs?.rev !== base?.rev;
    if (changedHere && changedThere && mine && theirs) conflicts.push(id);
    records.push({
      id, type: version.type, name: a.name(id) || b.name(id), in: changedHere && changedThere ? 'both' : changedHere ? sourceName : targetName,
      change: !theirs || theirs.deleted ? 'added' : !mine || mine.deleted ? 'removed' : 'changed',
      ...(mine && theirs && version.type !== 'revision' ? { fields: [...new Set([...Object.keys(mine.data), ...Object.keys(theirs.data)])].filter((key) => !same(mine.data[key], theirs.data[key])) } : {}),
    });
  }
  const open = (model: Model) => new Map(validate(model, { includePassing: false }).map((finding) => [finding.key, finding]));
  const [mine, theirs] = [open(a), open(b)];
  const scenes = a.scenes().filter((scene) => scene.data.revision !== b.get(scene.id)?.data.revision && ctx.view.text(scene.id)).map((scene) => {
    const [x, y] = [a.published(scene.id), b.published(scene.id)];
    return { scene: scene.id, title: scene.data.title ?? null, [sourceName]: x ? { revision: x.id, words: x.blocks.reduce((sum, block) => sum + wordCount(block.text), 0) } : null, [targetName]: y ? { revision: y.id, words: y.blocks.reduce((sum, block) => sum + wordCount(block.text), 0) } : null, blocks: differences(a, null, y?.id ?? null, x?.id ?? null).length };
  });
  return {
    source: sourceName, target: targetName, forked_from: source.forked?.from ?? null, records: records.sort((x, y) => compare(String(x.type), String(y.type)) || compare(String(x.id), String(y.id))), total: records.length, conflicts,
    scenes, preserved: (a.project().protected ?? []) as string[],
    findings: { only_in_source: [...mine.values()].filter((finding) => !theirs.has(finding.key) && ctx.view.finding(finding)).map(({ key, rule, scene, outcome, message }) => ({ key, rule, scene, outcome, message })), resolved_in_source: [...theirs.values()].filter((finding) => !mine.has(finding.key) && ctx.view.finding(finding)).map(({ key, rule, scene, outcome, message }) => ({ key, rule, scene, outcome, message })) },
    new_work: a.scenes().filter((scene) => !a.published(scene.id) && !b.get(scene.id)).map((scene) => scene.id),
  };
}

function mergeOps(ctx: Ctx, sourceName: string, targetName: string, prefer: boolean): { ops: Op[]; skipped: string[] } {
  const source = ctx.engine.branch(sourceName);
  const target = ctx.engine.branch(targetName);
  const compared = compareBranches(ctx, sourceName, targetName);
  const conflicts = new Set(compared.conflicts as string[]);
  const ops: Op[] = [];
  const skipped: string[] = [];
  for (const row of compared.records as Array<{ id: string; in: string }>) {
    if (row.in === targetName) continue;
    if (conflicts.has(row.id) && !prefer) { skipped.push(row.id); continue; }
    const [mine, theirs] = [source.heads.get(row.id)!, target.heads.get(row.id)];
    if (!mine) continue;
    if (mine.deleted) { if (theirs && !theirs.deleted) ops.push({ op: 'delete', id: row.id, base: theirs.rev }); continue; }
    if (!theirs || theirs.deleted) { ops.push({ op: 'create', type: mine.type, id: row.id, data: mine.data }); continue; }
    const set: Record<string, unknown> = {};
    for (const key of new Set([...Object.keys(mine.data), ...Object.keys(theirs.data)])) if (!same(mine.data[key], theirs.data[key])) set[key] = mine.data[key] ?? null;
    if (Object.keys(set).length) ops.push({ op: 'patch', id: row.id, set, base: theirs.rev });
  }
  // Records that others point at come first.
  const rank = (op: Op) => (op.op !== 'create' ? 5 : op.type === 'revision' ? 0 : op.type === 'object' || op.type === 'book' ? 1 : op.type === 'chapter' ? 2 : op.type === 'scene' ? 3 : 4);
  return { ops: ops.sort((x, y) => rank(x) - rank(y)), skipped };
}

export const workOperations: Operation[] = [
  {
    name: 'claim_work',
    description: 'Takes on a scene, one at a time for an agent: makes an assignment and reserves it for a time, so that nobody else publishes over it meanwhile. Submitting the draft ends the reservation: from then on anybody may check and mend it. Records the snapshot and versions the work starts from. assumptions are things the work takes for granted that are not established yet, each a question with the answer expected: {q: "holder", item, at, expected}, {q: "location", who, at, expected}, {q: "knows", who, what, at, expected}, {q: "present", who, scene, expected}. Drafting can go ahead on them; approval waits until they hold. With an assignment of your own, extends its reservation.',
    input: object({ scenes: strings('The scenes.'), title: str('What the work is.'), kind: str('draft, revise, review or plan. Default: draft.'), minutes: int('How long to reserve. Default 60, at most 480.'), assumptions: list(any('A question with the answer expected.'), 'What the work takes for granted.'), budget: object({ tokens: int('A cap on tokens for this assignment.'), rounds: int('A cap on rounds of revision.') }), assignment: str('Instead: an assignment of yours, to extend.') }),
    writes: true,
    run: (ctx, input) => {
      const { model } = ctx;
      const minutes = Math.min(480, Math.max(1, Number(input.minutes) || 60));
      const until = ctx.now + minutes * 60_000;
      if (input.assignment) {
        const mine = needMine(ctx, input.assignment);
        ensureBudget(model, mine);
        // A reservation that has ended is made anew by whoever has the work, not by somebody for them.
        if (mine.data.actor?.id !== ctx.actor.id && ctx.engine.state.leases.get(String(mine.data.lease))?.released !== undefined) throw new RoomError('invalid', `${mine.data.actor?.name} has handed this in, and nothing is reserved for it any more.`);
        const lease = String(mine.data.lease ?? newId('lease'));
        const written = ctx.write([{ op: 'lease', id: lease, scope: mine.data.scope, until, assignment: mine.id }, ...(mine.data.lease ? [] : [{ op: 'patch' as const, id: mine.id, set: { lease } }])]);
        return { ok: true, tx: written.tx, snapshot: written.snapshot, assignment: assignmentView(ctx, ctx.model.get(mine.id)!) };
      }
      ensureBudget(model);
      const scope = asArray(input.scenes).map(String);
      if (!scope.length) throw new RoomError('invalid', 'Name the scenes to take on.');
      for (const scene of scope) ctx.need(scene, 'scene');
      // A scene at a time, so that there is something for everybody and nobody waits for a chapter.
      if (ctx.actor.kind === 'agent') {
        if (new Set(scope).size > 1) throw new RoomError('invalid', 'Take one scene at a time. Others write the ones around it at the same moment; what you need from them goes in assumptions.');
        const held = heldBy(ctx, ctx.actor.id);
        if (held.length && !held.some((one) => asArray(one.data.scope as string[]).includes(scope[0]!))) throw new RoomError('invalid', `You still have ${held.map((one) => asArray(one.data.scope as string[]).join(', ')).join(', ')}. Submit that draft or give it back (release_work) before you take another scene.`, { assignment: held[0]!.id });
      }
      const assumptions = asArray(input.assumptions).filter(isObject).map((one) => { checkAssumption(model, one as Assumption); if (one.expected === undefined) throw new RoomError('invalid', 'An assumption needs the answer expected.'); return one; });
      const id = newId('work');
      const lease = newId('lease');
      const written = ctx.write([
        { op: 'lease', id: lease, scope, until, assignment: id },
        { op: 'create', type: 'assignment', id, data: {
          title: typeof input.title === 'string' && input.title ? input.title.slice(0, 300) : `${input.kind ?? 'draft'} ${scope.join(', ')}`, kind: ['draft', 'revise', 'review', 'plan'].includes(input.kind) ? input.kind : 'draft', scope, actor: who(ctx.actor), status: 'active',
          base: ctx.snapshot, head: ctx.engine.branch(ctx.branch).head, records: scope.flatMap((scene) => [scene, model.get(scene)?.data.contract, model.get(scene)?.data.revision]).filter((one): one is string => typeof one === 'string').map((one) => ({ id: one, rev: model.get(one)!.rev })),
          reads: [], assumptions, lease, rounds: 0, drafts: {}, ...(isObject(input.budget) ? { budget: { ...(Number(input.budget.tokens) > 0 ? { tokens: Number(input.budget.tokens) } : {}), ...(Number(input.budget.rounds) > 0 ? { rounds: Number(input.budget.rounds) } : {}) } } : {}),
        } },
      ], { reason: `Claimed ${scope.join(', ')}` });
      return { ok: true, tx: written.tx, snapshot: written.snapshot, assignment: assignmentView(ctx, ctx.model.get(id)!), reserved_until: until };
    },
  },
  {
    name: 'get_context',
    description: 'What is needed to draft a scene, within a budget of tokens: the brief, the scene and its contract, how things stand on entry, what is unresolved, what has to stay possible later, and the text as it is. These always come. Then, while they fit: the people in it, the end of the scene before, how each has spoken so far, and earlier passages about what the contract names. Each section lists its sources; what did not fit is listed as omitted. If what always comes is more than the budget, this fails and says how much is needed. With an assignment, what was read is recorded on it, so that a later change to any of it is noticed.',
    input: object({ scene: str('The scene.'), assignment: str('The assignment this is for.'), budget_tokens: int('The budget. Default 6000.'), snapshot: SNAPSHOT }, ['scene']),
    writes: true,
    run: (ctx, input) => {
      const { model } = ctx;
      const scene = ctx.need(input.scene, 'scene');
      const assignment = input.assignment ? needMine(ctx, input.assignment) : undefined;
      ensureBudget(model, assignment);
      const budget = Math.max(200, Number(input.budget_tokens) || 6000);
      const key = hashOf(['context', ctx.fixed ? input.snapshot : ctx.snapshot, ctx.branch, ctx.view.clearance, ctx.actor.through ?? null, ctx.actor.id, scene.id, budget, assignment?.id ?? null, assignment?.rev ?? null]);
      let built = ctx.room.cache.get(key) as ReturnType<typeof buildContext> | undefined;
      const cached = Boolean(built);
      if (!built) {
        built = buildContext(model, ctx.view, ctx.actor, scene.id, budget, { assumptions: assignment?.data.assumptions, draft: assignment?.data.drafts?.[scene.id] });
        if (ctx.room.cache.size > 200) ctx.room.cache.clear();
        ctx.room.cache.set(key, built);
      }
      if (assignment && !ctx.fixed && !cached) {
        const reads = [...((assignment.data.reads ?? []) as Read[]).filter((old) => !built!.dependencies.reads.some((one) => JSON.stringify(one.query) === JSON.stringify(old.query))), ...built.dependencies.reads];
        ctx.write([{ op: 'patch', id: assignment.id, set: { reads }, base: assignment.rev }, usageOp(assignment.id, { input: built.used }, `Context for ${scene.id}`)]);
      }
      return { scene: scene.id, snapshot: ctx.fixed ? input.snapshot : ctx.snapshot, budget_tokens: budget, used_tokens: built.used, estimate: 'Tokens are estimated at four characters each.', sections: built.sections.map(({ rank: _rank, ...section }) => section), omitted: built.omitted, dependencies: built.dependencies, assumptions: built.assumptions, ...(cached ? { cached: true } : {}) };
    },
  },
  {
    name: 'release_work',
    description: 'Gives an assignment back: ends its reservation and leaves a note for whoever takes it next, with what is unresolved and the next step. The drafts stay.',
    input: object({ assignment: str('The assignment.'), notes: str('What was done and what is open.'), next: str('The next step.'), blocked: bool('True if it cannot go on until something else happens.') }, ['assignment']),
    writes: true,
    run: (ctx, input) => {
      const mine = needMine(ctx, input.assignment);
      const open = (mine.data.scope as string[]).flatMap((scene) => validate(ctx.model, { scenes: [scene], includePassing: false }).map(({ key, outcome, message }) => ({ key, outcome, message })));
      const written = ctx.write([
        { op: 'patch', id: mine.id, set: { status: input.blocked === true ? 'blocked' : 'released', ...(typeof input.notes === 'string' ? { notes: input.notes.slice(0, 4000) } : {}), ...(typeof input.next === 'string' ? { next: input.next.slice(0, 2000) } : {}), handoff: { at: ctx.now, unresolved: open.slice(0, 30) } }, base: mine.rev },
        ...(mine.data.lease ? [{ op: 'release' as const, id: mine.data.lease as string }] : []),
      ], { reason: 'Handoff' });
      return { ok: true, tx: written.tx, snapshot: written.snapshot, assignment: assignmentView(ctx, ctx.model.get(mine.id)!), unresolved: open.length };
    },
  },
  {
    name: 'list_work',
    description: 'Who is doing what: every assignment with its state (active, waiting for review, working from assumptions, blocked, needs reconciliation because something it read has changed), its reservation, drafts and spending; the changes waiting to be committed with their approvals; how many connections wait for review in each scene; and what has been spent against the budget.',
    input: object({ mine: bool('Only your own assignments.'), all: bool('Also those that are finished.'), ...PAGING }),
    run: (ctx, input) => {
      const { model, view } = ctx;
      let assignments = model.all('assignment').filter((one) => view.sees(one.id)).sort((a, b) => compare(b.madeAt, a.madeAt));
      if (input.mine === true) assignments = assignments.filter((one) => one.data.actor?.id === ctx.actor.id);
      if (input.all !== true) assignments = assignments.filter((one) => !['committed', 'released'].includes(one.data.status));
      const paged = page(assignments, input.cursor, input.limit, 100);
      const waiting = new Map<string, number>();
      for (const link of model.all('link')) if (link.data.review === 'proposed' && view.sees(link.id)) waiting.set(link.data.scene, (waiting.get(link.data.scene) ?? 0) + 1);
      const changes = model.all('change').filter((one) => one.data.status === 'proposed' && view.sees(one.id)).map((one) => ({ id: one.id, title: one.data.title, by: one.madeBy.name, scenes: one.data.scenes ?? [], at: one.madeAt, ...approvalsOf(model, one), required: policyOf(model.project()).approvals }));
      return {
        assignments: paged.items.map((one) => assignmentView(ctx, one)), total: paged.total, ...(paged.next_cursor ? { next_cursor: paged.next_cursor } : {}),
        changes, review_queue: [...waiting].map(([scene, links]) => ({ scene, links })).sort((a, b) => compare(model.scene(a.scene)?.index ?? 0, model.scene(b.scene)?.index ?? 0)),
        spent: spendOf(model), budget: model.project().budget ?? null, snapshot: ctx.snapshot,
      };
    },
  },
  {
    name: 'discuss',
    description: 'Leaves a note on a record or a passage: a note, a question, a decision or a handoff. A note can settle an earlier one. Notes are kept with what they are about and are not a chat.',
    input: object({ about: str('The record it is about.'), text: str('The note.'), kind: str('note, question, decision or handoff. Default: note.'), scene: str('For a passage: the scene.'), block: str('And the paragraph.'), quote: str('And the words.'), settles: str('The id of a note that this one settles.') }, ['about', 'text']),
    writes: true,
    run: (ctx, input) => {
      const about = ctx.need(input.about);
      if (typeof input.text !== 'string' || !input.text.trim()) throw new RoomError('invalid', 'The note is empty.');
      const scene = input.scene ? ctx.need(input.scene, 'scene') : about.type === 'scene' ? about : undefined;
      let range: Range | undefined;
      if (scene && input.block && input.quote) range = resolveAnchor(ctx.model.blocks(scene.id), { block: input.block, quote: input.quote });
      const ops: Op[] = [];
      if (input.settles) { const earlier = ctx.need(input.settles, 'comment'); ops.push({ op: 'patch', id: earlier.id, set: { open: false }, base: earlier.rev }); }
      const id = newId('note');
      ops.push({ op: 'create', type: 'comment', id, data: { about: about.id, ...(scene ? { scene: scene.id, revision: scene.data.revision } : {}), ...(input.block ? { block: input.block } : {}), ...(range ? { ranges: [range] } : {}), kind: ['note', 'question', 'decision', 'handoff'].includes(input.kind) ? input.kind : 'note', text: input.text.trim().slice(0, 4000), open: input.kind === 'question' } });
      const written = ctx.write(ops);
      return { ok: true, id, tx: written.tx, snapshot: written.snapshot };
    },
  },
  {
    name: 'report_usage',
    description: 'Records what a model call cost as the provider reported it: tokens in and out, and money. Kept apart from the engine\'s own estimates. Returns what has been spent against the caps.',
    input: object({ assignment: str('The assignment it was for.'), input: int('Tokens in.'), output: int('Tokens out.'), cost: num('Cost, in the currency of the budget.'), model: str('The model.'), note: str('A note.') }),
    writes: true,
    reader: true,
    run: (ctx, input) => {
      const assignment = input.assignment && ctx.view.clearance !== 'reader' ? ctx.need(input.assignment, 'assignment') : undefined;
      const written = ctx.write([{ op: 'create', type: 'usage', id: newId('use'), data: { ...(assignment ? { assignment: assignment.id } : {}), reported: { input: Math.max(0, Number(input.input) || 0), output: Math.max(0, Number(input.output) || 0), cost: Math.max(0, Number(input.cost) || 0) }, ...(typeof input.model === 'string' ? { model: input.model.slice(0, 120) } : {}), ...(typeof input.note === 'string' ? { note: input.note.slice(0, 500) } : {}) } }]);
      if (ctx.view.clearance === 'reader') return { ok: true, tx: written.tx };
      const model = ctx.model;
      return { ok: true, tx: written.tx, snapshot: written.snapshot, spent: spendOf(model), ...(assignment ? { assignment: { spent: spendOf(model, assignment.id), budget: assignment.data.budget ?? null } } : {}), budget: model.project().budget ?? null };
    },
  },
  {
    name: 'propose_change',
    description: 'Puts a change forward without making it: publishing a draft as a scene\'s text, changes to records of the plan, or both. Returns what it would do: which checks would newly fail or be resolved, which connections would stop holding, which other scenes would need review, whose work in progress read something that would change, and how many approvals it needs.',
    input: object({ title: str('What the change is.'), rationale: str('Why.'), scene: str('To publish a draft: the scene.'), revision: str('And the revision.'), publish: list(object({ scene: str('The scene.'), revision: str('The revision.') }, ['scene', 'revision']), 'To publish several.'), records: list(any('A record, as in put_records.'), 'Changes to the plan.'), preserved: strings('The outcomes this change is meant to leave intact.'), assignment: str('The assignment it comes from.') }),
    writes: true,
    run: (ctx, input) => {
      const assignment = input.assignment ? needMine(ctx, input.assignment) : undefined;
      const { ops, scenes } = compileEdits(ctx, input);
      const { impact, after } = impactOf(ctx, ops);
      const findings = scenes.length ? validate(after, { scenes }) : [];
      const { blocking, undisposed } = gate(findings);
      const id = newId('chg');
      const title = typeof input.title === 'string' && input.title ? input.title.slice(0, 300) : scenes.length ? `Publish ${scenes.join(', ')}` : 'Change to the plan';
      const written = ctx.write([
        { op: 'create', type: 'change', id, data: { title, ...(typeof input.rationale === 'string' ? { rationale: input.rationale.slice(0, 4000) } : {}), base: ctx.snapshot, head: ctx.engine.branch(ctx.branch).head, ops, scenes, reads: [], preserved: asArray(input.preserved).map(String), status: 'proposed', ...(assignment ? { assignment: assignment.id } : {}), impact: { new: impact.findings.new.length, resolved: impact.findings.resolved.length, needs_review: impact.needs_review } } },
        ...(assignment ? [{ op: 'patch' as const, id: assignment.id, set: { change: id, status: 'submitted' } }] : []),
      ], { reason: title });
      return { ok: true, change: id, tx: written.tx, snapshot: written.snapshot, base: ctx.snapshot, head: ctx.engine.branch(ctx.branch).head, impact, checks: { ...summary(findings), blocking: openFindings(ctx, blocking), undisposed: openFindings(ctx, undisposed) }, required_approvals: requiredApprovals(ctx) };
    },
  },
  {
    name: 'approve',
    description: 'A reviewer\'s verdict on a proposed change: approve it, or ask for changes with a note. The verdict is recorded and nothing is published by it.',
    input: object({ change: str('The change.'), verdict: str('approve or request_changes.', { enum: ['approve', 'request_changes'] }), note: str('A note. Needed when asking for changes.') }, ['change', 'verdict']),
    writes: true,
    run: (ctx, input) => {
      const change = ctx.need(input.change, 'change');
      if (change.data.status !== 'proposed') throw new RoomError('invalid', `That change is ${change.data.status}.`);
      if (input.verdict !== 'approve' && input.verdict !== 'request_changes') throw new RoomError('invalid', 'The verdict is approve or request_changes.');
      if (input.verdict === 'request_changes' && !String(input.note ?? '').trim()) throw new RoomError('invalid', 'Say what should change.');
      const policy = policyOf(ctx.model.project());
      if (input.verdict === 'approve' && ctx.actor.kind === 'agent' && !policy.selfReview && ownWork(ctx.model, change, ctx.actor.id)) throw new RoomError('missing_authority', 'This change is your own work: you proposed it, or it publishes a text you wrote. Someone else has to approve it.');
      const id = newId('ok');
      const written = ctx.write([{ op: 'create', type: 'approval', id, data: { change: change.id, verdict: input.verdict, ...(typeof input.note === 'string' && input.note ? { note: input.note.slice(0, 4000) } : {}) } }]);
      return { ok: true, id, tx: written.tx, snapshot: written.snapshot, ...approvalsOf(ctx.model, change), required: policy.approvals };
    },
  },
  {
    name: 'commit_change',
    description: 'Makes a proposed change, all of it or none: the published text, the records and the note of who approved are written together. First checks again that the caller may, that it has the approvals it needs, that nothing it was based on has changed, that no finding blocks the scenes it publishes, that every warning has a decision, and that what the draft took for granted holds. If any of this fails nothing is changed, the draft is kept, and the answer says what stands in the way; for a conflict, what changed and how the two texts differ. With scene and revision in place of a change, proposes and commits in one step.',
    input: object({ change: str('The change.'), expected_head: str('The head the change was proposed on, from propose_change.'), scene: str('Or: a scene.'), revision: str('And the draft to publish as its text.'), title: str('What the change is, if made here.') }),
    writes: true,
    run: (ctx, input) => {
      if (input.change) return commit(ctx, ctx.need(input.change, 'change'), typeof input.expected_head === 'string' ? input.expected_head : undefined);
      const { ops, scenes } = compileEdits(ctx, input);
      const id = newId('chg');
      const assignment = ctx.model.all('assignment').find((one) => one.data.actor?.id === ctx.actor.id && !['committed', 'released'].includes(one.data.status) && scenes.some((scene) => one.data.drafts?.[scene] === input.revision));
      // Nothing is written unless all of it is: a refusal leaves no half-made change behind, and a request sent twice is done once.
      const data = { title: typeof input.title === 'string' && input.title ? input.title.slice(0, 300) : `Publish ${scenes.join(', ')}`, base: ctx.snapshot, head: ctx.engine.branch(ctx.branch).head, ops, scenes, reads: [], preserved: [], status: 'proposed', ...(assignment ? { assignment: assignment.id } : {}) };
      return commit(ctx, { id, type: 'change', data, madeBy: ctx.actor, actor: ctx.actor } as unknown as Version, undefined, true);
    },
  },
  {
    name: 'branches',
    description: 'Alternate versions of the story. list: the branches. create: start one from another as it is now. compare: what differs between two, record by record and scene by scene, which checks fail in only one of them, and what the protected outcomes are. merge: put forward, as a proposed change on the target, everything the source changed that the target did not; what both changed is left out and listed, unless prefer_source is set. A merge is reviewed and committed like any other change.',
    input: object({ action: str('What to do.', { enum: ['list', 'create', 'compare', 'merge'] }), name: str('The branch: to create, or the source to compare or merge.'), from: str('For create: the branch to start from. Default: main.'), into: str('For compare and merge: the target. Default: main.'), note: str('For create: what it is for.'), prefer_source: bool('For merge: where both changed a record, take the source\'s.') }, ['action']),
    writes: true,
    run: (ctx, input) => {
      const name = String(input.name ?? '');
      if (input.action === 'list') return { branches: [...ctx.engine.state.branches.values()].map((branch) => ({ name: branch.name, from: branch.forked?.from ?? null, started: branch.madeAt || null, by: branch.madeBy?.name ?? null, changes: branch.log.length, head: branch.head })) };
      if (input.action === 'create') {
        const from = typeof input.from === 'string' && input.from ? input.from : MAIN;
        const written = ctx.engine.write(ctx.actor, [{ op: 'branch', name, from, ...(typeof input.note === 'string' ? { note: input.note.slice(0, 500) } : {}) }], { branch: name, reason: input.note ?? `Branch ${name}` });
        return { ok: true, branch: name, from, tx: written.tx, snapshot: written.snapshot, note: `Pass "branch": "${name}" to work on it.` };
      }
      const into = typeof input.into === 'string' && input.into ? input.into : MAIN;
      ctx.engine.branch(name);
      ctx.engine.branch(into);
      if (input.action === 'compare') { const compared = compareBranches(ctx, name, into); const all = compared.records as unknown[]; return { ...compared, records: all.slice(0, 300), ...(all.length > 300 ? { cut: `Only the first 300 of ${all.length} records that differ are listed. A merge takes all of them.` } : {}) }; }
      if (input.action !== 'merge') throw new RoomError('invalid', 'The action is list, create, compare or merge.');
      const { ops, skipped } = mergeOps(ctx, name, into, input.prefer_source === true);
      if (!ops.length) return { ok: true, nothing_to_merge: true, skipped };
      const target = new Ctx(ctx.room, ctx.actor, into, ctx.key, ctx.hash);
      const { impact, after } = impactOf(target, ops);
      const scenes = ops.flatMap((op) => (op.op === 'patch' && typeof op.set.revision === 'string' && target.model.get(op.id)?.type === 'scene' ? [op.id] : op.op === 'create' && op.type === 'scene' && op.data.revision ? [op.id] : []));
      const id = newId('chg');
      const written = target.write([{ op: 'create', type: 'change', id, data: { title: `Merge ${name} into ${into}`, base: ctx.snapshot, head: ctx.engine.branch(into).head, ops, scenes, reads: [], preserved: target.model.project().protected ?? [], status: 'proposed', merge: { from: name }, impact: { new: impact.findings.new.length, resolved: impact.findings.resolved.length, needs_review: impact.needs_review } } }], { reason: `Merge ${name} into ${into}` });
      const waiting = gate(scenes.length ? validate(after, { scenes }) : []);
      return { ok: true, change: id, branch: into, tx: written.tx, snapshot: written.snapshot, records: ops.length, skipped, impact, checks: { blocking: openFindings(target, waiting.blocking), undisposed: openFindings(target, waiting.undisposed) }, required_approvals: requiredApprovals(target), note: `Commit it on the target: commit_change with "branch": "${into}".` };
    },
  },
  {
    name: 'file_report',
    description: 'Files a report: reader (what a blind reader made of the prose: read, suspicions), editorial (a verdict on a contract\'s intention), dialogue, note (a quoted problem in a scene that stays open; grade), verdict (on a note: fixed, decline, agree, reopen) or audition (a draft put forward as the book\'s voice). Guide topics notes and readers.',
    input: object({
      kind: str('What it is.', { enum: ['reader', 'editorial', 'dialogue', 'note', 'verdict', 'audition'] }), text: str('The report; for a note, what it does to a reader; for a verdict, why.'), scene: str('The scene.'), through: str('Reader: how far was read.'), item: str('Editorial: the contract item. Verdict: the note.'), verdict: str('Editorial: pass, fail or concern. On a note: fixed, decline, agree or reopen.'),
      grade: str('Note: must, should or author.', { enum: ['must', 'should', 'author'] }), revision: str('Note, verdict fixed, audition: the draft meant.'),
      quotes: list(object({ scene: str('The scene.'), block: str('The paragraph.'), quote: str('The words.'), note: str('What about them.') }, ['scene', 'quote']), 'Passages it points at. A note quotes one.'),
      read: list(any('{scene, lost: {quote, note}, confused: [{quote, note}]}'), 'Reader: each scene read.'), suspicions: list(any('{question, suspect, sure: hunch, likely or sure}'), 'Reader: who or what you suspect.'),
      scores: object({ voice: num('1 to 5.'), coherence: num(''), pacing: num(''), credibility: num('') }),
    }, ['kind', 'text']),
    writes: true,
    reader: true,
    run: (ctx, input) => {
      const { model, view } = ctx;
      const kind = ['reader', 'editorial', 'dialogue', 'note', 'verdict', 'audition'].includes(input.kind) ? input.kind : 'reader';
      if (kind === 'editorial' && !has(ctx.actor, 'author', 'coordinator', 'reviewer')) throw new RoomError('forbidden', 'An editorial verdict is a reviewer\'s to give.');
      if (['note', 'verdict', 'audition'].includes(kind) && view.clearance === 'reader') throw new RoomError('forbidden', 'A reader files reader reports: where you lost interest, what confused you and what you suspect go in read and suspicions.');
      const scene = input.scene ? model.scene(String(input.scene)) : undefined;
      if (input.scene && (!scene || !view.text(scene.id))) throw new RoomError('not_found', `There is no scene with the id ${String(input.scene).slice(0, 80)}.`);
      const revision = view.clearance !== 'reader' && typeof input.revision === 'string' && input.revision ? model.revision(input.revision) : undefined;
      if (input.revision && view.clearance !== 'reader' && (!revision || (scene && revision.scene !== scene.id))) throw new RoomError('not_found', `There is no revision ${String(input.revision).slice(0, 80)}${scene ? ` of ${scene.id}` : ''}.`);
      const quotes = asArray(input.quotes).filter(isObject).map((quote) => {
        if (!model.scene(quote.scene) || !view.text(quote.scene)) throw new RoomError('not_found', `There is no scene with the id ${String(quote.scene).slice(0, 80)}.`);
        const blocks = (revision && revision.scene === quote.scene ? revision.blocks : model.blocks(quote.scene)).slice(0, view.blocksUpTo(quote.scene));
        return { scene: quote.scene, revision: revision && revision.scene === quote.scene ? revision.id : model.get(quote.scene)!.data.revision, range: resolveAnchor(blocks, { block: quote.block, quote: quote.quote }), ...(typeof quote.note === 'string' ? { note: quote.note.slice(0, 1000) } : {}) };
      });
      const extra: Record<string, unknown> = {};
      if (kind === 'note') {
        const at = quotes[0];
        if (!at) throw new RoomError('invalid', 'A note quotes the words it is about: quotes [{scene, quote}], from the published text or from revision.');
        if (!['must', 'should', 'author'].includes(input.grade)) throw new RoomError('invalid', 'grade is must (a slip of fact or continuity, unfair play, copied text, a wrong name, broken typography: it blocks publishing), should (a re-introduction, a tic, an echo, a weak beat: it blocks the chapter being done) or author (taste: length, tone; for the author alone).');
        if (!String(input.text ?? '').trim()) throw new RoomError('invalid', 'Say what the words do to a reader.');
        Object.assign(extra, { scene: at.scene, revision: at.revision ?? null, grade: input.grade, quote: at.range.quote, block: at.range.block });
      }
      if (kind === 'verdict') {
        const note = ctx.need(input.item, 'report');
        if (note.data.kind !== 'note') throw new RoomError('invalid', `${note.id} is not a note.`);
        const verdict = String(input.verdict ?? '');
        if (!['fixed', 'decline', 'agree', 'reopen'].includes(verdict)) throw new RoomError('invalid', 'The verdict on a note is fixed (with revision: the text that mends it), decline (with why, in text), agree (to somebody else\'s decline) or reopen.');
        if (verdict === 'decline' && !String(input.text ?? '').trim()) throw new RoomError('invalid', 'Say why the note is declined.');
        if (note.data.grade === 'author' && !has(ctx.actor, 'author') && verdict !== 'reopen') throw new RoomError('missing_authority', 'A note of taste is for the author to settle.');
        const mended = verdict === 'fixed' ? revision ?? model.published(note.data.scene) : undefined;
        if (verdict === 'fixed') {
          if (!mended || mended.scene !== note.data.scene) throw new RoomError('invalid', `Name the revision of ${note.data.scene} that mends it.`);
          if (mended.blocks.some((block) => block.text.includes(String(note.data.quote)))) throw new RoomError('invalid', `The words of the note are still in r${mended.number}: "${String(note.data.quote).slice(0, 120)}".`);
          if (ctx.actor.kind === 'agent' && !policyOf(model.project()).selfReview && mended.version.madeBy.id === ctx.actor.id) throw new RoomError('missing_authority', 'You wrote the text that mends it, so somebody else has to agree that it does.');
        }
        if (verdict === 'agree') {
          const asked = model.all('report').filter((one) => one.data.kind === 'verdict' && one.data.note === note.id && one.data.verdict === 'decline').sort((a, b) => compare(a.ts, b.ts)).pop();
          if (!asked) throw new RoomError('invalid', 'Nobody has asked to decline this note. To say that it is mended, the verdict is fixed.');
          if (asked.actor.id === ctx.actor.id) throw new RoomError('missing_authority', 'You asked to decline it, so somebody else has to agree.');
        }
        Object.assign(extra, { note: note.id, scene: note.data.scene, verdict, ...(mended ? { revision: mended.id } : {}) });
      }
      if (kind === 'audition') {
        if (!revision) throw new RoomError('invalid', 'Name the draft you put forward as the voice of the book: revision.');
        Object.assign(extra, { scene: revision.scene, revision: revision.id });
      }
      if (kind === 'reader') {
        const blocks = (id: string) => model.blocks(id).slice(0, view.blocksUpTo(id));
        const words = (id: string, one: unknown) => { if (!isObject(one) || typeof one.quote !== 'string') return undefined; return { quote: resolveAnchor(blocks(id), { quote: one.quote }).quote, ...(typeof one.note === 'string' ? { note: one.note.slice(0, 1000) } : {}) }; };
        const read = asArray(input.read).filter(isObject).map((one) => {
          const id = String(one.scene ?? '');
          if (!model.scene(id) || !view.text(id)) throw new RoomError('not_found', `There is no scene with the id ${id.slice(0, 80)}.`);
          const lost = words(id, one.lost);
          return { scene: id, ...(lost ? { lost } : {}), ...(asArray(one.confused).length ? { confused: asArray(one.confused).map((two) => words(id, two)).filter(Boolean) } : {}) };
        });
        const suspicions = asArray(input.suspicions).filter(isObject).map((one) => {
          const sure = ['hunch', 'likely', 'sure'].includes(one.sure) ? one.sure : 'hunch';
          if (!String(one.question ?? '').trim() || !String(one.suspect ?? '').trim()) throw new RoomError('invalid', 'A suspicion is {question: an id from get_project questions, or your own words; suspect: who or what, by name; sure: hunch, likely or sure}.');
          return { question: String(one.question).slice(0, 300), suspect: String(one.suspect).slice(0, 300), sure, ...(typeof one.why === 'string' ? { why: one.why.slice(0, 1000) } : {}) };
        });
        if (input.read !== undefined || input.suspicions !== undefined) Object.assign(extra, { read, suspicions });
      }
      const id = newId('report');
      const written = ctx.write([{ op: 'create', type: 'report', id, data: {
        kind, text: String(input.text ?? '').slice(0, 20_000), ...(scene ? { scene: scene.id, revision: scene.data.revision } : {}), ...(typeof input.through === 'string' ? { through: input.through } : ctx.actor.through ? { through: ctx.actor.through } : {}),
        ...(kind === 'editorial' && typeof input.item === 'string' ? { item: input.item } : {}), ...(['pass', 'fail', 'concern'].includes(input.verdict) ? { verdict: input.verdict } : {}), ...(quotes.length ? { quotes } : {}), ...(isObject(input.scores) ? { scores: input.scores } : {}), ...extra,
      } }]);
      return { ok: true, id, tx: written.tx, quotes: quotes.length };
    },
  },
  {
    name: 'alternatives',
    description: 'Independent answers to a question about the plot. open: ask the question. propose: put forward an answer, with its motivation, what supports it causally, what is surprising, what it would cost in existing work, and how it sits with the protected outcomes; while answers are being collected nobody sees anyone else\'s. reveal: end the collecting and show all of them side by side. decide: choose one and give a short reason for each that was not chosen; those stay on record. list: the questions and, where shown, their answers.',
    input: object({
      action: str('What to do.', { enum: ['open', 'propose', 'reveal', 'decide', 'list'] }), round: str('The question, by id.'), question: str('For open: the question.'), title: str('For propose: the answer in a line.'), summary: str('What happens.'), motivation: str('Why the characters would.'), support: str('What already in the story leads to it.'),
      surprise: str('What a reader would not see coming.'), cost: str('What existing work it would undo.'), compatible: str('How it sits with the protected outcomes.'), chosen: str('For decide: the answer chosen.'), reasons: any('For decide: for each other answer, by id, why not.'),
    }, ['action']),
    writes: true,
    run: (ctx, input) => {
      const { model, view } = ctx;
      const shown = (round: Version) => ({ ...record(round), alternatives: model.all('alternative').filter((one) => one.data.round === round.id && view.sees(one.id)).map(record), hidden: model.all('alternative').filter((one) => one.data.round === round.id && !view.sees(one.id)).length });
      if (input.action === 'list') return { rounds: (input.round ? [ctx.need(input.round, 'proposal')] : model.all('proposal').filter((one) => view.sees(one.id))).map(shown) };
      if (input.action === 'open') {
        const made = planOps(ctx, [{ type: 'proposal', question: input.question, status: undefined }]);
        const written = ctx.write(made.ops);
        return { ok: true, round: made.ids[0]!.id, tx: written.tx, snapshot: written.snapshot };
      }
      const round = ctx.need(input.round, 'proposal');
      if (input.action === 'propose') {
        if (round.data.state !== 'collecting') throw new RoomError('invalid', 'Answers to this question have already been shown. Open a new question to add another.');
        const made = planOps(ctx, [{ type: 'alternative', round: round.id, title: input.title, summary: input.summary, motivation: input.motivation, support: input.support, surprise: input.surprise, cost: input.cost, compatible: input.compatible }]);
        const written = ctx.write(made.ops);
        return { ok: true, alternative: made.ids[0]!.id, tx: written.tx, snapshot: written.snapshot, note: 'Nobody else sees it until the answers are shown.' };
      }
      if (!has(ctx.actor, 'author', 'coordinator', 'planner')) throw new RoomError('forbidden', 'Only a planner, a coordinator or the author can show or decide the answers.');
      if (input.action === 'reveal') {
        const written = ctx.write([{ op: 'patch', id: round.id, set: { state: 'comparing' }, base: round.rev }]);
        return { ok: true, tx: written.tx, snapshot: written.snapshot, ...shown(ctx.model.get(round.id)!) };
      }
      if (input.action !== 'decide') throw new RoomError('invalid', 'The action is open, propose, reveal, decide or list.');
      const chosen = ctx.need(input.chosen, 'alternative');
      const others = model.all('alternative').filter((one) => one.data.round === round.id && one.id !== chosen.id);
      const reasons = isObject(input.reasons) ? input.reasons : {};
      const missing = others.filter((one) => !String(reasons[one.id] ?? '').trim());
      if (missing.length) throw new RoomError('invalid', `Give a short reason for each answer that was not chosen: ${missing.map((one) => one.id).join(', ')}.`);
      const written = ctx.write([{ op: 'patch', id: round.id, set: { state: 'decided', chosen: chosen.id, reasons: Object.fromEntries(others.map((one) => [one.id, String(reasons[one.id]).slice(0, 2000)])) }, base: round.rev }], { reason: `Chose ${chosen.data.title}` });
      return { ok: true, tx: written.tx, snapshot: written.snapshot, ...shown(ctx.model.get(round.id)!) };
    },
  },
];

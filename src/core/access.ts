import type { ActorRef, Clearance, Op, Role } from './journal.js';

/**
 * Who may do what. These checks run twice: before a change is written, to say
 * why not in plain words, and again when every writer's changes are read in
 * order, so that a change made on another copy counts only if its author was
 * allowed to make it.
 */

export const ROLES: Role[] = ['author', 'coordinator', 'planner', 'writer', 'reviewer', 'reader'];

export const TRUTH = ['unknown', 'inferred', 'proposed', 'planned', 'accepted', 'superseded'] as const;
export const AUTHORITY = ['fixed', 'protected', 'preferred', 'flexible', 'open'] as const;
export type Truth = (typeof TRUTH)[number];
export type Authority = (typeof AUTHORITY)[number];

/** The story as planned: what there is, what happens, what must be on the page. */
export const PLAN_TYPES = new Set(['book', 'chapter', 'object', 'fact', 'event', 'relationship', 'scene', 'contract', 'proposal', 'alternative', 'exception']);
/** Work in progress and what is said about it. */
export const WORK_TYPES = new Set(['revision', 'assignment', 'change', 'comment', 'usage', 'report', 'approval', 'continuity']);
/** Evidence, and judgements on it. */
export const EVIDENCE_TYPES = new Set(['link', 'assertion', 'waiver']);
export const TYPES = new Set(['project', ...PLAN_TYPES, ...WORK_TYPES, ...EVIDENCE_TYPES]);

/** Never changed once made. A new one is made instead. */
export const IMMUTABLE = new Set(['revision', 'usage', 'approval', 'continuity']);

export const has = (actor: ActorRef, ...roles: Role[]): boolean => actor.roles.some((role) => roles.includes(role));

export function clearanceOf(actor: ActorRef): Clearance {
  if (actor.clearance) return actor.clearance;
  return has(actor, 'author', 'coordinator', 'planner', 'writer', 'reviewer') ? 'full' : 'reader';
}

export interface Policy {
  /** May an agent accept evidence it proposed itself, or approve its own draft? */
  selfReview: boolean;
  /** May agents with the reviewer role approve drafts at all, or only people? */
  agentApproval: boolean;
  /** Roles besides the author that may change protected decisions. */
  delegates: Role[];
  /** How many approvals a draft needs before it is committed. */
  approvals: number;
  /** Roles that may waive a blocking finding. */
  waiveBlocking: Role[];
}

export const DEFAULT_POLICY: Policy = { selfReview: false, agentApproval: true, delegates: ['coordinator'], approvals: 1, waiveBlocking: ['author'] };

export function policyOf(project: Record<string, any> | undefined): Policy {
  const given = project?.policy ?? {};
  return {
    selfReview: typeof given.selfReview === 'boolean' ? given.selfReview : DEFAULT_POLICY.selfReview,
    agentApproval: typeof given.agentApproval === 'boolean' ? given.agentApproval : DEFAULT_POLICY.agentApproval,
    delegates: Array.isArray(given.delegates) ? given.delegates.filter((role: Role) => ROLES.includes(role)) : DEFAULT_POLICY.delegates,
    approvals: Number.isInteger(given.approvals) && given.approvals >= 0 ? given.approvals : DEFAULT_POLICY.approvals,
    waiveBlocking: Array.isArray(given.waiveBlocking) ? given.waiveBlocking.filter((role: Role) => ROLES.includes(role)) : DEFAULT_POLICY.waiveBlocking,
  };
}

export interface Before { type: string; data: Record<string, any>; actor: ActorRef }

/** Why this actor may not make this change, or null if it may. */
export function refusal(actor: ActorRef, op: Op, before: Before | undefined, policy: Policy): string | null {
  if (op.op === 'branch') return has(actor, 'author', 'coordinator', 'planner', 'writer') ? null : 'Only an author, coordinator, planner or writer can start a branch.';
  if (op.op === 'lease') return has(actor, 'author', 'coordinator', 'planner', 'writer', 'reviewer') ? null : 'Readers cannot reserve work.';
  if (op.op === 'release') return null;
  const type = op.op === 'create' ? op.type : before?.type;
  if (!type) return null;
  if (!TYPES.has(type)) return `There is no kind of record called ${type}.`;
  const mine = before?.actor.id === actor.id;

  if (has(actor, 'reader') && actor.roles.length === 1) {
    return op.op === 'create' && (type === 'report' || type === 'comment' || type === 'usage') ? null : 'A reader can read released prose and file reports, and nothing else.';
  }
  if (IMMUTABLE.has(type) && op.op !== 'create') return `A ${type} is never changed once made. Make a new one.`;
  if (type === 'project') {
    // What the author means is not delegated, not even to whoever runs the project for them.
    const setting = op.op === 'create' ? op.data : op.op === 'patch' ? op.set : {};
    if ('vision' in setting && !has(actor, 'author')) return 'The vision is the author\'s. Only the author can change it.';
    // The bar the work is held to is the author's, whoever runs the project.
    if ('quality' in setting && JSON.stringify(setting.quality ?? null) !== JSON.stringify(before?.data.quality ?? null) && !has(actor, 'author')) return 'The quality settings are the author\'s. Only the author can change them.';
    // What was asked for is not made less by whoever has to deliver it.
    if ('requested' in setting && actor.kind === 'agent' && before?.data.requested !== undefined && JSON.stringify(setting.requested ?? null) !== JSON.stringify(before.data.requested)) return 'What was asked for is settled. Only a person can change it.';
    if ('voice' in setting && (setting.voice?.chosen ?? null) !== (before?.data.voice?.chosen ?? null)) {
      const chooser: Role[] = Array.isArray(before?.data.quality?.chooser) ? before!.data.quality.chooser : ['author'];
      if (!actor.roles.some((role) => role === 'author' || chooser.includes(role))) return `The voice of the book is chosen by ${chooser.join(' or ')}.`;
    }
    if (has(actor, 'author', 'coordinator')) return null;
    // A team with no author at hand may write down what the project is. Its rules and budget stay the author's.
    if (op.op === 'create' && has(actor, 'planner')) return op.data.policy || op.data.budget ? 'Only the author or a coordinator can set the project\'s rules and budget.' : null;
    return 'Only the author or a coordinator can change the project.';
  }

  if (before && op.op !== 'create') {
    const authority = before.data.authority as Authority | undefined;
    if (authority === 'fixed' && !has(actor, 'author')) return 'This is fixed. Only the author can change it.';
    if (authority === 'protected' && !has(actor, 'author', ...policy.delegates)) return 'This is protected. The author, or someone the author delegated it to, has to change it. Propose a change instead.';
  }

  const next = op.op === 'create' ? op.data : op.op === 'patch' ? op.set : {};
  if (PLAN_TYPES.has(type)) {
    const planner = has(actor, 'author', 'coordinator', 'planner');
    // Whoever has to reach a target does not set it.
    if (((type === 'scene' && ('points' in next || 'free' in next)) || (type === 'book' && ('shape' in next || 'length' in next))) && !has(actor, 'author', 'coordinator')) return 'Only the author or a coordinator can set what a scene or a book should reach.';
    if (type === 'scene' && 'intent' in next && !has(actor, 'author')) return 'What the author means with a scene is the author\'s to say.';
    // How far a scene is, and which revision is its text, is work in progress and not the plan. Approval is checked where a change is committed.
    const progress = type === 'scene' && op.op === 'patch' && Object.keys(op.set).every((key) => key === 'state' || key === 'revision');
    if (!planner && !progress) {
      // Discovery writing: a writer may put forward what the draft turned up, as a proposal.
      if (!has(actor, 'writer', 'reviewer')) return 'Only planners, coordinators and the author can change the plan.';
      if (op.op === 'create' && type !== 'contract' && (next.status ?? 'proposed') !== 'proposed' && next.status !== 'inferred' && next.status !== 'unknown') return 'A writer can add to the plan only as a proposal.';
      if (op.op !== 'create' && !(mine && ['proposed', 'inferred', 'unknown', undefined].includes(before?.data.status))) {
        // The one thing a reviewer changes in the plan is whether something is true.
        if (!(has(actor, 'reviewer') && op.op === 'patch' && Object.keys(op.set).every((key) => key === 'status' || key === 'provenance'))) return 'Only planners, coordinators and the author can change the plan. Propose a change instead.';
      }
      if (op.op === 'create' && type === 'contract') return 'Only planners, coordinators and the author can write a contract.';
    }
    // Nothing a model inferred becomes canon by the say of the agent that inferred it.
    if (next.status === 'accepted' && before?.data.status !== 'accepted' && (type === 'fact' || type === 'event' || type === 'relationship')) {
      if (!has(actor, 'author', 'coordinator', 'reviewer')) return 'Only a reviewer, a coordinator or the author can accept this as true in the story.';
      if (actor.kind === 'agent' && !policy.selfReview && before && mine) return 'You put this forward yourself, so someone else has to accept it.';
      if (actor.kind === 'agent' && op.op === 'create' && !has(actor, 'author', 'coordinator')) return 'An agent cannot add something to the story as already accepted. Add it as proposed; a reviewer accepts it.';
    }
    return null;
  }

  if (type === 'link') {
    if (!has(actor, 'author', 'coordinator', 'planner', 'writer', 'reviewer')) return 'Readers cannot connect passages.';
    const reviewed = before && before.data.review !== 'proposed' && before.data.review !== undefined;
    // Any verdict is a reviewer's to give, and so is any change to evidence that has one: where it is, what it points at, what it says.
    const judging = op.op !== 'delete' && ('review' in next ? next.review !== 'proposed' || reviewed : false);
    const reshaping = op.op === 'patch' && reviewed && Object.keys(op.set).some((key) => key !== 'note');
    if (judging || reshaping || (op.op === 'delete' && reviewed)) {
      if (!has(actor, 'author', 'coordinator', 'reviewer')) return 'Only a reviewer, a coordinator or the author can accept, reject or change a connection that was reviewed.';
      // Saying which of two namesakes a name means is a review of the scanner's find, not of one's own proposal.
      const namesake = op.op === 'create' && next.relation === 'named' && next.source === 'alias-scan-v1';
      const accepting = (op.op === 'create' ? next.review : next.review ?? before?.data.review) === 'accepted';
      if (accepting && actor.kind === 'agent' && !policy.selfReview && !namesake && (op.op === 'create' || mine)) return 'You proposed this connection yourself, so someone else has to accept it.';
    }
    return null;
  }
  if (type === 'assertion' || type === 'waiver') {
    return has(actor, 'author', 'coordinator', 'reviewer') ? null : `Only a reviewer, a coordinator or the author can sign ${type === 'assertion' ? 'that a review is complete' : 'a waiver'}.`;
  }
  if (type === 'approval') {
    if (!has(actor, 'author', 'coordinator', 'reviewer')) return 'Only a reviewer, a coordinator or the author can approve.';
    if (actor.kind === 'agent' && !policy.agentApproval) return 'In this project only people approve drafts.';
    return null;
  }
  if (type === 'revision' || type === 'assignment' || type === 'change' || type === 'continuity') {
    return has(actor, 'author', 'coordinator', 'planner', 'writer', 'reviewer') ? null : 'Readers cannot change work in progress.';
  }
  return null;
}

// ---- what an actor may see ----

export interface Visibility { level: 'open' | 'restricted' | 'secret'; allow: string[]; until?: string }

export function visibilityOf(data: Record<string, any> | undefined): Visibility {
  const given = data?.visibility;
  if (typeof given === 'string') return { level: given === 'secret' || given === 'restricted' ? given : 'open', allow: [] };
  if (typeof given === 'object' && given !== null) {
    return { level: given.level === 'secret' || given.level === 'restricted' ? given.level : 'open', allow: Array.isArray(given.allow) ? given.allow.map(String) : [], ...(typeof given.until === 'string' ? { until: given.until } : {}) };
  }
  // A secret is one unless somebody says otherwise.
  return { level: data?.kind === 'secret' ? 'secret' : 'open', allow: [] };
}

/** Whether the record itself is open to the actor. What it points at is checked by the caller. */
export function maySee(actor: ActorRef, data: Record<string, any> | undefined): boolean {
  const clearance = clearanceOf(actor);
  if (clearance === 'full') return true;
  if (clearance === 'reader') return false;
  const visibility = visibilityOf(data);
  return visibility.level === 'open' || visibility.allow.includes(actor.id) || actor.roles.some((role) => visibility.allow.includes(role));
}

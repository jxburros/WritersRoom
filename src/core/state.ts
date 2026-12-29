import { IMMUTABLE, policyOf, refusal, TYPES } from './access.js';
import { txId, type ActorRef, type Op, type Tx } from './journal.js';
import { canonical, hashOf, isId, same } from './util.js';

/**
 * What a project holds once every transaction has been read in order. Records
 * are never overwritten: each change makes a new version, and a branch points at
 * the version it shows.
 */

export interface Version {
  id: string;
  type: string;
  /** The transaction that made this version. */
  rev: string;
  /** The version it replaced on its branch. */
  prev: string | null;
  /** 1 for the first version, counting along the branch. */
  number: number;
  data: Record<string, any>;
  actor: ActorRef;
  /** Who made the first version. */
  madeBy: ActorRef;
  ts: number;
  madeAt: number;
  reason?: string;
  branch: string;
  deleted?: boolean;
}

export interface TxStatus {
  status: 'applied' | 'rejected' | 'duplicate';
  /** For a rejection: conflict, forbidden, leased, invalid, key_reuse. */
  code?: string;
  message?: string;
  /** For a conflict: what had changed. For a duplicate: the first one. */
  detail?: any;
}

export interface Lease {
  id: string;
  scope: string[];
  actor: ActorRef;
  until: number;
  tx: string;
  ts: number;
  assignment?: string;
  released?: number;
}

export class BranchState {
  readonly heads = new Map<string, Version>();
  readonly types = new Map<string, Set<string>>();
  /** The last transaction that changed this branch. */
  head: string | null = null;
  /** Goes up with every change, for whatever is worked out from the branch and kept. */
  mut = 0;
  readonly log: string[] = [];
  private kept = new Map<string, { mut: number; value: unknown }>();

  constructor(readonly name: string, readonly forked: { from: string; tx: string; head: string | null } | null, readonly madeAt: number, readonly madeBy: ActorRef | null) {}

  get(id: string): Version | undefined {
    const version = this.heads.get(id);
    return version && !version.deleted ? version : undefined;
  }

  all(type: string): Version[] {
    const found: Version[] = [];
    for (const id of this.types.get(type) ?? []) {
      const version = this.heads.get(id);
      if (version && !version.deleted) found.push(version);
    }
    return found;
  }

  set(version: Version): void {
    this.heads.set(version.id, version);
    const ids = this.types.get(version.type);
    if (ids) ids.add(version.id);
    else this.types.set(version.type, new Set([version.id]));
  }

  /** Work something out once for the branch as it is now. */
  memo<T>(key: string, make: () => T): T {
    const kept = this.kept.get(key);
    if (kept && kept.mut === this.mut) return kept.value as T;
    const value = make();
    this.kept.set(key, { mut: this.mut, value });
    return value;
  }

  fork(name: string, tx: string, ts: number, actor: ActorRef): BranchState {
    const branch = new BranchState(name, { from: this.name, tx, head: this.head }, ts, actor);
    for (const [id, version] of this.heads) branch.heads.set(id, version);
    for (const [type, ids] of this.types) branch.types.set(type, new Set(ids));
    branch.head = this.head;
    return branch;
  }
}

export const MAIN = 'main';

export class State {
  readonly branches = new Map<string, BranchState>([[MAIN, new BranchState(MAIN, null, 0, null)]]);
  readonly status = new Map<string, TxStatus>();
  readonly txs = new Map<string, Tx>();
  /** Every version of every record, oldest first, over all branches. */
  readonly history = new Map<string, Version[]>();
  readonly leases = new Map<string, Lease>();
  private keys = new Map<string, { tx: string; hash: string }>();
  /** How many transactions have been applied to this state. */
  size = 0;

  branch(name: string): BranchState | undefined { return this.branches.get(name); }

  /** A version of a record by the transaction that made it. */
  versionAt(id: string, rev: string | null | undefined): Version | undefined {
    if (!rev) return undefined;
    return this.history.get(id)?.find((version) => version.rev === rev);
  }

  /** The change that was made under a key, if one was made and stands. */
  keyed(actor: ActorRef, key: string): { tx: string; hash: string } | undefined {
    const first = this.keys.get(`${actor.id}\n${key}`);
    return first && this.status.get(first.tx)?.status === 'applied' ? first : undefined;
  }

  /** Leases on any of these records that somebody else holds at this time. */
  heldByOthers(scope: string[], actor: ActorRef, at: number): Lease[] {
    const found: Lease[] = [];
    for (const lease of this.leases.values()) {
      if (lease.actor.id === actor.id || lease.until <= at || (lease.released !== undefined && lease.released <= at)) continue;
      if (lease.scope.some((id) => scope.includes(id))) found.push(lease);
    }
    return found;
  }

  /** Take back a transaction that was only tried and never written down. It must be the last one applied, and one that changed nothing. */
  forget(tx: Tx): void {
    const id = txId(tx);
    this.txs.delete(id);
    this.status.delete(id);
    this.size -= 1;
    if (tx.key && this.keys.get(`${tx.actor.id}\n${tx.key}`)?.tx === id) this.keys.delete(`${tx.actor.id}\n${tx.key}`);
  }

  /** What a branch would hold if this change were made. Nothing is changed. */
  trial(tx: Tx): { status: TxStatus; branch: BranchState | null } {
    const out: { branch?: BranchState } = {};
    const status = this.attempt(tx, `${tx.writer}.${tx.n}`, out);
    return { status, branch: out.branch ?? null };
  }

  apply(tx: Tx): TxStatus {
    const id = txId(tx);
    this.txs.set(id, tx);
    this.size += 1;
    const status = this.attempt(tx, id);
    this.status.set(id, status);
    return status;
  }

  private attempt(tx: Tx, id: string, trial?: { branch?: BranchState }): TxStatus {
    const reject = (code: string, message: string, detail?: unknown): TxStatus => ({ status: 'rejected', code, message, ...(detail === undefined ? {} : { detail }) });
    if (tx.key && !trial) {
      const at = `${tx.actor.id}\n${tx.key}`;
      const hash = tx.hash ?? contentHash(tx);
      const first = this.keys.get(at);
      // A request that was sent and did not last may be sent again under its key.
      if (first && this.status.get(first.tx)?.status === 'applied') return first.hash === hash ? { status: 'duplicate', detail: { first: first.tx } } : reject('key_reuse', 'That key was already used for a different request.', { first: first.tx });
      this.keys.set(at, { tx: id, hash });
    }
    const starts = tx.ops.find((op): op is Extract<Op, { op: 'branch' }> => op.op === 'branch' && op.name === tx.branch);
    let branch = this.branches.get(tx.branch);
    if (!branch && !starts) return reject('invalid', `There is no branch called ${tx.branch}.`);
    const policy = policyOf(this.branches.get(MAIN)!.get('project')?.data);
    const overrides = tx.actor.roles.includes('author') || tx.actor.roles.includes('coordinator');

    // Nothing is changed until every part of the transaction is known to be fine.
    const changed: string[] = [];
    for (const expected of tx.expect ?? []) {
      const now = branch?.get(expected.id)?.rev ?? null;
      if (now !== expected.rev) changed.push(expected.id);
    }
    if (changed.length) return reject('conflict', 'Something this was based on has changed.', { changed: changed.map((one) => this.describe(branch, one)) });

    const writes: Version[] = [];
    const pending = new Map<string, Version>();
    const forks: Array<Extract<Op, { op: 'branch' }>> = [];
    const leases: Lease[] = [];
    const releases: string[] = [];
    for (const op of tx.ops) {
      if (typeof op !== 'object' || op === null || !['create', 'patch', 'delete', 'branch', 'lease', 'release'].includes(op.op)) return reject('invalid', 'It holds something that is not a change.');
      if (op.op === 'branch') {
        if (!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(op.name)) return reject('invalid', 'A branch name is lower-case letters, digits, - and _.');
        if (this.branches.has(op.name)) return reject('conflict', `There is already a branch called ${op.name}.`, { changed: [{ branch: op.name }] });
        if (!this.branches.has(op.from)) return reject('invalid', `There is no branch called ${op.from} to start from.`);
        const no = refusal(tx.actor, op, undefined, policy);
        if (no) return reject('forbidden', no);
        forks.push(op);
        continue;
      }
      if (op.op === 'lease') {
        const no = refusal(tx.actor, op, undefined, policy);
        if (no) return reject('forbidden', no);
        if (!Array.isArray(op.scope) || typeof op.until !== 'number') return reject('invalid', 'A reservation needs what it is for and until when.');
        // Extended by a coordinator, it is still its holder's.
        const existing = this.leases.get(op.id);
        const holder = existing && existing.released === undefined ? existing.actor : tx.actor;
        if (holder.id !== tx.actor.id && !overrides) return reject('forbidden', 'Only its holder, a coordinator or the author can extend a reservation.');
        const held = this.heldByOthers(op.scope, holder, tx.ts);
        if (held.length && !overrides) return reject('leased', `${held[0]!.actor.name} has reserved this.`, { leases: held.map(({ id: lease, scope, actor, until }) => ({ id: lease, scope, by: actor.name, until })) });
        leases.push({ id: op.id, scope: op.scope, actor: holder, until: op.until, tx: id, ts: tx.ts, ...(op.assignment ? { assignment: op.assignment } : {}) });
        continue;
      }
      if (op.op === 'release') {
        const lease = this.leases.get(op.id);
        if (lease && lease.actor.id !== tx.actor.id && !overrides) return reject('forbidden', 'Only its holder, a coordinator or the author can release a reservation.');
        releases.push(op.id);
        continue;
      }
      if (!isId(op.id)) return reject('invalid', `"${String(op.id).slice(0, 40)}" cannot be an id.`);
      if ((op.op === 'create' && (typeof op.data !== 'object' || op.data === null || Array.isArray(op.data))) || (op.op === 'patch' && (typeof op.set !== 'object' || op.set === null))) return reject('invalid', 'A change to a record needs its content.');
      const before = pending.get(op.id) ?? (branch ?? this.branches.get(starts!.from))?.heads.get(op.id);
      const live = before && !before.deleted ? before : undefined;
      if (op.op === 'create') {
        if (!TYPES.has(op.type)) return reject('invalid', `There is no kind of record called ${op.type}.`);
        if (live) return reject('conflict', `There is already a record with the id ${op.id}.`, { changed: [this.describe(branch, op.id)] });
        // An id means one kind of thing for good, also after it was deleted.
        if (before && before.type !== op.type) return reject('conflict', `The id ${op.id} was used for a ${before.type}.`);
      } else if (!live) {
        return reject('conflict', `There is no record with the id ${op.id} any more.`, { changed: [{ id: op.id, gone: true }] });
      }
      const type = op.op === 'create' ? op.type : live!.type;
      const no = refusal(tx.actor, op, live ? { type: live.type, data: live.data, actor: live.madeBy } : undefined, policy);
      if (no) return reject('forbidden', no, { id: op.id });
      const scope = type === 'revision' ? [String((op.op === 'create' ? op.data : live!.data).scene ?? '')] : type === 'scene' ? [op.id] : [];
      // Looking at what a change would do is open to a reviewer while the scene is reserved. Making it is not.
      if (scope.length && !overrides && !trial) {
        const held = this.heldByOthers(scope, tx.actor, tx.ts);
        if (held.length) return reject('leased', `${held[0]!.actor.name} has reserved ${scope[0]}.`, { leases: held.map(({ id: lease, actor, until }) => ({ id: lease, scope: scope[0], by: actor.name, until })) });
      }
      let data: Record<string, any>;
      if (op.op === 'create') data = op.data;
      else if (op.op === 'delete') data = live!.data;
      else {
        if (IMMUTABLE.has(type)) return reject('invalid', `A ${type} is never changed once made.`);
        // Two people may change different fields of a record at the same time. Only the same field is a conflict.
        if (op.base !== undefined && op.base !== live!.rev) {
          const base = this.versionAt(op.id, op.base);
          const fields = Object.keys(op.set).filter((key) => !base || !same(base.data[key], live!.data[key]));
          if (fields.length) return reject('conflict', `${op.id} was changed by ${live!.actor.name} in the meantime.`, { changed: [{ ...this.describe(branch, op.id), fields }] });
        }
        data = { ...live!.data };
        for (const [key, value] of Object.entries(op.set)) {
          if (value === null || value === undefined) delete data[key];
          else data[key] = value;
        }
      }
      // What the checks ask of agents is not an agent's to set. Whatever else it changes in the project stands.
      if (type === 'project' && tx.actor.kind === 'agent' && !same(data.policy, live?.data.policy)) { data = { ...data }; if (live?.data.policy === undefined) delete data.policy; else data.policy = live.data.policy; }
      if (op.op === 'delete' && op.base !== undefined && op.base !== live!.rev) return reject('conflict', `${op.id} was changed by ${live!.actor.name} in the meantime.`, { changed: [this.describe(branch, op.id)] });
      // Touched twice in one transaction, it is still one version: what it replaces is what was there before the transaction.
      const twice = pending.has(op.id);
      const version: Version = {
        id: op.id, type, rev: id, prev: twice ? before!.prev : before?.rev ?? null, number: twice ? before!.number : (before?.number ?? 0) + 1, data, actor: tx.actor, madeBy: before?.madeBy ?? tx.actor, ts: tx.ts, madeAt: before?.madeAt ?? tx.ts,
        ...(tx.reason ? { reason: tx.reason } : {}), branch: tx.branch, ...(op.op === 'delete' ? { deleted: true } : {}),
      };
      pending.set(op.id, version);
      writes.push(version);
    }

    if (trial) {
      // Nothing is kept: the caller gets the branch as it would be.
      const would = (branch ?? this.branches.get(starts!.from)!).fork(tx.branch, id, tx.ts, tx.actor);
      for (const version of pending.values()) would.set(version);
      would.head = id;
      would.mut += 1;
      trial.branch = would;
      return { status: 'applied' };
    }
    for (const fork of forks) this.branches.set(fork.name, this.branches.get(fork.from)!.fork(fork.name, id, tx.ts, tx.actor));
    branch = this.branches.get(tx.branch)!;
    for (const version of pending.values()) {
      branch.set(version);
      const versions = this.history.get(version.id);
      if (versions) versions.push(version);
      else this.history.set(version.id, [version]);
    }
    for (const lease of leases) this.leases.set(lease.id, lease);
    for (const lease of releases) {
      const held = this.leases.get(lease);
      if (held && held.released === undefined) held.released = tx.ts;
    }
    if (writes.length || forks.length) {
      branch.head = id;
      branch.mut += 1;
      branch.log.push(id);
    }
    return { status: 'applied' };
  }

  private describe(branch: BranchState | undefined, id: string): Record<string, unknown> {
    const now = branch?.heads.get(id);
    if (!now) return { id, gone: true };
    return { id, type: now.type, rev: now.rev, by: now.actor.name, at: now.ts, ...(now.deleted ? { deleted: true } : {}) };
  }
}

/** What makes two requests the same request. */
export function contentHash(tx: Pick<Tx, 'branch' | 'ops' | 'expect'>): string {
  return hashOf(canonical({ branch: tx.branch, ops: tx.ops }));
}

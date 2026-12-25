import path from 'node:path';
import { Journal, txId, type ActorRef, type JournalOptions, type Op, type Tx } from './journal.js';
import { MAIN, State, type BranchState, type TxStatus, type Version } from './state.js';
import { compare, RoomError } from './util.js';

/**
 * One running engine on one folder. It reads every writer's transactions,
 * puts them in the one order all engines agree on, and works out the state.
 *
 * The order is: by clock, then writer, then number. A writer's clock is always
 * ahead of everything it had seen, so a change never comes before one it was
 * built on. Two changes made at the same time on different copies get an order
 * that is arbitrary but the same everywhere. If they cannot both stand, the
 * later one is rejected on every copy and its author is told.
 */

export const JOURNAL_DIR = 'journal';
export const DEFAULT_PROJECT_DIR = 'writers-room';

export interface EngineOptions extends JournalOptions {
  now?: () => number;
}

export interface Written {
  tx: string;
  snapshot: string;
  records: Array<{ id: string; type: string; rev: string }>;
  replayed?: boolean;
}

export interface WriteOptions {
  branch?: string;
  key?: string;
  hash?: string;
  reason?: string;
  expect?: Array<{ id: string; rev: string | null }>;
}

const before = (a: Tx, b: Tx): number => compare(a.clock, b.clock) || compare(a.writer, b.writer) || compare(a.n, b.n);

export class Engine {
  readonly journal: Journal;
  state = new State();
  readonly now: () => number;
  /** How many of each writer's transactions are part of the state. */
  private admitted = new Map<string, number>();
  private order: Tx[] = [];
  private clock = 0;
  private told = new Set<string>();
  private past = new Map<string, State>();
  /** Goes up whenever the state was worked out anew from the start. */
  folds = 0;

  constructor(readonly dir: string, options: EngineOptions = {}) {
    this.now = options.now ?? Date.now;
    this.journal = new Journal(path.join(dir, JOURNAL_DIR), options);
    this.admit();
  }

  /** Take in what other writers have added. Returns whether there was anything. */
  sync(): boolean {
    return this.journal.scan() ? this.admit() : false;
  }

  private admit(): boolean {
    const fresh: Tx[] = [];
    for (let again = true; again;) {
      again = false;
      for (const [writer, txs] of this.journal.byWriter) {
        for (let at = this.admitted.get(writer) ?? 0; at < txs.length; at += 1) {
          const tx = txs[at]!;
          // Not before everything it was built on is here.
          if (!Object.entries(tx.seen ?? {}).every(([other, count]) => (this.admitted.get(other) ?? 0) >= count)) break;
          this.admitted.set(writer, at + 1);
          fresh.push(tx);
          again = true;
        }
      }
    }
    if (!fresh.length) return false;
    fresh.sort(before);
    const last = this.order[this.order.length - 1];
    if (last && before(fresh[0]!, last) < 0) {
      this.order = [...this.order, ...fresh].sort(before);
      this.state = new State();
      for (const tx of this.order) this.state.apply(tx);
      this.folds += 1;
    } else {
      for (const tx of fresh) {
        this.order.push(tx);
        this.state.apply(tx);
      }
    }
    this.clock = Math.max(this.clock, fresh[fresh.length - 1]!.clock);
    return true;
  }

  branch(name: string = MAIN): BranchState {
    const branch = this.state.branch(name);
    if (!branch) throw new RoomError('not_found', `There is no branch called ${name}.`);
    return branch;
  }

  /**
   * Write one change: all of it or none. Throws if it cannot stand as things
   * are here. It can still be rejected later, if a change made elsewhere at the
   * same time turns out to come first; the actor is then told through notices().
   */
  write(actor: ActorRef, ops: Op[], options: WriteOptions = {}): Written {
    const branch = options.branch ?? MAIN;
    if (options.key) {
      const first = this.state.keyed(actor, options.key);
      if (first) {
        const hash = options.hash;
        if (hash !== undefined && first.hash !== hash) throw new RoomError('key_reuse', 'That idempotency key was already used for a different request.', { first: first.tx });
        return { ...this.receipt(first.tx), replayed: true };
      }
    }
    if (!ops.length) throw new RoomError('invalid', 'Nothing to change.');
    const seen: Record<string, number> = {};
    for (const [writer, count] of this.admitted) if (writer !== this.journal.writer && count > 0) seen[writer] = count;
    const tx: Tx = {
      writer: this.journal.writer, n: this.journal.count + 1, clock: this.clock + 1, seen, ts: this.now(), actor, branch,
      ...(options.key ? { key: options.key } : {}), ...(options.hash ? { hash: options.hash } : {}), ...(options.reason ? { reason: options.reason } : {}),
      ops, ...(options.expect?.length ? { expect: options.expect } : {}),
    };
    const status = this.state.apply(tx);
    if (status.status !== 'applied') {
      this.state.forget(tx);
      throw refused(status);
    }
    try {
      this.journal.append(tx);
    } catch (error) {
      // Not written down, so it must not be part of the state either.
      this.state = new State();
      for (const kept of this.order) this.state.apply(kept);
      throw error;
    }
    this.order.push(tx);
    this.admitted.set(tx.writer, tx.n);
    this.clock = tx.clock;
    return this.receipt(txId(tx));
  }

  /** The branch as it would be after a change, without making the change. Throws if the change could not stand. */
  preview(actor: ActorRef, ops: Op[], options: WriteOptions = {}): BranchState {
    const tx: Tx = { writer: this.journal.writer, n: this.journal.count + 1, clock: this.clock + 1, seen: {}, ts: this.now(), actor, branch: options.branch ?? MAIN, ops, ...(options.expect?.length ? { expect: options.expect } : {}) };
    const { status, branch } = this.state.trial(tx);
    if (status.status !== 'applied' || !branch) throw refused(status);
    return branch;
  }

  private receipt(id: string): Written {
    const tx = this.state.txs.get(id);
    const records: Written['records'] = [];
    for (const op of tx?.ops ?? []) {
      if (op.op !== 'create' && op.op !== 'patch' && op.op !== 'delete') continue;
      const version = this.state.versionAt(op.id, id);
      if (version && !records.some((record) => record.id === op.id)) records.push({ id: op.id, type: version.type, rev: version.rev });
    }
    return { tx: id, snapshot: this.snapshot(), records };
  }

  // ---- snapshots ----

  /**
   * A name for everything this engine has taken in: the latest transactions
   * that nothing else follows. Any engine that has those can rebuild the same
   * state from it, whatever arrived later.
   */
  snapshot(): string {
    const last = new Map<string, Tx>();
    for (const [writer, count] of this.admitted) if (count > 0) last.set(writer, this.journal.byWriter.get(writer)![count - 1]!);
    const tips: string[] = [];
    for (const [writer, tx] of last) {
      let followed = false;
      for (const [other, tip] of last) if (other !== writer && (tip.seen?.[writer] ?? 0) >= tx.n) { followed = true; break; }
      if (!followed) tips.push(txId(tx));
    }
    return tips.sort().join('+') || 'empty';
  }

  /** The state as it was at a snapshot. */
  at(snapshot?: string | null): State {
    if (!snapshot || snapshot === this.snapshot()) return this.state;
    if (snapshot === 'empty') return new State();
    const kept = this.past.get(snapshot);
    if (kept) return kept;
    const upTo = new Map<string, number>();
    for (const tip of snapshot.split('+')) {
      const [writer, number] = tip.split('.');
      const tx = this.journal.byWriter.get(writer ?? '')?.[Number(number) - 1];
      if (!tx || (this.admitted.get(tx.writer) ?? 0) < tx.n) throw new RoomError('stale_input', `The snapshot ${snapshot} is not known here.`);
      upTo.set(tx.writer, Math.max(upTo.get(tx.writer) ?? 0, tx.n));
      for (const [other, count] of Object.entries(tx.seen ?? {})) upTo.set(other, Math.max(upTo.get(other) ?? 0, count));
    }
    const state = new State();
    for (const tx of this.order) if (tx.n <= (upTo.get(tx.writer) ?? 0)) state.apply(tx);
    if (this.past.size >= 6) this.past.delete(this.past.keys().next().value!);
    this.past.set(snapshot, state);
    return state;
  }

  // ---- what an actor has to be told ----

  /** Changes of this actor that were written here and then lost to a change made elsewhere at the same time. Each is given once. */
  notices(actor: ActorRef): Array<{ tx: string; code: string; message: string; detail?: unknown; ops: Op[]; reason?: string }> {
    const found = [];
    for (const tx of this.journal.byWriter.get(this.journal.writer) ?? []) {
      const id = txId(tx);
      if (tx.actor.id !== actor.id || this.told.has(id)) continue;
      const status = this.state.status.get(id);
      if (status?.status !== 'rejected') continue;
      this.told.add(id);
      found.push({ tx: id, code: status.code ?? 'conflict', message: status.message ?? '', ...(status.detail === undefined ? {} : { detail: status.detail }), ops: tx.ops, ...(tx.reason ? { reason: tx.reason } : {}) });
    }
    return found;
  }

  status(tx: string): TxStatus | undefined { return this.state.status.get(tx); }

  /** Every transaction in the order it counts, with what became of it. */
  log(): Array<{ tx: Tx; id: string; status: TxStatus }> {
    return this.order.map((tx) => ({ tx, id: txId(tx), status: this.state.status.get(txId(tx))! }));
  }

  history(id: string): Version[] { return this.state.history.get(id) ?? []; }
}

function refused(status: TxStatus): RoomError {
  const code = status.code === 'forbidden' ? 'forbidden' : status.code === 'leased' ? 'leased' : status.code === 'key_reuse' ? 'key_reuse' : status.code === 'invalid' ? 'invalid' : 'conflict';
  return new RoomError(code, status.message ?? 'That could not be done.', status.detail);
}

import { clearanceOf, maySee } from '../core/access.js';
import { DEFAULT_PROJECT_DIR, Engine, type EngineOptions, type Written } from '../core/engine.js';
import type { ActorRef, Clearance, Op } from '../core/journal.js';
import { mentions, type LinkView } from '../core/links.js';
import { END, Model } from '../core/model.js';
import type { Finding } from '../core/rules.js';
import { MAIN, type Version } from '../core/state.js';
import { hashOf, isObject, RoomError } from '../core/util.js';

/**
 * The engine's interface: a list of named operations that take and return
 * JSON. The review app, the HTTP API and the MCP server all go through it, so
 * they cannot differ in what they allow.
 */

export const API_VERSION = 1;

export type Schema = Record<string, unknown>;

export interface Operation {
  name: string;
  /** What it does, for whoever calls it. Says nothing about when to. */
  description: string;
  input: Schema;
  /** Changes the project. Takes an idempotency key. */
  writes?: boolean;
  /** May be called by an actor that sees only released prose. */
  reader?: boolean;
  run: (ctx: Ctx, input: Record<string, any>) => unknown;
}

export const str = (description: string, more: Schema = {}): Schema => ({ type: 'string', description, ...more });
export const num = (description: string): Schema => ({ type: 'number', description });
export const int = (description: string): Schema => ({ type: 'integer', description });
export const bool = (description: string): Schema => ({ type: 'boolean', description });
export const list = (items: Schema, description: string): Schema => ({ type: 'array', items, description });
export const strings = (description: string): Schema => list({ type: 'string' }, description);
export const object = (properties: Record<string, Schema>, required: string[] = [], description?: string): Schema => ({ type: 'object', properties, ...(required.length ? { required } : {}), ...(description ? { description } : {}) });
export const any = (description: string): Schema => ({ type: 'object', description, properties: {} });
export const PAGING = { cursor: str('Where to go on, from next_cursor of the answer before.'), limit: int('How many to return at most.') };
export const SNAPSHOT = str('A snapshot to read as of, from an earlier answer. Default: now.');

export class View {
  readonly clearance: Clearance;
  /** How far in the manuscript this actor may read; null for all of it. */
  private limit: { reading: number; block: number } | null = null;
  private seen = new Map<string, boolean>();

  constructor(readonly model: Model, readonly actor: ActorRef) {
    this.clearance = clearanceOf(actor);
    // A limit that cannot be found on this branch is a limit of nothing, never of everything.
    if (this.clearance !== 'full' && actor.through) {
      try { this.limit = model.readingPosition(actor.through); } catch { this.limit = { reading: -1, block: END }; }
    }
  }

  get full(): boolean { return this.clearance === 'full'; }

  /** Whether the actor may know of this record at all. A record that names a hidden one is hidden too. */
  sees(id: string | undefined | null): boolean {
    if (!id) return true;
    // While answers to a question are being collected, nobody sees anyone else's, whatever else they may see.
    if (id.startsWith('alternative_')) {
      const answer = this.model.get(id);
      if (answer?.type === 'alternative' && answer.madeBy.id !== this.actor.id && this.model.get(answer.data.round)?.data.state === 'collecting' && !this.actor.roles.some((role) => role === 'author' || role === 'coordinator')) return false;
    }
    if (this.full) return true;
    const known = this.seen.get(id);
    if (known !== undefined) return known;
    // Two records that name each other are each judged on their own; the circle itself hides nothing.
    this.seen.set(id, true);
    const version = this.model.get(id);
    let open = version !== undefined && this.record(version);
    if (open && version) open = related(version).every((other) => other === 'reader' || !this.model.get(other) || this.sees(other));
    this.seen.set(id, open);
    return open;
  }

  private record(version: Version): boolean {
    if (this.clearance === 'reader') return version.type === 'report' && version.madeBy.id === this.actor.id;
    if (version.type === 'scene' || version.type === 'revision') return this.text(version.type === 'scene' ? version.id : version.data.scene);
    if (version.type === 'link') return this.text(version.data.scene) && maySee(this.actor, version.data);
    // A contract is given through its scene, with what the actor may not see left out. A change or an approval holds whatever it changes.
    if (version.type === 'contract') return false;
    if (version.type === 'change' || version.type === 'approval' || version.type === 'usage') return version.madeBy.id === this.actor.id;
    return maySee(this.actor, version.data);
  }

  /** Whether the actor may read the prose of a scene. */
  text(scene: string): boolean {
    if (this.full) return true;
    const info = this.model.scene(scene);
    if (!info) return false;
    if (this.clearance === 'reader' && !this.model.published(scene)) return false;
    return !this.limit || info.index <= this.limit.reading;
  }

  /** The paragraphs of a scene that the actor may read. */
  blocksUpTo(scene: string): number {
    const info = this.model.scene(scene);
    if (!info || !this.text(scene)) return 0;
    return this.limit && info.index === this.limit.reading ? this.limit.block + 1 : END;
  }

  link(link: LinkView): boolean {
    if (this.full) return true;
    if (this.clearance === 'reader') return false;
    return this.text(link.scene) && this.sees(link.target) && ['who', 'from', 'to', 'item', 'place', 'audience'].every((key) => typeof link.detail[key] !== 'string' || link.detail[key] === 'reader' || this.sees(link.detail[key]));
  }

  finding(finding: Finding): boolean {
    if (this.full) return true;
    if (this.clearance === 'reader') return false;
    return finding.records.every((id) => this.sees(id)) && finding.evidence.every((one) => !one.scene || this.text(one.scene));
  }
}

export class Ctx {
  private writes = 0;
  readonly fixed: Model | null;

  constructor(readonly room: Room, readonly actor: ActorRef, readonly branch: string, readonly key: string | undefined, readonly hash: string | undefined, snapshot?: string) {
    this.fixed = snapshot && snapshot !== room.engine.snapshot() ? new Model(room.engine.at(snapshot), room.engine.at(snapshot).branch(branch) ?? fail(`There is no branch called ${branch} at that snapshot.`)) : null;
  }

  get engine(): Engine { return this.room.engine; }
  get now(): number { return this.room.engine.now(); }

  /** The project as it is now, or as it was at the snapshot the caller asked for. */
  get model(): Model { return this.fixed ?? new Model(this.engine.state, this.engine.branch(this.branch)); }
  get view(): View { return new View(this.model, this.actor); }
  get snapshot(): string { return this.engine.snapshot(); }

  write(ops: Op[], options: { reason?: string; expect?: Array<{ id: string; rev: string | null }> } = {}): Written {
    if (this.fixed) throw new RoomError('invalid', 'A snapshot of the past can be read, not changed.');
    this.writes += 1;
    return this.engine.write(this.actor, ops, { branch: this.branch, ...(this.key ? { key: `${this.key}#${this.writes}`, hash: this.hash } : {}), ...options });
  }

  /** A model of the branch as it would be after a change. */
  /** The story as it would be after a proposed change. */
  after(id: unknown): Model {
    const change = this.need(id, 'change');
    if (change.data.status !== 'proposed') throw new RoomError('invalid', `That change is ${String(change.data.status)}, and no longer a proposal.`);
    return this.preview(change.data.ops);
  }

  preview(ops: Op[]): Model {
    return new Model(this.engine.state, this.engine.preview(this.actor, ops, { branch: this.branch }));
  }

  /** Throws unless the actor may see the record. Says "not found" either way, so that nothing is learned from the difference. */
  need(id: unknown, type?: string): Version {
    const version = typeof id === 'string' ? this.model.get(id) : undefined;
    if (!version || (type && version.type !== type) || !this.view.sees(version.id)) throw new RoomError('not_found', `There is no ${type ?? 'record'} with the id ${String(id).slice(0, 80)}.`);
    return version;
  }
}

function fail(message: string): never { throw new RoomError('not_found', message); }

/** Every record another record names, whatever kind it is. Whoever may not see one of them is not shown the record. */
function related(version: Version): string[] {
  const data = version.data;
  const found = mentions(version).map((other) => other.id);
  const add = (...ids: unknown[]) => { for (const id of ids.flat()) if (typeof id === 'string' && id) found.push(id); };
  add(data.scene, data.about, data.round, data.chosen, data.change, data.assignment, data.parent, data.pov, data.location, data.present, data.remote, data.scope);
  if (Array.isArray(data.quotes)) add(data.quotes.map((quote: { scene?: string }) => quote?.scene));
  return found;
}

export interface CallOptions { branch?: string; key?: string }

export class Room {
  readonly engine: Engine;
  readonly ops = new Map<string, Operation>();
  private receipts = new Map<string, { hash: string; result: unknown }>();
  /** Answers that cost something to work out, by what they depend on. */
  readonly cache = new Map<string, unknown>();

  constructor(readonly dir: string, options: EngineOptions = {}) {
    this.engine = new Engine(dir, options);
  }

  add(...operations: Operation[]): this {
    for (const operation of operations) this.ops.set(operation.name, operation);
    return this;
  }

  /** Run one operation for one actor. Who the actor is was settled before this, never by `input`. */
  call(actor: ActorRef, name: string, input: unknown = {}, options: CallOptions = {}): any {
    const operation = this.ops.get(name);
    if (!operation) throw new RoomError('not_found', `There is no operation called ${name}.`);
    if (!isObject(input)) throw new RoomError('invalid', 'The input has to be an object.');
    // A field that is misspelled is passed over, and whoever sent it is told, or they would wonder.
    const fields = [...new Set([...Object.keys(operation.input.properties ?? {}), 'branch', 'idempotency_key', 'snapshot'])];
    const stray = Object.keys(input).filter((one) => !fields.includes(one)).map((one) => one.slice(0, 40));
    const passed = stray.length ? `Not a field of ${name}, and passed over: ${stray.join(', ')}. It takes: ${fields.join(', ')}.` : '';
    if (clearanceOf(actor) === 'reader' && !operation.reader) throw new RoomError('forbidden', 'A reader can read released prose and file reports, and nothing else.');
    this.engine.sync();
    const branch = typeof input.branch === 'string' && input.branch ? input.branch : options.branch ?? MAIN;
    const key = operation.writes ? options.key ?? (typeof input.idempotency_key === 'string' && input.idempotency_key ? input.idempotency_key : undefined) : undefined;
    const hash = key ? hashOf([name, branch, { ...input, idempotency_key: undefined }]) : undefined;
    if (key) {
      const at = `${actor.id}\n${key}`;
      const kept = this.receipts.get(at);
      if (kept) {
        if (kept.hash !== hash) throw new RoomError('key_reuse', 'That idempotency key was already used for a different request.');
        return kept.result;
      }
      // Done before this engine was started: the same answer in its plain form.
      const first = this.engine.state.keyed(actor, `${key}#1`);
      if (first) {
        if (first.hash !== hash) throw new RoomError('key_reuse', 'That idempotency key was already used for a different request.');
        const status = this.engine.status(first.tx);
        return { ok: status?.status === 'applied', replayed: true, tx: first.tx, snapshot: this.engine.snapshot(), records: (this.engine.state.txs.get(first.tx)?.ops ?? []).flatMap((op) => ('id' in op && op.op !== 'lease' && op.op !== 'release' ? [{ id: op.id }] : [])) };
      }
    }
    const ctx = new Ctx(this, actor, branch, key, hash, typeof input.snapshot === 'string' ? input.snapshot : undefined);
    let result: Record<string, unknown>;
    try { result = operation.run(ctx, input) as Record<string, unknown>; } catch (error) {
      if (passed && error instanceof RoomError) throw new RoomError(error.code, `${error.message} ${passed}`, error.detail);
      throw error;
    }
    if (passed) result = { ...result, ignored: passed };
    const notices = this.engine.notices(actor);
    const answer = notices.length ? { ...result, notices: notices.map((notice) => ({ ...notice, message: `A change you made did not last: ${notice.message} It was made at the same time as another change that came first. Nothing else of yours is affected; look at what changed and send it again if it still applies.` })) } : result;
    if (key) {
      if (this.receipts.size > 2000) this.receipts.delete(this.receipts.keys().next().value!);
      this.receipts.set(`${actor.id}\n${key}`, { hash: hash!, result: answer });
    }
    return answer;
  }

  /** The operations as tools: name, description and what they take. */
  catalog(): Array<{ name: string; description: string; inputSchema: Schema; writes: boolean }> {
    return [...this.ops.values()].map((operation) => ({ name: operation.name, description: operation.description, inputSchema: operation.input, writes: operation.writes === true }));
  }
}

export { DEFAULT_PROJECT_DIR };

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { randomWord, RoomError } from './util.js';

/**
 * The durable form of a project: a folder of append-only text files, one series
 * per writer. A writer is one running engine (an agent's instance, or the review
 * app). Nobody ever changes a file that another writer made, so copies of the
 * folder can be brought together by copying files, with nothing to merge. That is
 * what lets each agent of a Togetherness run work on its own copy.
 *
 * Each line of a file is one transaction. What the project holds is worked out by
 * reading every writer's transactions in one fixed order; see engine.ts.
 */

export type Role = 'author' | 'coordinator' | 'planner' | 'writer' | 'reviewer' | 'reader';
export type Clearance = 'full' | 'limited' | 'reader';

/** Who did something. Set by how the engine was started or by the token used, never by what a model sent. */
export interface ActorRef {
  id: string;
  name: string;
  kind: 'human' | 'agent' | 'system';
  roles: Role[];
  clearance?: Clearance;
  /** For an actor that may read only part of the manuscript: the last scene it may read. */
  through?: string;
}

export type Op =
  | { op: 'create'; type: string; id: string; data: Record<string, any> }
  | { op: 'patch'; id: string; set: Record<string, any>; base?: string | null }
  | { op: 'delete'; id: string; base?: string | null }
  | { op: 'branch'; name: string; from: string; note?: string }
  | { op: 'lease'; id: string; scope: string[]; until: number; assignment?: string }
  | { op: 'release'; id: string };

export interface Tx {
  writer: string;
  /** 1, 2, 3... for this writer. */
  n: number;
  /** Larger than that of every transaction the writer had seen. */
  clock: number;
  /** How many transactions of each other writer this one had taken in. */
  seen: Record<string, number>;
  ts: number;
  actor: ActorRef;
  branch: string;
  /** With the same key and content, a request is answered again and not done twice. */
  key?: string;
  /** What the request was, so that a key used again can be told from a key used twice. */
  hash?: string;
  reason?: string;
  ops: Op[];
  /** Records that must still be as they were read: their id and revision, or null if they must not exist. */
  expect?: Array<{ id: string; rev: string | null }>;
}

export const txId = (tx: { writer: string; n: number }): string => `${tx.writer}.${tx.n}`;

const FORMAT = 1;
const SEGMENT = /^([a-z0-9]{4,16})-(\d{4,})\.jsonl$/;
export const DEFAULT_SEGMENT_BYTES = 64 * 1024;
/** One transaction. Togetherness keeps text files of at most 512 KB. */
export const MAX_TX_BYTES = 300 * 1024;

type Mode = 'ours' | 'sealed' | 'other-key' | 'plain';
interface FileSeen { size: number; mtimeMs: number; lines: number; mode?: Mode }

class Seal {
  private key: Buffer;
  constructor(passphrase: string) {
    this.key = crypto.scryptSync(passphrase, 'writers-room/journal/v1', 32);
  }

  /** Shows that two engines have the same key without giving it away. */
  get check(): string {
    return crypto.createHmac('sha256', this.key).update('check').digest('hex').slice(0, 16);
  }

  close(text: string, about: string): string {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(about));
    const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
    return `~${Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64')}`;
  }

  open(line: string, about: string): string | null {
    if (!line.startsWith('~')) return null;
    try {
      const raw = Buffer.from(line.slice(1), 'base64');
      const decipher = crypto.createDecipheriv('aes-256-gcm', this.key, raw.subarray(0, 12));
      decipher.setAAD(Buffer.from(about));
      decipher.setAuthTag(raw.subarray(12, 28));
      return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
    } catch {
      return null;
    }
  }
}

export interface JournalOptions {
  /** Take up an earlier series of this writer again. Only for an engine that is the one user of its folder. */
  writer?: string;
  /** With a key the files cannot be read or forged by whoever else can reach the folder. */
  seal?: string;
  segmentBytes?: number;
}

export class Journal {
  readonly writer: string;
  /** Every writer's transactions without gaps, from the first. */
  readonly byWriter = new Map<string, Tx[]>();
  /** Files that could not be used, and why. */
  readonly problems = new Map<string, string>();
  private files = new Map<string, FileSeen>();
  /** Whether each file in the folder can be read with what this engine was given. */
  private modes = new Map<string, Mode>();
  /** This writer's own files as they should be, by number. */
  private own: string[][] = [];
  private ownBytes: number[] = [];
  private seal: Seal | null;
  private segmentBytes: number;
  /** Transactions that arrived before the ones they follow. */
  private waiting = new Map<string, Map<number, Tx>>();

  constructor(readonly dir: string, options: JournalOptions = {}) {
    this.seal = options.seal ? new Seal(options.seal) : null;
    this.segmentBytes = options.segmentBytes ?? DEFAULT_SEGMENT_BYTES;
    this.writer = options.writer ?? randomWord(8);
    if (!/^[a-z0-9]{4,16}$/.test(this.writer)) throw new RoomError('invalid', 'A writer id is 4 to 16 lower-case letters and digits.');
    this.scan();
    if (options.writer) this.resume();
  }

  get sealed(): boolean { return this.seal !== null; }

  exists(): boolean {
    return fs.existsSync(this.dir) && fs.readdirSync(this.dir).some((name) => SEGMENT.test(name));
  }

  /** Read what is new in the folder. Returns whether anything was. */
  scan(): boolean {
    let names: string[];
    try { names = fs.readdirSync(this.dir).filter((name) => SEGMENT.test(name)).sort(); } catch { return false; }
    let found = false;
    for (let segment = 1; segment <= this.own.length; segment += 1) {
      if (names.includes(`${this.writer}-${String(segment).padStart(4, '0')}.jsonl`)) continue;
      try { this.save(segment); } catch { this.ownBytes[segment - 1] = -1; }
    }
    this.modes.clear();
    for (const name of names) {
      const [, writer, number] = SEGMENT.exec(name)!;
      const file = path.join(this.dir, name);
      let stat: fs.Stats;
      try { stat = fs.statSync(file); } catch { continue; }
      const seen = this.files.get(name);
      if (seen && seen.size === stat.size && seen.mtimeMs === stat.mtimeMs) { if (seen.mode) this.modes.set(name, seen.mode); continue; }
      let text: string;
      try { text = fs.readFileSync(file, 'utf8'); } catch { continue; }
      const lines = text.split('\n');
      // The last piece is a line only once it has been ended.
      lines.pop();
      const segment = Number(number);
      if (writer === this.writer && this.own[segment - 1]) {
        // Somebody else changed a file of ours. It is put right at the next write.
        if (lines.join('\n') !== this.own[segment - 1]!.join('\n')) this.ownBytes[segment - 1] = -1;
        this.files.set(name, { size: stat.size, mtimeMs: stat.mtimeMs, lines: lines.length, mode: 'ours' });
        this.modes.set(name, 'ours');
        continue;
      }
      const from = seen && seen.lines <= lines.length ? seen.lines : 0;
      if (this.read(name, writer!, segment, lines, from)) found = true;
      const mode = this.modes.get(name);
      this.files.set(name, { size: stat.size, mtimeMs: stat.mtimeMs, lines: lines.length, ...(mode ? { mode } : {}) });
    }
    // One stray file must not lock everybody out. Only a folder in which nothing can be read is refused.
    const modes = [...this.modes.values()];
    const readable = modes.some((mode) => mode === 'ours');
    if (!readable && !this.seal && modes.includes('sealed')) throw new RoomError('sealed', 'This project is sealed. Start Writers Room with its key (--seal).');
    if (!readable && this.seal && modes.includes('other-key')) throw new RoomError('sealed', 'This project is sealed with another key.');
    return found;
  }

  private read(name: string, writer: string, segment: number, lines: string[], from: number): boolean {
    if (!lines.length) return false;
    let header: any;
    try { header = JSON.parse(lines[0]!); } catch { this.problems.set(name, 'It does not begin as a journal file does.'); return false; }
    if (header?.wr !== FORMAT || header.writer !== writer || header.segment !== segment) {
      this.problems.set(name, header?.wr > FORMAT ? 'It was written by a newer version of Writers Room.' : 'Its first line does not match its name.');
      return false;
    }
    if (header.sealed && !this.seal) {
      this.modes.set(name, 'sealed');
      this.problems.set(name, 'It is sealed, and this project was opened without a key, so it was left out.');
      return false;
    }
    if (header.sealed && header.check !== this.seal!.check) {
      this.modes.set(name, 'other-key');
      this.problems.set(name, 'It is sealed with another key, so it was left out.');
      return false;
    }
    if (!header.sealed && this.seal) {
      this.modes.set(name, 'plain');
      this.problems.set(name, 'It is not sealed, so it was left out. In a sealed project only sealed files count.');
      return false;
    }
    this.modes.set(name, 'ours');
    this.problems.delete(name);
    let found = false;
    for (let index = Math.max(1, from); index < lines.length; index += 1) {
      const line = lines[index]!;
      if (!line.trim()) continue;
      const plain = this.seal ? this.seal.open(line, `${writer}/${segment}`) : line;
      let tx: Tx;
      try { tx = JSON.parse(plain ?? ''); } catch { this.problems.set(name, `Line ${index + 1} could not be read and was left out, with all that follows it from this writer.`); continue; }
      if (typeof tx !== 'object' || tx === null || tx.writer !== writer || !Number.isInteger(tx.n) || tx.n < 1 || !Array.isArray(tx.ops) || tx.ops.some((op) => typeof op !== 'object' || op === null || typeof op.op !== 'string')
        || typeof tx.clock !== 'number' || typeof tx.ts !== 'number' || typeof tx.branch !== 'string' || typeof tx.actor !== 'object' || tx.actor === null || typeof tx.actor.id !== 'string' || !Array.isArray(tx.actor.roles) || (tx.seen !== undefined && (typeof tx.seen !== 'object' || tx.seen === null))) {
        this.problems.set(name, `Line ${index + 1} is not a transaction of this writer.`);
        continue;
      }
      if (this.take(tx)) found = true;
    }
    return found;
  }

  /** Keep a writer's transactions in order, holding back any that came before the one it follows. */
  private take(tx: Tx): boolean {
    const known = this.byWriter.get(tx.writer) ?? [];
    this.byWriter.set(tx.writer, known);
    if (tx.n <= known.length) return false;
    const waiting = this.waiting.get(tx.writer) ?? new Map<number, Tx>();
    this.waiting.set(tx.writer, waiting);
    waiting.set(tx.n, tx);
    let found = false;
    for (let next = waiting.get(known.length + 1); next; next = waiting.get(known.length + 1)) {
      waiting.delete(next.n);
      known.push(next);
      found = true;
    }
    return found;
  }

  /** Go on with this writer's own series as it is in the folder. */
  private resume(): void {
    const names = [...this.files.keys()].filter((name) => SEGMENT.exec(name)![1] === this.writer).sort();
    for (const name of names) {
      const lines = fs.readFileSync(path.join(this.dir, name), 'utf8').split('\n');
      lines.pop();
      const segment = Number(SEGMENT.exec(name)![2]);
      this.own[segment - 1] = lines;
      this.ownBytes[segment - 1] = Buffer.byteLength(lines.join('\n')) + 1;
    }
  }

  /** How many transactions this writer has written. */
  get count(): number { return this.byWriter.get(this.writer)?.length ?? 0; }

  /** Add a transaction of this writer and save it. If it cannot be saved, it was never added. */
  append(tx: Tx): void {
    if (tx.writer !== this.writer || tx.n !== this.count + 1) throw new Error('A transaction out of turn.');
    const plain = JSON.stringify(tx);
    if (Buffer.byteLength(plain) > MAX_TX_BYTES) throw new RoomError('too_large', 'That is too much for one change. Send it in parts.');
    const opened = this.own.length === 0 || this.ownBytes[this.own.length - 1]! + Buffer.byteLength(plain) > this.segmentBytes;
    const segment = this.own.length + (opened ? 1 : 0);
    if (opened) {
      const header = JSON.stringify({ wr: FORMAT, writer: this.writer, segment, ...(this.seal ? { sealed: true, check: this.seal.check } : {}) });
      this.own.push([header]);
      this.ownBytes.push(Buffer.byteLength(header) + 1);
    }
    this.own[segment - 1]!.push(this.seal ? this.seal.close(plain, `${this.writer}/${segment}`) : plain);
    try {
      this.save(segment);
    } catch (error) {
      this.own[segment - 1]!.pop();
      if (opened) { this.own.pop(); this.ownBytes.pop(); }
      throw error;
    }
    const known = this.byWriter.get(this.writer) ?? [];
    this.byWriter.set(this.writer, known);
    known.push(tx);
    // Any of ours that somebody else changed or removed.
    for (let other = 1; other < segment; other += 1) if (this.ownBytes[other - 1] === -1) this.save(other);
  }

  private save(segment: number): void {
    fs.mkdirSync(this.dir, { recursive: true });
    const name = `${this.writer}-${String(segment).padStart(4, '0')}.jsonl`;
    const file = path.join(this.dir, name);
    const text = `${this.own[segment - 1]!.join('\n')}\n`;
    // Whoever copies the folder meanwhile gets the old file or the new one, never half of one.
    const temp = `${file}.${process.pid}.tmp`;
    try {
      fs.writeFileSync(temp, text);
      fs.renameSync(temp, file);
    } catch {
      // On Windows a file that somebody is reading cannot be replaced. It can still be written.
      fs.writeFileSync(file, text);
      fs.rmSync(temp, { force: true });
    }
    this.ownBytes[segment - 1] = Buffer.byteLength(text);
    const stat = fs.statSync(file);
    this.files.set(name, { size: stat.size, mtimeMs: stat.mtimeMs, lines: this.own[segment - 1]!.length });
  }

  /** Every file of the journal with its content, for a package of the whole project. */
  files_(): Array<{ name: string; text: string }> {
    return [...this.files.keys()].sort().map((name) => ({ name, text: fs.readFileSync(path.join(this.dir, name), 'utf8') }));
  }
}

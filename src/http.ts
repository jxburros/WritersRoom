import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openRoom } from './api/index.js';
import { API_VERSION, type Room } from './api/room.js';
import { ROLES } from './core/access.js';
import type { ActorRef, Role } from './core/journal.js';
import { RoomError, type ErrorCode } from './core/util.js';
import { VERSION } from './mcp.js';
import { pack } from './package.js';

/**
 * The review app's server, and the same operations as a JSON API for agents
 * that are not started by Togetherness. It listens on this computer only.
 *
 * Every request carries a token. The token says who the caller is and what it
 * may do; nothing in the request body can.
 */

const STATUS: Record<ErrorCode | 'internal', number> = {
  invalid: 400, not_found: 404, forbidden: 403, missing_authority: 403, conflict: 409, stale_input: 409, key_reuse: 409, leased: 409, invalid_anchor: 422, unresolved_gate: 422, budget_exhausted: 429, too_large: 413, sealed: 423, internal: 500,
};
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.png': 'image/png', '.ico': 'image/x-icon' };
const MAX_BODY = 8 * 1024 * 1024;

export interface ServeOptions { port?: number; host?: string; open?: boolean; author: ActorRef; seal?: string; segmentBytes?: number; tokens?: string; quiet?: boolean; now?: () => number }
export interface Served { url: string; port: number; token: string; room: Room; close: () => Promise<void> }

/** Where this user's own settings for a folder are kept: not in the folder, which may be copied or shared. */
function stateFile(dir: string): string {
  const base = process.platform === 'win32' ? path.join(process.env.LOCALAPPDATA ?? os.homedir(), 'WritersRoom') : path.join(process.env.XDG_STATE_HOME ?? path.join(os.homedir(), '.local', 'state'), 'writers-room');
  return path.join(base, `${crypto.createHash('sha256').update(dir).digest('hex').slice(0, 24)}.json`);
}

/**
 * The app keeps one series of journal files per folder for as long as it is the
 * only one running there, so that a year of use does not leave a file per day.
 */
function writerFor(dir: string): { writer?: string; token: string; keep: (writer: string) => void; release: () => void } {
  const file = stateFile(fs.existsSync(dir) ? fs.realpathSync(dir) : dir);
  let state: { writer?: string; pid?: number; token?: string } = {};
  try { state = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { /* first time here */ }
  let alive = false;
  if (state.pid && state.pid !== process.pid) try { process.kill(state.pid, 0); alive = true; } catch { /* that one has ended */ }
  // The app's key is this user's alone: kept where only they can read it, and the same from one start to the next, so that an open page keeps working.
  const token = typeof state.token === 'string' && state.token.length >= 24 ? state.token : crypto.randomBytes(24).toString('base64url');
  const save = (next: { writer?: string; pid?: number }) => { try { fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); fs.writeFileSync(file, JSON.stringify({ ...next, token }), { mode: 0o600 }); fs.chmodSync(file, 0o600); } catch { /* then every start begins a new series */ } };
  return {
    ...(state.writer && !alive ? { writer: state.writer } : {}), token,
    keep: (writer) => { if (!alive) save({ writer, pid: process.pid }); },
    release: () => { if (!alive) save({ writer: state.writer }); },
  };
}

function readTokens(file: string | undefined): Map<string, ActorRef> {
  const tokens = new Map<string, ActorRef>();
  if (!file) return tokens;
  const given = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const one of Array.isArray(given) ? given : []) {
    if (typeof one?.token !== 'string' || one.token.length < 16 || typeof one.name !== 'string') throw new RoomError('invalid', 'Each entry of the tokens file needs a name and a token of at least 16 characters.');
    const roles = (Array.isArray(one.roles) ? one.roles : ['writer']).filter((role: Role) => ROLES.includes(role));
    if (!roles.length) throw new RoomError('invalid', `${one.name} in the tokens file has no role that exists. The roles: ${ROLES.join(', ')}.`);
    if (one.clearance !== undefined && !['full', 'limited', 'reader'].includes(one.clearance)) throw new RoomError('invalid', `${one.name} in the tokens file has a clearance that does not exist. It is full, limited or reader.`);
    tokens.set(one.token, { id: `${one.kind === 'human' ? 'person' : 'agent'}-${one.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`, name: one.name, kind: one.kind === 'human' ? 'human' : 'agent', roles, ...(one.clearance ? { clearance: one.clearance } : {}), ...(one.through ? { through: one.through } : {}) });
  }
  return tokens;
}

function local(host: string | undefined): boolean {
  const name = (host ?? '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return name === '127.0.0.1' || name === 'localhost' || name === '::1';
}

export async function serve(dir: string, options: ServeOptions): Promise<Served> {
  const kept = writerFor(dir);
  let room: Room;
  try {
    room = openRoom(dir, { ...(options.seal ? { seal: options.seal } : {}), ...(options.segmentBytes ? { segmentBytes: options.segmentBytes } : {}), ...(kept.writer ? { writer: kept.writer } : {}), ...(options.now ? { now: options.now } : {}) });
  } catch (error) {
    if (!kept.writer || (error instanceof RoomError && error.code === 'sealed')) throw error;
    room = openRoom(dir, { ...(options.seal ? { seal: options.seal } : {}), ...(options.now ? { now: options.now } : {}) });
  }
  kept.keep(room.engine.journal.writer);
  const { token } = kept;
  const tokens = readTokens(options.tokens);
  tokens.set(token, options.author);
  const web = path.join(path.dirname(fileURLToPath(import.meta.url)), 'web');
  const host = options.host ?? '127.0.0.1';

  const send = (res: http.ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) => {
    const text = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', ...headers });
    res.end(text);
  };

  const server = http.createServer((req, res) => {
    // Whatever a request looks like, it gets an answer and the app goes on.
    try { handle(req, res); } catch (error) {
      if (!options.quiet) console.error(error);
      if (!res.headersSent) send(res, 400, { ok: false, error: { code: 'invalid', message: 'That request could not be read.' } }); else res.end();
    }
  });
  const handle = (req: http.IncomingMessage, res: http.ServerResponse): void => {
    const url = new URL((req.url ?? '/').replace(/^\/+/, '/'), 'http://local');
    // A page from somewhere else must not be able to reach this through the browser.
    if (host === '127.0.0.1' && !local(req.headers.host)) { send(res, 403, { ok: false, error: { code: 'forbidden', message: 'Open the app at the address it was started on.' } }); return; }
    const origin = req.headers.origin;
    let from = '';
    try { from = origin ? new URL(origin).host : ''; } catch { from = 'elsewhere'; }
    if (origin && !local(from)) { send(res, 403, { ok: false, error: { code: 'forbidden', message: 'Not from another site.' } }); return; }

    if (url.pathname === '/session' && req.method === 'GET') {
      // Who the caller is, for a caller that has a key. The key itself is never given out here: any program on this computer could ask.
      const actor = tokens.get(/^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1] ?? '');
      if (!actor) { send(res, 401, { ok: false, error: { code: 'forbidden', message: 'A key is needed. Open the app from the address shown where it was started.' } }); return; }
      send(res, 200, { you: actor, version: VERSION, api: API_VERSION, folder: dir });
      return;
    }
    if (url.pathname.startsWith('/api/')) {
      const given = /^Bearer (.+)$/.exec(req.headers.authorization ?? '')?.[1];
      const actor = given ? tokens.get(given) : undefined;
      if (!actor) { send(res, 401, { ok: false, error: { code: 'forbidden', message: 'A token is needed.' } }); return; }
      const name = /^\/api\/v1\/([a-z_]+)$/.exec(url.pathname)?.[1];
      if (url.pathname === '/api/v1/' || url.pathname === '/api/v1') { send(res, 200, { api: API_VERSION, version: VERSION, you: { name: actor.name, roles: actor.roles }, operations: room.catalog() }); return; }
      if (name === 'package' && req.method === 'GET') {
        if (!actor.roles.includes('author')) { send(res, 403, { ok: false, error: { code: 'forbidden', message: 'Only the author can take the whole project away.' } }); return; }
        send(res, 200, pack(dir), { 'Content-Disposition': 'attachment; filename="writers-room-package.json"' });
        return;
      }
      if (name === 'head' && req.method === 'GET') { room.engine.sync(); send(res, 200, { snapshot: room.engine.snapshot() }); return; }
      if (!name || req.method !== 'POST') { send(res, 404, { ok: false, error: { code: 'not_found', message: 'There is no such operation. GET /api/v1/ lists them.' } }); return; }
      const chunks: Buffer[] = [];
      let size = 0;
      req.on('data', (chunk: Buffer) => { size += chunk.length; if (size <= MAX_BODY) chunks.push(chunk); });
      req.on('end', () => {
        if (size > MAX_BODY) { send(res, 413, { ok: false, error: { code: 'too_large', message: 'That is too much for one request.' } }); return; }
        try {
          const text = Buffer.concat(chunks).toString('utf8');
          const input = text.trim() ? JSON.parse(text) : {};
          const key = req.headers['idempotency-key'];
          const result = room.call(actor, name, input, { ...(typeof key === 'string' && key ? { key } : {}) });
          send(res, 200, { ok: true, ...(result as object) });
        } catch (error) {
          if (error instanceof RoomError) send(res, STATUS[error.code] ?? 400, { ok: false, error: { code: error.code, message: error.message, ...(error.detail === undefined ? {} : { detail: error.detail }) } });
          else if (error instanceof SyntaxError) send(res, 400, { ok: false, error: { code: 'invalid', message: 'The body is not JSON.' } });
          else { if (!options.quiet) console.error(error); send(res, 500, { ok: false, error: { code: 'internal', message: error instanceof Error ? error.message : 'Something went wrong.' } }); }
        }
      });
      return;
    }
    // The app itself.
    let decoded = '';
    try { decoded = decodeURIComponent(url.pathname); } catch { decoded = ''; }
    const wanted = path.normalize(decoded).replace(/^([/\\])+/, '');
    let file = path.join(web, wanted);
    if (!file.startsWith(web) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(web, 'index.html');
    if (!fs.existsSync(file)) { send(res, 200, '<!doctype html><title>Writers Room</title><p>The app has not been built yet. Run <code>npm run build</code>. The API is at <code>/api/v1/</code>.', { 'Content-Type': 'text/html; charset=utf-8' }); return; }
    send(res, 200, fs.readFileSync(file), { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'Cache-Control': file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'no-store', 'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'" });
  };

  const port = await new Promise<number>((resolve, reject) => {
    server.once('error', reject);
    server.listen(options.port ?? Number(process.env.WRITERS_ROOM_PORT ?? 47350), host, () => resolve((server.address() as { port: number }).port));
  });
  const url = `http://${host === '0.0.0.0' ? '127.0.0.1' : host}:${port}/`;
  // The address to open carries the key. The page keeps it and takes it out of the address bar.
  const door = `${url}?key=${token}`;
  if (!options.quiet) console.log(`Writers Room is open. Use this address, which carries your key:\n  ${door}\nProject folder: ${dir}\nPress Ctrl+C to stop.`);
  if (options.open) {
    const [command, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', door]] : process.platform === 'darwin' ? ['open', [door]] : ['xdg-open', [door]];
    execFile(command!, args as string[], () => undefined);
  }
  const close = () => new Promise<void>((resolve) => { kept.release(); server.close(() => resolve()); server.closeAllConnections(); });
  process.once('SIGINT', () => { void close().then(() => process.exit(0)); });
  return { url, port, token, room, close };
}

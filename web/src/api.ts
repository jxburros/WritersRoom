import { useEffect, useRef, useState, useSyncExternalStore } from 'react';

/**
 * The one way the app talks to the engine. The token comes from /session once;
 * who the caller is and what they may do is decided there, never here.
 */

export interface Session { token: string; you: { id: string; name: string; kind: string; roles: string[] }; version: string; api: string; folder: string }

export class ApiError extends Error {
  code: string;
  detail: any;
  status: number;
  constructor(code: string, message: string, detail?: unknown, status = 0) {
    super(message);
    this.code = code;
    this.detail = detail;
    this.status = status;
  }
}

let session: Promise<Session> | null = null;

const KEY = 'writers-room-key';

/** The key comes in the address the app is opened with. It is kept for this browser and taken out of the address bar. */
function keyFromAddress(): string {
  const params = new URLSearchParams(location.search);
  const given = params.get('key');
  if (given) {
    try { localStorage.setItem(KEY, given); } catch { /* then it lasts as long as the page */ }
    params.delete('key');
    history.replaceState(null, '', `${location.pathname}${params.size ? `?${params}` : ''}${location.hash}`);
    return given;
  }
  try { return localStorage.getItem(KEY) ?? ''; } catch { return ''; }
}

export function getSession(): Promise<Session> {
  if (!session) {
    const token = keyFromAddress();
    session = fetch('/session', { cache: 'no-store', headers: token ? { Authorization: `Bearer ${token}` } : {} }).then(async (res) => {
      if (!res.ok) throw new ApiError('forbidden', 'The app has no key for this project, or an old one. Open it from the address shown where Writers Room was started; that address carries the key.', undefined, res.status);
      return { ...((await res.json()) as Omit<Session, 'token'>), token };
    });
    // A failed sign-in may be tried again.
    session.catch(() => { session = null; });
  }
  return session;
}

// ---- the branch in use ----

let branch = 'main';
export const getBranch = (): string => branch;
export function setBranch(name: string): void { branch = name || 'main'; }

// ---- what the project looks like now ----

/**
 * The snapshot id changes with every change to the project, also those made by
 * agents elsewhere. Views read it and fetch again when it moves.
 */
let snapshot = '';
const listeners = new Set<() => void>();
const notify = (): void => { for (const listener of listeners) listener(); };

export function useSnapshot(): string {
  return useSyncExternalStore((listener) => { listeners.add(listener); return () => listeners.delete(listener); }, () => snapshot);
}

async function headers(extra: Record<string, string> = {}): Promise<Record<string, string>> {
  const { token } = await getSession();
  return { Authorization: `Bearer ${token}`, ...extra };
}

export async function pollHead(): Promise<void> {
  try {
    const res = await fetch('/api/v1/head', { headers: await headers(), cache: 'no-store' });
    if (!res.ok) return;
    const body = (await res.json()) as { snapshot?: string };
    if (body.snapshot && body.snapshot !== snapshot) { snapshot = body.snapshot; notify(); }
  } catch { /* the engine is away for a moment; the next poll tries again */ }
}

let polling = false;
export function startPolling(everyMs = 4000): void {
  if (polling) return;
  polling = true;
  void pollHead();
  window.setInterval(() => { if (!document.hidden) void pollHead(); }, everyMs);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void pollHead(); });
}

// ---- notices ----

export interface Notice { id: number; kind: 'info' | 'error' | 'done'; text: string }
let notices: Notice[] = [];
let noticeId = 0;
const noticeListeners = new Set<() => void>();

export function say(text: string, kind: Notice['kind'] = 'info'): void {
  const id = (noticeId += 1);
  notices = [...notices, { id, kind, text }];
  for (const listener of noticeListeners) listener();
  window.setTimeout(() => dismiss(id), kind === 'error' ? 12000 : 6000);
}

export function dismiss(id: number): void {
  notices = notices.filter((one) => one.id !== id);
  for (const listener of noticeListeners) listener();
}

export function useNotices(): Notice[] {
  return useSyncExternalStore((listener) => { noticeListeners.add(listener); return () => noticeListeners.delete(listener); }, () => notices);
}

// ---- calls ----

async function post<T>(operation: string, input: Record<string, unknown>, key?: string): Promise<T> {
  const body = JSON.stringify(branch !== 'main' && input.branch === undefined ? { ...input, branch } : input);
  let res: Response;
  try {
    res = await fetch(`/api/v1/${operation}`, { method: 'POST', headers: await headers({ 'Content-Type': 'application/json', ...(key ? { 'Idempotency-Key': key } : {}) }), body });
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError('offline', 'The engine did not answer. Check that Writers Room is still running.');
  }
  let answer: any = null;
  try { answer = await res.json(); } catch { /* not JSON */ }
  if (!res.ok || !answer || answer.ok === false) {
    const error = answer?.error ?? {};
    throw new ApiError(error.code ?? 'internal', error.message ?? `The engine answered ${res.status}.`, error.detail, res.status);
  }
  for (const notice of Array.isArray(answer.notices) ? answer.notices : []) if (notice?.message) say(String(notice.message), 'error');
  return answer as T;
}

/** Read something. */
export function call<T = any>(operation: string, input: Record<string, unknown> = {}): Promise<T> {
  return post<T>(operation, input);
}

/**
 * Change something. Every change carries a key, so that sending it again after
 * a lost answer makes it once and not twice.
 */
export async function write<T = any>(operation: string, input: Record<string, unknown> = {}): Promise<T> {
  const key = typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  let answer: T;
  try {
    answer = await post<T>(operation, input, key);
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== 'offline') {
      // A refused change may still have left something behind, such as a kept draft.
      void pollHead();
      throw error;
    }
    answer = await post<T>(operation, input, key);
  }
  const made = (answer as { snapshot?: string }).snapshot;
  if (made && made !== snapshot) { snapshot = made; notify(); } else void pollHead();
  return answer;
}

export async function downloadPackage(): Promise<Blob> {
  const res = await fetch('/api/v1/package', { headers: await headers(), cache: 'no-store' });
  if (!res.ok) {
    let message = `The engine answered ${res.status}.`;
    try { message = (await res.json()).error?.message ?? message; } catch { /* keep the plain one */ }
    throw new ApiError('forbidden', message, undefined, res.status);
  }
  return res.blob();
}

// ---- loading in a view ----

export interface Loaded<T> { data: T | undefined; error: ApiError | undefined; loading: boolean; reload: () => void }

/**
 * Fetches for a view and fetches again when the project changes. `key` names
 * what is shown: when it changes the old answer is dropped, when only the
 * snapshot moves the old answer stays on screen until the new one is there.
 */
export function useLoad<T>(key: string | null, fetcher: () => Promise<T>): Loaded<T> {
  const snap = useSnapshot();
  const [state, setState] = useState<{ key: string | null; data?: T; error?: ApiError }>({ key });
  const [again, setAgain] = useState(0);
  const [loading, setLoading] = useState(false);
  const latest = useRef(fetcher);
  latest.current = fetcher;
  const scoped = key === null ? null : `${branch}\n${key}`;
  useEffect(() => {
    if (scoped === null) return;
    let live = true;
    setLoading(true);
    latest.current().then(
      (data) => { if (live) { setState({ key: scoped, data }); setLoading(false); } },
      (error) => { if (live) { setState((old) => ({ key: scoped, ...(old.key === scoped && old.data !== undefined ? { data: old.data } : {}), error: error instanceof ApiError ? error : new ApiError('internal', String(error?.message ?? error)) })); setLoading(false); } },
    );
    return () => { live = false; };
  }, [scoped, snap, again]);
  const current = state.key === scoped;
  return { data: current ? state.data : undefined, error: current ? state.error : undefined, loading: loading || (!current && scoped !== null), reload: () => setAgain((n) => n + 1) };
}

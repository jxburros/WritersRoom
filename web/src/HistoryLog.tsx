import { useState } from 'react';
import { call, useLoad } from './api';
import { when } from './lib';
import { ErrorNote, Loading, StateTag, useAction } from './ui';

interface Change { tx: string; at: number; by: string; branch: string; status: string; code?: string; message?: string; reason?: string; changes: string[] }
interface Page { changes: Change[]; total: number; next_cursor?: string }

/** Every change to the project, newest first: who, when, why and what it touched. */
export function HistoryLog() {
  const first = useLoad<Page>('log', () => call('get_history', { limit: 50 }));
  const [older, setOlder] = useState<Change[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const more = useAction();
  const next = cursor ?? first.data?.next_cursor;
  // New changes push the older ones down a page, so a row may come twice; each is shown once.
  const seen = new Set<string>();
  const rows = [...(first.data?.changes ?? []), ...older].filter((row) => (seen.has(row.tx) ? false : (seen.add(row.tx), true)));
  const loadMore = () => more.run(async () => {
    const page = await call<Page>('get_history', { limit: 50, cursor: next });
    setOlder((old) => [...old, ...page.changes]);
    setCursor(page.next_cursor ?? '');
  });
  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>History</h1>
          <p className="lede">Every change to the project, newest first. Nothing is rewritten; a change that could not stand is kept and marked.</p>
        </div>
      </header>
      <ErrorNote error={first.error} onRetry={first.reload} />
      {!first.data && !first.error ? <Loading /> : null}
      {first.data ? (
        <table className="table history">
          <thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">Why</th><th scope="col">What it touched</th><th scope="col">Standing</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.tx}>
                <td className="nowrap">{when(row.at)}</td>
                <td>{row.by}{row.branch !== 'main' ? <span className="block small muted">on {row.branch}</span> : null}</td>
                <td>{row.reason ?? <span className="muted">No reason given.</span>}{row.message ? <span className="block small">{row.message}</span> : null}</td>
                <td className="small mono">{row.changes.join(', ')}</td>
                <td><StateTag state={row.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : null}
      {first.data && next ? <p><button className="btn small" disabled={more.busy} onClick={() => void loadMore()}>Show older changes</button> <span className="small muted">{rows.length} of {first.data.total}</span></p> : null}
      <ErrorNote error={more.error} />
    </main>
  );
}

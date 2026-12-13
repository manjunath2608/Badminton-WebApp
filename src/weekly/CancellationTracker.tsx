import { useMemo, useState } from 'react';
import { cancellationsByPlayer, cancellationLabels, cancellationWindow } from './cancellations';
import type { Ledger } from './finance';
import { ScrollableList } from './ScrollableList';

const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', dateStyle: 'medium', timeStyle: 'short' });

const day = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', dateStyle: 'medium' });

export function CancellationTracker({ ledger, error, now }: { ledger: Ledger | null; error: string; now: number }) {
  const [search, setSearch] = useState('');
  const [months, setMonths] = useState<3 | 6>(3);
  const windows = useMemo(() => ([3, 6] as const).map(length => {
    const period = cancellationWindow(now, length);
    const rows = cancellationsByPlayer(ledger?.history, period);
    const total = rows.reduce((count, row) => count + row.events.length, 0);
    return { length, from: period.from, rows, total };
  }), [ledger?.history, now]);
  const { rows: players, from } = windows[months === 3 ? 0 : 1];
  const filtered = players.filter(p => p.name.toLocaleLowerCase('sv').includes(search.trim().toLocaleLowerCase('sv')));
  return (
    <section className="wk-panel wk-cancellations" aria-label="Booking cancellations">
      <header className="wk-analytics-head">
        <div>
          <h2>Booking cancellations</h2>
          <p className="wk-sub" aria-live="polite">{day.format(from)} – {day.format(now)} · Stockholm</p>
        </div>
        <div className="wk-analytics-period" role="group" aria-label="Cancellation period">
          {windows.map(period => (
            <button key={period.length} type="button" aria-pressed={months === period.length}
              onClick={() => setMonths(period.length)}>
              Last {period.length} months{' '}
              {ledger && !error && <span className="wk-cancel-count">{period.total}</span>}
            </button>
          ))}
        </div>
      </header>
      {error ? <p role="alert">{error}</p> : !ledger ? <p role="status">Loading cancellations…</p> : players.length === 0
        ? <p>No recorded cancellations in this period.</p>
        : <>
          <input type="search" aria-label="Find a player in cancellations" placeholder="Find a player" value={search} onChange={e => setSearch(e.target.value)} />
          <ScrollableList key={months} label="Cancellations by player" items={filtered} renderItem={p => (
            <li key={p.name}>
              <details>
                <summary><strong>{p.name} <small>({p.events.length})</small></strong><span>{p.player} user · {p.latePlayer} late · {p.admin} admin</span></summary>
                <ol>{p.events.map(e => <li key={e.id}>
                  <strong>{e.venue} · {date.format(e.start)}</strong>
                  <span>{cancellationLabels[e.reason]} · {e.at >= e.start ? 'At or after start' : e.notice === 'early' ? '24h or more' : 'Under 24h'}</span>
                  <small>Cancelled {date.format(e.at)} (Stockholm)</small>
                </li>)}</ol>
              </details>
            </li>
          )} />
          {!filtered.length && <p>No matching players.</p>}
        </>}
      <small>Late counts user cancellations with less than 24 hours’ notice, including after the start. Earlier removals without a recorded reason are excluded.</small>
    </section>
  );
}

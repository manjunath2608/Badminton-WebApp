import { useMemo, useState } from 'react';
import { cancellationsByPlayer, cancellationLabels } from './cancellations';
import type { Ledger } from './finance';
import { ScrollableList } from './ScrollableList';

const date = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', dateStyle: 'medium', timeStyle: 'short' });

export function CancellationTracker({ ledger, error }: { ledger: Ledger | null; error: string }) {
  const [search, setSearch] = useState('');
  const players = useMemo(() => cancellationsByPlayer(ledger?.history), [ledger?.history]);
  const filtered = players.filter(p => p.name.toLocaleLowerCase('sv').includes(search.trim().toLocaleLowerCase('sv')));
  return (
    <section className="wk-panel wk-cancellations" aria-label="Booking cancellations">
      <h2>Booking cancellations</h2>
      <p className="wk-sub">Booked places only. Select a player to see who cancelled and how much notice they gave.</p>
      {error ? <p role="alert">{error}</p> : !ledger ? <p role="status">Loading cancellations…</p> : players.length === 0
        ? <p>No cancellations with a recorded reason yet.</p>
        : <>
          <input type="search" aria-label="Find a player in cancellations" placeholder="Find a player" value={search} onChange={e => setSearch(e.target.value)} />
          <ScrollableList label="Cancellations by player" items={filtered} renderItem={p => (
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

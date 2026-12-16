import { useState } from 'react';
import type { Sessions } from './schedule';
import { insightDate, type InsightGame } from './sessionInsights';
import type { ShuttleLog } from './useShuttleLog';
import { ScrollableList } from './ScrollableList';
import { ShuttleButton } from './ShuttleButton';

export function ShuttleStats({ games, sessions, log }: {
  games: InsightGame[]; sessions: Sessions; log: ShuttleLog;
}) {
  const [missingOnly, setMissingOnly] = useState(false);
  const { usage, error } = log;
  if (error) return <p role="alert">{error}</p>;
  if (!usage) return <p role="status">Loading shuttle counts…</p>;
  if (!games.length) return <p>No completed sessions in this period.</p>;
  const completed = games.filter(game => usage[game.id] !== undefined);
  const total = completed.reduce((sum, game) => sum + usage[game.id], 0);
  const peak = Math.max(1, ...completed.map(game => usage[game.id]));
  const average = completed.length ? (total / completed.length).toFixed(1) : '—';
  const rows = games.filter(game => !missingOnly || usage[game.id] === undefined).reverse();
  return (
    <section className="wk-panel wk-shuttle-report" aria-label="Shuttle use">
      <div className="wk-shuttle-summary">
        <div><span>Shuttles used</span><strong>{completed.length ? total : '—'}</strong></div>
        <div><span>Per logged session</span><strong>{average}</strong></div>
        <div><span>Sessions logged</span><strong>{completed.length} / {games.length}</strong></div>
      </div>
      <header>
        <div>
          <h3>Shuttles by session</h3>
          <p>Completed games only. Missing counts are excluded from the average.</p>
        </div>
        <label><input type="checkbox" checked={missingOnly} onChange={e => setMissingOnly(e.target.checked)} /> Missing only</label>
      </header>
      {!rows.length ? <p role="status">Every session in this period has a count.</p> :
        <ScrollableList items={rows} label="Shuttle counts" renderItem={game => (
          <li key={game.id}>
            <div><strong>{game.venue}</strong><small>{insightDate(game.startsAt, true)} · {game.startsAt.slice(11)}</small></div>
            <span className="wk-shuttle-track" aria-hidden="true" data-missing={usage[game.id] === undefined}>
              <i style={{ width: (usage[game.id] ?? 0) / peak * 100 + '%' }} />
            </span>
            <ShuttleButton id={game.id} session={sessions[game.id]} log={log} compact />
          </li>
        )} />}
    </section>
  );
}

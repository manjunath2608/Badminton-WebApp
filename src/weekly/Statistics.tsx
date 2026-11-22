import { Medal } from 'lucide-react';
import { playerNames, type Sessions } from './schedule';
import {
  activityWindowSize,
  sessionDate,
  tiers,
  type RecentActivity,
  type Stats,
} from './club';

export function Leaderboard({
  activity,
  onShowAll,
}: {
  activity: RecentActivity;
  onShowAll?: () => void;
}) {
  const { window: sessions, ranked } = activity;
  const count = sessions.length;
  const entries = onShowAll ? ranked.slice(0, 5) : ranked;
  const formatDate = (s: Sessions[string]) =>
    sessionDate(s, { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <section className="wk-panel">
      <div className="wk-section-title">
        <h2>Most active players</h2>
        <Medal size={19} />
      </div>
      <p className="wk-sub">
        Signups across the last {activityWindowSize} completed sessions at all
        venues.
      </p>
      {count > 0 ? (
        <details className="wk-activity-window">
          <summary>
            {count} of {activityWindowSize} sessions ·{' '}
            {formatDate(sessions[count - 1][1])} – {formatDate(sessions[0][1])}
          </summary>
          <ul>
            {sessions.map(([id, s]) => (
              <li key={id}>
                <span>
                  {formatDate(s)} · {s.startsAt.slice(11)}
                </span>
                <strong>{s.venue}</strong>
              </li>
            ))}
          </ul>
        </details>
      ) : (
        <p className="wk-sub">
          The ranking starts when the first recorded session ends.
        </p>
      )}
      {count > 0 && !entries.length && (
        <p>No signups recorded in these sessions.</p>
      )}
      <ol className="wk-leaders">
        {entries.map((p, i) => (
          <li key={p.name}>
            <span className="wk-rank">{String(i + 1).padStart(2, '0')}</span>
            <div className="wk-leader-name">
              <strong>{p.name}</strong>
              <span className="wk-track">
                <i
                  style={{
                    width: (100 * p.sessions) / count + '%',
                  }}
                />
              </span>
            </div>
            <span className="wk-score">
              {p.sessions} / {count}
              <small>sessions</small>
            </span>
          </li>
        ))}
      </ol>
      {onShowAll && ranked.length > entries.length && (
        <button className="wk-mini wk-all-ranks" onClick={onShowAll}>
          View all {ranked.length} players
        </button>
      )}
    </section>
  );
}
export function SkillMix({ stats }: { stats: Stats }) {
  return (
    <section className="wk-panel">
      <h2>Skill tiers</h2>
      <div className="wk-tier-list">
        {tiers.map((t, i) => (
          <div key={t.code}>
            <span className={'wk-level tone-' + i}>{t.code}</span>
            <span>{t.name}</span>
            <strong>
              {stats.directory.filter((p) => p.tier === t.code).length}
            </strong>
          </div>
        ))}
      </div>
    </section>
  );
}
export function Statistics({
  activity,
  stats,
  sessions,
}: {
  stats: Stats;
  sessions: Sessions;
  activity: RecentActivity;
}) {
  return (
    <div className="wk-stats-grid">
      <Leaderboard activity={activity} />
      <div className="wk-stack">
        <section className="wk-panel">
          <h2>Attendance by venue</h2>
          <table className="wk-table">
            <thead>
              <tr>
                <th>Venue</th>
                <th>Sessions</th>
                <th>Signups</th>
              </tr>
            </thead>
            <tbody>
              {stats.venues.map((venue) => {
                const played = Object.values(sessions).filter(
                  (s) => s.venue === venue && !s.cancelled,
                );
                return (
                  <tr key={venue}>
                    <td>{venue}</td>
                    <td>{played.length}</td>
                    <td>
                      {played.reduce(
                        (n, s) => n + playerNames(s.players).length,
                        0,
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="wk-sub">Cancelled sessions are excluded.</p>
        </section>
        <SkillMix stats={stats} />
      </div>
    </div>
  );
}

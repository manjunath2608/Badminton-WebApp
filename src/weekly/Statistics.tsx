import { Layers, MapPin, Medal } from 'lucide-react';
import { ActivityCardHeader } from './ActivityCardHeader';
import { PagedList } from './PagedList';
import type { Sessions } from './schedule';
import {
  activityWindowSize,
  sessionDate,
  directoryTiers,
  rosterNames,
  type RecentActivity,
  type Stats,
} from './club';

export function Leaderboard({
  activity,
  includeUpcoming = false,
  onIncludeUpcoming,
}: {
  activity: RecentActivity;
  includeUpcoming?: boolean;
  onIncludeUpcoming?: (value: boolean) => void;
}) {
  const { window: sessions, ranked } = activity;
  const count = sessions.length;
  const rankByCount = new Map<number, number>();
  ranked.forEach((player, index) => {
    if (!rankByCount.has(player.sessions))
      rankByCount.set(player.sessions, index + 1);
  });

  const formatDate = (s: Sessions[string]) =>
    sessionDate(s, { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <section className="wk-panel wk-activity-card wk-ranking">
      <ActivityCardHeader
        title="Most active players"
        icon={Medal}
        count={count}
        unit={count === 1 ? 'session in ranking' : 'sessions in ranking'}
      />
      {!count && <p className="wk-sub">No sessions in this ranking yet.</p>}
      {count > 0 && !ranked.length && (
        <p>No signups recorded in these sessions.</p>
      )}
      <PagedList
        ordered
        label="ranked players"
        items={ranked}
        className="wk-leaders"
        renderItem={(p) => (
          <li key={p.name}>
            <span className="wk-rank">
              {String(rankByCount.get(p.sessions)).padStart(2, '0')}
            </span>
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
        )}
      >
        <details className="wk-activity-window">
          <summary>Ranking settings and sessions</summary>
          <p className="wk-sub">
            Each listed player counts once per session, including unpaid
            players.
          </p>
          {onIncludeUpcoming && (
            <label className="wk-scope">
              <input
                type="checkbox"
                checked={includeUpcoming}
                onChange={(e) => onIncludeUpcoming(e.target.checked)}
              />
              Include upcoming and ongoing signups
            </label>
          )}
          {count > 0 && (
            <>
              <p className="wk-sub">
                {activity.completedCount} of {activityWindowSize} completed
                sessions
                {includeUpcoming
                  ? ' + ' + activity.upcomingCount + ' upcoming or ongoing'
                  : ''}
                {' · '}
                {formatDate(sessions[count - 1][1])} –{' '}
                {formatDate(sessions[0][1])}
              </p>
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
            </>
          )}
        </details>
      </PagedList>
    </section>
  );
}
export function SkillMix({ stats }: { stats: Stats }) {
  return (
    <section className="wk-panel wk-activity-card wk-skills">
      <ActivityCardHeader
        title="Skill tiers"
        icon={Layers}
        count={stats.directory.length}
        unit={
          stats.directory.length === 1
            ? 'player in directory'
            : 'players in directory'
        }
      />
      <div className="wk-tier-list">
        {directoryTiers.map((t, i) => (
          <div key={t.code}>
            <span className={'wk-level tone-' + i}>{t.code || '—'}</span>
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
  includeUpcoming,
  onIncludeUpcoming,
  activity,
  stats,
  sessions,
}: {
  stats: Stats;
  sessions: Sessions;
  activity: RecentActivity;
  includeUpcoming: boolean;
  onIncludeUpcoming: (v: boolean) => void;
}) {
  return (
    <div className="wk-stats-grid wk-workspace-tab">
      <Leaderboard
        activity={activity}
        includeUpcoming={includeUpcoming}
        onIncludeUpcoming={onIncludeUpcoming}
      />
      <section className="wk-panel wk-activity-card wk-signups wk-venue-stats">
        <ActivityCardHeader title="Roster signups by venue" icon={MapPin} />
        <div className="wk-venue-table">
          {stats.venues.length ? (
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
                          (n, s) => n + rosterNames(s.players).length,
                          0,
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="wk-sub">No venue activity yet.</p>
          )}
          <p className="wk-sub">Cancelled sessions are excluded.</p>
        </div>
      </section>
      <SkillMix stats={stats} />
    </div>
  );
}

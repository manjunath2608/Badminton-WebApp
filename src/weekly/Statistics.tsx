import { Layers, Medal } from 'lucide-react';
import { ActivityCardHeader } from './ActivityCardHeader';
import { ScrollableList } from './ScrollableList';
import type { Sessions } from './schedule';
import {
  activityWindowSize,
  sessionDate,
  directoryTiers,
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
      <ScrollableList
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
      </ScrollableList>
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
        {directoryTiers.map((t) => (
          <div key={t.code}>
            <span className={'wk-level tone-' + t.tone}>{t.code || '—'}</span>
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

import { useEffect, useState } from 'react';
import { onValue, ref } from 'firebase/database';
import { CalendarX2, Layers, Trophy } from 'lucide-react';
import { getFirebaseDatabase } from '../lib/firebase';
import type { PublicCancellations } from './cancellations';
import type { Stats } from './club';
import {
  attendanceLadder,
  cancellationLeaderboard,
  skillTierGroups,
} from './publicStats';
import type { Sessions } from './schedule';

/**
 * The fun, public side of club stats: attendance titles, players by skill
 * tier and who cancels most. Payment, profit and shuttle details never
 * appear here — cancellations arrive as counts only.
 */
export function PublicStats({
  sessions,
  stats,
  now,
  showSkillTiers,
  showCancellations,
}: {
  sessions: Sessions;
  stats: Stats;
  now: number;
  showSkillTiers: boolean;
  showCancellations: boolean;
}) {
  const ladder = attendanceLadder(sessions, now);
  const skillGroups = showSkillTiers ? skillTierGroups(stats.directory) : [];
  const [cancellations, setCancellations] = useState<PublicCancellations | null>(
    null,
  );
  const [cancellationsReady, setCancellationsReady] = useState(false);

  useEffect(() => {
    const db = getFirebaseDatabase();
    if (!db || !showCancellations) return;
    return onValue(
      ref(db, 'weeklyMoney/cancellations'),
      (snapshot) => {
        setCancellations(snapshot.val() ?? {});
        setCancellationsReady(true);
      },
      () => {
        // Counts publish once an admin opens the workspace with the
        // updated rules; until then the card simply says so.
        setCancellations(null);
        setCancellationsReady(true);
      },
    );
  }, [showCancellations]);

  const cancelRows = cancellationLeaderboard(cancellations);

  return (
    <div className="wk-public-stats">
      <section className="wk-panel wk-attendance" aria-labelledby="wk-attendance-heading">
        <header>
          <h3 id="wk-attendance-heading">
            <Trophy size={17} aria-hidden="true" /> Attendance titles
          </h3>
          <p>
            Completed sessions in the last 3 months
            {ladder.sessionCount > 0 &&
              ' · ' + ladder.sessionCount + ' sessions counted'}
            . Play more, climb the ladder!
          </p>
        </header>
        {ladder.players.length === 0 ? (
          <p className="wk-sub">No completed sessions in the last 3 months yet.</p>
        ) : (
          ladder.groups.map(({ tier, players }) => (
            <div className="wk-attendance-group" key={tier.title}>
              <h4>
                <span aria-hidden="true">{tier.badge}</span> {tier.title}
                <small>{tier.min}+ sessions</small>
              </h4>
              <ul>
                {players.map((player) => (
                  <li key={player.name}>
                    <strong>{player.name}</strong>
                    <span>
                      {player.sessions}{' '}
                      {player.sessions === 1 ? 'session' : 'sessions'}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))
        )}
      </section>

      {showSkillTiers && (
        <section className="wk-panel wk-skill-groups" aria-labelledby="wk-skill-heading">
          <header>
            <h3 id="wk-skill-heading">
              <Layers size={17} aria-hidden="true" /> Players by skill tier
            </h3>
            <p>Who plays at which level, from the player directory.</p>
          </header>
          {skillGroups.length === 0 ? (
            <p className="wk-sub">No players in the directory yet.</p>
          ) : (
            skillGroups.map(({ tier, players }) => (
              <div className="wk-attendance-group" key={tier.code || 'unassigned'}>
                <h4>
                  <span className={'wk-level tone-' + tier.tone}>
                    {tier.code || '—'}
                  </span>{' '}
                  {tier.name}
                  <small>
                    {players.length} {players.length === 1 ? 'player' : 'players'}
                  </small>
                </h4>
                <ul>
                  {players.map((player) => (
                    <li key={player.name}>
                      <strong>{player.name}</strong>
                      <span>
                        {player.sessions}{' '}
                        {player.sessions === 1 ? 'session' : 'sessions'} all time
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </section>
      )}

      {showCancellations && (
        <section
          className="wk-panel wk-cancellations-public"
          aria-labelledby="wk-cancellations-heading"
        >
          <header>
            <h3 id="wk-cancellations-heading">
              <CalendarX2 size={17} aria-hidden="true" /> Cancellation champions
            </h3>
            <p>
              Player cancellations recorded by the organizers, all time. Late
              means cancelled less than 24 hours before the session. 👀
            </p>
          </header>
          {!cancellationsReady ? (
            <p className="wk-sub" role="status">
              Loading cancellation counts…
            </p>
          ) : cancelRows.length === 0 ? (
            <p className="wk-sub">
              No player cancellations recorded yet — everyone is showing up! 🎉
            </p>
          ) : (
            <ol className="wk-cancel-list">
              {cancelRows.map((row, index) => (
                <li key={row.name}>
                  <span className="wk-rank">{String(index + 1).padStart(2, '0')}</span>
                  <strong>{row.name}</strong>
                  <span className="wk-cancel-count">
                    {row.player} {row.player === 1 ? 'cancellation' : 'cancellations'}
                    {row.late > 0 && <small>{row.late} late</small>}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}
    </div>
  );
}

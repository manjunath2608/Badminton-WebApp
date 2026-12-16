import { Activity, ChevronRight, Layers } from 'lucide-react';
import { ActivityCardHeader } from './ActivityCardHeader';
import { useId, useState } from 'react';
import { directoryTiers, type Stats } from './club';
import { Modal } from '../components/common/Modal';
import { PlayerAvatar } from './PlayerAvatar';
import './playerInsights.css';

const playerCount = (count: number) => count + (count === 1 ? ' player' : ' players');

export function PlayerCharts({
  stats,
  filter,
  onFilter,
}: {
  stats: Stats;
  filter: string;
  onFilter: (tier: string) => void;
}) {
  const countId = useId();
  const [selection, setSelection] = useState<number | 'unlisted' | null>(null);
  const groups = directoryTiers.map(
    (t) => stats.directory.filter((p) => p.tier === t.code).length,
  );
  const total = stats.directory.length;
  let angle = 0;
  const gradient = groups
    .map((count, i) => {
      const start = angle;
      angle += total ? (360 * count) / total : 0;
      return directoryTiers[i].color + ' ' + start + 'deg ' + angle + 'deg';
    })
    .join(', ');
  // Keep roster history for former members, but never turn a directory
  // record into evidence of participation.
  const bands = [
    { title: '1 session', players: stats.ranked.filter((p) => p.sessions === 1) },
    { title: '2 sessions', players: stats.ranked.filter((p) => p.sessions === 2) },
    { title: '3+ sessions', players: stats.ranked.filter((p) => p.sessions >= 3) },
  ];
  const unlisted = {
    title: 'No recorded signup',
    players: stats.directory.filter((p) => !p.sessions),
  };
  const selected = selection === 'unlisted' ? unlisted : selection === null ? null : bands[selection];
  const largest = Math.max(1, ...bands.map((band) => band.players.length));
  return (
    <div className="wk-player-charts">
      <section className="wk-panel wk-activity-card wk-skills">
        <ActivityCardHeader title="Players by skill tier" icon={Layers} />
        <div className="wk-skill-chart">
          <div
            className="wk-donut"
            style={{
              background: total
                ? 'conic-gradient(' + gradient + ')'
                : 'var(--neu-edge)',
            }}
            aria-hidden="true"
          >
            <span>
              <b>{total}</b>
              <small>players</small>
            </span>
          </div>
          <div
            className="wk-chart-legend"
            aria-label="Filter the directory by skill tier"
          >
            {directoryTiers.map((t, i) => (
              <button
                key={t.code}
                type="button"
                aria-label={[t.code, t.name, playerCount(groups[i])].filter(Boolean).join(' ')}
                aria-pressed={filter === t.code}
                onClick={() => onFilter(filter === t.code ? '*' : t.code)}
              >
                <i style={{ background: t.color }} />
                <span className={'wk-level tone-' + t.tone}>{t.code || '—'}</span>
                {t.name}
                <strong>{groups[i]}</strong>
              </button>
            ))}
          </div>
        </div>
      </section>
      <section className="wk-panel wk-activity-card wk-signups">
        <ActivityCardHeader title="Session participation" icon={Activity} />
        <p className="wk-sub" id={countId}>
          {playerCount(stats.ranked.length)} on
          past and upcoming rosters. Waitlists and cancelled sessions are excluded.
        </p>
        <div className="wk-frequency-bars wk-participation" role="group" aria-describedby={countId}>
          {bands.map(({ title, players }, i) => (
            <button
              key={title}
              aria-label={title + ', ' + playerCount(players.length)}
              type="button"
              aria-haspopup="dialog"
              disabled={!players.length}
              onClick={() => setSelection(i)}
            >
              <span>{title}</span>
              <span className="wk-usage-track" aria-hidden="true">
                <i style={{ width: (100 * players.length) / largest + '%' }} />
              </span>
              <b>{players.length}</b>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          ))}
        </div>
        {!!unlisted.players.length && (
          <button
            className="wk-no-signups"
            aria-label={unlisted.title + ', ' + playerCount(unlisted.players.length)}
            type="button"
            aria-haspopup="dialog"
            onClick={() => setSelection('unlisted')}
          >
            <span>{unlisted.title}</span>
            <b>{unlisted.players.length}</b>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        )}
      </section>
      {selected && (
        <Modal isOpen title={selected.title} onClose={() => setSelection(null)}>
          <div className="wk wk-insight-detail">
            <p className="wk-member-count">
              {selection === 'unlisted'
                ? 'These directory members have no signup in the available rosters. Older sessions may be missing.'
                : playerCount(selected.players.length) + ' on past and upcoming rosters'}
            </p>
            <ul className="wk-participation-members" aria-label={selected.title}>
              {selected.players.map((player) => {
                const tone = directoryTiers.find((t) => t.code === player.tier)?.tone ?? 5;
                return (
                  <li key={player.name}>
                    <PlayerAvatar name={player.name} tone={tone} />
                    <strong>{player.name}</strong>
                    {player.tier && <span className={'wk-level tone-' + tone}>{player.tier}</span>}
                    {player.sessions > 0 && (
                      <small>{player.sessions} {player.sessions === 1 ? 'session' : 'sessions'}</small>
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        </Modal>
      )}
    </div>
  );
}

import { Activity, Layers } from 'lucide-react';
import { ActivityCardHeader } from './ActivityCardHeader';
import { useId, type CSSProperties } from 'react';
import { directoryTiers, type Stats } from './club';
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
  const frequencies = [0, 1, 2, 3].map(
    (n) =>
      stats.directory.filter((p) =>
        n === 3 ? p.sessions >= 3 : p.sessions === n,
      ).length,
  );
  const largest = Math.max(1, ...frequencies);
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
                aria-pressed={filter === t.code}
                onClick={() => onFilter(filter === t.code ? '*' : t.code)}
              >
                <i style={{ background: t.color }} />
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
          Players grouped by number of session signups
        </p>
        <ul className="wk-attendance-bars" aria-describedby={countId}>
          {frequencies.map((count, i) => (
            <li key={i}>
              <span>
                {i === 3 ? '3+' : i} {i === 1 ? 'session' : 'sessions'}
              </span>
              <div aria-hidden="true">
                <i
                  style={
                    {
                      '--bar-width': (100 * count) / largest + '%',
                    } as CSSProperties
                  }
                />
              </div>
              <b>{count}</b>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

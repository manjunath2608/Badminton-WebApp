import { SiteVisitors } from './SiteVisitors';
import { useLayoutEffect, useRef, useState } from 'react';
import { CalendarDays, Layers, Users } from 'lucide-react';
import { sessionInsights, type InsightPeriod } from './sessionInsights';
import type { Sessions } from './schedule';

const periods: [InsightPeriod, string][] = [
  ['8', 'Last 8'],
  ['20', 'Last 20'],
  ['past', 'All past'],
  ['upcoming', 'Upcoming'],
];
const frequencyLabels = ['1 session', '2–3 sessions', '4+ sessions'];
const colors = ['#b9dba2', '#258577', '#264a64'];
const number = (value: number) => value.toLocaleString('en-GB');
const date = (value: string, year = false) =>
  new Date(value.slice(0, 10) + 'T00:00:00Z').toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(year ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
type Insights = ReturnType<typeof sessionInsights>;

function WeeklyDemand({
  weeks,
  planning,
}: {
  weeks: Insights['weeks'];
  planning: boolean;
}) {
  const plot = useRef<HTMLDivElement>(null);
  const latestWeek = weeks.at(-1)?.start;
  useLayoutEffect(() => {
    if (plot.current && !planning)
      plot.current.scrollLeft = plot.current.scrollWidth;
  }, [planning, latestWeek]);
  const peak = weeks.reduce(
    (max, week) => Math.max(max, week.roster + week.waiting),
    0,
  );
  const step = Math.max(1, Math.ceil(peak / 4));
  const max = step * 4;
  return (
    <section className="wk-panel wk-demand-card">
      <header>
        <h3>Weekly demand</h3>
        <p>Roster and waitlist entries for each week with sessions.</p>
      </header>
      <div className="wk-plot-key">
        <span>
          <i />
          Roster
        </span>
        <span>
          <i />
          Waitlist
        </span>
      </div>
      <div className="wk-demand-frame">
        <div className="wk-demand-axis" aria-hidden="true">
          {[4, 3, 2, 1, 0].map((tick) => (
            <span key={tick}>{number(tick * step)}</span>
          ))}
        </div>
        <div
          ref={plot}
          className="wk-demand-overflow"
          tabIndex={0}
          role="region"
          aria-label="Weekly demand chart"
        >
          <ol className="wk-demand-series">
            {weeks.map((week) => (
              <li key={week.start}>
                <div className="wk-demand-column" aria-hidden="true">
                  <div
                    className="wk-demand-stack"
                    style={{
                      height: ((week.roster + week.waiting) / max) * 100 + '%',
                    }}
                  >
                    <b>{number(week.roster + week.waiting)}</b>
                    {week.waiting > 0 && <i className="wk-wait-bar" style={{flexGrow: week.waiting}} />}
                    <i
                      className="wk-roster-bar"
                      style={{ flexGrow: week.roster }}
                    />
                  </div>
                </div>
                <time dateTime={week.start} aria-hidden="true">
                  {date(week.start)}
                </time>
                <span className="sr-only">
                  Week of {date(week.start, true)}: {week.roster} roster entries
                  and {week.waiting} waitlist entries across {week.sessions}{' '}
                  sessions.
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <details className="wk-figures">
        <summary>Weekly figures</summary>
        <div
          className="wk-scroll-list"
          tabIndex={0}
          role="region"
          aria-label="Weekly figures"
        >
          <table>
            <thead>
              <tr>
                {['Week of', 'Sessions', 'Roster', 'Waitlist'].map((label) => (
                  <th key={label} scope="col">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {weeks.map((w) => (
                <tr key={w.start}>
                  <th scope="row">{date(w.start, true)}</th>
                  <td>{w.sessions}</td>
                  <td>{w.roster}</td>
                  <td>{w.waiting}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </section>
  );
}

export function Statistics({
  sessions,
  now,
}: {
  sessions: Sessions | null;
  now: number;
}) {
  const [period, setPeriod] = useState<InsightPeriod>('20');
  const data = sessionInsights(sessions ?? {}, now, period);
  const planning = period === 'upcoming';
  const once = data.players ? (data.frequency[0] / data.players) * 100 : 0;
  const throughThree = data.players
    ? ((data.frequency[0] + data.frequency[1]) / data.players) * 100
    : 0;
  return (
    <section
      className="wk-analytics wk-workspace-tab"
      aria-label="Session insights"
    >
      <header className="wk-analytics-head">
        <div>
          <h2>Session insights</h2>
          <p>
            {data.first && data.last
              ? `${data.sessions} ${planning ? 'upcoming or ongoing' : 'completed'} ${data.sessions === 1 ? 'session' : 'sessions'} · ${date(data.first, true)} – ${date(data.last, true)}`
              : 'Choose a session window'}
          </p>
        </div>
        <div
          className="wk-analytics-period"
          role="group"
          aria-label="Sessions to analyse"
        >
          {periods.map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={period === key}
              onClick={() => setPeriod(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </header>
      <SiteVisitors />
      {!sessions ? (
        <p role="status">Loading session history…</p>
      ) : !data.sessions ? (
        <p className="wk-panel wk-analytics-empty">
          {planning
            ? 'No upcoming or ongoing sessions.'
            : 'No completed sessions in the recorded history yet.'}
        </p>
      ) : (
        <>
          <dl className="wk-analytics-totals">
            <div>
              <dt>
                <CalendarDays size={17} />
                Roster signups
              </dt>
              <dd>
                <strong>{number(data.signups)}</strong>
                <small>Paid and unpaid places taken</small>
              </dd>
            </div>
            <div>
              <dt>
                <Users size={17} />
                Distinct players
              </dt>
              <dd>
                <strong>{number(data.players)}</strong>
                <small>Across the selected sessions</small>
              </dd>
            </div>
            <div>
              <dt>
                <Layers size={17} />
                Waitlist entries
              </dt>
              <dd>
                <strong>{number(data.waitlisted)}</strong>
                <small>On the recorded waitlists</small>
              </dd>
            </div>
          </dl>
          <WeeklyDemand key={period} weeks={data.weeks} planning={planning} />
          <div className="wk-analytics-pair">
            <section className="wk-panel wk-venue-usage">
              <header>
                <h3>Capacity by venue</h3>
                <p>Roster places filled out of booked capacity.</p>
              </header>
              {data.venues.map((v) => {
                const fill = v.capacity
                  ? Math.round((100 * v.filled) / v.capacity)
                  : null;
                return (
                  <div className="wk-usage-row" key={v.name}>
                    <div>
                      <strong>{v.name}</strong>
                      <b>{fill === null ? '—' : fill + '%'}</b>
                    </div>
                    <div className="wk-usage-track" aria-hidden="true">
                      <i style={{ width: (fill ?? 0) + '%' }} />
                    </div>
                    <p>
                      {v.capacity
                        ? `${number(v.filled)} of ${number(v.capacity)} places`
                        : 'Capacity unavailable'}{' '}
                      · {v.waiting} waitlisted
                    </p>
                    {v.measured > 0 && v.measured < v.sessions && (
                      <small>
                        Known capacity for {v.measured} of {v.sessions} sessions
                      </small>
                    )}
                  </div>
                );
              })}
            </section>
            <section className="wk-panel wk-player-frequency">
              <header>
                <h3>Player frequency</h3>
                <p>How often each player appears in this window.</p>
              </header>
              <div className="wk-frequency-body">
                <div
                  className="wk-frequency-ring"
                  aria-hidden="true"
                  style={{
                    background: data.players
                      ? `conic-gradient(${colors[0]} 0 ${once}%, ${colors[1]} ${once}% ${throughThree}%, ${colors[2]} ${throughThree}% 100%)`
                      : '#e4eae4',
                  }}
                >
                  <div>
                    <strong>
                      {data.players
                        ? Math.round(
                            (100 * (data.players - data.frequency[0])) /
                              data.players,
                          ) + '%'
                        : '—'}
                    </strong>
                    <small>repeat players</small>
                  </div>
                </div>
                <dl>
                  {data.frequency.map((count, i) => (
                    <div key={frequencyLabels[i]}>
                      <dt>
                        <i style={{ background: colors[i] }} />
                        {frequencyLabels[i]}
                      </dt>
                      <dd>{number(count)}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <p className="wk-frequency-summary">
                {number(data.players - data.frequency[0])} of{' '}
                {number(data.players)} players signed up for multiple sessions.
              </p>
            </section>
          </div>
        </>
      )}
    </section>
  );
}

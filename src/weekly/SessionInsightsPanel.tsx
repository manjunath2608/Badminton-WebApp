import { OwnerProfit } from './OwnerProfit';
import { ShuttleStats } from './ShuttleStats';
import type { ShuttleLog } from './useShuttleLog';
import { CancellationTracker } from './CancellationTracker';
import type { Ledger } from './finance';
import { SiteVisitors } from './SiteVisitors';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronRight, Layers, Users } from 'lucide-react';
import {
  sessionInsights,
  frequencyLabels,
  insightDate as date,
  type Insights,
  type Breakdown,
  type InsightPeriod,
  type ActivePeriod,
} from './sessionInsights';
import type { Sessions } from './schedule';

import { ActivePlayers, InsightBreakdown } from './InsightMembers';

const periods: [InsightPeriod, string][] = [
  ['8', 'Last 8'],
  ['20', 'Last 20'],
  ['past', 'All past'],
  ['upcoming', 'Upcoming'],
];
const colors = ['#7baa64', '#258577', '#264a64'];
const number = (value: number) => value.toLocaleString('en-GB');

function WeeklyDemand({
  weeks,
  planning,
  onWeek,
}: {
  weeks: Insights['weeks'];
  planning: boolean;
  onWeek: (start: string) => void;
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
                <button
                  className="wk-week-button"
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => onWeek(week.start)}
                >
                  <div className="wk-demand-column" aria-hidden="true">
                    <div
                      className="wk-demand-stack"
                      style={{
                        height:
                          ((week.roster + week.waiting) / max) * 100 + '%',
                      }}
                    >
                      <b>{number(week.roster + week.waiting)}</b>
                      {week.waiting > 0 && (
                        <i
                          className="wk-wait-bar"
                          style={{ flexGrow: week.waiting }}
                        />
                      )}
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
                    Week of {date(week.start, true)}: {week.roster} roster
                    entries and {week.waiting} waitlist entries across{' '}
                    {week.sessions} sessions.
                  </span>
                </button>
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
  workspace = false, owner = false, shuttles,
  ledger, ledgerError = '',
  sessions,
  now,
}: {
  sessions: Sessions | null;
  now: number;
  workspace?: boolean;
  owner?: boolean;
  shuttles?: ShuttleLog;
  ledger?: Ledger | null;
  ledgerError?: string;
}) {
  const [period, setPeriod] = useState<InsightPeriod>('20');
  const [activePeriod, setActivePeriod] = useState<ActivePeriod>('fourWeeks');
  const [view, setView] = useState<'overview' | 'active' | 'cancellations' | 'shuttles' | 'profit'>('overview');
  const [selection, setSelection] = useState<Breakdown | null>(null);
  const scope = view === 'active' ? activePeriod : view === 'shuttles' && period === 'upcoming' ? '20' : period;
  const data = useMemo(
    () => sessionInsights(sessions ?? {}, now, scope),
    [sessions, now, scope],
  );
  const planning = period === 'upcoming';
  const repeatPlayers = data.players - data.frequency[0];
  return (
    <section
      className="wk-analytics wk-workspace-tab"
      aria-label="Session insights"
    >
      <header className="wk-analytics-head">
        <div>
          <h2>Session insights</h2>
          {view === 'overview' && (
            <p>
              {data.first && data.last
                ? `${data.sessions} ${planning ? 'upcoming or ongoing' : 'completed'} ${data.sessions === 1 ? 'session' : 'sessions'} · ${date(data.first, true)} – ${date(data.last, true)}`
                : 'Choose a session window'}
            </p>
          )}
        </div>
        <div
          className="wk-analytics-period wk-stat-tabs"
          role="group"
          aria-label="Statistics views"
        >
          <button
            type="button"
            aria-pressed={view === 'overview'}
            onClick={() => setView('overview')}
          >
            Overview
          </button>
          <button
            type="button"
            aria-pressed={view === 'active'}
            onClick={() => setView('active')}
          >
            Active players
          </button>
          {workspace && ledger !== undefined && <button type="button" aria-pressed={view === 'cancellations'} onClick={() => setView('cancellations')}>Cancellations</button>}
          {workspace && shuttles && (
            <button type="button" aria-pressed={view === 'shuttles'} onClick={() => setView('shuttles')}>Shuttles</button>
          )}
          {workspace && owner && shuttles && (
            <button type="button" aria-pressed={view === 'profit'} onClick={() => setView('profit')}>Profit</button>
          )}
        </div>
      </header>
      {(view === 'overview' || view === 'shuttles') && (
        <div
          className="wk-analytics-period wk-analytics-window"
          role="group"
          aria-label="Sessions to analyse"
        >
          {periods.filter(([key]) => view !== 'shuttles' || key !== 'upcoming').map(([key, label]) => (
            <button
              type="button"
              key={key}
              aria-pressed={scope === key}
              onClick={() => {
                setPeriod(key);
                setSelection(null);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {view === 'overview' && <SiteVisitors workspace={workspace} />}
      {view === 'cancellations' && workspace && ledger !== undefined ? (
        <CancellationTracker now={now} ledger={ledger} error={ledgerError} />
      ) : !sessions ? (
        <p role="status">Loading session history…</p>
      ) : view === 'profit' && workspace && owner && shuttles ? (
        <OwnerProfit sessions={sessions} ledger={ledger} now={now} log={shuttles} />
      ) : view === 'shuttles' && workspace && shuttles ? (
        <ShuttleStats games={data.games} sessions={sessions} log={shuttles} />
      ) : view === 'active' ? (
        <ActivePlayers data={data} now={now} period={activePeriod} onPeriod={setActivePeriod} />
      ) : !data.sessions ? (
        <p className="wk-panel wk-analytics-empty">
          {planning
            ? 'No upcoming or ongoing sessions.'
            : 'No completed sessions in the recorded history yet.'}
        </p>
      ) : (
        <>
          <div
            className="wk-analytics-totals"
            role="group"
            aria-label="Player totals"
          >
            {(
              [
                [
                  'signups',
                  'Roster signups',
                  data.signups,
                  'Paid and unpaid places taken',
                  CalendarDays,
                ],
                [
                  'players',
                  'Distinct players',
                  data.players,
                  'Across the selected sessions',
                  Users,
                ],
                [
                  'waitlist',
                  'Waitlist entries',
                  data.waitlisted,
                  'On the recorded waitlists',
                  Layers,
                ],
              ] as const
            ).map(([kind, label, count, description, Icon]) => (
              <button
                key={kind}
                type="button"
                aria-haspopup="dialog"
                onClick={() => setSelection({ kind })}
              >
                <span>
                  <Icon size={17} />
                  {label}
                </span>
                <strong>
                  {number(count)}
                  <ChevronRight size={17} />
                </strong>
                <small>{description}</small>
              </button>
            ))}
          </div>
          <WeeklyDemand
            key={period}
            weeks={data.weeks}
            planning={planning}
            onWeek={(key) => setSelection({ kind: 'week', key })}
          />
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
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    className="wk-usage-row"
                    data-venue={v.name.trim().toLowerCase()}
                    key={v.name}
                    onClick={() => setSelection({ kind: 'venue', key: v.name })}
                  >
                    <div>
                      <strong>{v.name}</strong>
                      <b>
                        {fill === null ? '—' : fill + '%'}{' '}
                        <ChevronRight size={15} />
                      </b>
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
                  </button>
                );
              })}
            </section>
            <section className="wk-panel wk-player-frequency">
              <header>
                <h3>Player frequency</h3>
                <p>How often each player appears in this window.</p>
              </header>
              <div className="wk-frequency-bars">
                {data.frequency.map((count, i) => (
                  <button
                    type="button"
                    aria-haspopup="dialog"
                    key={frequencyLabels[i]}
                    onClick={() => setSelection({ kind: 'frequency', band: i })}
                  >
                    <span>{frequencyLabels[i]}</span>
                    <span className="wk-usage-track" aria-hidden="true">
                      <i
                        style={{
                          width:
                            (data.players ? (count / data.players) * 100 : 0) +
                            '%',
                          background: colors[i],
                        }}
                      />
                    </span>
                    <b>{number(count)}</b>
                    <ChevronRight size={15} />
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="wk-repeat-link"
                aria-haspopup="dialog"
                onClick={() => setSelection({ kind: 'repeat' })}
              >
                Repeat players · {number(repeatPlayers)} of{' '}
                {number(data.players)}
                {data.players > 0 &&
                  ' (' +
                    Math.round((100 * repeatPlayers) / data.players) +
                    '%)'}{' '}
                <ChevronRight size={15} />
              </button>
            </section>
          </div>
        </>
      )}
      {selection && view === 'overview' && (
        <InsightBreakdown
          selection={selection}
          data={data}
          onClose={() => setSelection(null)}
        />
      )}
    </section>
  );
}

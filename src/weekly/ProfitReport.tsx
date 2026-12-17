import { useMemo, useState } from 'react';
import { ChevronRight, LockKeyhole } from 'lucide-react';
import { money, type Ledger } from './finance';
import type { Sessions } from './schedule';
import { insightDate } from './sessionInsights';
import { ScrollableList } from './ScrollableList';
import {
  completedGames, profitGroups, profitTotals, type CostRates, type ProfitPeriod,
} from './sessionProfit';
import './profitReport.css';

export type { CostRates } from './sessionProfit';
type Group = ReturnType<typeof profitGroups>[number];
type Game = Group['items'][number];
const month = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

function title(group: Group, period: ProfitPeriod) {
  if (period === 'month') return month.format(new Date(group.key + '-01T00:00Z'));
  if (period === 'session') {
    const { session } = group.items[0];
    return insightDate(session.startsAt, true) + ' · ' + session.startsAt.slice(11);
  }
  const sunday = new Date(group.key + 'T00:00Z');
  sunday.setUTCDate(sunday.getUTCDate() + 6);
  return insightDate(group.key) + ' – ' + insightDate(sunday.toISOString(), true);
}

function Result({ totals }: { totals: Group['totals'] }) {
  const value = totals.profit ?? totals.beforeShuttles;
  const label = totals.profit !== null ? 'Profit' : value !== null ? 'Before shuttles' : 'Profit pending';
  return (
    <span className="wk-net" data-state={totals.profit === null ? 'pending' : totals.profit < 0 ? 'loss' : 'profit'}>
      <small>{label}</small>
      <strong>{value === null ? 'Review' : money(value)}</strong>
    </span>
  );
}

const hours = (count: number) =>
  count.toLocaleString('en-GB', { maximumFractionDigits: 3 }) + (count === 1 ? ' court-hour' : ' court-hours');

function SessionCosts({ game, rates }: { game: Game; rates: CostRates }) {
  const { session, hall, shuttles, paid, prepaid, unpaid, unverified } = game;
  const totals = profitTotals([game], rates);
  const booking = hall && [
    hall.contractHours > 0 && 'Contract · ' + hours(hall.contractHours) + ' × ' + money(rates.frescatiContract * 100),
    hall.clipHours > 0 && 'MATCHi clip card · ' + hours(hall.clipHours) + ' × ' + money(hall.clipRate * 100),
  ].filter(Boolean).join(' + ');
  return (
    <div className="wk-profit-session">
      <div>
        <strong>{session.venue} · {insightDate(session.startsAt, true)} · {session.startsAt.slice(11)}</strong>
        <Result totals={totals} />
      </div>
      <dl>
        <div>
          <dt>Paid fees · {game.paidCount} of {game.paidCount + unpaid + unverified} players{prepaid > 0 && ' · ' + money(prepaid) + ' from prepaid'}{unpaid > 0 && ' · ' + unpaid + ' unpaid'}</dt>
          <dd>{money(paid)}</dd>
        </div>
        {game.excluded.length > 0 && <div className="wk-cost-gap">
          <dt>Off roster · excluded from fees</dt><dd>{game.excluded.join(', ')}</dd>
        </div>}
        {unverified > 0 && <div className="wk-cost-gap">
          <dt>Payment status or amount missing</dt><dd>{unverified}</dd>
        </div>}
        <div>
          <dt>{hall ? 'Courts ' + session.courts + ' · ' + booking
            : 'Check venue, court numbers and duration'}</dt>
          <dd>{totals.courts === null ? 'Pending' : money(totals.courts)}</dd>
        </div>
        <div>
          <dt>{shuttles === null ? 'Add a count in Statistics → Shuttles'
            : shuttles + (shuttles === 1 ? ' shuttle' : ' shuttles') + ' · ' + money(rates.tube * 100) + ' per ' + rates.perTube}</dt>
          <dd>{totals.shuttles === null ? 'Pending' : money(totals.shuttles)}</dd>
        </div>
      </dl>
    </div>
  );
}

export function ProfitReport({ sessions, ledger, usage, rates, now }: {
  sessions: Sessions;
  ledger: Ledger;
  usage: Record<string, number>;
  rates: CostRates;
  now: number;
}) {
  const [period, setPeriod] = useState<ProfitPeriod>('week');
  const [venue, setVenue] = useState('');
  const games = useMemo(() => completedGames(sessions, ledger, usage, rates, now),
    [sessions, ledger, usage, rates, now]);
  const venues = Array.from(new Set(games.map(game => game.session.venue))).sort();
  const selected = venues.includes(venue) ? venue : '';
  const shown = games.filter(game => !selected || game.session.venue === selected);
  const groups = profitGroups(shown, period, rates);
  const window = rates.contractWindow;
  const weekday = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][window.weekday];
  const missing = shown.filter(game => game.shuttles === null).length;
  return (
    <section className="wk-panel wk-profit" aria-label="Session profit">
      <header className="wk-analytics-head">
        <div>
          <h3><LockKeyhole size={17} aria-hidden="true" />Session profit</h3>
          <p>Completed games by Stockholm start date. Weeks start on Monday.</p>
        </div>
        <div className="wk-analytics-period" role="group" aria-label="Group profit by">
          {(['session', 'week', 'month'] as const).map(key => (
            <button key={key} type="button" aria-pressed={period === key} onClick={() => setPeriod(key)}>
              {key === 'session' ? 'Session' : key === 'week' ? 'Week' : 'Month'}
            </button>
          ))}
        </div>
      </header>
      {venues.length > 1 && (
        <div className="wk-venue-choices" role="group" aria-label="Profit by venue">
          {['', ...venues].map(key => (
            <button key={key} type="button" aria-pressed={selected === key} onClick={() => setVenue(key)}>
              {key || 'All venues'}
            </button>
          ))}
        </div>
      )}
      {!shown.length ? <p>No completed sessions yet.</p> : <>
        <p className="wk-profit-note">Paid fees count players on the roster, including those who used prepaid credit. Profit deducts court hire and shuttles.
          {' '}Expand a row for the calculation.</p>
        <p className="wk-profit-note">
          Frescati contract · Courts {rates.contractCourts.join(', ')} · {weekday} {window.start}–{window.end} (Stockholm).
          {' '}All other court time uses MATCHi clip cards.
        </p>
        {missing > 0 && (
          <p className="wk-cost-gap" role="status">
            {missing} {missing === 1 ? 'session needs a shuttle count' : 'sessions need shuttle counts'} in Statistics → Shuttles.
            {' '}These periods show the result before shuttle costs.
          </p>
        )}
        <ScrollableList key={period + selected} className="wk-profit-list" items={groups}
          label={'Profit by ' + period} renderItem={group => {
            const { items, totals } = group;
            return (
              <li key={group.key}>
                <details>
                  <summary>
                    <span className="wk-profit-period">
                      <ChevronRight size={16} aria-hidden="true" />
                      <span>
                        <strong>{title(group, period)}</strong>
                        <small>{period === 'session' ? items[0].session.venue :
                          items.length + (items.length === 1 ? ' session' : ' sessions')}</small>
                      </span>
                    </span>
                    <span><small>{totals.unverified ? 'Paid · partial' : 'Paid'}</small>{money(totals.paid)}</span>
                    <span><small>Courts</small>{totals.courts === null ? 'Pending' : money(totals.courts)}</span>
                    <span><small>Shuttles</small>{totals.shuttles === null ? 'Pending' : money(totals.shuttles)}</span>
                    <Result totals={totals} />
                  </summary>
                  {items.map(game => <SessionCosts key={game.id} game={game} rates={rates} />)}
                </details>
              </li>
            );
          }} />
      </>}
    </section>
  );
}

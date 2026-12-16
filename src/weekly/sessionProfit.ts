import { visitPeriods } from '../utils/visitPeriods';
import { courtCount, numberedCourts } from './courts';
import { paymentRows, type Ledger } from './finance';
import type { Session, Sessions } from './schedule';
import { durationMinutes, sessionTimes } from './sessionCalendar';

export type CostRates = {
  frescatiContract: number;
  frescatiOther: number;
  sollentuna: number;
  tube: number;
  perTube: number;
  contractCourts: string[];
};
export type ProfitPeriod = 'session' | 'week' | 'month';

function hallCost(game: Session, rates: CostRates) {
  const venue = game.venue.trim().toLowerCase();
  const minutes = durationMinutes(game.duration);
  const count = courtCount(game.courts);
  if (!minutes || !count) return null;

  const hours = minutes / 60;
  if (venue === 'sollentuna') {
    return { hours, contract: 0, other: count, cost: hours * count * rates.sollentuna * 100 };
  }

  // A court count alone cannot tell us how many had the contract price.
  const courts = numberedCourts(game.courts);
  if (venue !== 'frescati' || !courts) return null;
  const contract = courts.filter(n => rates.contractCourts.includes(String(n))).length;
  const other = count - contract;
  const hourly = contract * rates.frescatiContract + other * rates.frescatiOther;
  return { hours, contract, other, cost: hours * hourly * 100 };
}

export function completedGames(
  sessions: Sessions, ledger: Ledger, usage: Record<string, number>, rates: CostRates, now: number,
) {
  return Object.entries(sessions).flatMap(([id, session]) => {
    const time = sessionTimes(session);
    if (!time || session.cancelled || time.end > now) return [];
    const periods = visitPeriods(new Date(time.start));
    const hall = hallCost(session, rates);
    const count = usage[id];
    const shuttles = Number.isSafeInteger(count) && count >= 0 ? count : null;
    let paid = 0, prepaid = 0, unverified = 0, unpaid = 0;
    // Use current charges only. Top-ups, refunded payments and payment
    // history are not additional revenue for a session.
    for (const { status, payment } of paymentRows(id, session, ledger)) {
      if (status === 'unpaid') unpaid++;
      else if (status === 'review' || payment?.amount == null) unverified++;
      else {
        paid += payment.amount;
        if (payment.method === 'prepaid') prepaid += payment.amount;
      }
    }
    return [{ id, session, periods, hall, shuttles, paid, prepaid, unverified, unpaid }];
  }).sort((a, b) => b.session.startsAt.localeCompare(a.session.startsAt) ||
    a.session.venue.localeCompare(b.session.venue, 'sv'));
}

type Game = ReturnType<typeof completedGames>[number];

// Rates are in kr. Keep amounts in öre and round the costs just once per
// displayed period so a tube split across sessions still adds up to its price.
export function profitTotals(games: Game[], rates: CostRates) {
  const paid = games.reduce((total, game) => total + game.paid, 0);
  const unverified = games.reduce((total, game) => total + game.unverified, 0);
  const missingCounts = games.filter(game => game.shuttles === null).length;
  const courts = games.some(game => !game.hall)
    ? null
    : Math.round(games.reduce((total, game) => total + (game.hall?.cost ?? 0), 0));
  const shuttles = missingCounts ? null
    : Math.round(games.reduce((total, game) => total + (game.shuttles ?? 0), 0) * rates.tube * 100 / rates.perTube);
  const beforeShuttles = courts === null || unverified ? null : paid - courts;
  const profit = beforeShuttles === null || shuttles === null ? null : beforeShuttles - shuttles;
  return { paid, unverified, courts, shuttles, missingCounts, beforeShuttles, profit };
}

export function profitGroups(games: Game[], period: ProfitPeriod, rates: CostRates) {
  const groups = new Map<string, Game[]>();
  for (const game of games) {
    const key = period === 'session' ? game.id : game.periods[period];
    const group = groups.get(key) ?? [];
    group.push(game);
    groups.set(key, group);
  }
  return Array.from(groups, ([key, items]) => ({ key, items, totals: profitTotals(items, rates) }));
}

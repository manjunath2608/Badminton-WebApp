import { instantToStockholmLocal, stockholmLocalToInstant } from '../utils/stockholmTime';
import { canonicalPlayerName, playerKey } from './club';
import type { Ledger } from './finance';

export type CancellationReason = 'player' | 'admin';
export const cancellationLabels = { player: 'User cancellation', admin: 'Admin cancellation' };
export interface Cancellation {
  reason: CancellationReason;
  reportedAt?: number;
}
export function noticePeriod(sessionStart: number, cancelledAt: number) {
  return sessionStart - cancelledAt >= 24 * 60 * 60 * 1000 ? 'early' : 'late';
}

// Start at Stockholm midnight on the matching calendar day, clamping e.g.
// May 31 to the last day of February. UTC arithmetic avoids device time zones.
export function cancellationWindow(now: number, months: 3 | 6) {
  const [year, month, day] = instantToStockholmLocal(new Date(now).toISOString()).slice(0, 10).split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month - months, 0));
  lastDay.setUTCDate(Math.min(day, lastDay.getUTCDate()));
  const tomorrow = new Date(Date.UTC(year, month - 1, day + 1));
  const midnight = (date: Date) => Date.parse(stockholmLocalToInstant(date.toISOString().slice(0, 10) + 'T00:00')!);
  return { from: midnight(lastDay), until: midnight(tomorrow) };
}

export function cancellationsByPlayer(history: Ledger['history'], period?: { from: number; until: number }) {
  type Event = { id: string; at: number; start: number; venue: string; reason: CancellationReason; notice: 'early' | 'late' };
  type Row = { name: string; player: number; admin: number; latePlayer: number; events: Event[] };
  const players = new Map<string, Row>();
  for (const [id, entry] of Object.entries(history ?? {})) {
    const { cancelReason: reason, sessionStart: start, cancelledAt: at } = entry;
    if (!entry.removal || (reason !== 'player' && reason !== 'admin') || typeof start !== 'number' || typeof at !== 'number') continue;
    if (period && (at < period.from || at >= period.until)) continue;
    const key = playerKey(entry.name);
    const row = players.get(key) ?? { name: canonicalPlayerName(entry.name), player: 0, admin: 0, latePlayer: 0, events: [] };
    const notice = noticePeriod(start, at);
    row[reason]++;
    if (reason === 'player' && notice === 'late') row.latePlayer++;
    row.events.push({ id, at, start, venue: entry.venue ?? '', reason, notice });
    players.set(key, row);
  }
  for (const row of players.values()) row.events.sort((a, b) => b.at - a.at);
  return [...players.values()].sort((a, b) => b.player - a.player || b.latePlayer - a.latePlayer || b.admin - a.admin || a.name.localeCompare(b.name));
}

/**
 * Public cancellation counts, published from the private ledger history so
 * the group page can show who cancels most without reading payments.
 * Only player-initiated cancellations count; admin removals stay private.
 */
export type PublicCancellations = Record<
  string,
  { name: string; player: number; late: number }
>;

export function publicCancellations(
  history: Ledger['history'],
): PublicCancellations {
  const published: PublicCancellations = {};
  for (const row of cancellationsByPlayer(history)) {
    if (row.player === 0) continue;
    published[playerKey(row.name)] = {
      name: row.name,
      player: row.player,
      late: row.latePlayer,
    };
  }
  return published;
}

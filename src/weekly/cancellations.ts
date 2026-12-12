import { playerKey } from './club';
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

export function cancellationsByPlayer(history: Ledger['history']) {
  type Event = { id: string; at: number; start: number; venue: string; reason: CancellationReason; notice: 'early' | 'late' };
  type Row = { name: string; player: number; admin: number; latePlayer: number; events: Event[] };
  const players = new Map<string, Row>();
  for (const [id, entry] of Object.entries(history ?? {})) {
    const { cancelReason: reason, sessionStart: start, cancelledAt: at } = entry;
    if (!entry.removal || (reason !== 'player' && reason !== 'admin') || typeof start !== 'number' || typeof at !== 'number') continue;
    const key = playerKey(entry.name);
    const row = players.get(key) ?? { name: entry.name, player: 0, admin: 0, latePlayer: 0, events: [] };
    const notice = noticePeriod(start, at);
    row[reason]++;
    if (reason === 'player' && notice === 'late') row.latePlayer++;
    row.events.push({ id, at, start, venue: entry.venue ?? '', reason, notice });
    players.set(key, row);
  }
  for (const row of players.values()) row.events.sort((a, b) => b.at - a.at);
  return [...players.values()].sort((a, b) => b.player - a.player || b.latePlayer - a.latePlayer || b.admin - a.admin || a.name.localeCompare(b.name));
}

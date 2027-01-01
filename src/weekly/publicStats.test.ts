import { describe, expect, it } from 'vitest';
import {
  attendanceLadder,
  attendanceTier,
  attendanceTierRange,
  cancellationLeaderboard,
  matchesPlayerSearch,
  nextTitleProgress,
  skillTierGroups,
} from './publicStats';
import { publicCancellations } from './cancellations';
import type { Session, Sessions } from './schedule';

const now = Date.parse('2026-12-31T12:00:00Z');
const game = (startsAt: string, players: string): Session => ({
  venue: 'Frescati',
  startsAt,
  duration: '2hrs',
  courts: '6,7,8',
  notes: '',
  cancelled: false,
  revision: 1,
  players,
});

describe('attendance titles', () => {
  it('uses his ladder: 4+ Regular, 8+ Disciplined, 10+ Court Legend, 12+ Real Shuttle Smasher (top, open-ended)', () => {
    expect(attendanceTier(1).title).toBe('First Smash');
    expect(attendanceTier(2).title).toBe('Warming Up');
    expect(attendanceTier(3).title).toBe('Warming Up');
    expect(attendanceTier(4).title).toBe('Regular');
    expect(attendanceTier(5).title).toBe('Smash Enthusiast');
    expect(attendanceTier(7).title).toBe('Smash Enthusiast');
    expect(attendanceTier(8).title).toBe('Disciplined Shuttler');
    expect(attendanceTier(9).title).toBe('Disciplined Shuttler');
    expect(attendanceTier(10).title).toBe('Court Legend');
    expect(attendanceTier(11).title).toBe('Court Legend');
    expect(attendanceTier(12).title).toBe('Real Shuttle Smasher');
    expect(attendanceTier(40).title).toBe('Real Shuttle Smasher');
  });

  it('counts the last 3 months and combines name case variants', () => {
    const sessions: Sessions = {};
    for (let i = 0; i < 5; i++) {
      sessions['s' + i] = game(
        '2026-12-' + String(20 - i).padStart(2, '0') + 'T10:00',
        i % 2 ? 'nishanth' : 'Nishanth',
      );
    }
    sessions.old = game('2026-01-10T10:00', 'Nishanth, Ada');
    sessions.future = game('2027-02-01T10:00', 'Ada');
    const ladder = attendanceLadder(sessions, now);
    expect(ladder.sessionCount).toBe(5);
    expect(ladder.players).toEqual([
      expect.objectContaining({
        name: 'Nishanth',
        sessions: 5,
        tier: expect.objectContaining({ title: 'Smash Enthusiast' }),
      }),
    ]);
  });
});

describe('skill tier groups', () => {
  it('groups players by tier, highest first, skipping empty tiers', () => {
    const groups = skillTierGroups([
      { name: 'Ada', tier: 'L5', sessions: 9 },
      { name: 'Bo', tier: '', sessions: 1 },
      { name: 'Cal', tier: 'L8+', sessions: 20 },
    ]);
    expect(groups.map((g) => g.tier.code)).toEqual(['L8+', 'L5', '']);
    expect(groups[0].players[0].name).toBe('Cal');
  });
});

describe('public cancellations', () => {
  it('publishes player cancellation counts only, combining case variants', () => {
    const start = Date.parse('2026-12-20T09:00:00Z');
    const entry = (name: string, reason: 'player' | 'admin', hoursBefore: number) => ({
      sessionId: 's',
      name,
      removal: 'unpaid' as const,
      cancelReason: reason,
      sessionStart: start,
      cancelledAt: start - hoursBefore * 3600000,
      venue: 'Frescati',
      at: start,
      method: 'external' as const,
      action: 'unpaid' as const,
      amount: 0,
    });
    const published = publicCancellations({
      a: entry('nishanth', 'player', 2),
      b: entry('Nishanth', 'player', 72),
      c: entry('Ada', 'admin', 2),
      d: entry('Bo', 'player', 48),
    });
    expect(Object.values(published)).toHaveLength(2);
    expect(cancellationLeaderboard(published)).toEqual([
      { name: 'Nishanth', player: 2, late: 1 },
      { name: 'Bo', player: 1, late: 0 },
    ]);
    expect(JSON.stringify(published)).not.toMatch(/amount|method|paid/);
  });
});

describe('tier ranges, progress and find-me search', () => {
  it('labels exact ranges, top title open-ended', () => {
    expect(attendanceTierRange(attendanceTier(1))).toBe('1 session');
    expect(attendanceTierRange(attendanceTier(4))).toBe('4 sessions');
    expect(attendanceTierRange(attendanceTier(9))).toBe('8–9 sessions');
    expect(attendanceTierRange(attendanceTier(10))).toBe('10–11 sessions');
    expect(attendanceTierRange(attendanceTier(12))).toBe('12+ sessions');
    expect(attendanceTierRange(attendanceTier(40))).toBe('12+ sessions');
  });

  it('counts sessions to the next title, null at the top', () => {
    expect(nextTitleProgress(9)).toEqual({
      next: expect.objectContaining({ title: 'Court Legend' }),
      remaining: 1,
    });
    expect(nextTitleProgress(1)?.remaining).toBe(1);
    expect(nextTitleProgress(12)).toBeNull();
    expect(nextTitleProgress(40)).toBeNull();
  });

  it('matches names case- and space-insensitively', () => {
    expect(matchesPlayerSearch('Nishanth', ' nishanth ')).toBe(true);
    expect(matchesPlayerSearch('Nishanth', 'NISH')).toBe(true);
    expect(matchesPlayerSearch('Nishanth', 'ada')).toBe(false);
    expect(matchesPlayerSearch('Nishanth', '')).toBe(true);
  });
});

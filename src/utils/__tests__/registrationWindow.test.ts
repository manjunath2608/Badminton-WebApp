import { describe, expect, it } from 'vitest';
import {
  coarseAnnouncement,
  formatCountdown,
  getCountdownStage,
  getRegistrationWindowState,
  instantToStockholmLocal,
  nextTickDelay,
  registrationRejectionMessage,
  resolveRegistrationWindow,
  stockholmLocalToInstant,
} from '../registrationWindow';
import type { Tournament } from '../../types';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('Stockholm time conversion', () => {
  it('uses CET (+1) in winter and CEST (+2) in summer', () => {
    expect(stockholmLocalToInstant('2026-01-15T12:00')).toBe('2026-01-15T11:00:00.000Z');
    expect(stockholmLocalToInstant('2026-07-15T12:00')).toBe('2026-07-15T10:00:00.000Z');
  });

  it('handles the spring-forward gap (2026-03-29 02:00 -> 03:00)', () => {
    expect(stockholmLocalToInstant('2026-03-29T01:59')).toBe('2026-03-29T00:59:00.000Z');
    expect(stockholmLocalToInstant('2026-03-29T03:00')).toBe('2026-03-29T01:00:00.000Z');
    // Non-existent 02:30 moves forward to 03:30 CEST
    const skipped = stockholmLocalToInstant('2026-03-29T02:30');
    expect(skipped).toBe('2026-03-29T01:30:00.000Z');
    expect(instantToStockholmLocal(skipped)).toBe('2026-03-29T03:30');
  });

  it('handles the fall-back overlap (2026-10-25 03:00 -> 02:00)', () => {
    expect(stockholmLocalToInstant('2026-10-25T01:59')).toBe('2026-10-24T23:59:00.000Z');
    // Ambiguous 02:30 resolves to the first (CEST) occurrence
    expect(stockholmLocalToInstant('2026-10-25T02:30')).toBe('2026-10-25T00:30:00.000Z');
    expect(stockholmLocalToInstant('2026-10-25T03:30')).toBe('2026-10-25T02:30:00.000Z');
  });

  it('round-trips wall-clock values and rejects malformed input', () => {
    ['2026-01-01T00:00', '2026-06-30T23:59', '2026-12-31T18:45'].forEach((local) => {
      expect(instantToStockholmLocal(stockholmLocalToInstant(local))).toBe(local);
    });
    expect(stockholmLocalToInstant('nope')).toBeNull();
    expect(stockholmLocalToInstant('2026-02-31T10:00')).toBeNull();
    expect(instantToStockholmLocal(undefined)).toBe('');
  });
});

describe('getRegistrationWindowState', () => {
  const opensAt = '2026-03-28T23:00:00.000Z';
  const deadlineAt = '2026-03-29T10:00:00.000Z';
  const at = (iso: string) => Date.parse(iso);

  it('is before_open until opensAt', () => {
    const state = getRegistrationWindowState({ status: 'registration', opensAt, deadlineAt }, at('2026-03-28T22:00:00.000Z'));
    expect(state.phase).toBe('before_open');
    expect(state.msUntilOpen).toBe(HOUR);
    expect(registrationRejectionMessage(state)).toMatch(/opens/);
  });

  it('is open between opensAt and deadline, with time remaining', () => {
    const state = getRegistrationWindowState({ status: 'setup', opensAt, deadlineAt }, at('2026-03-29T09:00:00.000Z'));
    expect(state.phase).toBe('open');
    expect(state.msUntilClose).toBe(HOUR);
    expect(registrationRejectionMessage(state)).toBeNull();
  });

  it('closes exactly at the deadline', () => {
    expect(getRegistrationWindowState({ status: 'setup', deadlineAt }, at(deadlineAt) - 1).phase).toBe('open');
    const closed = getRegistrationWindowState({ status: 'setup', deadlineAt }, at(deadlineAt));
    expect(closed.phase).toBe('closed');
    expect(closed.closedReason).toBe('deadline');
    expect(registrationRejectionMessage(closed)).toMatch(/closed/);
  });

  it('closes when the tournament has moved past registration, regardless of deadline', () => {
    const state = getRegistrationWindowState({ status: 'group_stage', deadlineAt: '2099-01-01T00:00:00.000Z' }, 0);
    expect(state.phase).toBe('closed');
    expect(state.closedReason).toBe('status');
  });

  it('stays open indefinitely without a deadline while in setup/registration', () => {
    const state = getRegistrationWindowState({ status: 'registration' }, Date.now());
    expect(state.phase).toBe('open');
    expect(state.msUntilClose).toBeNull();
  });

  it('evaluates DST-boundary deadlines against the real instant', () => {
    // Deadline 2026-10-25 02:30 Stockholm (first occurrence, CEST) = 00:30Z
    const dl = stockholmLocalToInstant('2026-10-25T02:30')!;
    expect(getRegistrationWindowState({ status: 'setup', deadlineAt: dl }, at('2026-10-25T00:29:00.000Z')).phase).toBe('open');
    expect(getRegistrationWindowState({ status: 'setup', deadlineAt: dl }, at('2026-10-25T00:30:00.000Z')).phase).toBe('closed');
  });
});

describe('resolveRegistrationWindow', () => {
  const base = { name: 'x', date: '', venue: '', numberOfCourts: 1, status: 'setup', settings: {}, createdAt: '', updatedAt: '' } as unknown as Tournament;
  it('inherits from the parent and lets the child override', () => {
    const parent = { ...base, id: 'p', registrationDeadlineAt: '2026-05-01T10:00:00.000Z' } as Tournament;
    const child = { ...base, id: 'c', parentTournamentId: 'p' } as Tournament;
    const tournaments = { p: parent, c: child };
    expect(resolveRegistrationWindow(child, tournaments)).toEqual({ deadlineAt: '2026-05-01T10:00:00.000Z' });
    const own = { ...child, registrationDeadlineAt: '2026-04-01T10:00:00.000Z' } as Tournament;
    expect(resolveRegistrationWindow(own, tournaments).deadlineAt).toBe('2026-04-01T10:00:00.000Z');
    expect(resolveRegistrationWindow({ ...parent, registrationDeadlineAt: '' } as Tournament, {})).toEqual({});
  });
});

describe('countdown stages', () => {
  it('maps remaining time to stages', () => {
    expect(getCountdownStage(null)).toBe('calm');
    expect(getCountdownStage(8 * DAY)).toBe('calm');
    expect(getCountdownStage(7 * DAY)).toBe('approaching');
    expect(getCountdownStage(2 * DAY)).toBe('approaching');
    expect(getCountdownStage(DAY)).toBe('approaching');
    expect(getCountdownStage(DAY - 1)).toBe('imminent');
    expect(getCountdownStage(HOUR)).toBe('imminent');
    expect(getCountdownStage(HOUR - 1)).toBe('urgent');
    expect(getCountdownStage(1)).toBe('urgent');
    expect(getCountdownStage(0)).toBe('closed');
  });

  it('formats countdown text per stage', () => {
    expect(formatCountdown(6 * DAY + 4 * HOUR + 10 * MIN)).toBe('6d 4h');
    expect(formatCountdown(5 * HOUR + 12 * MIN + 30_000)).toBe('5h 12m');
    expect(formatCountdown(42 * MIN + 7_000)).toBe('42:07');
    expect(formatCountdown(500)).toBe('00:01');
    expect(formatCountdown(-5)).toBe('00:00');
  });

  it('announces at coarse granularity so the live region is not chatty', () => {
    expect(coarseAnnouncement(3 * DAY + 5 * HOUR)).toBe('Registration closes in 3 days');
    expect(coarseAnnouncement(5 * HOUR + 12 * MIN)).toBe('Registration closes in 5 hours');
    expect(coarseAnnouncement(5 * HOUR + 1)).toBe(coarseAnnouncement(5 * HOUR + 40 * MIN));
    expect(coarseAnnouncement(37 * MIN)).toBe('Registration closes in under 40 minutes');
    expect(coarseAnnouncement(37 * MIN)).toBe(coarseAnnouncement(32 * MIN));
    expect(coarseAnnouncement(20 * 1000)).toBe('Registration closes in under 1 minute');
    expect(coarseAnnouncement(0)).toBe('Registration has closed');
  });

  it('schedules ticks that never overshoot the boundary', () => {
    const open = (ms: number | null) => ({
      phase: 'open' as const, closedReason: null, opensAt: null, deadlineAt: null, msUntilClose: ms, msUntilOpen: null,
    });
    expect(nextTickDelay(open(null))).toBeNull();
    expect(nextTickDelay(open(10 * DAY))).toBe(30_000);
    expect(nextTickDelay(open(5 * HOUR))).toBe(15_000);
    expect(nextTickDelay(open(30 * MIN))).toBe(1000);
    expect(nextTickDelay(open(400))).toBe(450);
  });
});

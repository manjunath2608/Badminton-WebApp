import { describe, expect, it } from 'vitest';
import { capacitySummary, isCompletedSession } from './sessionStatus';

const base = {
  venue: 'Frescati', courts: '6,7,8,9', startsAt: '2027-01-03T10:00', duration: '2hrs',
  players: Array.from({ length: 11 }, (_, i) => 'P' + i).join(', '),
};

describe('capacitySummary', () => {
  it('spells out places taken and spots left', () => {
    expect(capacitySummary(base).label).toBe('11 of 20 places taken · 9 spots left');
    expect(capacitySummary(base).compact).toBe('11/20 · 9 spots left');
  });
  it('marks full sessions with waitlist context', () => {
    const full = { ...base, players: Array.from({ length: 20 }, (_, i) => 'P' + i).join(', '), waitlist: 'A, B, C' };
    const summary = capacitySummary(full);
    expect(summary.full).toBe(true);
    expect(summary.label).toBe('20 of 20 places taken · Full · 3 on waitlist');
  });
  it('uses singular spot', () => {
    const almost = { ...base, players: Array.from({ length: 19 }, (_, i) => 'P' + i).join(', ') };
    expect(capacitySummary(almost).label).toContain('1 spot left');
  });
});

describe('isCompletedSession', () => {
  it('is true after Stockholm end time, false before and when cancelled', () => {
    // 10:00-12:00 Stockholm = 09:00-11:00 UTC in January.
    expect(isCompletedSession(base, Date.parse('2027-01-03T10:59:00Z'))).toBe(false);
    expect(isCompletedSession(base, Date.parse('2027-01-03T11:00:00Z'))).toBe(true);
    expect(isCompletedSession({ ...base, cancelled: true }, Date.parse('2027-01-04T00:00:00Z'))).toBe(false);
  });
});

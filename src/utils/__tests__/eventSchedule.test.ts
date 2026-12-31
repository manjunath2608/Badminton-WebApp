import { describe, expect, it } from 'vitest';
import { formatStartsIn, getEventDateParts, msUntilEventStart } from '../eventSchedule';

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;

describe('formatStartsIn', () => {
  it('counts whole days while a day or more away', () => {
    expect(formatStartsIn(21 * DAY + 3 * HOUR)).toBe('21 days');
    expect(formatStartsIn(DAY)).toBe('1 day');
  });
  it('switches to hours and minutes inside the last day', () => {
    expect(formatStartsIn(DAY - MIN)).toBe('23 h 59 min');
    expect(formatStartsIn(5 * HOUR + 12 * MIN)).toBe('5 h 12 min');
  });
  it('switches to minutes inside the last hour', () => {
    expect(formatStartsIn(42 * MIN)).toBe('42 min');
    expect(formatStartsIn(10_000)).toBe('1 min');
  });
  it('reports a started event', () => {
    expect(formatStartsIn(0)).toBe('Starting now');
    expect(formatStartsIn(-5)).toBe('Starting now');
  });
});

describe('msUntilEventStart', () => {
  it('is null without a start instant', () => {
    expect(msUntilEventStart({}, 0)).toBeNull();
    expect(msUntilEventStart({ startsAt: '2026-01-01T10:00:00.000Z' }, Date.parse('2026-01-01T09:00:00.000Z'))).toBe(HOUR);
  });
});

describe('getEventDateParts (Europe/Stockholm, 24h)', () => {
  it('formats a same-day range', () => {
    const parts = getEventDateParts({ date: '', startsAt: '2026-10-31T08:00:00.000Z', endsAt: '2026-10-31T14:00:00.000Z' });
    expect(parts.date).toContain('31 Oct 2026');
    expect(parts.time).toBe('09:00–15:00');
  });
  it('uses summer time offset', () => {
    expect(getEventDateParts({ date: '', startsAt: '2026-06-06T07:00:00.000Z' }).time).toBe('09:00');
  });
  it('formats a multi-day range', () => {
    const parts = getEventDateParts({ date: '', startsAt: '2026-06-06T07:00:00.000Z', endsAt: '2026-06-07T13:00:00.000Z' });
    expect(parts.date).toContain('6 Jun 2026');
    expect(parts.date).toContain('7 Jun 2026');
    expect(parts.time).toBe('09:00 – 15:00');
  });
  it('reads a stored wall time as Stockholm time, whatever the device zone', () => {
    // Spring Test stored 09:00-14:00 without a zone: that is Stockholm time,
    // not 04:30 as a device in IST would otherwise render it.
    const parts = getEventDateParts({ date: '', startsAt: '2027-02-20T09:00:00', endsAt: '2027-02-20T14:00:00' });
    expect(parts.date).toContain('20 Feb 2027');
    expect(parts.time).toBe('09:00–14:00');
    expect(msUntilEventStart({ startsAt: '2027-02-20T09:00:00' }, Date.parse('2027-02-20T07:00:00.000Z'))).toBe(HOUR);
  });
  it('falls back to the date-only value and to the organizer text', () => {
    expect(getEventDateParts({ date: '2026-05-02' })).toEqual({ date: expect.stringContaining('2 May 2026'), time: null });
    expect(getEventDateParts({ date: '2026-05-02', registrationInfo: { dateText: 'Early May' } })).toEqual({ date: 'Early May', time: null });
  });
});

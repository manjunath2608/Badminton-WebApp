import { describe, expect, it } from 'vitest';
import { buildIcs, escapeIcsText, foldIcsLine, icsFileName, mapsSearchUrl } from '../calendarInvite';

const NOW = Date.UTC(2026, 9, 1, 12, 0, 0);

describe('buildIcs', () => {
  it('writes timed events in UTC (Stockholm 09:00 CET is 08:00Z)', () => {
    const ics = buildIcs({ uid: 't1', title: 'Cup', startsAt: '2026-10-31T08:00:00.000Z', endsAt: '2026-10-31T14:00:00.000Z' }, NOW)!;
    expect(ics).toContain('DTSTART:20261031T080000Z');
    expect(ics).toContain('DTEND:20261031T140000Z');
    expect(ics).toContain('DTSTAMP:20261001T120000Z');
    expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('defaults to two hours when the end is missing or not after the start', () => {
    const noEnd = buildIcs({ uid: 't', title: 'Cup', startsAt: '2026-06-01T10:00:00.000Z' }, NOW)!;
    expect(noEnd).toContain('DTEND:20260601T120000Z');
    const badEnd = buildIcs({ uid: 't', title: 'Cup', startsAt: '2026-06-01T10:00:00.000Z', endsAt: '2026-06-01T09:00:00.000Z' }, NOW)!;
    expect(badEnd).toContain('DTEND:20260601T120000Z');
  });

  it('keeps multi-day ranges as timed events', () => {
    const ics = buildIcs({ uid: 't', title: 'Cup', startsAt: '2026-06-01T07:00:00.000Z', endsAt: '2026-06-02T15:00:00.000Z' }, NOW)!;
    expect(ics).toContain('DTSTART:20260601T070000Z');
    expect(ics).toContain('DTEND:20260602T150000Z');
  });

  it('uses an all-day event for a date-only tournament (exclusive end date)', () => {
    const ics = buildIcs({ uid: 't', title: 'Cup', date: '2026-05-02' }, NOW)!;
    expect(ics).toContain('DTSTART;VALUE=DATE:20260502');
    expect(ics).toContain('DTEND;VALUE=DATE:20260503');
  });

  it('treats a bare Stockholm midnight start as all-day on the Stockholm day', () => {
    // 2026-05-02 00:00 CEST = 2026-05-01T22:00Z
    const ics = buildIcs({ uid: 't', title: 'Cup', startsAt: '2026-05-01T22:00:00.000Z' }, NOW)!;
    expect(ics).toContain('DTSTART;VALUE=DATE:20260502');
    expect(ics).toContain('DTEND;VALUE=DATE:20260503');
  });

  it('returns null without any usable date', () => {
    expect(buildIcs({ uid: 't', title: 'Cup', date: 'soon' }, NOW)).toBeNull();
  });

  it('escapes text fields', () => {
    const ics = buildIcs({
      uid: 't', title: 'Cup; Finals, Day 1', startsAt: '2026-06-01T10:00:00.000Z',
      location: 'Hall A, Täby', description: 'Line 1\nLine 2 \\ end',
    }, NOW)!;
    expect(ics).toContain('SUMMARY:Cup\\; Finals\\, Day 1');
    expect(ics).toContain('LOCATION:Hall A\\, Täby');
    expect(ics).toContain('DESCRIPTION:Line 1\\nLine 2 \\\\ end');
  });
});

describe('ics helpers', () => {
  it('escapeIcsText handles backslash, semicolon, comma and newlines', () => {
    expect(escapeIcsText('a\\b;c,d\r\ne')).toBe('a\\\\b\\;c\\,d\\ne');
  });

  it('folds long lines at 75 octets', () => {
    const folded = foldIcsLine(`DESCRIPTION:${'x'.repeat(200)}`);
    const lines = folded.split('\r\n');
    expect(lines.length).toBeGreaterThan(2);
    lines.forEach((line, index) => {
      expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
      if (index > 0) expect(line.startsWith(' ')).toBe(true);
    });
    expect(lines.join('').replace(/ /g, '')).toBe(`DESCRIPTION:${'x'.repeat(200)}`);
  });

  it('builds a safe file name and a maps URL', () => {
    expect(icsFileName('Shuttle Smashers: Autumn Open!')).toBe('shuttle-smashers-autumn-open.ics');
    expect(icsFileName('???')).toBe('event.ics');
    expect(mapsSearchUrl('Täby Hall & Café')).toBe('https://www.google.com/maps/search/?api=1&query=T%C3%A4by%20Hall%20%26%20Caf%C3%A9');
  });
});

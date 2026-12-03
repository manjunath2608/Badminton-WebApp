// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import {
  recordVisitor,
  getVisitCounts,
  getVisitBreakdown,
} from '../../../server/visitCounts';
import { visitPeriods } from '../visitPeriods';

vi.mock('@vercel/blob', () => ({
  get: vi.fn(),
  put: vi.fn(),
  BlobPreconditionFailedError: class extends Error {},
}));

let stored: string | undefined;
let version: number;
beforeEach(() => {
  vi.clearAllMocks();
  stored = undefined;
  version = 0;
  vi.mocked(get).mockImplementation(async (_, options) =>
    stored
      ? {
          statusCode: 200,
          stream: new Response(stored).body!,
          headers: new Headers(),
          blob: {
            etag:
              stored.length >= 1024 &&
              new Headers(options.headers).get('accept-encoding') !== 'identity'
                ? 'W/"' + version + '"'
                : '"' + version + '"',
            size: stored.length,
            contentType: 'application/json',
            url: '',
            downloadUrl: '',
            pathname: '',
            contentDisposition: '',
            cacheControl: '',
            uploadedAt: new Date(),
          },
        }
      : null,
  );
  vi.mocked(put).mockImplementation(async (_, body, options) => {
    if (stored && options.ifMatch !== '"' + version + '"')
      throw new BlobPreconditionFailedError();
    stored = String(body);
    version++;
    return {
      etag: '"' + version + '"',
      url: '',
      downloadUrl: '',
      pathname: '',
      contentDisposition: '',
      contentType: 'application/json',
    };
  });
});

describe('site visitors', () => {
  it('keeps counting after the blob grows large enough for compressed responses', async () => {
    const now = new Date('2026-12-02T12:00Z');
    for (let i = 0; i < 16; i++) {
      await recordVisitor(now, 'secret', '192.0.2.' + i, 'Browser');
    }
    expect(stored!.length).toBeGreaterThan(1024);
    expect(await getVisitCounts(now)).toEqual({ day: 16, week: 16, month: 16 });
  });
  it('preserves older totals and shows only the latest observation per visitor in each window', async () => {
    const first = new Date('2026-12-03T08:00:00Z');
    await recordVisitor(first, 'secret', 'a', 'Browser');
    const legacy = JSON.parse(stored!);
    for (const period of ['day', 'week', 'month'])
      delete legacy[period].details;
    stored = JSON.stringify(legacy);
    expect(await getVisitBreakdown(first, 'month')).toMatchObject({
      total: 1,
      visitors: [],
    });
    const second = new Date('2026-12-03T10:00:00Z');
    const next = new Date('2026-12-04T08:00:00Z');
    await recordVisitor(second, 'secret', 'b', 'Browser', {
      city: 'Malmö',
      country: 'SE',
    });
    await recordVisitor(next, 'secret', 'b', 'Browser', {
      city: 'Lund',
      country: 'SE',
    });
    await recordVisitor(second, 'secret', 'b', 'Browser', {
      city: 'Malmö',
      country: 'SE',
    });
    expect(await getVisitBreakdown(next, 'week')).toEqual({
      period: 'week',
      start: '2026-11-30',
      total: 2,
      visitors: [{ at: next.toISOString(), city: 'Lund', country: 'SE' }],
    });
    expect(await getVisitBreakdown(next, 'day')).toMatchObject({ total: 1 });
    expect(
      await getVisitBreakdown(new Date('2027-01-02T12:00Z'), 'month'),
    ).toMatchObject({ total: 0, visitors: [] });
  });
  it('uses Stockholm midnight, Monday weeks, and the calendar month across year boundaries', () => {
    expect(visitPeriods(new Date('2027-01-01T00:30:00+01:00'))).toEqual({
      day: '2027-01-01',
      week: '2026-12-28',
      month: '2027-01',
    });
    expect(visitPeriods(new Date('2026-03-29T22:05:00Z'))).toEqual({
      day: '2026-03-30',
      week: '2026-03-30',
      month: '2026-03',
    });
  });
  it('deduplicates each period and retains both visitors after concurrent first writes', async () => {
    const saturday = new Date('2026-11-28T12:00Z');
    const sunday = new Date('2026-11-29T12:00Z');
    const monday = new Date('2026-11-30T12:00Z');
    const december = new Date('2026-12-01T12:00Z');
    const visit = (d: Date, ip: string) =>
      recordVisitor(d, 'test-secret', ip, 'Test browser');
    expect(await getVisitCounts(saturday)).toEqual({
      day: 0,
      week: 0,
      month: 0,
    });
    await Promise.all([
      visit(saturday, '192.0.2.1'),
      visit(saturday, '192.0.2.2'),
    ]);
    await visit(saturday, '192.0.2.1');
    expect(version).toBe(2);
    expect(await getVisitCounts(saturday)).toEqual({
      day: 2,
      week: 2,
      month: 2,
    });
    await visit(sunday, '192.0.2.1');
    expect(await getVisitCounts(sunday)).toEqual({ day: 1, week: 2, month: 2 });
    expect(await getVisitCounts(monday)).toEqual({ day: 0, week: 0, month: 2 });
    await visit(monday, '192.0.2.2');
    await visit(sunday, '192.0.2.1');
    expect(await getVisitCounts(monday)).toEqual({ day: 1, week: 1, month: 2 });
    await visit(december, '192.0.2.2');
    expect(await getVisitCounts(december)).toEqual({
      day: 1,
      week: 1,
      month: 1,
    });
    expect(stored).not.toMatch(/192\.0\.2|Test browser/);
    const windows = JSON.parse(stored!);
    expect(
      new Set([
        windows.day.visitors[0],
        windows.week.visitors[0],
        windows.month.visitors[0],
      ]).size,
    ).toBe(3);
  });
});

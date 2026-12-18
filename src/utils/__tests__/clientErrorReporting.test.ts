import { describe, expect, it } from 'vitest';
import { sanitizeClientErrorReport } from '../../../shared/errorRedaction';
import { buildClientErrorReport } from '../clientErrorReporting';

describe('sanitizeClientErrorReport', () => {
  it('keeps version, source, route and record IDs for diagnosis', () => {
    const report = sanitizeClientErrorReport({
      source: 'sync',
      message: 'PERMISSION_DENIED writing matches/match-1',
      version: '2.4.0',
      route: '#/tournaments/t1/score',
      context: { tournamentId: 't1', paths: '3' },
    });
    expect(report).toMatchObject({
      source: 'sync',
      version: '2.4.0',
      route: '#/tournaments/t1/score',
      context: { tournamentId: 't1' },
    });
  });

  it('redacts emails, phone numbers, tokens and URL query strings', () => {
    const report = sanitizeClientErrorReport({
      source: 'error-boundary',
      message:
        'Failed for player@example.com +46 70 123 45 67 via https://example.com/x?token=secretvalue',
      stack: 'at foo (Bearer abcdefghijklmnopqrstuvwxyz0123456789)',
      route: '#/weekly?code=1234',
      context: { note: 'call 070-123 45 67' },
    });
    const serialized = JSON.stringify(report);
    expect(serialized).not.toContain('player@example.com');
    expect(serialized).not.toContain('secretvalue');
    expect(serialized).not.toContain('abcdefghijklmnopqrstuvwxyz0123456789');
    expect(serialized).not.toContain('070-123');
    expect(report?.route).toBe('#/weekly');
  });

  it('rejects unusable bodies and truncates oversized fields', () => {
    expect(sanitizeClientErrorReport(null)).toBeNull();
    expect(sanitizeClientErrorReport({ source: 'x' })).toBeNull();
    expect(sanitizeClientErrorReport('boom')).toBeNull();
    const report = sanitizeClientErrorReport({
      source: 's'.repeat(500),
      message: 'm'.repeat(5000),
      version: 'not-a-version',
    });
    expect(report?.source.length).toBeLessThanOrEqual(80);
    expect(report?.message.length).toBeLessThanOrEqual(500);
    expect(report?.version).toBeUndefined();
  });
});

describe('buildClientErrorReport', () => {
  it('builds a redacted report from an Error with the app version', () => {
    const report = buildClientErrorReport({
      source: 'error-boundary',
      error: new Error('Boom for a@b.se'),
    });
    expect(report?.source).toBe('error-boundary');
    expect(report?.message).toContain('[email]');
    expect(report?.version).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

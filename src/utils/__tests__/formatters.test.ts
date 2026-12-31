import { describe, it, expect } from 'vitest';
import { formatDate, formatDateTime, formatDateRange, formatTournamentStatus, formatMatchScoreLine, formatStageName, formatSetLabel, formatMatchStatus, formatCourtStatus, formatMatchSchedule, formatTime } from '../formatters';

describe('formatDate', () => {
  it('formats ISO date string', () => {
    const result = formatDate('2026-03-15');
    expect(result).toContain('Mar');
    expect(result).toContain('15');
    expect(result).toContain('2026');
  });

  it('returns "Invalid Date" on invalid input', () => {
    expect(formatDate('not-a-date')).toBe('Invalid Date');
  });
});

describe('formatTournamentStatus', () => {
  it('formats all status types', () => {
    expect(formatTournamentStatus('setup')).toBe('Setup');
    expect(formatTournamentStatus('registration')).toBe('Registration');
    expect(formatTournamentStatus('group_stage')).toBe('Group Stage');
    expect(formatTournamentStatus('knockout')).toBe('Knockout');
    expect(formatTournamentStatus('completed')).toBe('Completed');
  });
});

describe('formatMatchStatus', () => {
  it('formats match statuses', () => {
    expect(formatMatchStatus('scheduled')).toBe('Scheduled');
    expect(formatMatchStatus('in_progress')).toBe('Live');
    expect(formatMatchStatus('completed')).toBe('Completed');
  });
});

describe('formatCourtStatus', () => {
  it('formats court statuses', () => {
    expect(formatCourtStatus('available')).toBe('Available');
    expect(formatCourtStatus('in_use')).toBe('In Use');
    expect(formatCourtStatus('maintenance')).toBe('Maintenance');
  });
});

describe('formatMatchScoreLine', () => {
  it('formats set scores', () => {
    const sets = [
      { pair1Points: 21, pair2Points: 15, isComplete: true },
      { pair1Points: 18, pair2Points: 21, isComplete: true },
    ];
    expect(formatMatchScoreLine(sets)).toBe('21-15, 18-21');
  });

  it('returns "vs" for undefined/null', () => {
    expect(formatMatchScoreLine(undefined)).toBe('vs');
    expect(formatMatchScoreLine(null)).toBe('vs');
  });

  it('returns "vs" for empty array', () => {
    expect(formatMatchScoreLine([])).toBe('vs');
  });

  it('does not show unplayed trailing sets', () => {
    const sets = [
      { pair1Points: 15, pair2Points: 10, isComplete: true },
      { pair1Points: 15, pair2Points: 12, isComplete: true },
      { pair1Points: 0, pair2Points: 0, isComplete: false },
    ];
    expect(formatMatchScoreLine(sets)).toBe('15-10, 15-12');
  });

  it('handles Firebase-style object', () => {
    const sets = {
      '0': { pair1Points: 21, pair2Points: 10, isComplete: true },
      '1': { pair1Points: 21, pair2Points: 15, isComplete: true },
    };
    expect(formatMatchScoreLine(sets)).toBe('21-10, 21-15');
  });
});

describe('formatStageName', () => {
  it('formats known stages', () => {
    expect(formatStageName('group')).toBe('Group Stage');
    expect(formatStageName('semifinal')).toBe('Semi-Final');
    expect(formatStageName('final')).toBe('Final');
    expect(formatStageName('third_place')).toBe('3rd Place');
  });

  it('returns raw string for unknown stage', () => {
    expect(formatStageName('custom_stage')).toBe('custom_stage');
  });
});

describe('formatDateTime', () => {
  it('returns empty string for undefined input', () => {
    expect(formatDateTime(undefined)).toBe('');
  });

  it('formats a timestamp into "Mon DD, YYYY · HH:MM"', () => {
    const out = formatDateTime('2026-04-28T09:00:00');
    expect(out).toContain('Apr');
    expect(out).toContain('28');
    expect(out).toContain('2026');
    expect(out).toContain(' · ');
    // Time uses 24h format
    expect(out).toMatch(/\d{2}:\d{2}$/);
  });
});

describe('formatDateRange', () => {
  it('returns empty string when no dates provided', () => {
    expect(formatDateRange()).toBe('');
  });

  it('falls back to formatDate when only fallbackDate is given', () => {
    const out = formatDateRange(undefined, undefined, '2026-04-28');
    expect(out).toContain('Apr');
    expect(out).toContain('28');
    expect(out).toContain('2026');
  });

  it('shows date once with start–end times when same day', () => {
    const out = formatDateRange('2026-04-28T09:00:00', '2026-04-28T17:30:00');
    expect(out).toContain('Apr');
    expect(out).toContain(' · ');
    expect(out).toContain('09:00');
    expect(out).toContain('17:30');
    expect(out).toContain('–');
  });

  it('shows two date-times joined with arrow when range spans days', () => {
    const out = formatDateRange('2026-04-28T09:00:00', '2026-04-30T17:00:00');
    expect(out).toContain('→');
    expect(out).toContain('Apr');
  });

  it('labels event times as Stockholm and keeps stored wall times as-is', () => {
    expect(formatDateRange('2027-02-20T09:00:00', '2027-02-20T14:00:00')).toContain('09:00–14:00 (Stockholm)');
    // A zoned instant is converted to Stockholm, not shown raw or device-local.
    expect(formatDateRange('2027-02-20T08:00:00.000Z', '2027-02-20T13:00:00.000Z')).toContain('09:00–14:00 (Stockholm)');
  });

  it('shows only the start when end is missing', () => {
    const out = formatDateRange('2026-04-28T09:00:00');
    expect(out).toContain('Apr');
    expect(out).not.toContain('→');
  });
});

describe('formatTime and formatMatchSchedule', () => {
  it('formats a stored wall timestamp as its Stockholm HH:MM', () => {
    expect(formatTime('2026-04-30T09:05:00')).toBe('09:05');
    expect(formatTime('2026-04-30T07:05:00.000Z')).toBe('09:05');
  });

  it('combines scheduled time and court name', () => {
    const out = formatMatchSchedule('2026-04-30T09:05:00', 'Court 2');
    expect(out).toContain('Court 2');
    expect(out).toContain(' · ');
  });

  it('falls back to the available schedule detail', () => {
    expect(formatMatchSchedule(undefined, 'Court 3')).toBe('Court 3');
    expect(formatMatchSchedule(undefined, undefined)).toBe('');
  });
});

describe('formatSetLabel', () => {
  it('returns set number for normal sets', () => {
    expect(formatSetLabel(0)).toBe('Set 1');
    expect(formatSetLabel(1)).toBe('Set 2');
  });

  it('returns kill game label for index 2 with kill game points', () => {
    expect(formatSetLabel(2, 3)).toContain('KILL GAME');
  });

  it('returns normal label when no kill game points', () => {
    expect(formatSetLabel(2)).toBe('Set 3');
    expect(formatSetLabel(2, 0)).toBe('Set 3');
  });
});

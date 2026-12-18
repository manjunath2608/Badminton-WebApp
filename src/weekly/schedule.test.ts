import { describe, expect, it } from 'vitest';
import { courtCount, sessionCapacity } from './courts';
import { changeRoster } from './club';
import { readSchedule } from './readSchedule';
import { reviseSession, type SessionDraft } from './schedule';

const headers = [
  'Date & Time',
  'Duration',
  'Venue',
  'Courts',
  'Players',
  'Player Count',
  'Notes & Waitlist',
];
const date = new Date('2026-11-29T09:59:59.999Z');
const draft: SessionDraft = {
  startsAt: '2026-11-29T10:00',
  venue: 'Hall',
  duration: '2hrs',
  courts: '6,7',
  players: 'A, B',
  cancelled: false,
  notes: '',
};

describe('weekly schedule', () => {
  it('derives five places per distinct court throughout a stale 19-place booking', () => {
    for (const text of ['6,7,8,9', '6–9', '6, 7, 7, 8, 9', '4 courts'])
      expect(courtCount(text)).toBe(4);
    expect(courtCount('9')).toBe(1);
    expect(sessionCapacity({ courts: 'TBC', capacity: 12 })).toBe(12);
    const almostFull = {
      ...draft,
      courts: '6,7,8,9',
      capacity: 19,
      revision: 1,
      players: Array.from({ length: 19 }, (_, i) => 'P' + i).join(', '),
    };
    const full = reviseSession(
      changeRoster(almostFull, 'Last', 'add'),
      almostFull,
    );
    expect(full.capacity).toBe(20);
    expect(() => changeRoster(full, 'More', 'add')).toThrow('full');
    expect(changeRoster(full, 'More', 'wait').waitlist).toBe('More');
    expect(() =>
      changeRoster({ ...full, waitlist: 'More' }, 'More', 'promote'),
    ).toThrow('full');
    const override = { overrideCapacity: true };
    const more = changeRoster(full, 'More', 'add', override);
    expect(() => changeRoster(more, 'Last extra', 'add')).toThrow('full');
    const max = changeRoster(more, 'Last extra', 'add', override);
    expect(sessionCapacity(max)).toBe(20);
    expect(() => changeRoster(max, 'Third', 'add', override)).toThrow(
      'Both extra',
    );
    expect(changeRoster(max, 'Third', 'wait').waitlist).toBe('Third');
    const freed = changeRoster(max, 'More', 'remove');
    expect(() => changeRoster(freed, 'Third', 'add')).toThrow('full');
    expect(() => changeRoster(freed, 'Third', 'add', override)).not.toThrow();
  });
  it('imports simultaneous venues, cancellation and waitlist notes, stopping before the dashboard', () => {
    const sessions = Object.values(
      readSchedule([
        {
          sheet: 'Schedule',
          data: [
            ['Weekly schedule'],
            headers,
            [date, '2hrs', 'North', '6,7', 'A, B', 2, 'C - WL 1'],
            [date, '2hrs', 'South', '1', 'NO Game', 0, 'Hall closed'],
            ['🏸 Activity Summary'],
            ['Totals', null, 2],
          ],
        },
      ]),
    );
    expect(sessions).toHaveLength(2);
    expect(sessions[0]).toMatchObject({
      startsAt: draft.startsAt,
      players: 'A, B',
      venue: 'North',
      capacity: 10,
      notes: 'C - WL 1',
    });
    expect(sessions[0]).not.toHaveProperty('signups');
    expect(sessions[1]).toMatchObject({
      cancelled: true,
      players: '',
      venue: 'South',
    });
  });

  it('records newly added players only and removes withdrawn signups', () => {
    const original = { ...draft, revision: 1 };
    const edited = reviseSession({ ...draft, players: 'B, C' }, original);
    expect(
      Object.values(edited.signups ?? {}).map((value) => value.name),
    ).toEqual(['C']);
    const renamed = reviseSession({ ...draft, players: 'b, C' }, edited);
    expect(renamed.signups).toEqual(edited.signups);
    expect(reviseSession({ ...draft, players: 'B' }, renamed).signups).toEqual(
      {},
    );
    expect(() => reviseSession({ ...draft, players: 'A, a' })).toThrow('once');
  });
});

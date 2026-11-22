import { describe, expect, it } from 'vitest';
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

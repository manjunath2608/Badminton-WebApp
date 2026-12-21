import { describe, expect, it } from 'vitest';
import { waitlistPromotionCandidate } from './waitlistPromotion';
import type { Session } from './schedule';

const session: Session = {
  startsAt: '2027-01-24T10:00',
  venue: 'Sollentuna',
  duration: '2hrs',
  courts: '1', // capacity 5 (playersPerCourt)
  players: 'A, B, C, D, E',
  waitlist: 'Wanda, Wilma',
  notes: '',
  cancelled: false,
  revision: 1,
};
const before = Date.parse('2027-01-20T00:00:00Z');

describe('waitlistPromotionCandidate', () => {
  it('offers the head of the waitlist when a spot frees below capacity', () => {
    expect(
      waitlistPromotionCandidate(session, ['A', 'B', 'C', 'D'], before),
    ).toBe('Wanda');
  });

  it('does not offer when the roster is still at capacity (extra places stay an override)', () => {
    expect(
      waitlistPromotionCandidate(
        session,
        ['A', 'B', 'C', 'D', 'E'],
        before,
      ),
    ).toBeNull();
  });

  it('returns null with no waitlist', () => {
    expect(
      waitlistPromotionCandidate({ ...session, waitlist: '' }, ['A'], before),
    ).toBeNull();
    expect(
      waitlistPromotionCandidate({ ...session, waitlist: undefined }, ['A'], before),
    ).toBeNull();
  });

  it('skips a waitlisted player already on the roster', () => {
    expect(
      waitlistPromotionCandidate(session, ['A', 'wanda'], before),
    ).toBe('Wilma');
  });

  it('does not offer for cancelled, archived, or ended sessions', () => {
    expect(
      waitlistPromotionCandidate({ ...session, cancelled: true }, ['A'], before),
    ).toBeNull();
    expect(
      waitlistPromotionCandidate({ ...session, archived: true }, ['A'], before),
    ).toBeNull();
    const afterEnd = Date.parse('2027-01-25T00:00:00Z');
    expect(waitlistPromotionCandidate(session, ['A'], afterEnd)).toBeNull();
  });

  it('offers the head when capacity is unknown', () => {
    expect(
      waitlistPromotionCandidate(
        { ...session, courts: '', capacity: undefined },
        ['A', 'B', 'C', 'D', 'E', 'F', 'G'],
        before,
      ),
    ).toBe('Wanda');
  });
});

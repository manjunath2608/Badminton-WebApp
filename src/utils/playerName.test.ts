import { describe, expect, it } from 'vitest';
import { canonicalPlayerName } from './playerName';
import { checkName, clubStats, playerKey, rosterNames } from '../weekly/club';
import { reviseSession, type Session } from '../weekly/schedule';
import { cleanPlayerName } from './registrationForm';

describe('canonicalPlayerName', () => {
  it('makes case and spacing variants identical', () => {
    expect(canonicalPlayerName('nishanth')).toBe('Nishanth');
    expect(canonicalPlayerName('NISHANTH')).toBe('Nishanth');
    expect(canonicalPlayerName('  nishanth   kumar ')).toBe('Nishanth Kumar');
    expect(canonicalPlayerName('åsa LINDQVIST')).toBe('Åsa Lindqvist');
  });

  it('handles hyphens and apostrophes, preserves initials and internal capitals', () => {
    expect(canonicalPlayerName("mary-jane o'brien")).toBe("Mary-Jane O'Brien");
    expect(canonicalPlayerName('AJ kumar')).toBe('AJ Kumar');
    expect(canonicalPlayerName('McDonald')).toBe('McDonald');
    expect(canonicalPlayerName('')).toBe('');
  });

  it('is applied on weekly and tournament save paths', () => {
    expect(checkName(' nishanth ')).toBe('Nishanth');
    expect(cleanPlayerName('nishanth')).toBe('Nishanth');
    const session: Session = {
      venue: 'Frescati',
      startsAt: '2099-01-01T10:00',
      duration: '2hrs',
      courts: '6',
      notes: '',
      cancelled: false,
      revision: 1,
      players: 'nishanth, NISHANTH KUMAR',
      waitlist: 'ada',
    };
    const saved = reviseSession(session, undefined);
    expect(saved.players).toBe('Nishanth, Nishanth Kumar');
    expect(saved.waitlist).toBe('Ada');
  });

  it('treats existing case variants as one person for levels and stats', () => {
    expect(playerKey('nishanth')).toBe(playerKey('Nishanth'));
    expect(rosterNames('nishanth, Nishanth, NISHANTH')).toEqual(['Nishanth']);
    const game = (players: string): Session => ({
      venue: 'Frescati',
      startsAt: '2026-12-01T10:00',
      duration: '2hrs',
      courts: '6',
      notes: '',
      cancelled: false,
      revision: 1,
      players,
    });
    const stats = clubStats(
      { a: game('nishanth'), b: game('NISHANTH') },
      { [playerKey('Nishanth')]: { name: 'nishanth', tier: 'L5' } },
    );
    expect(stats.directory).toHaveLength(1);
    expect(stats.directory[0]).toMatchObject({
      name: 'Nishanth',
      tier: 'L5',
      sessions: 2,
    });
  });
});

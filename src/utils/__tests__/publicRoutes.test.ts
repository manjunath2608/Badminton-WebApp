import { describe, expect, it } from 'vitest';
import { getPublicSpectatorTournamentId, isPublicSpectatorHash } from '../publicRoutes';

describe('public spectator routes', () => {
  it('matches scoreboard and print hash routes', () => {
    expect(isPublicSpectatorHash('#/tournament/t1/follow')).toBe(true);
    expect(isPublicSpectatorHash('#/tournament/t1/scoreboard')).toBe(true);
    expect(isPublicSpectatorHash('#/tournament/t1/print')).toBe(true);
    expect(isPublicSpectatorHash('#/tournament/t1/join')).toBe(true);
    expect(isPublicSpectatorHash('#/tournament/t1/follow?team=p1')).toBe(true);
    expect(isPublicSpectatorHash('#/tournament/t1/scoreboard?court=1')).toBe(true);
  });

  it('does not match protected tournament management routes', () => {
    expect(isPublicSpectatorHash('#/tournament/t1/dashboard')).toBe(false);
    expect(isPublicSpectatorHash('#/tournament/t1/groups')).toBe(false);
    expect(isPublicSpectatorHash('#/users')).toBe(false);
    expect(isPublicSpectatorHash('')).toBe(false);
  });

  it('extracts the public tournament id from spectator links only', () => {
    expect(getPublicSpectatorTournamentId('#/tournament/t1/follow')).toBe('t1');
    expect(getPublicSpectatorTournamentId('#/tournament/t1/scoreboard')).toBe('t1');
    expect(getPublicSpectatorTournamentId('#/tournament/t1/join')).toBe('t1');
    expect(getPublicSpectatorTournamentId('#/tournament/tournament%20one/print')).toBe('tournament one');
    expect(getPublicSpectatorTournamentId('#/tournament/t1/dashboard')).toBeNull();
  });
});

import { describe, expect, it } from 'vitest';
import { isPublicSpectatorHash } from '../publicRoutes';

describe('public spectator routes', () => {
  it('matches scoreboard and print hash routes', () => {
    expect(isPublicSpectatorHash('#/tournament/t1/scoreboard')).toBe(true);
    expect(isPublicSpectatorHash('#/tournament/t1/print')).toBe(true);
    expect(isPublicSpectatorHash('#/tournament/t1/scoreboard?court=1')).toBe(true);
  });

  it('does not match protected tournament management routes', () => {
    expect(isPublicSpectatorHash('#/tournament/t1/dashboard')).toBe(false);
    expect(isPublicSpectatorHash('#/tournament/t1/groups')).toBe(false);
    expect(isPublicSpectatorHash('#/users')).toBe(false);
    expect(isPublicSpectatorHash('')).toBe(false);
  });
});

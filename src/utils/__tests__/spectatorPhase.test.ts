import { describe, expect, it } from 'vitest';
import { getSpectatorPhase } from '../spectatorPhase';

describe('getSpectatorPhase', () => {
  it('shows the registration landing before any match exists', () => {
    expect(getSpectatorPhase('setup', 0)).toBe('registration');
    expect(getSpectatorPhase('registration', 0)).toBe('registration');
    expect(getSpectatorPhase('group_stage', 0)).toBe('registration');
  });

  it('shows the event hub once matches exist, whatever the status', () => {
    expect(getSpectatorPhase('group_stage', 6)).toBe('event');
    expect(getSpectatorPhase('knockout', 1)).toBe('event');
    expect(getSpectatorPhase('registration', 3)).toBe('event');
  });

  it('keeps a completed tournament on the hub even without matches', () => {
    expect(getSpectatorPhase('completed', 0)).toBe('event');
  });
});

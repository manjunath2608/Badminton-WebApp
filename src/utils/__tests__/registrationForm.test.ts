import { describe, expect, it } from 'vitest';
import { firstTeamFieldError, validateTeamFields } from '../registrationForm';

const good = {
  player1: { name: ' Alice  Andersson ', whatsapp: '070 123 45 67', email: ' Alice@Example.com ' },
  player2: { name: 'Bob', whatsapp: '072 987 65 43', email: 'bob@example.com' },
};

describe('validateTeamFields', () => {
  it('normalises both partners', () => {
    const result = validateTeamFields(good);
    expect(result.errors).toEqual({});
    expect(result.valid).toEqual({
      player1: { name: 'Alice Andersson', phone: '+46701234567', email: 'alice@example.com' },
      player2: { name: 'Bob', phone: '+46729876543', email: 'bob@example.com' },
    });
  });

  it('reports every empty mandatory field at once', () => {
    const empty = { name: '', whatsapp: '', email: '' };
    const { errors, valid } = validateTeamFields({ player1: empty, player2: empty });
    expect(valid).toBeUndefined();
    expect(Object.keys(errors).sort()).toEqual(['p1Email', 'p1Name', 'p1Phone', 'p2Email', 'p2Name', 'p2Phone']);
  });

  it('requires different names, numbers and emails', () => {
    const { errors } = validateTeamFields({
      player1: good.player1,
      player2: { name: 'alice andersson', whatsapp: '+46701234567', email: 'ALICE@example.com' },
    });
    expect(errors).toEqual({
      p2Name: 'Player 2 must be a different player',
      p2Phone: 'Use a different WhatsApp number than Player 1',
      p2Email: 'Use a different email address than Player 1',
    });
  });

  it('words a single message with the player prefix for the store', () => {
    expect(firstTeamFieldError({ p2Phone: 'Use a different WhatsApp number than Player 1' }))
      .toBe('Player 2: Use a different WhatsApp number than Player 1');
    expect(firstTeamFieldError({ p1Name: 'Player 1 name is required', p1Email: 'x' })).toBe('Player 1 name is required');
    expect(firstTeamFieldError({})).toBeNull();
  });
});

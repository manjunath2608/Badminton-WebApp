import { describe, it, expect } from 'vitest';
import { ensureArray, ensureSetsArray } from '../firebaseSanitize';

describe('ensureArray', () => {
  it('returns arrays as-is', () => {
    expect(ensureArray([1, 2, 3])).toEqual([1, 2, 3]);
    expect(ensureArray(['a', 'b'])).toEqual(['a', 'b']);
  });

  it('converts Firebase-style objects to arrays', () => {
    expect(ensureArray({ '0': 'a', '1': 'b', '2': 'c' })).toEqual(['a', 'b', 'c']);
  });

  it('returns empty array for null/undefined', () => {
    expect(ensureArray(null)).toEqual([]);
    expect(ensureArray(undefined)).toEqual([]);
  });

  it('returns empty array for empty object', () => {
    expect(ensureArray({})).toEqual([]);
  });

  it('handles nested objects', () => {
    const input = { '0': { name: 'a' }, '1': { name: 'b' } };
    expect(ensureArray(input)).toEqual([{ name: 'a' }, { name: 'b' }]);
  });
});

describe('ensureSetsArray', () => {
  it('converts valid set objects', () => {
    const input = [{ pair1Points: 21, pair2Points: 15, isComplete: true }];
    const result = ensureSetsArray(input);
    expect(result[0].pair1Points).toBe(21);
    expect(result[0].pair2Points).toBe(15);
    expect(result[0].isComplete).toBe(true);
  });

  it('defaults missing values to 0', () => {
    const result = ensureSetsArray([{}]);
    expect(result[0].pair1Points).toBe(0);
    expect(result[0].pair2Points).toBe(0);
    expect(result[0].isComplete).toBe(false);
  });

  it('handles null/undefined input', () => {
    expect(ensureSetsArray(null)).toEqual([]);
    expect(ensureSetsArray(undefined)).toEqual([]);
  });

  it('handles Firebase-style object', () => {
    const input = {
      '0': { pair1Points: 21, pair2Points: 18, isComplete: true },
      '1': { pair1Points: 15, pair2Points: 21, isComplete: true },
    };
    const result = ensureSetsArray(input);
    expect(result.length).toBe(2);
    expect(result[0].pair1Points).toBe(21);
    expect(result[1].pair2Points).toBe(21);
  });

  it('preserves winnerId when present', () => {
    const input = [{ pair1Points: 21, pair2Points: 18, isComplete: true, winnerId: 'p1' }];
    const result = ensureSetsArray(input);
    expect(result[0].winnerId).toBe('p1');
  });
});

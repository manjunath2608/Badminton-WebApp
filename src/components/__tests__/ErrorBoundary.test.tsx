import { describe, expect, it } from 'vitest';
import { clearBadmintonLocalData } from '../clearLocalData';

describe('clearBadmintonLocalData', () => {
  it('clears app keys but preserves unsynced pending sync writes', () => {
    localStorage.clear();
    localStorage.setItem('badminton-tournaments', '{}');
    localStorage.setItem('badminton-pairs', '{}');
    localStorage.setItem('badminton-pending-sync-writes:uid-1', '{"writes":{}}');
    localStorage.setItem('badminton-pending-sync-writes:uid-2', '{"writes":{}}');
    localStorage.setItem('unrelated-key', 'keep');

    const removed = clearBadmintonLocalData(localStorage);

    expect(removed.sort()).toEqual(['badminton-pairs', 'badminton-tournaments']);
    expect(localStorage.getItem('badminton-pending-sync-writes:uid-1')).not.toBeNull();
    expect(localStorage.getItem('badminton-pending-sync-writes:uid-2')).not.toBeNull();
    expect(localStorage.getItem('unrelated-key')).toBe('keep');
  });
});

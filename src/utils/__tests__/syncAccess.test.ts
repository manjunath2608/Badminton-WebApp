import { describe, expect, it } from 'vitest';
import { deriveSyncAccess } from '../syncAccess';

describe('deriveSyncAccess', () => {
  it('owners and admins write and delete everything and replace public snapshots', () => {
    (['owner', 'admin'] as const).forEach((role) => {
      const access = deriveSyncAccess(role);
      expect(access.readOnly).toBe(false);
      expect(access.writableKeys).toBeUndefined();
      expect(access.canReplacePublicSnapshots).toBe(true);
      expect(access.childWriteKeys).toEqual(['tournaments', 'pairs', 'matches', 'groups', 'courts', 'scoreHistory', 'announcements']);
      expect(access.childDeleteKeys).toEqual(access.childWriteKeys);
    });
  });

  it('editors run the event: write everything incl. announcements, delete all but tournaments', () => {
    const access = deriveSyncAccess('editor');
    expect(access.readOnly).toBe(false);
    expect(access.canReplacePublicSnapshots).toBe(false);
    ['tournaments', 'pairs', 'matches', 'groups', 'courts', 'scoreHistory', 'announcements'].forEach((key) => {
      expect(access.writableKeys).toContain(key);
      expect(access.childWriteKeys).toContain(key);
    });
    expect(access.childDeleteKeys).not.toContain('tournaments');
    expect(access.childDeleteKeys).toEqual(expect.arrayContaining(['pairs', 'matches', 'groups', 'courts', 'scoreHistory', 'announcements']));
  });

  it('scorekeepers only write scoring-adjacent records and delete nothing', () => {
    const access = deriveSyncAccess('scorekeeper');
    expect(access.readOnly).toBe(false);
    expect(access.writableKeys).toEqual(['tournaments', 'matches', 'courts', 'scoreHistory']);
    expect(access.childWriteKeys).toEqual(['tournaments', 'matches', 'courts', 'scoreHistory']);
    expect(access.childDeleteKeys).toEqual([]);
  });

  it('viewers and role-less users are read-only with no write keys', () => {
    [deriveSyncAccess('viewer'), deriveSyncAccess(undefined), deriveSyncAccess(null)].forEach((access) => {
      expect(access.readOnly).toBe(true);
      expect(access.childWriteKeys).toEqual([]);
      expect(access.canReplacePublicSnapshots).toBe(false);
    });
  });
});

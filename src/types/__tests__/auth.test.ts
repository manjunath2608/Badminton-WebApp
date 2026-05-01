import { describe, expect, it } from 'vitest';
import { ROLE_PERMISSIONS, normalizeUserRole, roleStoragePatch } from '../auth';

describe('auth role compatibility helpers', () => {
  it('treats admin plus isOwner as the app owner role', () => {
    expect(normalizeUserRole('admin', true)).toBe('owner');
  });

  it('keeps legacy literal owner profiles readable as owner', () => {
    expect(normalizeUserRole('owner')).toBe('owner');
  });

  it('stores owners as Firebase-rule-compatible admin profiles', () => {
    expect(roleStoragePatch('owner')).toEqual({ role: 'admin', isOwner: true });
  });

  it('clears the owner marker when a user is assigned any non-owner role', () => {
    expect(roleStoragePatch('admin')).toEqual({ role: 'admin', isOwner: false });
    expect(roleStoragePatch('editor')).toEqual({ role: 'editor', isOwner: false });
    expect(roleStoragePatch('viewer')).toEqual({ role: 'viewer', isOwner: false });
  });

  it('keeps user management owner-only while admins retain tournament management', () => {
    expect(ROLE_PERMISSIONS.owner.canManageUsers).toBe(true);
    expect(ROLE_PERMISSIONS.admin.canManageUsers).toBe(false);
    expect(ROLE_PERMISSIONS.admin.canCreateTournament).toBe(true);
    expect(ROLE_PERMISSIONS.admin.canEditSettings).toBe(true);
  });
});

import { describe, expect, it } from 'vitest';
import { ROLE_ORDER, ROLE_PERMISSIONS, normalizeUserRole, roleStoragePatch } from '../auth';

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

  it('keeps the visible role order stable for user management', () => {
    expect(ROLE_ORDER).toEqual(['owner', 'admin', 'editor', 'viewer']);
  });

  it('keeps owner access fully open', () => {
    expect(ROLE_PERMISSIONS.owner.canManageUsers).toBe(true);
    expect(ROLE_PERMISSIONS.owner.canCreateTournament).toBe(true);
    expect(ROLE_PERMISSIONS.owner.canDeleteTournament).toBe(true);
    expect(ROLE_PERMISSIONS.owner.canEditSettings).toBe(true);
    expect(ROLE_PERMISSIONS.owner.canManageTeams).toBe(true);
    expect(ROLE_PERMISSIONS.owner.canEditScores).toBe(true);
    expect(ROLE_PERMISSIONS.owner.canManageGroups).toBe(true);
    expect(ROLE_PERMISSIONS.owner.canManageKnockout).toBe(true);
    expect(ROLE_PERMISSIONS.owner.canManageCourts).toBe(true);
    expect(ROLE_PERMISSIONS.owner.canShareTournament).toBe(true);
  });

  it('keeps admins on tournament management but away from user management', () => {
    expect(ROLE_PERMISSIONS.admin.canManageUsers).toBe(false);
    expect(ROLE_PERMISSIONS.admin.canCreateTournament).toBe(true);
    expect(ROLE_PERMISSIONS.admin.canDeleteTournament).toBe(true);
    expect(ROLE_PERMISSIONS.admin.canEditSettings).toBe(true);
    expect(ROLE_PERMISSIONS.admin.canManageTeams).toBe(true);
    expect(ROLE_PERMISSIONS.admin.canEditScores).toBe(true);
    expect(ROLE_PERMISSIONS.admin.canManageGroups).toBe(true);
    expect(ROLE_PERMISSIONS.admin.canManageKnockout).toBe(true);
    expect(ROLE_PERMISSIONS.admin.canManageCourts).toBe(true);
  });

  it('keeps editors inside existing tournament operations only', () => {
    expect(ROLE_PERMISSIONS.editor.canManageUsers).toBe(false);
    expect(ROLE_PERMISSIONS.editor.canCreateTournament).toBe(false);
    expect(ROLE_PERMISSIONS.editor.canDeleteTournament).toBe(false);
    expect(ROLE_PERMISSIONS.editor.canEditSettings).toBe(false);
    expect(ROLE_PERMISSIONS.editor.canManageTeams).toBe(true);
    expect(ROLE_PERMISSIONS.editor.canEditScores).toBe(true);
    expect(ROLE_PERMISSIONS.editor.canManageGroups).toBe(true);
    expect(ROLE_PERMISSIONS.editor.canManageKnockout).toBe(true);
    expect(ROLE_PERMISSIONS.editor.canManageCourts).toBe(true);
  });

  it('keeps viewers read-only', () => {
    expect(ROLE_PERMISSIONS.viewer.canManageUsers).toBe(false);
    expect(ROLE_PERMISSIONS.viewer.canCreateTournament).toBe(false);
    expect(ROLE_PERMISSIONS.viewer.canDeleteTournament).toBe(false);
    expect(ROLE_PERMISSIONS.viewer.canEditSettings).toBe(false);
    expect(ROLE_PERMISSIONS.viewer.canManageTeams).toBe(false);
    expect(ROLE_PERMISSIONS.viewer.canEditScores).toBe(false);
    expect(ROLE_PERMISSIONS.viewer.canManageGroups).toBe(false);
    expect(ROLE_PERMISSIONS.viewer.canManageKnockout).toBe(false);
    expect(ROLE_PERMISSIONS.viewer.canManageCourts).toBe(false);
  });
});

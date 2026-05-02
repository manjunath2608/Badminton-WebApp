import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getAllUsers, updateUserRole } from '../authStore';

const mocks = vi.hoisted(() => ({
  db: { name: 'database' },
  ref: vi.fn((_db: unknown, path: string) => ({ path })),
  get: vi.fn(),
  set: vi.fn(),
  onValue: vi.fn(),
  off: vi.fn(),
}));

vi.mock('../../lib/firebase', () => ({
  getFirebaseDatabase: vi.fn(() => mocks.db),
}));

vi.mock('firebase/database', () => ({
  ref: mocks.ref,
  get: mocks.get,
  set: mocks.set,
  onValue: mocks.onValue,
  off: mocks.off,
}));

function snapshot(value: unknown) {
  return {
    exists: () => value !== null,
    val: () => value,
  };
}

describe('authStore', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.set.mockResolvedValue(undefined);
  });

  it('reads legacy user profiles with the database key as uid fallback', async () => {
    mocks.get.mockResolvedValue(snapshot({
      owner: {
        email: 'owner@example.com',
        displayName: 'Owner',
        role: 'admin',
        isOwner: true,
      },
      viewer: {
        uid: 'viewer',
        email: 'viewer@example.com',
        displayName: 'Viewer',
        role: 'viewer',
        isOwner: false,
      },
    }));

    const users = await getAllUsers();

    expect(users).toEqual([
      expect.objectContaining({ uid: 'owner', role: 'owner' }),
      expect.objectContaining({ uid: 'viewer', role: 'viewer' }),
    ]);
  });

  it('rewrites a complete Firebase-valid profile when updating a role', async () => {
    mocks.get.mockResolvedValue(snapshot({
      uid: 'viewer',
      email: 'viewer@example.com',
      displayName: 'Viewer',
      photoURL: 'https://example.com/avatar.jpg',
      phoneNumber: '+46701234567',
      role: 'viewer',
      isOwner: false,
      createdAt: '2026-05-01T09:00:00.000Z',
      lastLoginAt: '2026-05-02T09:00:00.000Z',
      favoriteCourt: 'Court 1',
    }));

    const ok = await updateUserRole('viewer', 'owner');

    expect(ok).toBe(true);
    expect(mocks.ref).toHaveBeenCalledWith(mocks.db, 'users/viewer');
    expect(mocks.set).toHaveBeenCalledWith({ path: 'users/viewer' }, {
      uid: 'viewer',
      email: 'viewer@example.com',
      displayName: 'Viewer',
      photoURL: 'https://example.com/avatar.jpg',
      phoneNumber: '+46701234567',
      role: 'admin',
      isOwner: true,
      createdAt: '2026-05-01T09:00:00.000Z',
      lastLoginAt: '2026-05-02T09:00:00.000Z',
      favoriteCourt: 'Court 1',
    });
  });

  it('repairs missing legacy profile fields while changing role', async () => {
    mocks.get.mockResolvedValue(snapshot({
      email: 'legacy@example.com',
      displayName: 'Legacy',
      role: 'viewer',
    }));

    const ok = await updateUserRole('legacy', 'editor');

    expect(ok).toBe(true);
    expect(mocks.set).toHaveBeenCalledWith({ path: 'users/legacy' }, expect.objectContaining({
      uid: 'legacy',
      email: 'legacy@example.com',
      displayName: 'Legacy',
      photoURL: null,
      phoneNumber: null,
      role: 'editor',
      isOwner: false,
      createdAt: expect.any(String),
      lastLoginAt: expect.any(String),
    }));
  });

  it('returns false when Firebase rejects the role write', async () => {
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.get.mockResolvedValue(snapshot({
      uid: 'viewer',
      role: 'viewer',
      isOwner: false,
    }));
    mocks.set.mockRejectedValue(new Error('permission_denied'));

    const ok = await updateUserRole('viewer', 'admin');

    expect(ok).toBe(false);
    expect(consoleSpy).toHaveBeenCalled();
    consoleSpy.mockRestore();
  });
});

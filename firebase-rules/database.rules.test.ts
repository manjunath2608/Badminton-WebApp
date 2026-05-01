// @vitest-environment node

import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  RulesTestEnvironment,
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from '@firebase/rules-unit-testing';
import { get, ref, set, update } from 'firebase/database';
import { roleStoragePatch } from '../src/types/auth';

const PROJECT_ID = 'badminton-rules-test';

let testEnv: RulesTestEnvironment;

function dbAs(uid: string) {
  return testEnv.authenticatedContext(uid).database();
}

function ownerProfile(uid = 'owner') {
  return {
    uid,
    email: `${uid}@example.com`,
    displayName: uid,
    phoneNumber: null,
    photoURL: null,
    role: 'admin',
    isOwner: true,
    createdAt: '2026-05-01T00:00:00.000Z',
    lastLoginAt: '2026-05-01T00:00:00.000Z',
  };
}

function userProfile(uid: string, role: 'admin' | 'editor' | 'viewer') {
  return {
    uid,
    email: `${uid}@example.com`,
    displayName: uid,
    phoneNumber: null,
    photoURL: null,
    role,
    isOwner: false,
    createdAt: '2026-05-01T00:00:00.000Z',
    lastLoginAt: '2026-05-01T00:00:00.000Z',
  };
}

beforeAll(async () => {
  testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    database: {
      host: '127.0.0.1',
      port: 9000,
      rules: readFileSync('database.rules.json', 'utf8'),
    },
  });
});

beforeEach(async () => {
  await testEnv.clearDatabase();
  await testEnv.withSecurityRulesDisabled(async (context) => {
    await set(ref(context.database(), '/'), {
      users: {
        owner: ownerProfile(),
        admin: userProfile('admin', 'admin'),
        editor: userProfile('editor', 'editor'),
        viewer: userProfile('viewer', 'viewer'),
      },
      adminRequests: {
        viewer: {
          uid: 'viewer',
          displayName: 'viewer',
          email: 'viewer@example.com',
          status: 'pending',
          requestedAt: '2026-05-01T00:00:00.000Z',
        },
      },
      tournaments: {
        t1: { id: 't1', name: 'Seeded Tournament' },
      },
    });
  });
});

afterAll(async () => {
  await testEnv.cleanup();
});

describe('Realtime Database owner/user profile rules', () => {
  it('lets owners read the full user list', async () => {
    await assertSucceeds(get(ref(dbAs('owner'), 'users')));
  });

  it('does not let admins read the full user list', async () => {
    await assertFails(get(ref(dbAs('admin'), 'users')));
  });

  it('lets admins read their own profile but not other user profiles', async () => {
    await assertSucceeds(get(ref(dbAs('admin'), 'users/admin')));
    await assertFails(get(ref(dbAs('admin'), 'users/viewer')));
  });

  it('lets owners promote a user to owner using the Firebase-compatible shape', async () => {
    await assertSucceeds(update(ref(dbAs('owner'), 'users/viewer'), roleStoragePatch('owner')));
    const snapshot = await get(ref(dbAs('owner'), 'users/viewer'));
    const value = snapshot.val();

    if (!value || typeof value !== 'object') {
      throw new Error('Expected promoted user profile to exist');
    }

    if (value.role !== 'admin' || value.isOwner !== true) {
      throw new Error('Owner promotion must store role=admin and isOwner=true for rules compatibility');
    }
  });

  it('rejects literal role=owner writes so user reads do not break again', async () => {
    await assertFails(update(ref(dbAs('owner'), 'users/viewer'), { role: 'owner' }));
  });

  it('does not let admins make themselves owners', async () => {
    await assertFails(update(ref(dbAs('admin'), 'users/admin'), { isOwner: true }));
  });

  it('lets users create only their own viewer profile', async () => {
    await assertSucceeds(set(ref(dbAs('new-user'), 'users/new-user'), userProfile('new-user', 'viewer')));
    await assertFails(set(ref(dbAs('second-user'), 'users/second-user'), userProfile('second-user', 'admin')));
  });
});

describe('Realtime Database admin request rules', () => {
  it('lets owners read and resolve admin requests', async () => {
    await assertSucceeds(get(ref(dbAs('owner'), 'adminRequests')));
    await assertSucceeds(update(ref(dbAs('owner'), 'adminRequests/viewer'), {
      status: 'approved',
      resolvedAt: '2026-05-01T00:05:00.000Z',
      resolvedBy: 'owner',
    }));
  });

  it('does not let admins read all admin requests', async () => {
    await assertFails(get(ref(dbAs('admin'), 'adminRequests')));
  });

  it('lets users create their own pending admin request only', async () => {
    await assertSucceeds(set(ref(dbAs('editor'), 'adminRequests/editor'), {
      uid: 'editor',
      displayName: 'editor',
      email: 'editor@example.com',
      status: 'pending',
      requestedAt: '2026-05-01T00:10:00.000Z',
    }));

    await assertFails(set(ref(dbAs('editor'), 'adminRequests/viewer'), {
      uid: 'viewer',
      displayName: 'viewer',
      email: 'viewer@example.com',
      status: 'pending',
      requestedAt: '2026-05-01T00:10:00.000Z',
    }));
  });
});

describe('Realtime Database tournament data rules', () => {
  it('lets authenticated users read tournament data', async () => {
    await assertSucceeds(get(ref(dbAs('viewer'), 'tournaments')));
  });

  it('lets admins and editors write tournament data, but not viewers', async () => {
    await assertSucceeds(update(ref(dbAs('admin'), 'tournaments/t1'), { name: 'Admin Update' }));
    await assertSucceeds(update(ref(dbAs('editor'), 'matches/m1'), { id: 'm1', status: 'scheduled' }));
    await assertFails(update(ref(dbAs('viewer'), 'tournaments/t1'), { name: 'Viewer Update' }));
  });
});

// @vitest-environment node

import { readFileSync } from 'node:fs';
import { createMockUserToken } from '@firebase/util';
import { rosterRemovalPatch, removalCredit, saveRosterRemoval } from '../src/weekly/rosterRemoval';
import { playerBalances, publicBalances, type Payment } from '../src/weekly/finance';
import { playerKey } from '../src/weekly/club';
import { expireWeeklyArchives } from '../scripts/expire-weekly-archives.mjs';
import { saveWeeklySession } from '../src/weekly/saveSession';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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

function publicDb() {
  return testEnv.unauthenticatedContext().database();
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

function userProfile(uid: string, role: 'admin' | 'editor' | 'scorekeeper' | 'viewer') {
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
        legacyOwner: { ...ownerProfile('legacyOwner'), role: 'owner', isOwner: false },
        admin: userProfile('admin', 'admin'),
        editor: userProfile('editor', 'editor'),
        scorekeeper: userProfile('scorekeeper', 'scorekeeper'),
        viewer: userProfile('viewer', 'viewer'),
        tournamentOwner: userProfile('tournamentOwner', 'viewer'),
        tournamentAdmin: userProfile('tournamentAdmin', 'viewer'),
        tournamentEditor: userProfile('tournamentEditor', 'viewer'),
        tournamentScorekeeper: userProfile('tournamentScorekeeper', 'viewer'),
        tournamentViewer: userProfile('tournamentViewer', 'viewer'),
        legacyMissingUid: {
          email: 'legacy-missing-uid@example.com',
          displayName: 'legacyMissingUid',
          phoneNumber: null,
          photoURL: null,
          role: 'viewer',
          isOwner: false,
          createdAt: '2026-05-01T00:00:00.000Z',
          lastLoginAt: '2026-05-01T00:00:00.000Z',
        },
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
      tournamentMembers: {
        t1: {
          tournamentOwner: {
            uid: 'tournamentOwner',
            tournamentId: 't1',
            role: 'owner',
            createdAt: '2026-05-01T00:00:00.000Z',
          },
          tournamentAdmin: {
            uid: 'tournamentAdmin',
            tournamentId: 't1',
            role: 'admin',
            createdAt: '2026-05-01T00:00:00.000Z',
          },
          tournamentEditor: {
            uid: 'tournamentEditor',
            tournamentId: 't1',
            role: 'editor',
            createdAt: '2026-05-01T00:00:00.000Z',
          },
          tournamentScorekeeper: {
            uid: 'tournamentScorekeeper',
            tournamentId: 't1',
            role: 'scorekeeper',
            createdAt: '2026-05-01T00:00:00.000Z',
          },
        },
      },
      tournaments: {
        t1: { id: 't1', name: 'Seeded Tournament' },
      },
      pairs: {
        p1: {
          id: 'p1',
          tournamentId: 't1',
          teamName: 'Team One',
          player1: { id: 'u1', name: 'Private Player One', phone: '+46700000001', email: 'one@example.com' },
          player2: { id: 'u2', name: 'Private Player Two', phone: '+46700000002', email: 'two@example.com' },
          isActive: true,
          createdAt: '2026-05-01T00:00:00.000Z',
        },
      },
      matches: {
        m1: {
          id: 'm1',
          tournamentId: 't1',
          pair1Id: 'p1',
          pair2Id: 'p2',
          status: 'scheduled',
          score: {
            sets: [],
            setsWonByPair1: 0,
            setsWonByPair2: 0,
            totalPointsPair1: 0,
            totalPointsPair2: 0,
            isComplete: false,
          },
          stage: 'group',
          groupId: 'g1',
          round: 1,
          createdAt: '2026-05-01T00:00:00.000Z',
        },
      },
      groups: {
        g1: { id: 'g1', tournamentId: 't1', name: 'A', pairIds: ['p1'], matchIds: ['m1'] },
      },
      courts: {
        c1: { id: 'c1', tournamentId: 't1', name: 'Court 1', status: 'available', matchesPlayed: 0 },
      },
      scoreHistory: {
        e1: { id: 'e1', tournamentId: 't1', matchId: 'm1' },
      },
      announcements: {
        a1: {
          id: 'a1',
          tournamentId: 't1',
          message: 'Welcome',
          authorId: 'owner',
          authorName: 'Owner',
          createdAt: '2026-05-01T00:00:00.000Z',
          isPinned: true,
        },
      },
      publicTournaments: {
        t1: {
          updatedAt: '2026-05-01T00:00:00.000Z',
          tournaments: {
            t1: { id: 't1', name: 'Seeded Tournament' },
          },
          pairs: {
            p1: {
              id: 'p1',
              tournamentId: 't1',
              teamName: 'Team One',
              player1: { id: 'p1-public-player-1', name: '' },
              player2: { id: 'p1-public-player-2', name: '' },
              isActive: true,
              createdAt: '2026-05-01T00:00:00.000Z',
            },
          },
          matches: {
            m1: {
              id: 'm1',
              tournamentId: 't1',
              pair1Id: 'p1',
              pair2Id: 'p2',
              status: 'scheduled',
              score: {
                sets: [],
                setsWonByPair1: 0,
                setsWonByPair2: 0,
                totalPointsPair1: 0,
                totalPointsPair2: 0,
                isComplete: false,
              },
              stage: 'group',
              groupId: 'g1',
              round: 1,
              createdAt: '2026-05-01T00:00:00.000Z',
            },
          },
          groups: {
            g1: { id: 'g1', tournamentId: 't1', name: 'A', pairIds: ['p1'], matchIds: ['m1'] },
          },
          courts: {
            c1: { id: 'c1', tournamentId: 't1', name: 'Court 1', status: 'available', matchesPlayed: 0 },
          },
          announcements: {
            a1: {
              id: 'a1',
              tournamentId: 't1',
              message: 'Welcome',
              authorId: 'public',
              authorName: 'Owner',
              createdAt: '2026-05-01T00:00:00.000Z',
              isPinned: true,
            },
          },
        },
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

  it('lets legacy literal owners read users and migrate to the compatible owner shape', async () => {
    await assertSucceeds(get(ref(dbAs('legacyOwner'), 'users')));
    await assertSucceeds(update(ref(dbAs('legacyOwner'), 'users/legacyOwner'), roleStoragePatch('owner')));

    const snapshot = await get(ref(dbAs('legacyOwner'), 'users/legacyOwner'));
    const value = snapshot.val();

    if (!value || typeof value !== 'object') {
      throw new Error('Expected migrated legacy owner profile to exist');
    }

    if (value.role !== 'admin' || value.isOwner !== true) {
      throw new Error('Legacy owner migration must store role=admin and isOwner=true');
    }
  });

  it('does not let admins read the full user list', async () => {
    await assertFails(get(ref(dbAs('admin'), 'users')));
  });

  it('does not let scorekeepers read the full user list', async () => {
    await assertFails(get(ref(dbAs('scorekeeper'), 'users')));
  });

  it('lets admins read their own profile but not other user profiles', async () => {
    await assertSucceeds(get(ref(dbAs('admin'), 'users/admin')));
    await assertFails(get(ref(dbAs('admin'), 'users/viewer')));
  });

  it('lets owners promote a user to owner using the Firebase-compatible shape', async () => {
    await assertSucceeds(update(ref(dbAs('owner'), 'users/viewer'), { uid: 'viewer', ...roleStoragePatch('owner') }));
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

  it('lets owners repair legacy user profiles while changing role', async () => {
    await assertSucceeds(update(ref(dbAs('owner'), 'users/legacyMissingUid'), {
      uid: 'legacyMissingUid',
      ...roleStoragePatch('editor'),
    }));

    const snapshot = await get(ref(dbAs('owner'), 'users/legacyMissingUid'));
    const value = snapshot.val();

    if (!value || value.uid !== 'legacyMissingUid' || value.role !== 'editor' || value.isOwner !== false) {
      throw new Error('Legacy profile role updates must repair uid and preserve Firebase-compatible role storage');
    }
  });

  it('lets owners rewrite the complete profile shape used by role management', async () => {
    await assertSucceeds(set(ref(dbAs('owner'), 'users/viewer'), {
      ...userProfile('viewer', 'admin'),
      isOwner: true,
      favoriteCourt: 'Court 1',
    }));

    const snapshot = await get(ref(dbAs('owner'), 'users/viewer'));
    const value = snapshot.val();

    if (!value || value.uid !== 'viewer' || value.role !== 'admin' || value.isOwner !== true) {
      throw new Error('Complete profile role writes must keep owner-managed updates rule-valid');
    }
  });

  it('does not let admins make themselves owners', async () => {
    await assertFails(update(ref(dbAs('admin'), 'users/admin'), { isOwner: true }));
  });

  it('lets users update their own phone number without changing access', async () => {
    await assertSucceeds(set(ref(dbAs('viewer'), 'users/viewer/phoneNumber'), '+46701234567'));

    const snapshot = await get(ref(dbAs('viewer'), 'users/viewer'));
    const value = snapshot.val();

    if (!value || value.phoneNumber !== '+46701234567' || value.role !== 'viewer' || value.isOwner !== false) {
      throw new Error('Own phone update must not change role fields');
    }
  });

  it('does not let users promote themselves through profile field writes', async () => {
    await assertFails(set(ref(dbAs('viewer'), 'users/viewer/role'), 'admin'));
    await assertFails(set(ref(dbAs('viewer'), 'users/viewer/isOwner'), true));
  });

  it('lets users create only their own viewer profile', async () => {
    await assertSucceeds(set(ref(dbAs('new-user'), 'users/new-user'), userProfile('new-user', 'viewer')));
    await assertFails(set(ref(dbAs('second-user'), 'users/second-user'), userProfile('second-user', 'admin')));
    await assertFails(set(ref(dbAs('third-user'), 'users/third-user'), userProfile('third-user', 'scorekeeper')));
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
    await assertSucceeds(get(ref(dbAs('viewer'), 'scoreHistory')));
  });

  it('keeps pairs (player phone/email) readable by staff only', async () => {
    await assertFails(get(ref(publicDb(), 'pairs')));
    await assertFails(get(ref(dbAs('viewer'), 'pairs')));
    await assertFails(get(ref(dbAs('viewer'), 'pairs/p1')));
    await assertFails(get(ref(dbAs('tournamentViewer'), 'pairs/p1')));
    for (const uid of ['owner', 'admin', 'editor', 'scorekeeper']) {
      await assertSucceeds(get(ref(dbAs(uid), 'pairs')));
    }
    for (const uid of ['tournamentOwner', 'tournamentAdmin', 'tournamentEditor', 'tournamentScorekeeper']) {
      await assertSucceeds(get(ref(dbAs(uid), 'pairs/p1')));
    }
  });

  it('does not let scorekeepers change match pair ids but allows filling empty bracket slots', async () => {
    await assertFails(update(ref(dbAs('scorekeeper'), 'matches/m1'), { pair1Id: 'p9' }));
    await assertFails(update(ref(dbAs('scorekeeper'), 'matches/m1'), { pair2Id: null }));
    await assertFails(update(ref(dbAs('tournamentScorekeeper'), 'matches/m1'), { pair2Id: 'p9' }));
    await assertSucceeds(update(ref(dbAs('scorekeeper'), 'matches/m1'), { status: 'in_progress' }));
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await set(ref(context.database(), 'matches/m2'), {
        id: 'm2', tournamentId: 't1', pair1Id: '', pair2Id: '', status: 'scheduled', stage: 'knockout',
        groupId: 'g1', round: 2, createdAt: '2026-05-01T00:00:00.000Z',
      });
    });
    await assertSucceeds(update(ref(dbAs('scorekeeper'), 'matches/m2'), { pair1Id: 'p1' }));
    await assertFails(update(ref(dbAs('scorekeeper'), 'matches/m2'), { pair1Id: 'p9' }));
    await assertSucceeds(update(ref(dbAs('editor'), 'matches/m1'), { pair1Id: 'p9' }));
  });

  it('lets scorekeepers re-advance a corrected winner into an unplayed knockout slot only', async () => {
    await testEnv.withSecurityRulesDisabled(async (context) => {
      await set(ref(context.database(), 'pairs/p2'), {
        id: 'p2', tournamentId: 't1', teamName: 'Team Two', isActive: true, createdAt: '2026-05-01T00:00:00.000Z',
        player1: { id: 'u3', name: 'P3' }, player2: { id: 'u4', name: 'P4' },
      });
      await set(ref(context.database(), 'matches/sf1'), {
        id: 'sf1', tournamentId: 't1', pair1Id: 'p1', pair2Id: '', status: 'scheduled', stage: 'semifinal',
        round: 2, createdAt: '2026-05-01T00:00:00.000Z',
        score: { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false },
      });
    });
    // Corrected quarter-final winner replaces the slot team: a real pair of the same tournament.
    await assertSucceeds(update(ref(dbAs('scorekeeper'), 'matches/sf1'), { pair1Id: 'p2' }));
    await assertFails(update(ref(dbAs('scorekeeper'), 'matches/sf1'), { pair1Id: 'p9' }));
    // Once the match has started it is locked again.
    await assertSucceeds(update(ref(dbAs('scorekeeper'), 'matches/sf1'), { status: 'in_progress' }));
    await assertFails(update(ref(dbAs('scorekeeper'), 'matches/sf1'), { pair1Id: 'p1' }));
  });

  it('accepts plate-bracket matches (new `bracket` field) and lets scorekeepers fill empty plate slots', async () => {
    const plateMatch = {
      id: 'pm1', tournamentId: 't1', pair1Id: '', pair2Id: '', status: 'scheduled', stage: 'final',
      bracket: 'plate', round: 1, createdAt: '2026-05-01T00:00:00.000Z',
    };
    await assertSucceeds(set(ref(dbAs('editor'), 'matches/pm1'), plateMatch));
    await assertSucceeds(update(ref(dbAs('scorekeeper'), 'matches/pm1'), { pair1Id: 'p1' }));
    await assertFails(update(ref(dbAs('scorekeeper'), 'matches/pm1'), { pair1Id: 'p9' }));
    await assertSucceeds(update(ref(dbAs('scorekeeper'), 'matches/pm1'), { status: 'in_progress' }));
  });

  it('makes scoreHistory create-only for scorekeepers', async () => {
    const event = (id: string, description: string) => ({
      id, matchId: 'm1', tournamentId: 't1', timestamp: '2026-05-01T00:30:00.000Z', type: 'score_update',
      previousScore: { sets: [], isComplete: false }, newScore: { sets: [], isComplete: false },
      previousStatus: 'scheduled', newStatus: 'in_progress', description,
    });
    await assertSucceeds(set(ref(dbAs('scorekeeper'), 'scoreHistory/e5'), event('e5', 'first')));
    await assertFails(set(ref(dbAs('scorekeeper'), 'scoreHistory/e5'), event('e5', 'tampered')));
    await assertFails(set(ref(dbAs('scorekeeper'), 'scoreHistory/e5'), null));
    await assertSucceeds(set(ref(dbAs('tournamentScorekeeper'), 'scoreHistory/e6'), event('e6', 'first')));
    await assertFails(set(ref(dbAs('tournamentScorekeeper'), 'scoreHistory/e6'), event('e6', 'tampered')));
  });

  it('stops scorekeepers from deleting or gutting public snapshots', async () => {
    await assertFails(set(ref(dbAs('scorekeeper'), 'publicTournaments/t1'), null));
    await assertFails(set(ref(dbAs('tournamentScorekeeper'), 'publicTournaments/t1'), null));
    await assertFails(set(ref(dbAs('scorekeeper'), 'publicTournaments/t1/tournaments'), null));
    await assertFails(set(ref(dbAs('scorekeeper'), 'publicTournaments/t1/matches/m1'), { junk: true }));
    await assertFails(set(ref(dbAs('viewer'), 'publicTournaments/t1/updatedAt'), 'x'));
    await assertSucceeds(get(ref(publicDb(), 'publicTournaments/t1')));
  });

  it('keeps public snapshots open to new optional registration fields', async () => {
    await assertSucceeds(update(ref(dbAs('owner'), 'publicTournaments/t1/tournaments/t1'), {
      registration: { opensAt: '2026-05-01T00:00:00.000Z', deadline: '2026-05-10T00:00:00.000Z' },
    }));
  });

  it('lets public spectator pages read only sanitized public snapshots', async () => {
    const db = publicDb();

    await assertSucceeds(get(ref(db, 'publicTournaments/t1')));

    const privatePaths = ['tournaments', 'pairs', 'matches', 'groups', 'courts', 'scoreHistory', 'announcements', 'registrationRequests', 'users', 'adminRequests'];
    for (const path of privatePaths) {
      await assertFails(get(ref(db, path)));
    }
  });

  it('does not let unauthenticated spectators write public tournament data', async () => {
    const db = publicDb();

    await assertFails(update(ref(db, 'matches/m1'), { status: 'completed' }));
    await assertFails(update(ref(db, 'publicTournaments/t1/matches/m1'), { status: 'completed' }));
    await assertFails(set(ref(db, 'announcements/a2'), { id: 'a2', tournamentId: 't1', title: 'Nope' }));
  });

  it('lets unauthenticated captains create pending registration requests only', async () => {
    const db = publicDb();

    await assertSucceeds(set(ref(db, 'registrationRequests/t1/request-1'), {
      id: 'request-1',
      tournamentId: 't1',
      type: 'team_registration',
      status: 'pending',
      teamName: 'Public Team',
      player1: { name: 'Alice', phone: '+46700000001' },
      player2: { name: 'Bob', email: 'bob@example.com' },
      requester: { name: 'Alice', email: 'alice@example.com' },
      skillLevel: 'intermediate',
      createdAt: '2026-05-01T00:10:00.000Z',
      updatedAt: '2026-05-01T00:10:00.000Z',
    }));

    await assertSucceeds(set(ref(db, 'registrationRequests/t1/checkin-1'), {
      id: 'checkin-1',
      tournamentId: 't1',
      type: 'check_in',
      status: 'pending',
      pairId: 'p1',
      teamName: 'Team One',
      requester: { name: 'Team Captain', phone: '+46700000003' },
      createdAt: '2026-05-01T00:11:00.000Z',
      updatedAt: '2026-05-01T00:11:00.000Z',
    }));

    await assertFails(set(ref(db, 'registrationRequests/t1/request-approved'), {
      id: 'request-approved',
      tournamentId: 't1',
      type: 'team_registration',
      status: 'approved',
      teamName: 'Bad Status',
      player1: { name: 'Alice' },
      player2: { name: 'Bob' },
      requester: { name: 'Alice', email: 'alice@example.com' },
      createdAt: '2026-05-01T00:12:00.000Z',
      updatedAt: '2026-05-01T00:12:00.000Z',
    }));
  });

  it('accepts the simplified public registration request with a payment answer', async () => {
    const db = publicDb();
    const base = {
      tournamentId: 't1',
      type: 'team_registration',
      status: 'pending',
      teamName: 'Alice / Bob',
      player1: { name: 'Alice' },
      player2: { name: 'Bob' },
      requester: { name: 'Alice', email: 'alice@example.com', phone: '+46701234567' },
      createdAt: '2026-05-01T00:10:00.000Z',
      updatedAt: '2026-05-01T00:10:00.000Z',
    };

    await assertSucceeds(set(ref(db, 'registrationRequests/t1/simple-paid'), { ...base, id: 'simple-paid', paymentStatus: 'paid' }));
    await assertSucceeds(set(ref(db, 'registrationRequests/t1/simple-unpaid'), { ...base, id: 'simple-unpaid', paymentStatus: 'unpaid' }));
    // Legacy fallback used by the app while old rules are deployed: payment carried in the note.
    await assertSucceeds(set(ref(db, 'registrationRequests/t1/simple-note'), { ...base, id: 'simple-note', note: 'Payment reported: paid' }));
    await assertFails(set(ref(db, 'registrationRequests/t1/simple-bad'), { ...base, id: 'simple-bad', paymentStatus: 'maybe' }));
    await assertFails(set(ref(db, 'registrationRequests/t1/simple-extra'), { ...base, id: 'simple-extra', paymentConfirmed: true }));
    await assertFails(set(ref(db, 'registrationRequests/t1/simple-nocontact'), {
      ...base, id: 'simple-nocontact', requester: { name: 'Alice' }, paymentStatus: 'paid',
    }));
  });

  it('accepts per-player WhatsApp and email on public requests (no rules change needed) and rejects unknown fields', async () => {
    const db = publicDb();
    const base = {
      tournamentId: 't1',
      type: 'team_registration',
      status: 'pending',
      teamName: 'Alice / Bob',
      player1: { name: 'Alice', phone: '+46701234567', email: 'alice@example.com' },
      player2: { name: 'Bob', phone: '+46729876543', email: 'bob@example.com' },
      requester: { name: 'Alice', email: 'alice@example.com', phone: '+46701234567' },
      paymentStatus: 'unpaid',
      createdAt: '2026-05-01T00:10:00.000Z',
      updatedAt: '2026-05-01T00:10:00.000Z',
    };
    await assertSucceeds(set(ref(db, 'registrationRequests/t1/both-contacts'), { ...base, id: 'both-contacts' }));
    // The audit field lives on the private pair, never on the request.
    await assertFails(set(ref(db, 'registrationRequests/t1/audit-on-request'), { ...base, id: 'audit-on-request', requestedCategoryId: 't2' }));
    await assertFails(set(ref(db, 'registrationRequests/t1/extra-player-field'), {
      ...base, id: 'extra-player-field', player2: { ...base.player2, nickname: 'B' },
    }));
  });

  it('lets staff save both players\' contacts and the original category on a private pair', async () => {
    await assertSucceeds(set(ref(dbAs('tournamentEditor'), 'pairs/p-moved'), {
      id: 'p-moved',
      tournamentId: 't1',
      requestedCategoryId: 't2',
      teamName: 'Alice / Bob',
      player1: { id: 'p-moved-p1', name: 'Alice', phone: '+46701234567', email: 'alice@example.com' },
      player2: { id: 'p-moved-p2', name: 'Bob', phone: '+46729876543', email: 'bob@example.com' },
      isActive: true,
      createdAt: '2026-05-01T00:20:00.000Z',
    }));
    // Moving a team to another category is a plain update of its tournamentId.
    await assertSucceeds(update(ref(dbAs('tournamentEditor'), 'pairs/p-moved'), { tournamentId: 't1', seeding: null }));
    await assertFails(get(ref(publicDb(), 'pairs/p-moved')));
    await assertFails(set(ref(dbAs('tournamentViewer'), 'pairs/p-moved/requestedCategoryId'), 't9'));
    // Public snapshots only allow server-built sanitized pairs: contacts cannot be written there by staff pages either.
    await assertFails(set(ref(publicDb(), 'publicTournaments/t1/pairs/p-moved/player1/email'), 'alice@example.com'));
  });

  it('accepts a public withdrawal flag while keeping withdrawal notes and timestamps private', async () => {
    const pair = ref(dbAs('owner'), 'publicTournaments/t1/pairs/p1');
    await assertSucceeds(update(pair, { isActive: false, withdrawn: true }));
    await assertFails(update(pair, { withdrawn: 'yes' }));
    await assertFails(update(pair, { withdrawalReason: 'Injury' }));
    await assertFails(update(pair, { withdrawnAt: '2026-05-01T10:00:00Z' }));
  });

  it('lets staff store payment fields on private pairs but never in public snapshots', async () => {
    await assertSucceeds(set(ref(dbAs('tournamentEditor'), 'pairs/p-pay'), {
      id: 'p-pay',
      tournamentId: 't1',
      teamName: 'Alice / Bob',
      player1: { id: 'p-pay-p1', name: 'Alice', phone: '+46701234567', email: 'alice@example.com' },
      player2: { id: 'p-pay-p2', name: 'Bob' },
      paymentStatus: 'paid',
      paymentConfirmed: true,
      isActive: true,
      createdAt: '2026-05-01T00:20:00.000Z',
    }));
    await assertSucceeds(update(ref(dbAs('admin'), 'pairs/p-pay'), { paymentStatus: 'unpaid', paymentConfirmed: false }));
    await assertSucceeds(update(ref(dbAs('owner'), 'pairs/p-pay'), { paymentStatus: 'paid', paymentConfirmed: true }));
    await assertSucceeds(update(ref(dbAs('tournamentAdmin'), 'pairs/p-pay'), { paymentStatus: 'unpaid', paymentConfirmed: false }));
    await assertFails(set(ref(dbAs('tournamentViewer'), 'pairs/p-pay2'), {
      id: 'p-pay2', tournamentId: 't1', teamName: 'X', paymentStatus: 'paid',
    }));
    await assertFails(set(ref(dbAs('owner'), 'publicTournaments/t1/pairs/p1/paymentStatus'), 'paid'));
    await assertFails(set(ref(dbAs('owner'), 'publicTournaments/t1/pairs/p1/paymentConfirmed'), true));
  });

  it('lets only owners and admins CHANGE payment on pairs; editors can still write the pair and create pairs with a payment carried over', async () => {
    const paid = {
      id: 'p-edit', tournamentId: 't1', teamName: 'Edit Team',
      player1: { id: 'e1', name: 'Eli' }, player2: { id: 'e2', name: 'Eve' },
      paymentStatus: 'paid', paymentConfirmed: false, isActive: true, createdAt: '2026-05-01T00:20:00.000Z',
    };
    // The same pair with the payment fields left out (replacing a paid pair with an unpaid-looking one).
    const withoutPayment = (id: string) => ({
      id, tournamentId: 't1', teamName: 'Edit Team',
      player1: { id: 'e1', name: 'Eli' }, player2: { id: 'e2', name: 'Eve' },
      isActive: true, createdAt: '2026-05-01T00:20:00.000Z',
    });
    // Approving a request / pairing two players creates the pair with the payment state of the request.
    for (const [who, id] of [['editor', 'p-edit'], ['tournamentEditor', 'p-edit2']] as const) {
      await assertSucceeds(set(ref(dbAs(who), `pairs/${id}`), { ...paid, id }));
      // Normal editing resends the unchanged payment values (whole object, partial update, deep path).
      await assertSucceeds(set(ref(dbAs(who), `pairs/${id}`), { ...paid, id, teamName: 'Renamed', checkedIn: true }));
      await assertSucceeds(update(ref(dbAs(who), `pairs/${id}`), { teamName: 'Renamed again', paymentStatus: 'paid' }));
      await assertSucceeds(set(ref(dbAs(who), `pairs/${id}/teamName`), 'Deep rename'));
      await assertSucceeds(update(ref(dbAs(who)), { [`pairs/${id}/seeding`]: 2 }));
      // But never a change: confirm, un-mark, flip, delete the field, or replace the pair without it.
      await assertFails(update(ref(dbAs(who), `pairs/${id}`), { paymentConfirmed: true }));
      await assertFails(update(ref(dbAs(who), `pairs/${id}`), { paymentStatus: 'unpaid', paymentConfirmed: false }));
      await assertFails(set(ref(dbAs(who), `pairs/${id}/paymentConfirmed`), true));
      await assertFails(set(ref(dbAs(who), `pairs/${id}/paymentStatus`), null));
      await assertFails(set(ref(dbAs(who), `pairs/${id}`), withoutPayment(id)));
      await assertFails(update(ref(dbAs(who)), { [`pairs/${id}/paymentConfirmed`]: true }));
    }
    // A pair that never had payment fields cannot get them from an editor either.
    await assertFails(update(ref(dbAs('editor'), 'pairs/p1'), { paymentStatus: 'paid' }));
    await assertSucceeds(update(ref(dbAs('editor'), 'pairs/p1'), { teamName: 'Team One renamed' }));
    // Admins and owners can.
    await assertSucceeds(update(ref(dbAs('admin'), 'pairs/p-edit'), { paymentConfirmed: true }));
    await assertSucceeds(update(ref(dbAs('owner'), 'pairs/p-edit'), { paymentStatus: 'unpaid', paymentConfirmed: false }));
    await assertSucceeds(update(ref(dbAs('legacyOwner'), 'pairs/p-edit'), { paymentStatus: 'paid', paymentConfirmed: true }));
    // Types stay strict for everyone.
    await assertFails(update(ref(dbAs('admin'), 'pairs/p-edit'), { paymentConfirmed: 'yes' }));
    await assertFails(update(ref(dbAs('admin'), 'pairs/p-edit'), { paymentStatus: 'maybe' }));
  });

  it('lets staff confirm payment on registration requests; registrants and viewers never can', async () => {
    const base = {
      tournamentId: 't1', status: 'pending', teamName: 'Pay Team', createdAt: '2026-05-01T00:10:00.000Z', updatedAt: '2026-05-01T00:10:00.000Z',
      requester: { name: 'Alice', email: 'alice@example.com' }, paymentStatus: 'paid',
    };
    const team = { ...base, id: 'pay-team', type: 'team_registration', player1: { name: 'Alice' }, player2: { name: 'Bob' } };
    const solo = { ...base, id: 'pay-solo', type: 'solo_registration', teamName: 'Alice', player1: { name: 'Alice' }, publicConsent: false };
    const interest = { ...base, id: 'pay-int', type: 'partner_interest', teamName: 'Cy', targetSoloId: 'pay-solo' };
    for (const request of [team, solo, interest]) {
      await assertSucceeds(set(ref(publicDb(), `registrationRequests/t1/${request.id}`), request));
      const editor = ref(dbAs('tournamentEditor'), `registrationRequests/t1/${request.id}`);
      const admin = ref(dbAs('admin'), `registrationRequests/t1/${request.id}`);
      // Editors can moderate the request (approve, resolve) but never change its payment fields.
      await assertFails(update(editor, { paymentStatus: 'paid', paymentConfirmed: true, status: 'pending', updatedAt: '2026-05-01T00:30:00.000Z' }));
      await assertFails(update(editor, { paymentStatus: 'unpaid' }));
      await assertFails(update(editor, { paymentConfirmed: true }));
      await assertFails(update(ref(dbAs('editor'), `registrationRequests/t1/${request.id}`), { paymentConfirmed: true }));
      await assertSucceeds(update(editor, { status: 'pending', updatedAt: '2026-05-01T00:29:00.000Z' }));
      await assertSucceeds(update(editor, { paymentStatus: 'paid', note: 'resent unchanged', updatedAt: '2026-05-01T00:29:30.000Z' }));
      // One tap on "Paid" by an admin / owner, then undo through the same control (explicit false, never a delete).
      await assertSucceeds(update(admin, { paymentStatus: 'paid', paymentConfirmed: true, status: 'pending', updatedAt: '2026-05-01T00:30:00.000Z' }));
      // Editors keep working on a request that is already confirmed (payment values unchanged).
      await assertSucceeds(update(editor, { status: 'pending', updatedAt: '2026-05-01T00:30:30.000Z' }));
      await assertSucceeds(update(admin, { paymentStatus: 'unpaid', paymentConfirmed: false, status: 'pending', updatedAt: '2026-05-01T00:31:00.000Z' }));
      await assertSucceeds(update(ref(dbAs('owner'), `registrationRequests/t1/${request.id}`), { paymentStatus: 'paid', paymentConfirmed: true }));
      await assertSucceeds(update(ref(dbAs('owner'), `registrationRequests/t1/${request.id}`), { paymentStatus: 'paid', paymentConfirmed: false }));
      await assertFails(update(admin, { paymentConfirmed: 'yes' }));
      await assertFails(update(admin, { paymentStatus: 'maybe' }));
      await assertFails(update(ref(dbAs('tournamentViewer'), `registrationRequests/t1/${request.id}`), { paymentStatus: 'paid', paymentConfirmed: true }));
      await assertFails(update(ref(publicDb(), `registrationRequests/t1/${request.id}`), { paymentStatus: 'paid', paymentConfirmed: true }));
    }
    // A registrant can never pre-confirm their own payment on creation.
    await assertFails(set(ref(publicDb(), 'registrationRequests/t1/pay-self'), { ...team, id: 'pay-self', paymentConfirmed: true }));
    await assertFails(set(ref(publicDb(), 'registrationRequests/t1/pay-self-solo'), { ...solo, id: 'pay-self-solo', paymentConfirmed: true }));
  });

  it('lets tournament editors moderate registration requests while viewers cannot read them', async () => {
    await assertSucceeds(set(ref(publicDb(), 'registrationRequests/t1/request-1'), {
      id: 'request-1',
      tournamentId: 't1',
      type: 'team_registration',
      status: 'pending',
      teamName: 'Public Team',
      player1: { name: 'Alice' },
      player2: { name: 'Bob' },
      requester: { name: 'Alice', email: 'alice@example.com' },
      createdAt: '2026-05-01T00:10:00.000Z',
      updatedAt: '2026-05-01T00:10:00.000Z',
    }));

    await assertSucceeds(get(ref(dbAs('tournamentEditor'), 'registrationRequests/t1')));
    await assertFails(get(ref(dbAs('viewer'), 'registrationRequests/t1')));
    await assertSucceeds(update(ref(dbAs('tournamentEditor'), 'registrationRequests/t1/request-1'), {
      status: 'approved',
      resolvedAt: '2026-05-01T00:20:00.000Z',
      resolvedBy: 'tournamentEditor',
      updatedAt: '2026-05-01T00:20:00.000Z',
    }));
    await assertFails(update(ref(dbAs('tournamentViewer'), 'registrationRequests/t1/request-1'), {
      status: 'rejected',
      resolvedAt: '2026-05-01T00:21:00.000Z',
      resolvedBy: 'tournamentViewer',
      updatedAt: '2026-05-01T00:21:00.000Z',
    }));
  });

  it('lets unauthenticated visitors create pending solo registrations ("looking for a partner") and nothing else', async () => {
    const db = publicDb();
    const solo = {
      tournamentId: 't1',
      type: 'solo_registration',
      status: 'pending',
      teamName: 'Alice Andersson',
      player1: { name: 'Alice Andersson', phone: '+46701234567', email: 'alice@example.com' },
      requester: { name: 'Alice Andersson', phone: '+46701234567', email: 'alice@example.com' },
      paymentStatus: 'unpaid',
      publicConsent: true,
      publicNote: 'intermediate, evenings',
      createdAt: '2026-05-01T00:10:00.000Z',
      updatedAt: '2026-05-01T00:10:00.000Z',
    };
    const path = (id: string) => ref(db, `registrationRequests/t1/${id}`);
    await assertSucceeds(set(path('solo-1'), { ...solo, id: 'solo-1' }));
    const { publicNote: _note, ...withoutNote } = solo;
    void _note;
    await assertSucceeds(set(path('solo-2'), { ...withoutNote, id: 'solo-2', publicConsent: false }));
    // Only pending, never pre-resolved or pre-paired, never an organizer-only category override.
    await assertFails(set(path('solo-bad-status'), { ...solo, id: 'solo-bad-status', status: 'approved' }));
    await assertFails(set(path('solo-bad-paired'), { ...solo, id: 'solo-bad-paired', pairedPairId: 'p1' }));
    await assertFails(set(path('solo-bad-category'), { ...solo, id: 'solo-bad-category', categoryId: 't2' }));
    // Consent is a required boolean; the note is capped; no second player; payment stays an enum.
    const { publicConsent: _consent, ...withoutConsent } = solo;
    void _consent;
    await assertFails(set(path('solo-no-consent'), { ...withoutConsent, id: 'solo-no-consent' }));
    await assertFails(set(path('solo-consent-string'), { ...solo, id: 'solo-consent-string', publicConsent: 'yes' }));
    await assertFails(set(path('solo-long-note'), { ...solo, id: 'solo-long-note', publicNote: 'x'.repeat(121) }));
    await assertSucceeds(set(path('solo-max-note'), { ...solo, id: 'solo-max-note', publicNote: 'x'.repeat(120) }));
    await assertFails(set(path('solo-player2'), { ...solo, id: 'solo-player2', player2: { name: 'Bob' } }));
    const { player1: _player1, ...withoutPlayer1 } = solo;
    void _player1;
    await assertFails(set(path('solo-no-player1'), { ...withoutPlayer1, id: 'solo-no-player1' }));
    await assertFails(set(path('solo-bad-payment'), { ...solo, id: 'solo-bad-payment', paymentStatus: 'maybe' }));
    await assertFails(set(path('solo-no-contact'), { ...solo, id: 'solo-no-contact', requester: { name: 'Alice' } }));
    await assertFails(set(path('solo-target'), { ...solo, id: 'solo-target', targetSoloId: 'solo-1' }));
    await assertFails(set(path('solo-extra'), { ...solo, id: 'solo-extra', surname: 'Andersson' }));
    // Visitors cannot read requests back.
    await assertFails(get(ref(db, 'registrationRequests/t1/solo-1')));
  });

  it('lets unauthenticated visitors send partner_interest requests aimed at a listed player', async () => {
    const db = publicDb();
    const interest = {
      tournamentId: 't1',
      type: 'partner_interest',
      status: 'pending',
      teamName: 'Bob Berg',
      targetSoloId: 'solo-1',
      requester: { name: 'Bob Berg', phone: '+46729876543', email: 'bob@example.com' },
      paymentStatus: 'paid',
      createdAt: '2026-05-01T00:12:00.000Z',
      updatedAt: '2026-05-01T00:12:00.000Z',
    };
    const path = (id: string) => ref(db, `registrationRequests/t1/${id}`);
    await assertSucceeds(set(path('interest-1'), { ...interest, id: 'interest-1' }));
    const { targetSoloId: _target, ...withoutTarget } = interest;
    void _target;
    await assertFails(set(path('interest-no-target'), { ...withoutTarget, id: 'interest-no-target' }));
    await assertFails(set(path('interest-number-target'), { ...interest, id: 'interest-number-target', targetSoloId: 7 }));
    await assertFails(set(path('interest-empty-target'), { ...interest, id: 'interest-empty-target', targetSoloId: '' }));
    await assertFails(set(path('interest-player1'), { ...interest, id: 'interest-player1', player1: { name: 'Bob' } }));
    await assertFails(set(path('interest-consent'), { ...interest, id: 'interest-consent', publicConsent: true }));
    await assertFails(set(path('interest-approved'), { ...interest, id: 'interest-approved', status: 'approved' }));
    await assertFails(set(path('interest-paired'), { ...interest, id: 'interest-paired', pairedPairId: 'p1' }));
    await assertFails(set(path('interest-no-contact'), { ...interest, id: 'interest-no-contact', requester: { name: 'Bob' } }));
  });

  it('lets staff list, pair, move and remove solo players but keeps team name and type immutable', async () => {
    await assertSucceeds(set(ref(publicDb(), 'registrationRequests/t1/solo-1'), {
      id: 'solo-1',
      tournamentId: 't1',
      type: 'solo_registration',
      status: 'pending',
      teamName: 'Alice Andersson',
      player1: { name: 'Alice Andersson', phone: '+46701234567', email: 'alice@example.com' },
      requester: { name: 'Alice Andersson', phone: '+46701234567', email: 'alice@example.com' },
      publicConsent: true,
      createdAt: '2026-05-01T00:10:00.000Z',
      updatedAt: '2026-05-01T00:10:00.000Z',
    }));
    const editor = ref(dbAs('tournamentEditor'), 'registrationRequests/t1/solo-1');
    // Accepted onto the waiting list.
    await assertSucceeds(update(editor, { status: 'approved', resolvedAt: '2026-05-01T00:20:00.000Z', resolvedBy: 'tournamentEditor', updatedAt: '2026-05-01T00:20:00.000Z' }));
    // Moved to another category (the request keeps its path) and paired.
    await assertSucceeds(update(editor, { categoryId: 't2', updatedAt: '2026-05-01T00:21:00.000Z' }));
    await assertSucceeds(update(editor, { pairedPairId: 'solo-a_b', updatedAt: '2026-05-01T00:22:00.000Z' }));
    await assertFails(update(editor, { pairedPairId: 7 }));
    await assertFails(update(editor, { teamName: 'Someone Else' }));
    await assertFails(update(editor, { type: 'team_registration' }));
    await assertFails(update(editor, { tournamentId: 't2' }));
    await assertFails(update(editor, { publicNote: 'x'.repeat(121) }));
    // Removal from the waiting list.
    await assertSucceeds(update(editor, { status: 'rejected', rejectionReason: 'Withdrew', updatedAt: '2026-05-01T00:23:00.000Z' }));
    await assertFails(update(ref(dbAs('tournamentViewer'), 'registrationRequests/t1/solo-1'), { status: 'approved' }));
    await assertFails(update(ref(publicDb(), 'registrationRequests/t1/solo-1'), { status: 'approved' }));
    await assertFails(get(ref(publicDb(), 'registrationRequests/t1/solo-1')));
  });

  it('lets staff publish a sanitised seekingPartners list and keeps contact details out of it', async () => {
    const editorList = (path: string) => ref(dbAs('tournamentEditor'), `publicTournaments/t1/seekingPartners${path}`);
    await assertSucceeds(set(editorList('/solo-1'), { id: 'solo-1', categoryId: 't1', firstName: 'Alice', note: 'intermediate, evenings' }));
    await assertSucceeds(set(editorList('/solo-2'), { id: 'solo-2', categoryId: 't1', firstName: 'Bob' }));
    // Anyone can read it (it is public by design) ...
    await assertSucceeds(get(ref(publicDb(), 'publicTournaments/t1/seekingPartners')));
    // ... but nobody unauthenticated or without a staff role can write it.
    await assertFails(set(ref(publicDb(), 'publicTournaments/t1/seekingPartners/solo-3'), { id: 'solo-3', categoryId: 't1', firstName: 'Eve' }));
    await assertFails(set(ref(dbAs('viewer'), 'publicTournaments/t1/seekingPartners/solo-3'), { id: 'solo-3', categoryId: 't1', firstName: 'Eve' }));
    // Whitelist: no phone, email, surname or payment fields; id must match its key.
    await assertFails(set(editorList('/solo-4'), { id: 'solo-4', categoryId: 't1', firstName: 'Dan', phone: '+46701234567' }));
    await assertFails(set(editorList('/solo-5'), { id: 'solo-5', categoryId: 't1', firstName: 'Dan', email: 'dan@example.com' }));
    await assertFails(set(editorList('/solo-6'), { id: 'solo-6', categoryId: 't1', firstName: 'Dan', paymentStatus: 'paid' }));
    await assertFails(set(editorList('/solo-7'), { id: 'other', categoryId: 't1', firstName: 'Dan' }));
    await assertFails(set(editorList('/solo-8'), { id: 'solo-8', categoryId: 't1' }));
    await assertFails(set(editorList('/solo-9'), { id: 'solo-9', categoryId: 't1', firstName: 'Dan', note: 'x'.repeat(121) }));
    // Pairing removes the entry.
    await assertSucceeds(set(editorList('/solo-1'), null));
  });

  describe('visitor-created seekingPartners entry', () => {
    const solo = (id: string, overrides: Record<string, unknown> = {}) => ({
      id,
      tournamentId: 't2',
      type: 'solo_registration',
      status: 'pending',
      teamName: 'Alice Andersson',
      player1: { name: 'Alice Andersson', phone: '+46701234567', email: 'alice@example.com' },
      requester: { name: 'Alice Andersson', phone: '+46701234567', email: 'alice@example.com' },
      publicConsent: true,
      createdAt: '2026-05-01T00:10:00.000Z',
      updatedAt: '2026-05-01T00:10:00.000Z',
      ...overrides,
    });
    const entry = (id: string, overrides: Record<string, unknown> = {}) => ({ id, categoryId: 't2', firstName: 'Alice', ...overrides });
    const list = (id: string, db = publicDb()) => ref(db, `publicTournaments/t1/seekingPartners/${id}`);

    beforeEach(async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.database();
        await set(ref(db, 'tournaments/t2'), { id: 't2', name: 'Category', parentTournamentId: 't1' });
        await set(ref(db, 'tournaments/t9'), { id: 't9', name: 'Other event category', parentTournamentId: 'other-event' });
        await set(ref(db, 'registrationRequests/t2/ok'), solo('ok'));
        await set(ref(db, 'registrationRequests/t2/approved'), solo('approved', { status: 'approved' }));
        await set(ref(db, 'registrationRequests/t2/nope'), solo('nope', { publicConsent: false }));
        await set(ref(db, 'registrationRequests/t2/paired'), solo('paired', { status: 'approved', pairedPairId: 'solo-a_b' }));
        await set(ref(db, 'registrationRequests/t2/rejected'), solo('rejected', { status: 'rejected' }));
        await set(ref(db, 'registrationRequests/t2/moved'), solo('moved', { categoryId: 't3' }));
        await set(ref(db, 'registrationRequests/t2/team'), solo('team', { type: 'team_registration' }));
        await set(ref(db, 'registrationRequests/t9/other'), solo('other', { tournamentId: 't9' }));
        await set(ref(db, 'registrationRequests/t1/direct'), solo('direct', { tournamentId: 't1' }));
      });
    });

    it('lets anyone create the entry for a consenting, unpaired solo request of a category of that event', async () => {
      await assertSucceeds(set(list('ok'), entry('ok')));
      await assertSucceeds(set(list('approved'), entry('approved', { note: 'intermediate, evenings' })));
      await assertSucceeds(set(list('direct'), { id: 'direct', categoryId: 't1', firstName: 'Alice' }));
      await assertSucceeds(get(ref(publicDb(), 'publicTournaments/t1/seekingPartners/ok')));
    });

    it('rejects entries that are not backed by a consenting, waiting solo request', async () => {
      await assertFails(set(list('nope'), entry('nope')));
      await assertFails(set(list('missing'), entry('missing')));
      await assertFails(set(list('paired'), entry('paired')));
      await assertFails(set(list('rejected'), entry('rejected')));
      await assertFails(set(list('moved'), entry('moved')));
      await assertFails(set(list('team'), entry('team')));
      // Request exists in t2 but the entry claims another category, or the category belongs to another event.
      await assertFails(set(list('ok'), entry('ok', { categoryId: 't1' })));
      await assertFails(set(list('other'), entry('other', { categoryId: 't9' })));
    });

    it('rejects extra fields, id mismatch, a first name that is not the request name, and contact details', async () => {
      await assertFails(set(list('ok'), entry('ok', { phone: '+46701234567' })));
      await assertFails(set(list('ok'), entry('ok', { email: 'alice@example.com' })));
      await assertFails(set(list('ok'), entry('ok', { paymentStatus: 'paid' })));
      await assertFails(set(list('ok'), entry('other-id')));
      await assertFails(set(list('ok'), entry('ok', { firstName: 'Bob' })));
      await assertFails(set(list('ok'), entry('ok', { firstName: '' })));
      await assertFails(set(list('ok'), entry('ok', { firstName: 'Alice Andersson' })));
      await assertFails(set(list('ok'), { id: 'ok', categoryId: 't2' }));
      await assertFails(set(list('ok'), entry('ok', { note: 'x'.repeat(81) })));
      await assertFails(set(list('ok'), entry('ok', { note: 'mail me@example.com' })));
      await assertFails(set(list('ok'), entry('ok', { note: 'see http://x.example' })));
      await assertFails(set(list('ok'), entry('ok', { note: 7 })));
    });

    it('rejects a first name with an email or digits', async () => {
      await testEnv.withSecurityRulesDisabled(async (context) => {
        const db = context.database();
        await set(ref(db, 'registrationRequests/t2/at'), solo('at', { player1: { name: 'a@b.se Andersson', phone: '+46701234567', email: 'a@example.com' } }));
        await set(ref(db, 'registrationRequests/t2/digits'), solo('digits', { player1: { name: '0701234567 Andersson', phone: '+46701234567', email: 'a@example.com' } }));
      });
      await assertFails(set(list('at'), entry('at', { firstName: 'a@b.se' })));
      await assertFails(set(list('digits'), entry('digits', { firstName: '0701234567' })));
      await assertFails(set(list('digits'), entry('digits', { firstName: '070' })));
    });

    it('is create-only: no overwrite or delete by visitors, other public nodes stay closed, staff keep control', async () => {
      await assertSucceeds(set(list('ok'), entry('ok')));
      await assertFails(set(list('ok'), entry('ok', { note: 'changed' })));
      await assertFails(set(list('ok'), null));
      await assertFails(set(ref(publicDb(), 'publicTournaments/t1/seekingPartners'), null));
      await assertFails(set(ref(publicDb(), 'publicTournaments/t1/seekingPartners/ok/firstName'), 'Alicia'));
      await assertFails(set(ref(publicDb(), 'publicTournaments/t1/announcements/a1/message'), 'hacked'));
      await assertFails(set(ref(publicDb(), 'publicTournaments/t1/matches/m1/status'), 'completed'));
      await assertFails(set(ref(publicDb(), 'publicTournaments/t1/updatedAt'), 'x'));
      await assertFails(set(ref(publicDb(), 'publicTournaments/t1'), null));
      await assertFails(set(ref(dbAs('viewer'), 'publicTournaments/t1/seekingPartners/ok'), null));
      await assertSucceeds(set(list('ok', dbAs('tournamentEditor')), null));
      await assertSucceeds(set(list('ok'), entry('ok')));
      await assertSucceeds(set(list('ok', dbAs('tournamentOwner')), entry('ok', { note: 'staff edit' })));
      await assertSucceeds(set(list('ok', dbAs('tournamentOwner')), null));
    });
  });

  it('lets scorekeepers publish sanitized public snapshots for live scoreboards', async () => {
    await assertSucceeds(update(ref(dbAs('scorekeeper'), 'publicTournaments/t1/matches/m1'), {
      status: 'completed',
    }));
    await assertSucceeds(set(ref(dbAs('scorekeeper'), 'publicTournaments/t2'), {
      updatedAt: '2026-05-01T00:10:00.000Z',
      tournaments: {
        t2: { id: 't2', name: 'Public Tournament' },
      },
      pairs: {
        p2: {
          id: 'p2',
          tournamentId: 't2',
          teamName: 'Team Two',
          player1: { id: 'p2-public-player-1', name: '' },
          player2: { id: 'p2-public-player-2', name: '' },
          isActive: true,
          createdAt: '2026-05-01T00:00:00.000Z',
        },
      },
      matches: {},
      groups: {},
      courts: {},
      announcements: {},
    }));
  });

  it('rejects player contact details and private roots in public snapshots', async () => {
    await assertFails(set(ref(dbAs('owner'), 'publicTournaments/t1/pairs/p1/player1/phone'), '+46700000001'));
    await assertFails(set(ref(dbAs('owner'), 'publicTournaments/t1/pairs/p1/player2/email'), 'player@example.com'));
    await assertFails(set(ref(dbAs('owner'), 'publicTournaments/t1/scoreHistory/e1'), {
      id: 'e1',
      tournamentId: 't1',
      matchId: 'm1',
    }));
    await assertFails(set(ref(dbAs('owner'), 'publicTournaments/t1/users/owner'), ownerProfile()));
  });

  it('lets global editors post and delete announcements; scorekeepers and viewers cannot', async () => {
    await assertSucceeds(set(ref(dbAs('editor'), 'announcements/a-ed'), { id: 'a-ed', tournamentId: 't1', message: 'Court 3 is free' }));
    await assertSucceeds(update(ref(dbAs('editor'), 'announcements/a1'), { isPinned: false }));
    await assertSucceeds(set(ref(dbAs('editor'), 'announcements/a-ed'), null));
    await assertSucceeds(set(ref(dbAs('admin'), 'announcements/a-ad'), { id: 'a-ad', tournamentId: 't1', message: 'Hi' }));
    await assertFails(set(ref(dbAs('scorekeeper'), 'announcements/a-sk'), { id: 'a-sk', tournamentId: 't1', message: 'No' }));
    await assertFails(set(ref(dbAs('viewer'), 'announcements/a-v'), { id: 'a-v', tournamentId: 't1', message: 'No' }));
  });

  it('lets editors run the event: scores, courts, groups, pairs, score history; not user management or tournament deletion', async () => {
    await assertSucceeds(update(ref(dbAs('editor'), 'matches/m1'), { status: 'in_progress' }));
    await assertSucceeds(update(ref(dbAs('editor'), 'courts/c1'), { status: 'occupied', currentMatchId: 'm1' }));
    await assertSucceeds(set(ref(dbAs('editor'), 'groups/g9'), { id: 'g9', tournamentId: 't1', name: 'Z', pairIds: ['p1'], matchIds: [] }));
    await assertSucceeds(set(ref(dbAs('editor'), 'scoreHistory/e9'), { id: 'e9', tournamentId: 't1', matchId: 'm1' }));
    await assertSucceeds(update(ref(dbAs('editor'), 'tournaments/t1'), { status: 'group_stage' }));
    await assertFails(set(ref(dbAs('editor'), 'tournaments/t1'), null));
    await assertFails(set(ref(dbAs('editor'), 'users/viewer/role'), 'admin'));
    await assertFails(set(ref(dbAs('editor'), 'tournamentMembers/t1/viewer'), { uid: 'viewer', tournamentId: 't1', role: 'editor' }));
  });

  it('lets admins and editors write tournament data, but not viewers', async () => {
    await assertSucceeds(update(ref(dbAs('admin'), 'tournaments/t1'), { name: 'Admin Update' }));
    await assertSucceeds(update(ref(dbAs('legacyOwner'), 'tournaments/t1'), { name: 'Legacy Owner Update' }));
    await assertSucceeds(update(ref(dbAs('editor'), 'matches/m1'), { id: 'm1', status: 'scheduled' }));
    await assertFails(update(ref(dbAs('viewer'), 'tournaments/t1'), { name: 'Viewer Update' }));
  });

  it('lets tournament owners and admins manage scoped membership', async () => {
    await assertSucceeds(get(ref(dbAs('tournamentOwner'), 'tournamentMembers/t1')));
    await assertSucceeds(set(ref(dbAs('tournamentOwner'), 'tournamentMembers/t1/tournamentViewer'), {
      uid: 'tournamentViewer',
      tournamentId: 't1',
      role: 'viewer',
      createdAt: '2026-05-01T00:15:00.000Z',
    }));
    await assertSucceeds(set(ref(dbAs('tournamentAdmin'), 'tournamentMembers/t1/newEditor'), {
      uid: 'newEditor',
      tournamentId: 't1',
      role: 'editor',
      createdAt: '2026-05-01T00:16:00.000Z',
    }));

    await assertFails(set(ref(dbAs('tournamentEditor'), 'tournamentMembers/t1/newScorekeeper'), {
      uid: 'newScorekeeper',
      tournamentId: 't1',
      role: 'scorekeeper',
    }));
    await assertFails(set(ref(dbAs('tournamentOwner'), 'tournamentMembers/t1/badRole'), {
      uid: 'badRole',
      tournamentId: 't1',
      role: 'superuser',
    }));
  });

  it('lets tournament owner and admin members write private tournament setup data', async () => {
    await assertSucceeds(update(ref(dbAs('tournamentOwner'), 'tournaments/t1'), { name: 'Owner Member Update' }));
    await assertSucceeds(update(ref(dbAs('tournamentAdmin'), 'tournaments/t1'), { name: 'Admin Member Update' }));
    await assertSucceeds(set(ref(dbAs('tournamentAdmin'), 'announcements/a2'), {
      id: 'a2',
      tournamentId: 't1',
      message: 'Scoped admin announcement',
      authorId: 'tournamentAdmin',
      authorName: 'Tournament Admin',
      createdAt: '2026-05-01T00:20:00.000Z',
      isPinned: false,
    }));
  });

  it('lets tournament editor members manage operational private tournament data only', async () => {
    await assertSucceeds(set(ref(dbAs('tournamentEditor'), 'pairs/p2'), {
      id: 'p2',
      tournamentId: 't1',
      teamName: 'Team Two',
      player1: { id: 'u3', name: 'Player Three' },
      player2: { id: 'u4', name: 'Player Four' },
      isActive: true,
      createdAt: '2026-05-01T00:20:00.000Z',
    }));
    await assertSucceeds(set(ref(dbAs('tournamentEditor'), 'groups/g2'), {
      id: 'g2',
      tournamentId: 't1',
      name: 'B',
      pairIds: ['p2'],
      matchIds: [],
    }));
    await assertSucceeds(update(ref(dbAs('tournamentEditor'), 'tournaments/t1'), { status: 'group_stage' }));

    await assertFails(update(ref(dbAs('tournamentEditor'), 'tournaments/t1'), { name: 'Editor Member Rename' }));
    // Editors help run the event, announcements included.
    await assertSucceeds(set(ref(dbAs('tournamentEditor'), 'announcements/a3'), {
      id: 'a3',
      tournamentId: 't1',
      message: 'Editors can announce',
    }));
    await assertSucceeds(set(ref(dbAs('tournamentEditor'), 'announcements/a3'), null));
    await assertFails(set(ref(dbAs('tournamentScorekeeper'), 'announcements/a4'), { id: 'a4', tournamentId: 't1', message: 'No' }));
  });

  it('lets tournament scorekeeper members enter scores without structural writes', async () => {
    const completedScore = {
      sets: {
        0: { pair1Points: 21, pair2Points: 12, isComplete: true, winnerId: 'p1' },
      },
      setsWonByPair1: 1,
      setsWonByPair2: 0,
      totalPointsPair1: 21,
      totalPointsPair2: 12,
      winnerId: 'p1',
      isComplete: true,
    };

    await assertSucceeds(update(ref(dbAs('tournamentScorekeeper'), 'matches/m1'), {
      status: 'completed',
      score: completedScore,
      completedAt: '2026-05-01T00:30:00.000Z',
    }));
    await assertSucceeds(update(ref(dbAs('tournamentScorekeeper'), 'courts/c1'), {
      status: 'available',
      currentMatchId: null,
      matchesPlayed: 1,
    }));
    await assertSucceeds(set(ref(dbAs('tournamentScorekeeper'), 'scoreHistory/e2'), {
      id: 'e2',
      matchId: 'm1',
      tournamentId: 't1',
      timestamp: '2026-05-01T00:30:00.000Z',
      type: 'match_complete',
      previousScore: {
        sets: [],
        setsWonByPair1: 0,
        setsWonByPair2: 0,
        totalPointsPair1: 0,
        totalPointsPair2: 0,
        isComplete: false,
      },
      newScore: completedScore,
      previousStatus: 'scheduled',
      newStatus: 'completed',
      description: 'Match completed',
    }));

    await assertFails(update(ref(dbAs('tournamentScorekeeper'), 'matches/m1'), { tournamentId: 'other' }));
    await assertFails(set(ref(dbAs('tournamentScorekeeper'), 'pairs/p3'), { id: 'p3', tournamentId: 't1', teamName: 'Nope' }));
    await assertFails(set(ref(dbAs('tournamentScorekeeper'), 'groups/g3'), { id: 'g3', tournamentId: 't1', name: 'Nope' }));
  });

  it('denies private tournament writes for non-members without global write roles', async () => {
    await assertFails(update(ref(dbAs('tournamentViewer'), 'tournaments/t1'), { status: 'group_stage' }));
    await assertFails(update(ref(dbAs('tournamentViewer'), 'matches/m1'), { status: 'completed' }));
    await assertFails(set(ref(dbAs('tournamentViewer'), 'pairs/p4'), {
      id: 'p4',
      tournamentId: 't1',
      teamName: 'No Membership',
    }));
    await assertFails(set(ref(dbAs('tournamentViewer'), 'scoreHistory/e3'), {
      id: 'e3',
      matchId: 'm1',
      tournamentId: 't1',
      timestamp: '2026-05-01T00:35:00.000Z',
      type: 'score_update',
    }));
  });

  it('lets admins create and delete tournaments while editors can only update existing tournaments', async () => {
    await assertSucceeds(set(ref(dbAs('admin'), 'tournaments/admin-created'), {
      id: 'admin-created',
      name: 'Admin Created',
    }));
    await assertSucceeds(set(ref(dbAs('admin'), 'tournaments/admin-created'), null));

    await assertSucceeds(update(ref(dbAs('editor'), 'tournaments/t1'), { status: 'group_stage' }));

    await assertFails(set(ref(dbAs('editor'), 'tournaments/editor-created'), {
      id: 'editor-created',
      name: 'Editor Created',
    }));
    await assertFails(set(ref(dbAs('editor'), 'tournaments'), {
      t1: { id: 't1', name: 'Editor Sync Update', status: 'group_stage' },
      editorCreated: { id: 'editorCreated', name: 'Editor Created' },
    }));
    await assertFails(set(ref(dbAs('editor'), 'tournaments/t1'), null));
  });

  it('does not let editors change setup fields on existing tournaments', async () => {
    await assertSucceeds(update(ref(dbAs('editor'), 'tournaments/t1'), { status: 'knockout' }));
    await assertSucceeds(update(ref(dbAs('editor'), 'tournaments/t1'), {
      knockoutBracket: {
        tournamentId: 't1',
        slots: [],
        createdAt: '2026-05-01T00:00:00.000Z',
      },
    }));

    await assertFails(update(ref(dbAs('editor'), 'tournaments/t1'), { name: 'Renamed by Editor' }));
    await assertFails(update(ref(dbAs('editor'), 'tournaments/t1/settings'), { pointsPerSet: 15 }));
  });

  it('lets scorekeepers enter scores without creating tournaments or changing setup fields', async () => {
    await assertSucceeds(update(ref(dbAs('scorekeeper'), 'tournaments/t1'), {
      status: 'knockout',
      knockoutBracket: {
        tournamentId: 't1',
        slots: [],
        createdAt: '2026-05-01T00:00:00.000Z',
      },
    }));

    await assertFails(set(ref(dbAs('scorekeeper'), 'tournaments/scorekeeper-created'), {
      id: 'scorekeeper-created',
      name: 'Scorekeeper Created',
    }));
    await assertFails(set(ref(dbAs('scorekeeper'), 'tournaments/t1'), null));
    await assertFails(update(ref(dbAs('scorekeeper'), 'tournaments/t1'), { name: 'Renamed by Scorekeeper' }));
    await assertFails(update(ref(dbAs('scorekeeper'), 'tournaments/t1/settings'), { pointsPerSet: 15 }));
  });

  it('limits scorekeepers to score-adjacent match, court, and score history writes', async () => {
    const completedScore = {
      sets: {
        0: { pair1Points: 21, pair2Points: 12, isComplete: true, winnerId: 'p1' },
      },
      setsWonByPair1: 1,
      setsWonByPair2: 0,
      totalPointsPair1: 21,
      totalPointsPair2: 12,
      winnerId: 'p1',
      isComplete: true,
    };

    await assertSucceeds(update(ref(dbAs('scorekeeper'), 'matches/m1'), {
      status: 'completed',
      score: completedScore,
      completedAt: '2026-05-01T00:30:00.000Z',
    }));
    await assertSucceeds(update(ref(dbAs('scorekeeper'), 'courts/c1'), {
      status: 'available',
      currentMatchId: null,
      matchesPlayed: 1,
    }));
    await assertSucceeds(set(ref(dbAs('scorekeeper'), 'scoreHistory/e2'), {
      id: 'e2',
      matchId: 'm1',
      tournamentId: 't1',
      timestamp: '2026-05-01T00:30:00.000Z',
      type: 'match_complete',
      previousScore: {
        sets: [],
        setsWonByPair1: 0,
        setsWonByPair2: 0,
        totalPointsPair1: 0,
        totalPointsPair2: 0,
        isComplete: false,
      },
      newScore: completedScore,
      previousStatus: 'scheduled',
      newStatus: 'completed',
      description: 'Match completed',
    }));

    await assertFails(set(ref(dbAs('scorekeeper'), 'matches/scorekeeper-created'), {
      id: 'scorekeeper-created',
      tournamentId: 't1',
      pair1Id: 'p1',
      pair2Id: 'p2',
      status: 'scheduled',
      score: { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false },
      stage: 'group',
      createdAt: '2026-05-01T00:00:00.000Z',
    }));
    await assertFails(set(ref(dbAs('scorekeeper'), 'matches/m1'), null));
    await assertFails(update(ref(dbAs('scorekeeper'), 'matches/m1'), { tournamentId: 'other' }));
    await assertFails(update(ref(dbAs('scorekeeper'), 'courts/c1'), { name: 'Renamed Court' }));
    await assertFails(set(ref(dbAs('scorekeeper'), 'pairs/p2'), { id: 'p2', tournamentId: 't1', teamName: 'New Pair' }));
    await assertFails(set(ref(dbAs('scorekeeper'), 'groups/g2'), { id: 'g2', tournamentId: 't1', name: 'B' }));
    await assertFails(set(ref(dbAs('scorekeeper'), 'announcements/a2'), { id: 'a2', tournamentId: 't1', title: 'Nope' }));
  });

  it('allows scorekeeper transactional child updates but rejects whole-collection replacement', async () => {
    const completedScore = {
      sets: {
        0: { pair1Points: 21, pair2Points: 12, isComplete: true, winnerId: 'p1' },
      },
      setsWonByPair1: 1,
      setsWonByPair2: 0,
      totalPointsPair1: 21,
      totalPointsPair2: 12,
      winnerId: 'p1',
      isComplete: true,
    };

    await assertSucceeds(update(ref(dbAs('scorekeeper')), {
      'matches/m1': {
        id: 'm1',
        tournamentId: 't1',
        pair1Id: 'p1',
        pair2Id: 'p2',
        status: 'completed',
        score: completedScore,
        stage: 'group',
        groupId: 'g1',
        round: 1,
        createdAt: '2026-05-01T00:00:00.000Z',
        completedAt: '2026-05-01T00:30:00.000Z',
      },
      'courts/c1': {
        id: 'c1',
        tournamentId: 't1',
        name: 'Court 1',
        status: 'available',
        matchesPlayed: 1,
      },
      'scoreHistory/e2': {
        id: 'e2',
        matchId: 'm1',
        tournamentId: 't1',
        timestamp: '2026-05-01T00:30:00.000Z',
        type: 'match_complete',
        previousScore: {
          sets: [],
          setsWonByPair1: 0,
          setsWonByPair2: 0,
          totalPointsPair1: 0,
          totalPointsPair2: 0,
          isComplete: false,
        },
        newScore: completedScore,
        previousStatus: 'scheduled',
        newStatus: 'completed',
        description: 'Match completed',
      },
    }));

    await assertFails(set(ref(dbAs('scorekeeper'), 'matches'), {
      m1: {
        id: 'm1',
        tournamentId: 't1',
        pair1Id: 'p1',
        pair2Id: 'p2',
        status: 'completed',
        score: completedScore,
        stage: 'group',
        groupId: 'g1',
        round: 1,
        createdAt: '2026-05-01T00:00:00.000Z',
      },
    }));
    await assertFails(set(ref(dbAs('scorekeeper'), 'courts'), {
      c1: { id: 'c1', tournamentId: 't1', name: 'Court 1', status: 'available', matchesPlayed: 1 },
    }));
  });

  it('allows tournament scorekeeper member batched score writes but rejects batches touching pairs or groups', async () => {
    const completedScore = {
      sets: {
        0: { pair1Points: 21, pair2Points: 12, isComplete: true, winnerId: 'p1' },
      },
      setsWonByPair1: 1,
      setsWonByPair2: 0,
      totalPointsPair1: 21,
      totalPointsPair2: 12,
      winnerId: 'p1',
      isComplete: true,
    };
    const completedMatch = {
      id: 'm1',
      tournamentId: 't1',
      pair1Id: 'p1',
      pair2Id: 'p2',
      status: 'completed',
      score: completedScore,
      stage: 'group',
      groupId: 'g1',
      round: 1,
      createdAt: '2026-05-01T00:00:00.000Z',
      completedAt: '2026-05-01T00:30:00.000Z',
    };
    const scoreHistoryEvent = {
      id: 'e2',
      matchId: 'm1',
      tournamentId: 't1',
      timestamp: '2026-05-01T00:30:00.000Z',
      type: 'match_complete',
      previousScore: {
        sets: [],
        setsWonByPair1: 0,
        setsWonByPair2: 0,
        totalPointsPair1: 0,
        totalPointsPair2: 0,
        isComplete: false,
      },
      newScore: completedScore,
      previousStatus: 'scheduled',
      newStatus: 'completed',
      description: 'Match completed',
    };

    // The client sync flushes score submissions as one atomic multi-path update;
    // scorekeeper members must be able to land matches, courts, and history together.
    await assertSucceeds(update(ref(dbAs('tournamentScorekeeper')), {
      'matches/m1': completedMatch,
      'courts/c1': {
        id: 'c1',
        tournamentId: 't1',
        name: 'Court 1',
        status: 'available',
        matchesPlayed: 1,
      },
      'scoreHistory/e2': scoreHistoryEvent,
    }));

    // A batch that also touches pairs or groups must fail atomically.
    await assertFails(update(ref(dbAs('tournamentScorekeeper')), {
      'matches/m1': completedMatch,
      'pairs/p2': {
        id: 'p2',
        tournamentId: 't1',
        teamName: 'Smuggled Pair',
        player1: { id: 'u5', name: 'Player Five' },
        player2: { id: 'u6', name: 'Player Six' },
        isActive: true,
        createdAt: '2026-05-01T00:30:00.000Z',
      },
    }));
    await assertFails(update(ref(dbAs('tournamentScorekeeper')), {
      'matches/m1': completedMatch,
      'groups/g2': { id: 'g2', tournamentId: 't1', name: 'B', pairIds: ['p2'], matchIds: [] },
    }));
    await assertFails(update(ref(dbAs('scorekeeper')), {
      'matches/m1': completedMatch,
      'tournaments/scorekeeper-created': { id: 'scorekeeper-created', name: 'Scorekeeper Created' },
    }));
  });

  it('rejects editor and scorekeeper public snapshot root replacement', async () => {
    await assertFails(set(ref(dbAs('editor'), 'publicTournaments'), {
      t1: { updatedAt: '2026-05-01T00:10:00.000Z' },
    }));
    await assertFails(set(ref(dbAs('scorekeeper'), 'publicTournaments'), {
      t1: { updatedAt: '2026-05-01T00:10:00.000Z' },
    }));
  });
});

describe('weekly club schedule', () => {
  const session = { startsAt: '2026-11-29T10:00', duration: '2hrs', venue: 'Hall',
    courts: '1,2', players: '', notes: '', cancelled: false, revision: 1 };
  it('keeps cost settings exclusive to owners and shuttle use exclusive to organizers', async () => {
    await testEnv.withSecurityRulesDisabled(async context => {
      await update(ref(context.database()), {
        weeklyOwnerRates: { tube: 42 },
        weeklyClub: { managed: true, sessions: { test: session, off: { ...session, cancelled: true } } },
      });
    });
    for (const db of [publicDb(), dbAs('viewer'), dbAs('editor'), dbAs('scorekeeper')]) {
      await assertFails(get(ref(db, 'weeklyShuttles')));
      await assertFails(get(ref(db, 'weeklyShuttles/test')));
      await assertFails(set(ref(db, 'weeklyShuttles/test'), 2));
      await assertFails(get(ref(db, 'weeklyOwnerRates/tube')));
    }
    await assertFails(get(ref(dbAs('admin'), 'weeklyOwnerRates')));
    await assertFails(get(ref(dbAs('admin'), 'weeklyOwnerRates/tube')));
    await assertFails(set(ref(dbAs('admin'), 'weeklyOwnerRates/tube'), 12));
    for (const uid of ['owner', 'legacyOwner']) {
      await assertSucceeds(get(ref(dbAs(uid), 'weeklyOwnerRates')));
    }
    for (const uid of ['admin', 'owner', 'legacyOwner']) {
      const db = dbAs(uid);
      await assertSucceeds(get(ref(db, 'weeklyShuttles')));
      await assertSucceeds(set(ref(db, 'weeklyShuttles/test'), 0));
      await assertSucceeds(set(ref(db, 'weeklyShuttles/test'), 3));
      await assertSucceeds(set(ref(db, 'weeklyShuttles/test'), null));
      await assertFails(set(ref(db, 'weeklyShuttles/phantom'), 3));
      await assertFails(set(ref(db, 'weeklyShuttles/off'), 3));
      for (const value of [-1, 2.1, '5', { count: 2 }]) await assertFails(set(ref(db, 'weeklyShuttles/test'), value));
    }
  });

  it('starts the retention clock on archive, keeps it on edits and clears it on restore', async () => {
    const path = 'weeklyClub/sessions/test';
    const db = dbAs('owner');
    await set(ref(db, 'weeklyClub'), { managed: true, sessions: { test: session } });
    const url = new URL('http://127.0.0.1:9000/' + path + '.json?ns=' + PROJECT_ID);
    const token = async () => createMockUserToken({ sub: 'owner' }, PROJECT_ID);
    const archived = { ...session, archived: true, revision: 2 };
    await saveWeeklySession(url, archived, 1, token);
    const timestamp = ref(db, path + '/archivedAt');
    const first = (await get(timestamp)).val();
    expect(first).toBeGreaterThan(Date.now() - 60000);
    await saveWeeklySession(url, { ...archived, notes: 'updated', revision: 3 }, 2, token);
    expect((await get(timestamp)).val()).toBe(first);
    await saveWeeklySession(url, { ...session, archived: false, revision: 4 }, 3, token);
    expect((await get(timestamp)).exists()).toBe(false);
    await saveWeeklySession(url, { ...archived, revision: 5 }, 4, token);
    expect((await get(timestamp)).val()).toBeGreaterThan(first);
  });

  it('expires only eligible archives and gives undated archives a full week', async () => {
    const workerId = 'cleanup';
    const now = Date.now();
    const refPath = 'weeklyClub/sessions/';
    await testEnv.withSecurityRulesDisabled(async (ctx) => {
      const db = ctx.database();
      await update(ref(db), {
        'weeklyMaintenance/cleanupUid': workerId,
        'weeklyClub/managed': true,
        [refPath + 'old']: { ...session, archived: true, archivedAt: now - 7 * 86400000 },
        [refPath + 'recent']: { ...session, archived: true, archivedAt: now },
        [refPath + 'legacy']: { ...session, archived: true },
        [refPath + 'active']: session,
      });
    });
    const worker = dbAs(workerId);
    for (const id of ['recent', 'legacy', 'active']) {
      await assertFails(set(ref(worker, refPath + id), null));
    }
    await assertFails(set(ref(publicDb(), refPath + 'old'), null));
    await assertFails(set(ref(worker, 'weeklyMoney/ledger'), null));
    await assertFails(update(ref(worker, refPath + 'recent'), { players: 'changed', revision: 2 }));
    const dbUrl = 'http://127.0.0.1:9000/?ns=' + PROJECT_ID;
    const token = createMockUserToken({ sub: workerId }, PROJECT_ID);
    expect(await expireWeeklyArchives(dbUrl, token, now)).toEqual({ dated: 1, deleted: 1 });
    const remaining = (await get(ref(publicDb(), 'weeklyClub/sessions'))).val();
    expect(Object.keys(remaining).sort()).toEqual(['active','legacy','recent']);
    expect(remaining.legacy.archivedAt).toBeGreaterThanOrEqual(now);
    expect(remaining.recent.archivedAt).toBe(now);
    expect(await expireWeeklyArchives(dbUrl, token)).toEqual({ dated: 0, deleted: 0 });
  });

  it('confirms a court edit through the conditional session writer', async () => {
    const db = dbAs('owner');
    await set(ref(db, 'weeklyClub'), { managed: true });
    const path = 'weeklyClub/sessions/sunday';
    const url = new URL('http://127.0.0.1:9000/' + path + '.json?ns=' + PROJECT_ID);
    const token = async () => createMockUserToken({ sub: 'owner' }, PROJECT_ID);
    const booking = { ...session, venue: 'Sollentuna', players: 'Ada, Bo' };
    await saveWeeklySession(url, booking, 0, token);
    const edit = { ...booking, courts: '6,7', capacity: 10, revision: 2 };
    await saveWeeklySession(url, edit, 1, token);
    expect((await get(ref(db, path))).val()).toMatchObject(edit);
    await expect(saveWeeklySession(url, booking, 1, token)).rejects.toThrow(/Another organizer/);
  });
  it.each(['owner','legacyOwner','admin'])('permits public viewing and schedule changes by a club %s', async role => {
    const path = 'weeklyClub/sessions/example';
    await assertSucceeds(set(ref(dbAs(role), 'weeklyClub'), { managed: true, sessions: { example: session } }));
    await assertSucceeds(get(ref(publicDb(), 'weeklyClub')));
    for (const db of [publicDb(), dbAs('viewer'), dbAs('editor'), dbAs('scorekeeper'), dbAs('tournamentAdmin')]) {
      await assertFails(update(ref(db, path), { players: 'Player', revision: 2 }));
    }
    await assertSucceeds(update(ref(dbAs(role), path), { players: 'Player', revision: 2 }));
    await assertFails(update(ref(dbAs('owner'), path), { players: '', revision: 2 }));
    await assertFails(update(ref(dbAs('owner'), path), { privateEmail: 'test@example.com', revision: 3 }));
  });
});

describe('weekly finance and club directory', () => {
  it('accepts signed owner corrections and keeps the entries private', async () => {
    const path = 'weeklyMoney/ledger/credits/correction';
    const correction = { name: 'Ada', amount: -5000, kind: 'adjustment', at: 1, note: 'Correction' };
    await assertSucceeds(set(ref(dbAs('owner'), path), correction));
    await assertFails(get(ref(publicDb(), path)));
    await assertFails(set(ref(dbAs('viewer'), path), correction));
    await assertFails(set(ref(dbAs('owner'), path), { ...correction, kind: null }));
    await assertFails(set(ref(dbAs('owner'), path), { ...correction, amount: -0.5 }));
  });

  it('publishes only positive prepaid amounts and names, with writes limited to managers', async () => {
    const path = 'weeklyMoney/balances/' + playerKey('Ada');
    const entry = { name: 'Ada', amount: 12500 };
    await set(ref(dbAs('owner'), 'weeklyMoney/ledger/credits/initial'), { ...entry, at: 1, note: 'private' });
    await assertSucceeds(set(ref(dbAs('admin'), path), entry));
    for (const db of [publicDb(), dbAs('viewer'), dbAs('editor'), dbAs('scorekeeper')]) {
      expect((await get(ref(db, path))).val()).toEqual(entry);
      await assertFails(set(ref(db, path), null));
      await assertFails(set(ref(db, path), { ...entry, amount: 1 }));
      await assertFails(get(ref(db, 'weeklyMoney/ledger')));
    }
    for (const invalid of [{ ...entry, note: 'private' }, { amount: 5 }, { ...entry, amount: 0 }, { ...entry, amount: -1 }]) {
      await assertFails(set(ref(dbAs('owner'), path), invalid));
    }
    await assertSucceeds(set(ref(dbAs('owner'), path), null));
  });

  it.each([
    ['external','swish',15000], ['external','prepaid',25000],
    ['prepaid','swish',5000], ['prepaid','prepaid',15000],
    ['sheet','prepaid',25000],
  ] as const)('settles %s via %s atomically and rejects a replay', async (method, choice, balance) => {
    const role = choice === 'prepaid' ? 'admin' : 'owner';
    const db = dbAs(role), key = playerKey('Ada');
    const session = { venue:'Frescati', startsAt:'2026-11-29T10:00', courts:'6',duration:'2hrs',notes:'',players:'Ada, Bo',cancelled:false,revision:1 };
    const payment: Payment = {name:'Ada',status:'paid',method,...(method !== 'sheet' && { amount:10000, at:10 })};
    await set(ref(db,'weeklyClub'),{managed:true,sessions:{s:session}});
    const opening = {credits:{initial:{name:'Ada',amount:15000,at:1,note:'Opening'}},payments:{s:{[key]:payment}}};
    await set(ref(db,'weeklyMoney'), {ledger:opening, balances:publicBalances(opening),statuses:{s:{[key]:'paid'}}});
    const request = {session, name:'Ada', waiting:false, cancellation:{reason:'player' as const}, payment, refundAmount:removalCredit};
    const patch = rosterRemovalPatch('s',request,choice,'receipt',20);
    const stale = rosterRemovalPatch('s',{...request,payment:undefined},'unpaid','stale',20);
    await assertFails(update(ref(db),stale));
    await assertFails(update(ref(dbAs('viewer')),patch));
    const url = new URL('http://127.0.0.1:9000/.json?ns=' + PROJECT_ID);
    await saveRosterRemoval(url, Promise.resolve(createMockUserToken({ sub: role }, PROJECT_ID)), patch);
    await assertFails(update(ref(db),patch));
    const ledger = (await get(ref(db,'weeklyMoney/ledger'))).val();
    expect(playerBalances(ledger)[key].amount).toBe(balance);
    expect((await get(ref(publicDb(), 'weeklyMoney/balances'))).val()).toEqual(publicBalances(ledger));
    expect(ledger.history.receipt).toMatchObject({ removal: choice, cancelReason: 'player', venue: 'Frescati', sessionStart: Date.parse('2026-11-29T09:00Z'), cancelledAt: expect.any(Number) });
    expect(Object.keys(ledger.history)).toEqual(['receipt']);
    await assertFails(get(ref(publicDb(), 'weeklyMoney/ledger/history/receipt')));
    await assertFails(get(ref(dbAs('viewer'), 'weeklyMoney/ledger/history/receipt')));
    expect((await get(ref(publicDb(),'weeklyMoney/statuses/s/'+key))).val()).toBe('unpaid');
    expect((await get(ref(publicDb(),'weeklyClub/sessions/s/players'))).val()).toBe('Bo');
  });
  it('records an unpaid cancellation once without a financial adjustment even when a second admin retries', async () => {
    const db = dbAs('admin');
    const session = { venue:'Sollentuna', startsAt:'2026-12-13T10:00', courts:'6', duration:'2hrs', notes:'', players:'Ada, Bo', cancelled:false, revision:1 };
    await set(ref(db,'weeklyClub'), {managed:true, sessions:{s:session}});
    const request = { session, name:'Ada', waiting:false, cancellation:{reason:'admin' as const, reportedAt:100}, refundAmount:10000 };
    const first = rosterRemovalPatch('s', request, 'unpaid', 'first', 200);
    const retry = rosterRemovalPatch('s', request, 'unpaid', 'second', 200);
    await assertSucceeds(update(ref(db), first));
    await assertFails(update(ref(dbAs('owner')), retry));
    const ledger = (await get(ref(db,'weeklyMoney/ledger'))).val();
    expect(Object.keys(ledger.history)).toEqual(['first']);
    expect(ledger.history.first).toMatchObject({cancelledAt:100, cancelReason:'admin', amount:0});
    expect(ledger.credits).toBeUndefined();
  });
  it.each(['owner','legacyOwner','admin'])('shares settlement flags publicly while granting the ledger and member writes to a club %s', async role => {
    const paid = {name:'Ada',status:'paid',method:'external',amount:10000,at:100};
    const book = {statuses:{s:{ada:'paid'}},ledger:{payments:{s:{ada:paid}},credits:{opening:{name:'Ada',amount:20000,at:1,note:'Opening'}}}};
    await assertSucceeds(set(ref(dbAs(role),'weeklyMoney'), book));
    await assertSucceeds(get(ref(publicDb(),'weeklyMoney/statuses')));
    await assertSucceeds(get(ref(dbAs(role),'weeklyMoney/ledger')));
    for(const db of [publicDb(),dbAs('viewer'),dbAs('editor'),dbAs('scorekeeper'),dbAs('tournamentAdmin')]){
      await assertFails(get(ref(db,'weeklyMoney')));
      await assertFails(get(ref(db,'weeklyMoney/ledger/credits')));
      await assertFails(set(ref(db,'weeklyMoney'),book));
      await assertFails(set(ref(db,'weeklyClub/members/ada'),{name:'Ada',tier:'L1'}));
    }
    await assertFails(set(ref(dbAs(role),'weeklyMoney/statuses/s/ada'),'unpaid'));
    await assertFails(set(ref(dbAs(role),'weeklyMoney/statuses/s/ada'),{amount:10000}));
    await assertSucceeds(set(ref(dbAs(role),'weeklyClub'),{managed:true,members:{ada:{name:'Ada',tier:'L1'}}}));
    await assertSucceeds(get(ref(publicDb(),'weeklyClub/members')));
    const memberRef = ref(dbAs(role), 'weeklyClub/members/ada');
    await assertSucceeds(set(memberRef, {name:'Ada', tier:'L4', removed:true}));
    await assertFails(set(ref(publicDb(), 'weeklyClub/members/ada/removed'), null));
    await assertFails(set(memberRef, {name:'Ada', tier:'L6', removed:'yes'}));
    await assertFails(set(memberRef, {name:'Ada', tier:'L9'}));
    await assertSucceeds(set(memberRef, {name:'Ada', tier:'L6'}));
  });
});

describe('weekly venue access', () => {
  it('shares entrance codes with the group while keeping the group link read-only', async () => {
    await assertSucceeds(get(ref(dbAs('owner'), 'weeklyVenueAccess')));
    for (const db of [publicDb(), dbAs('viewer'), dbAs('editor'), dbAs('admin')]) {
      await assertSucceeds(get(ref(db, 'weeklyVenueAccess/frescati')));
      await assertFails(set(ref(db, 'weeklyVenueAccess/frescati'), 'changed'));
    }
  });
});

describe('weekly access settings', () => {
  it('enforces admin defaults, individual exceptions and owner access at the data paths', async () => {
    const owner = dbAs('owner'), admin = dbAs('admin');
    const game = { startsAt: '2026-11-29T10:00', duration: '2hrs', venue: 'Hall',
      courts: '1,2', players: '', notes: '', cancelled: false, revision: 1 };
    const path = 'weeklyClub/sessions/game';
    await set(ref(owner, 'weeklyClub'), { managed: true, sessions: { game } });
    const defaults = { sessions: false, players: false, payments: false, shuttles: false, statistics: false };
    await assertSucceeds(set(ref(owner, 'weeklyAccess/defaults'), defaults));
    await assertFails(set(ref(owner, 'weeklyAccess/defaults/players'), 'yes'));
    await assertFails(set(ref(owner, 'weeklyAccess/defaults/profit'), true));
    for (const db of [admin, publicDb(), dbAs('viewer')]) {
      await assertFails(get(ref(db, 'weeklyAccess')));
      await assertFails(set(ref(db, 'weeklyAccess/admins/admin/payments'), true));
      await assertFails(set(ref(db, 'weeklyAccess/public/codes'), true));
      await assertFails(get(ref(db, 'weeklyAccess/admins/another')));
    }
    await assertSucceeds(get(ref(admin, 'weeklyAccess/defaults')));
    await assertSucceeds(get(ref(admin, 'weeklyAccess/admins/admin')));
    await assertFails(get(ref(admin, 'weeklyShuttles')));
    await assertFails(get(ref(admin, 'weeklyMoney')));
    await assertFails(set(ref(admin, 'weeklyMoney/ledger/fees/game'), 5000));
    await assertFails(set(ref(admin, 'weeklyClub'), { managed: true }));
    await assertFails(set(ref(admin, path), { ...game, revision: 2 }));
    const member = { name: 'Ada', tier: 'L3' };
    await assertFails(set(ref(admin, 'weeklyClub/members/ada'), member));
    await assertSucceeds(set(ref(dbAs('legacyOwner'), 'weeklyShuttles/game'), 3));
    await assertSucceeds(get(ref(owner, 'weeklyMoney')));
    await set(ref(owner, 'weeklyAccess/admins/admin'), { sessions: true, shuttles: true });
    await assertSucceeds(set(ref(admin, 'weeklyShuttles/game'), 4));
    await assertSucceeds(set(ref(admin, path), { ...game, revision: 2 }));
    await assertFails(set(ref(admin, 'weeklyClub/members/ada'), member));
    await set(ref(owner, 'weeklyAccess/defaults'), null);
    await set(ref(owner, 'weeklyAccess/admins/admin'), { sessions: false, payments: false });
    await assertFails(set(ref(admin, path), { ...game, revision: 3 }));
    await assertFails(get(ref(admin, 'weeklyMoney/ledger')));
    await assertSucceeds(set(ref(admin, 'weeklyClub/members/ada'), member));
  });

  it('hides optional group data even on direct reads while sessions stay readable', async () => {
    await set(ref(dbAs('owner'), 'weeklyAccess/public'), {
      balances: false, statuses: false, directory: false, codes: false,
    });
    for (const db of [publicDb(), dbAs('viewer'), dbAs('editor'), dbAs('scorekeeper')]) {
      for (const path of ['weeklyMoney/balances', 'weeklyMoney/statuses', 'weeklyVenueAccess', 'weeklyClub', 'weeklyClub/members']) {
        await assertFails(get(ref(db, path)));
        await assertSucceeds(get(ref(dbAs('admin'), path)));
      }
      await assertSucceeds(get(ref(db, 'weeklyClub/sessions')));
      await assertSucceeds(get(ref(db, 'weeklyAccess/public')));
    }
  });
});

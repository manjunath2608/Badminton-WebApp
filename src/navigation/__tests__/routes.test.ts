import { describe, expect, it } from 'vitest';
import {
  HIDE_CATEGORY_SWITCHER_ON,
  KNOWN_SUFFIXES,
  NAV,
  ROUTE_KEYS,
  currentPathOf,
  currentStageKey,
  getStageStepTarget,
  getMobileTabs,
  getSidebarSections,
  type NavCaps,
  type Phase,
  type RouteKey,
} from '../routes';
import { ROLE_PERMISSIONS, ROLE_ORDER, type UserRole } from '../../types/auth';
import type { TournamentFormat } from '../../types';

function capsFor(role: UserRole): NavCaps {
  const p = ROLE_PERMISSIONS[role];
  return {
    canEditSettings: p.canEditSettings,
    canShareTournament: p.canShareTournament,
    canManageTeams: p.canManageTeams,
    canPostAnnouncements: p.canPostAnnouncements,
    canEditScores: p.canEditScores,
  };
}

const open = () => false;
const knockoutLocked = (key: RouteKey) => key === 'knockout';
const PHASES: Phase[] = ['prep', 'play', 'done'];
const FORMATS: (TournamentFormat | undefined)[] = [undefined, 'pool_to_bracket', 'single_elimination', 'round_robin'];

describe('NAV', () => {
  it('uses the new vocabulary', () => {
    expect(NAV.dashboard.label).toBe('Today');
    expect(NAV.operations.label).toBe('Live');
    expect(NAV.setup.label).toBe('Settings');
    expect(NAV.announcements.label).toBe('Announce');
    expect(NAV.announcements.moreLabel).toBe('Announcements');
    expect(NAV.share.moreLabel).toBe('Share & QR codes');
  });

  it('keeps every route URL', () => {
    expect(ROUTE_KEYS.map((key) => NAV[key].path).sort()).toEqual([
      '/announcements', '/courts', '/dashboard', '/groups', '/history', '/knockout',
      '/operations', '/registration', '/setup', '/share', '/stats',
    ]);
  });

  it('gates settings and share on capabilities only', () => {
    expect(NAV.setup.visible(capsFor('owner'))).toBe(true);
    expect(NAV.setup.visible(capsFor('editor'))).toBe(false);
    expect(NAV.share.visible(capsFor('editor'))).toBe(true);
    expect(NAV.share.visible(capsFor('scorekeeper'))).toBe(false);
    expect(NAV.share.visible(capsFor('viewer'))).toBe(false);
    for (const role of ROLE_ORDER) expect(NAV.announcements.visible(capsFor(role))).toBe(true);
  });
});

describe('category switcher suffixes', () => {
  it('knows operations and announcements (the old list missed operations)', () => {
    expect(KNOWN_SUFFIXES.has('operations')).toBe(true);
    expect(KNOWN_SUFFIXES.has('announcements')).toBe(true);
    for (const key of ROUTE_KEYS) expect(KNOWN_SUFFIXES.has(key)).toBe(true);
    expect([...HIDE_CATEGORY_SWITCHER_ON].sort()).toEqual(['history', 'setup', 'share']);
  });
});

describe('getMobileTabs: exact tabs per phase and role (unlocked, pool play to bracket)', () => {
  const table: Record<Phase, Record<UserRole, RouteKey[]>> = {
    prep: {
      owner: ['dashboard', 'registration', 'groups', 'setup'],
      admin: ['dashboard', 'registration', 'groups', 'setup'],
      editor: ['dashboard', 'registration', 'groups', 'stats'],
      scorekeeper: ['dashboard', 'registration', 'groups', 'stats'],
      viewer: ['dashboard', 'registration', 'groups', 'stats'],
    },
    play: {
      owner: ['dashboard', 'operations', 'groups', 'knockout'],
      admin: ['dashboard', 'operations', 'groups', 'knockout'],
      editor: ['dashboard', 'operations', 'groups', 'knockout'],
      scorekeeper: ['dashboard', 'operations', 'groups', 'knockout'],
      viewer: ['dashboard', 'groups', 'knockout', 'stats'],
    },
    done: {
      owner: ['dashboard', 'stats', 'registration', 'history'],
      admin: ['dashboard', 'stats', 'registration', 'history'],
      editor: ['dashboard', 'stats', 'registration', 'history'],
      scorekeeper: ['dashboard', 'stats', 'registration', 'history'],
      viewer: ['dashboard', 'stats', 'registration', 'history'],
    },
  };

  for (const phase of PHASES) {
    for (const role of ROLE_ORDER) {
      it(`${phase} / ${role}`, () => {
        const { tabs } = getMobileTabs({ phase, caps: capsFor(role), format: 'pool_to_bracket', isLocked: open });
        expect(tabs).toEqual(table[phase][role]);
      });
    }
  }
});

describe('getMobileTabs: locked knockout hands its slot to the next candidate', () => {
  it.each<[UserRole, RouteKey[]]>([
    ['owner', ['dashboard', 'operations', 'groups', 'announcements']],
    ['admin', ['dashboard', 'operations', 'groups', 'announcements']],
    ['editor', ['dashboard', 'operations', 'groups', 'announcements']],
    ['scorekeeper', ['dashboard', 'operations', 'groups', 'stats']],
    ['viewer', ['dashboard', 'groups', 'stats', 'registration']],
  ])('play / %s', (role, expected) => {
    const { tabs, more } = getMobileTabs({ phase: 'play', caps: capsFor(role), format: 'pool_to_bracket', isLocked: knockoutLocked });
    expect(tabs).toEqual(expected);
    expect(more).toContain('knockout');
  });

  it('the locked page is reported in More so the sheet can show it disabled with its reason', () => {
    const { more } = getMobileTabs({ phase: 'play', caps: capsFor('owner'), format: undefined, isLocked: knockoutLocked });
    expect(more[0]).toBe('registration');
    expect(more).toContain('knockout');
  });

  it('takes the tab back once knockout unlocks', () => {
    const locked = getMobileTabs({ phase: 'play', caps: capsFor('editor'), isLocked: knockoutLocked }).tabs;
    const unlocked = getMobileTabs({ phase: 'play', caps: capsFor('editor'), isLocked: open }).tabs;
    expect(locked).not.toContain('knockout');
    expect(unlocked).toContain('knockout');
  });
});

describe('getMobileTabs: formats on game day', () => {
  it.each<[UserRole, RouteKey[]]>([
    ['owner', ['dashboard', 'operations', 'knockout', 'announcements']],
    ['editor', ['dashboard', 'operations', 'knockout', 'announcements']],
    ['scorekeeper', ['dashboard', 'operations', 'knockout', 'stats']],
    // Stats is already a viewer tab, so the chain falls through to Teams (the viewer's lock fallback)
    ['viewer', ['dashboard', 'knockout', 'stats', 'registration']],
  ])('single_elimination has no Groups tab: %s', (role, expected) => {
    const { tabs, more } = getMobileTabs({ phase: 'play', caps: capsFor(role), format: 'single_elimination', isLocked: open });
    expect(tabs).toEqual(expected);
    expect(more).toContain('groups');
  });

  it.each<[UserRole, RouteKey[]]>([
    ['owner', ['dashboard', 'operations', 'groups', 'announcements']],
    ['editor', ['dashboard', 'operations', 'groups', 'announcements']],
    ['scorekeeper', ['dashboard', 'operations', 'groups', 'stats']],
    ['viewer', ['dashboard', 'groups', 'stats', 'registration']],
  ])('round_robin has no Knockout tab (even when the gate says locked): %s', (role, expected) => {
    for (const isLocked of [open, knockoutLocked]) {
      const { tabs, more } = getMobileTabs({ phase: 'play', caps: capsFor(role), format: 'round_robin', isLocked });
      expect(tabs).toEqual(expected);
      expect(more).toContain('knockout');
    }
  });

  it('formats only change game-day tabs: prep and done are unchanged', () => {
    for (const format of FORMATS) {
      for (const phase of ['prep', 'done'] as Phase[]) {
        for (const role of ROLE_ORDER) {
          const base = getMobileTabs({ phase, caps: capsFor(role), format: 'pool_to_bracket', isLocked: open }).tabs;
          expect(getMobileTabs({ phase, caps: capsFor(role), format, isLocked: open }).tabs).toEqual(base);
        }
      }
    }
  });
});

describe('getMobileTabs: invariants for every phase x role x format x lock', () => {
  for (const phase of PHASES) {
    for (const role of ROLE_ORDER) {
      for (const format of FORMATS) {
        for (const locked of [false, true]) {
          it(`${phase} / ${role} / ${format ?? 'default'} / ${locked ? 'locked' : 'open'}`, () => {
            const caps = capsFor(role);
            const isLocked = locked ? knockoutLocked : open;
            const { tabs, more } = getMobileTabs({ phase, caps, format, isLocked });

            expect(tabs).toHaveLength(4);
            expect(new Set(tabs).size).toBe(4);
            expect(tabs[0]).toBe('dashboard');
            expect(tabs).not.toContain('share');
            // a tab is never disabled: nothing locked is ever a tab
            for (const tab of tabs) expect(isLocked(tab)).toBe(false);
            // nothing the role may not see
            for (const key of [...tabs, ...more]) expect(NAV[key].visible(caps)).toBe(true);
            // More has no duplicates and never repeats a tab
            expect(new Set(more).size).toBe(more.length);
            for (const key of more) expect(tabs).not.toContain(key);
            // every visible page is reachable in 2 taps (tab or More); Today is always a tab
            const reachable = new Set<RouteKey>([...tabs, ...more]);
            for (const key of ROUTE_KEYS) {
              if (NAV[key].visible(caps)) expect(reachable.has(key)).toBe(true);
            }
            // Share is in More exactly when the role may share (MobileShareNav relies on it)
            expect(more.includes('share')).toBe(caps.canShareTournament);
            // Settings only for roles that may edit them
            expect([...tabs, ...more].includes('setup')).toBe(caps.canEditSettings);
            // Announce tab only for roles that can post
            if (tabs.includes('announcements')) expect(caps.canPostAnnouncements).toBe(true);
            // single elimination and round robin never offer the missing stage as a game-day tab
            if (phase === 'play' && format === 'single_elimination') expect(tabs).not.toContain('groups');
            if (phase === 'play' && format === 'round_robin') expect(tabs).not.toContain('knockout');
          });
        }
      }
    }
  }

  it('a category Overview has the same tabs in every phase, with its locked pages last in More', () => {
    const overviewLocked = (key: RouteKey) => ['operations', 'groups', 'knockout', 'courts', 'stats', 'history'].includes(key);
    for (const phase of PHASES) {
      const { tabs, more } = getMobileTabs({ phase, caps: capsFor('owner'), isLocked: overviewLocked, overview: true });
      expect(tabs).toEqual(['dashboard', 'registration', 'announcements', 'setup']);
      expect(more).toEqual(['share', 'courts', 'groups', 'knockout', 'operations', 'stats', 'history']);
    }
    // without Settings the Overview has three tabs
    expect(getMobileTabs({ phase: 'play', caps: capsFor('viewer'), isLocked: overviewLocked, overview: true }).tabs)
      .toEqual(['dashboard', 'registration', 'announcements']);
  });

  it('More lists the remaining pages in the fixed order', () => {
    const { more } = getMobileTabs({ phase: 'prep', caps: capsFor('owner'), format: 'pool_to_bracket', isLocked: open });
    expect(more).toEqual(['courts', 'knockout', 'operations', 'stats', 'announcements', 'share', 'history']);
  });

  it('scorekeeper and viewer still view Announcements from More (only the tab is role-gated)', () => {
    for (const role of ['scorekeeper', 'viewer'] as UserRole[]) {
      const { tabs, more } = getMobileTabs({ phase: 'play', caps: capsFor(role), isLocked: open });
      expect(tabs).not.toContain('announcements');
      expect(more).toContain('announcements');
    }
  });
});

describe('getSidebarSections', () => {
  it('owner: static order, Settings under Event, Share in Communicate', () => {
    const sections = getSidebarSections(capsFor('owner'));
    expect(sections).toEqual([
      { items: ['dashboard', 'operations'] },
      { title: 'Event', items: ['registration', 'setup'] },
      { title: 'Matches', items: ['groups', 'knockout', 'courts'] },
      { title: 'Communicate', items: ['announcements', 'share'] },
      { title: 'Insights', items: ['stats', 'history'] },
    ]);
  });

  it('editor loses Settings only; scorekeeper and viewer lose Settings and Share', () => {
    const flat = (role: UserRole) => getSidebarSections(capsFor(role)).flatMap((s) => s.items);
    expect(flat('editor')).not.toContain('setup');
    expect(flat('editor')).toContain('share');
    for (const role of ['scorekeeper', 'viewer'] as UserRole[]) {
      expect(flat(role)).not.toContain('setup');
      expect(flat(role)).not.toContain('share');
    }
  });
});

describe('helpers', () => {
  it('currentStageKey marks the stage that is happening', () => {
    expect(currentStageKey('registration')).toBe('registration');
    expect(currentStageKey('group_stage')).toBe('groups');
    expect(currentStageKey('knockout')).toBe('knockout');
    expect(currentStageKey('completed')).toBeUndefined();
    expect(currentStageKey('setup')).toBeUndefined();
  });

  it('currentPathOf maps the bare tournament URL to Today', () => {
    expect(currentPathOf('/tournament/t1', 't1')).toBe('/dashboard');
    expect(currentPathOf('/tournament/t1/', 't1')).toBe('/dashboard');
    expect(currentPathOf('/tournament/t1/groups', 't1')).toBe('/groups');
    expect(currentPathOf('/tournament/t1/groups/', 't1')).toBe('/groups');
  });

  it('stepper targets keep the root-event and ?category= shapes', () => {
    const setup = { key: 'setup' as const, route: 'setup' };
    const teams = { key: 'registration' as const, route: 'registration' };
    const groups = { key: 'group_stage' as const, route: 'groups' };
    expect(getStageStepTarget(setup, 'child', 'parent', 'md')).toBe('/tournament/parent/setup');
    expect(getStageStepTarget(teams, 'child', 'parent', 'md')).toBe('/tournament/parent/registration?category=md');
    expect(getStageStepTarget(teams, 'solo')).toBe('/tournament/solo/registration');
    expect(getStageStepTarget(groups, 'child', 'parent', 'md')).toBe('/tournament/child/groups');
  });
});

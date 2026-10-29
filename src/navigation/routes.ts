import {
  BarChart3,
  Gauge,
  Grid3X3,
  History,
  LayoutDashboard,
  Megaphone,
  Settings,
  Share2,
  Timer,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react';
import type { TournamentFormat, TournamentStatus } from '../types';
import type { Phase } from './phase';

export type { Phase } from './phase';

/** One key per tournament page (the last URL segment under `/tournament/:id/`). */
export type RouteKey =
  | 'dashboard'
  | 'operations'
  | 'registration'
  | 'groups'
  | 'knockout'
  | 'courts'
  | 'stats'
  | 'announcements'
  | 'share'
  | 'history'
  | 'setup';

/** The slice of `usePermissions()` the navigation reads. */
export interface NavCaps {
  canEditSettings: boolean;
  canShareTournament: boolean;
  canManageTeams: boolean;
  canPostAnnouncements: boolean;
  canEditScores: boolean;
}

export interface NavEntry {
  key: RouteKey;
  /** Path below `/tournament/:id`, e.g. `/dashboard`. */
  path: string;
  /** Short label: bottom-nav tabs and the desktop sidebar. */
  label: string;
  /** Label in the mobile More sheet (and other places that have room). */
  moreLabel: string;
  /** Desktop sidebar label when it differs from `moreLabel`. */
  sidebarLabel?: string;
  icon: LucideIcon;
  /** Whether the page appears in the navigation at all for these capabilities. Never widens access. */
  visible(caps: NavCaps): boolean;
}

const always = () => true;

export const NAV: Record<RouteKey, NavEntry> = {
  dashboard: { key: 'dashboard', path: '/dashboard', label: 'Today', moreLabel: 'Today', icon: LayoutDashboard, visible: always },
  operations: { key: 'operations', path: '/operations', label: 'Live', moreLabel: 'Live', icon: Gauge, visible: always },
  registration: { key: 'registration', path: '/registration', label: 'Teams', moreLabel: 'Teams', icon: Users, visible: always },
  groups: { key: 'groups', path: '/groups', label: 'Groups', moreLabel: 'Groups', icon: Grid3X3, visible: always },
  knockout: { key: 'knockout', path: '/knockout', label: 'Knockout', moreLabel: 'Knockout', icon: Trophy, visible: always },
  courts: { key: 'courts', path: '/courts', label: 'Courts', moreLabel: 'Courts', icon: Timer, visible: always },
  stats: { key: 'stats', path: '/stats', label: 'Stats', moreLabel: 'Stats', icon: BarChart3, visible: always },
  announcements: { key: 'announcements', path: '/announcements', label: 'Announce', moreLabel: 'Announcements', icon: Megaphone, visible: always },
  share: { key: 'share', path: '/share', label: 'Share', moreLabel: 'Share & QR codes', sidebarLabel: 'Share & links', icon: Share2, visible: (c) => c.canShareTournament },
  history: { key: 'history', path: '/history', label: 'History', moreLabel: 'History', icon: History, visible: always },
  setup: { key: 'setup', path: '/setup', label: 'Settings', moreLabel: 'Settings', icon: Settings, visible: (c) => c.canEditSettings },
};

export const ROUTE_KEYS = Object.keys(NAV) as RouteKey[];

/** Every URL suffix the category switcher keeps when you change category (includes `operations`). */
export const KNOWN_SUFFIXES: ReadonlySet<string> = new Set<string>(ROUTE_KEYS);

/** Pages on which the category switcher is not shown. */
export const HIDE_CATEGORY_SWITCHER_ON: ReadonlySet<string> = new Set(['setup', 'share', 'history']);

export function isRouteKey(value: string): value is RouteKey {
  return KNOWN_SUFFIXES.has(value);
}

/** Fixed order of the More sheet's "Pages" group (before removing whatever is already a tab). */
const MORE_ORDER: RouteKey[] = ['registration', 'courts', 'groups', 'knockout', 'operations', 'stats', 'announcements', 'share', 'history', 'setup'];

export interface MobileTabsInput {
  phase: Phase;
  caps: NavCaps;
  /** The tournament's play format (`tournament.format`); only used on game day. */
  format?: TournamentFormat;
  /** `true` when a page is gated (knockout behind its gate; per-category pages on the Overview). A locked page is never a tab. */
  isLocked: (key: RouteKey) => boolean;
  /** A category Overview: the same event-level tabs in every phase (its per-category pages are locked). */
  overview?: boolean;
}

export interface MobileTabs {
  /** Exactly 4 keys, in display order. The 5th slot is always "More". */
  tabs: RouteKey[];
  /** Everything else that is visible, in the More sheet's fixed order with locked pages last (shown disabled with their reason). */
  more: RouteKey[];
}

/** On game day a format can remove a stage: no Groups for single elimination, no Knockout for round robin. */
function missingStage(key: RouteKey, format?: TournamentFormat): boolean {
  if (key === 'groups') return format === 'single_elimination';
  if (key === 'knockout') return format === 'round_robin';
  return false;
}

/**
 * Candidate tabs in priority order. The first four that are visible, not locked and (on game day) not
 * removed by the format become the tabs, so a locked or missing page simply hands its slot to the next
 * candidate. Tabs by phase and capability:
 *
 * - prep: Today, Teams, Groups, then Settings (canEditSettings) or Stats
 * - play, can post announcements (owner/admin/editor): Today, Live, Groups, Knockout (then Announce, Stats, Teams)
 * - play, can score (scorekeeper): Today, Live, Groups, Knockout (then Stats, Teams)
 * - play, read-only (viewer): Today, Groups, Knockout, Stats (then Teams)
 * - done: Today, Stats, Teams, History
 * - category Overview, any phase: Today, Teams, Announce, Settings (canEditSettings)
 */
function candidatesFor(phase: Phase, caps: NavCaps, overview = false): RouteKey[] {
  if (overview) return ['dashboard', 'registration', 'announcements', 'setup'];
  if (phase === 'prep') {
    return caps.canEditSettings
      ? ['dashboard', 'registration', 'groups', 'setup', 'stats']
      : ['dashboard', 'registration', 'groups', 'stats'];
  }
  if (phase === 'done') return ['dashboard', 'stats', 'registration', 'history'];
  if (caps.canEditScores && caps.canPostAnnouncements) {
    return ['dashboard', 'operations', 'groups', 'knockout', 'announcements', 'stats', 'registration', 'history'];
  }
  if (caps.canEditScores) {
    return ['dashboard', 'operations', 'groups', 'knockout', 'stats', 'registration', 'history'];
  }
  return ['dashboard', 'groups', 'knockout', 'stats', 'registration', 'history'];
}

/**
 * Pure: up to 4 phase-aware tabs plus the More list. Share is never a tab; no tab is ever disabled.
 * Always 4 tabs except on a category Overview for a role without Settings (Today, Teams, Announce).
 */
export function getMobileTabs({ phase, caps, format, isLocked, overview }: MobileTabsInput): MobileTabs {
  const tabs: RouteKey[] = [];
  for (const key of candidatesFor(phase, caps, overview)) {
    if (tabs.length === 4) break;
    if (!NAV[key].visible(caps)) continue;
    if (isLocked(key)) continue;
    if (phase === 'play' && missingStage(key, format)) continue;
    if (!tabs.includes(key)) tabs.push(key);
  }
  // Open pages first, locked ones (shown disabled with their reason) at the bottom, each in the fixed order.
  const rest = MORE_ORDER.filter((key) => !tabs.includes(key) && NAV[key].visible(caps));
  const more = [...rest.filter((key) => !isLocked(key)), ...rest.filter((key) => isLocked(key))];
  return { tabs, more };
}

export interface SidebarSection {
  title?: string;
  items: RouteKey[];
}

/** Desktop sidebar: static order (desktop is for setup and overview, so nothing reorders by phase). */
export function getSidebarSections(caps: NavCaps): SidebarSection[] {
  const sections: SidebarSection[] = [
    { items: ['dashboard', 'operations'] },
    { title: 'Event', items: ['registration', 'setup'] },
    { title: 'Matches', items: ['groups', 'knockout', 'courts'] },
    { title: 'Communicate', items: ['announcements', 'share'] },
    { title: 'Insights', items: ['stats', 'history'] },
  ];
  return sections
    .map((section) => ({ ...section, items: section.items.filter((key) => NAV[key].visible(caps)) }))
    .filter((section) => section.items.length > 0);
}

/** The sidebar item that gets the small "Now" dot for the current stage; nothing else moves. */
export function currentStageKey(status?: string): RouteKey | undefined {
  switch (status) {
    case 'registration': return 'registration';
    case 'group_stage': return 'groups';
    case 'knockout': return 'knockout';
    default: return undefined;
  }
}

/** Path part after `/tournament/:id` for a router pathname; the bare tournament URL means Today. */
export function currentPathOf(pathname: string, tournamentId: string): string {
  const suffix = pathname.replace(`/tournament/${tournamentId}`, '');
  return !suffix || suffix === '/' ? '/dashboard' : suffix.replace(/\/$/, '');
}

/**
 * Where a stage-stepper step leads. Setup and Teams live on the root event (a category child points at
 * its parent, and Teams keeps the `?category=` deep link); the stage steps stay on the tournament being viewed.
 */
export function getStageStepTarget(
  step: { key: TournamentStatus; route: string },
  tournamentId: string,
  parentTournamentId?: string,
  categoryId?: string,
): string {
  const rootId = parentTournamentId || tournamentId;
  if (step.key === 'setup') return `/tournament/${rootId}/setup`;
  if (step.key === 'registration') {
    const categoryQuery = parentTournamentId && categoryId ? `?category=${categoryId}` : '';
    return `/tournament/${rootId}/registration${categoryQuery}`;
  }
  return `/tournament/${tournamentId}/${step.route}`;
}

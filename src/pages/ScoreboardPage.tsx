import { MyNextMatch } from '../components/spectator/MyNextMatch';
import { LiveKnockoutDraw } from '../components/LiveKnockoutDraw';
import { hasLiveDraw } from '../utils/liveKnockout';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Bell,
  CheckCircle2,
  GitBranch,
  MapPin,
  Megaphone,
  Radio,
  Star,
  Table2,
  Trophy,
  UsersRound,
  Vibrate,
  Volume2,
  type LucideIcon,
} from 'lucide-react';
import { useTournamentStore } from '../stores/tournamentStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import {
  formatDateRange,
  formatTournamentStatus,
} from '../utils/formatters';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { markWildcardQualification } from '../utils/qualification';
import { useNotificationStore } from '../stores/notificationStore';
import { useMatchNotifications } from '../hooks/useMatchNotifications';
import { Group, Match, Pair, SkillLevel, Tournament } from '../types';
import { useSyncStatus } from '../components/FirebaseSyncProvider';
import { ToastContainer } from '../components/common/Toast';
import { usePermissions } from '../hooks/usePermissions';
import { useShareLinks } from '../hooks/useShareLinks';
import { RegistrationBanner } from '../components/RegistrationBanner';
import { SeekingPartnersScoreboardCard } from '../components/SeekingPartnersScoreboardCard';
import { SpectatorHeader } from '../components/spectator/SpectatorHeader';
import { SpectatorSectionNav, type SpectatorNavItem } from '../components/spectator/SpectatorSectionNav';
import { sectionId } from '../components/spectator/sectionId';
import { SpectatorStatTiles, SpectatorProgressCard, SpectatorCategorySummary } from '../components/spectator/SpectatorStats';
import { progressPercent } from '../components/spectator/progress';
import { SpectatorCourtBoard, SpectatorYourTeams } from '../components/spectator/SpectatorCourtBoard';
import { bracketPositions, buildCourtBoard, findTeamOnBoard } from '../utils/courtQueue';
import { SpectatorAnnouncements } from '../components/spectator/SpectatorAnnouncements';
import { SpectatorTeams } from '../components/spectator/SpectatorTeams';
import { SpectatorSkeleton } from '../components/spectator/SpectatorSkeleton';
import { useAnnouncementStore } from '../stores/announcementStore';
import { SpectatorMatchCard, type SpectatorMatchMode } from '../components/spectator/SpectatorMatchCard';
import { SpectatorStandings } from '../components/spectator/SpectatorStandings';
import { SpectatorBracket } from '../components/spectator/SpectatorBracket';
import { SpectatorPodium } from '../components/spectator/SpectatorPodium';
import { EmptyNote, ExpandableList, SectionHeading } from '../components/spectator/SpectatorUi';
import { getTournamentPlacementSummary, withBracketSlotTeams } from '../utils/tournamentPlacements';
import { getQualificationBadges, plateBracketName, type QualificationBadge } from '../utils/groupQualification';
import { eventStartMs, isEventUnderway, isStaleLiveMatch } from '../utils/eventStart';
import { deriveNavContext } from '../navigation/phase';
import { deriveTournamentStatus } from '../utils/tournamentProgress';
import { removeWithdrawnFromStandings } from '../utils/tournamentEligibility';
import { getBracketMatches, getPlateLabel, getTournamentBrackets, plateWinnerTakesThird } from '../utils/plateBracket';
import { getBracketPlacementStatus } from '../utils/algorithms/bracketGenerator';
import { RegistrationLanding } from '../components/spectator/RegistrationLanding';
import { getSpectatorPhase } from '../utils/spectatorPhase';
import { APP_VERSION } from '../version';
import { browserNotificationSupport } from '../utils/browserNotify';
import { useWakeLock } from '../hooks/useWakeLock';
// Single logo copy lives in public/ (also used by the manifest and
// notifications); importing a second copy from src/assets shipped it twice.
const shuttleSmashersLogo = import.meta.env.BASE_URL + 'shuttle-smashers-logo.jpg';

const STARTS_TIME = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', hour: '2-digit', minute: '2-digit' });
const STARTS_DAY = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Stockholm', weekday: 'short', day: 'numeric', month: 'short' });

const isRealMatch = (match: Match) => !match.isBye && !!match.pair1Id && !!match.pair2Id;
const isFinished = (match: Match) => match.status === 'completed' || match.status === 'forfeit';

/** Before the event starts every match reads as upcoming, whatever a test start or a mis-tap left behind. */
function asUpcoming(match: Match): Match {
  if (match.status === 'scheduled' || match.status === 'cancelled') return match;
  const upcoming: Match = {
    ...match,
    status: 'scheduled',
    score: { sets: [], setsWonByPair1: 0, setsWonByPair2: 0, totalPointsPair1: 0, totalPointsPair2: 0, isComplete: false },
  };
  delete upcoming.startedAt;
  delete upcoming.completedAt;
  return upcoming;
}

/** Timed matches first in time order; matches without a time after them. */
function byScheduledTime(a: Match, b: Match) {
  if (!!a.scheduledTime !== !!b.scheduledTime) return a.scheduledTime ? -1 : 1;
  return (a.scheduledTime || '').localeCompare(b.scheduledTime || '');
}

function tournamentDisplayLabel(tournament?: Tournament) {
  return tournament?.categoryLabel || tournament?.name || 'Tournament';
}

function sortByTournamentThenName<T extends { tournamentId: string }>(
  items: T[],
  tournamentOrder: Map<string, number>,
  getName: (item: T) => string
) {
  return [...items].sort((a, b) => {
    const tournamentDelta = (tournamentOrder.get(a.tournamentId) ?? Number.MAX_SAFE_INTEGER)
      - (tournamentOrder.get(b.tournamentId) ?? Number.MAX_SAFE_INTEGER);
    if (tournamentDelta !== 0) return tournamentDelta;
    return getName(a).localeCompare(getName(b));
  });
}

/** One tap target for the whole row (the 24px track alone is far too small for a thumb). */
function ToggleRow({ icon: Icon, label, checked, onClick, disabled = false, hint }: { icon: LucideIcon; label: string; checked: boolean; onClick: () => void; disabled?: boolean; hint?: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      aria-disabled={disabled || undefined}
      onClick={disabled ? undefined : onClick}
      className={`flex min-h-11 w-full items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${disabled ? 'opacity-60' : ''}`}
    >
      <span className="min-w-0">
        <span className="inline-flex items-center gap-2 text-sm font-medium text-slate-800">
          <Icon size={15} aria-hidden="true" />
          {label}
        </span>
        {hint && <span className="block text-xs text-slate-600">{hint}</span>}
      </span>
      <span aria-hidden="true" className={`h-6 w-10 shrink-0 rounded-full p-1 transition-colors ${checked && !disabled ? 'bg-primary-700' : 'bg-slate-500'}`}>
        <span className={`block h-4 w-4 rounded-full bg-white transition-transform ${checked && !disabled ? 'translate-x-4' : ''}`} />
      </span>
    </button>
  );
}

export function ScoreboardPage() {
  const { id: tid } = useParams<{ id: string }>();
  const tournamentsById = useTournamentStore((s) => s.tournaments);
  const tournament = tid ? tournamentsById[tid] : undefined;
  const matchesById = useMatchStore((s) => s.matches);
  const pairsById = usePairStore((s) => s.pairs);
  const groupsById = useGroupStore((s) => s.groups);
  const getCourt = useCourtStore((s) => s.getCourt);
  const courtsById = useCourtStore((s) => s.courts);
  const [clock, setClock] = useState(new Date());
  const [refreshing, setRefreshing] = useState(false);
  const [showNotifSettings, setShowNotifSettings] = useState(false);
  const pushSupport = browserNotificationSupport();
  const [activeScheduleCategoryId, setActiveScheduleCategoryId] = useState<string | null>(null);
  // Hall display mode: fullscreen + wake-lock + larger cards (sp-display CSS).
  const [displayMode, setDisplayMode] = useState(false);
  const displayRootRef = useRef<HTMLDivElement>(null);
  useWakeLock(displayMode);
  const toggleDisplayMode = useCallback(() => {
    if (displayMode) {
      setDisplayMode(false);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    } else {
      setDisplayMode(true);
      // Fullscreen may be refused (iOS Safari, permissions): display mode
      // still applies the larger layout and wake-lock.
      void displayRootRef.current?.requestFullscreen?.().catch(() => undefined);
    }
  }, [displayMode]);
  useEffect(() => {
    const onFullscreenChange = () => {
      if (!document.fullscreenElement) setDisplayMode(false);
    };
    document.addEventListener('fullscreenchange', onFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', onFullscreenChange);
  }, []);
  const [activeStandingsCategoryId, setActiveStandingsCategoryId] = useState<string | null>(null);
  const syncStatus = useSyncStatus();
  const announcementsById = useAnnouncementStore((s) => s.announcements);
  const { canShareTournament } = usePermissions();
  const { share: shareSpectatorLink } = useShareLinks(tid);
  const {
    enabled: notifEnabled,
    soundEnabled,
    vibrationEnabled,
    toggleEnabled: toggleNotif,
    toggleSound,
    toggleVibration,
    followTeam,
    unfollowTeam,
    isFollowing,
    getFollowedTeams,
  } = useNotificationStore();

  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 4000);
    return () => clearInterval(timer);
  }, []);

  const scopedTournaments = useMemo(() => {
    if (!tid || !tournament) return [];
    // Categories the organizer switched off in the event's category list are not part of the event.
    const inactiveCategories = new Set(
      (tournament.tournyStyleCategories ?? []).filter((category) => category.isActive === false).map((category) => category.id),
    );
    const children = Object.values(tournamentsById)
      .filter((candidate) => candidate.parentTournamentId === tid && !(candidate.categoryId && inactiveCategories.has(candidate.categoryId)))
      .sort((a, b) => tournamentDisplayLabel(a).localeCompare(tournamentDisplayLabel(b)));
    return [tournament, ...children];
  }, [tid, tournament, tournamentsById]);

  const notificationTournamentIds = useMemo(
    () => scopedTournaments.length > 0 ? scopedTournaments.map((scopedTournament) => scopedTournament.id) : [tid || ''],
    [scopedTournaments, tid]
  );
  const startMs = useMemo(() => eventStartMs(scopedTournaments), [scopedTournaments]);

  const scopedTournamentIds = useMemo(
    () => new Set(scopedTournaments.map((scopedTournament) => scopedTournament.id)),
    [scopedTournaments]
  );

  const tournamentOrder = useMemo(
    () => new Map(scopedTournaments.map((scopedTournament, index) => [scopedTournament.id, index])),
    [scopedTournaments]
  );

  const isMultiCategoryView = scopedTournaments.length > 1;

  const allPairs = useMemo(() => {
    const pairs = Object.values(pairsById)
      .filter((pair) => scopedTournamentIds.has(pair.tournamentId) && pair.isActive !== false);

    return [...pairs].sort((a, b) => {
      const tournamentDelta = (tournamentOrder.get(a.tournamentId) ?? Number.MAX_SAFE_INTEGER)
        - (tournamentOrder.get(b.tournamentId) ?? Number.MAX_SAFE_INTEGER);
      if (tournamentDelta !== 0) return tournamentDelta;
      const seedDelta = (a.seeding ?? Number.MAX_SAFE_INTEGER) - (b.seeding ?? Number.MAX_SAFE_INTEGER);
      if (seedDelta !== 0) return seedDelta;
      return a.teamName.localeCompare(b.teamName);
    });
  }, [pairsById, scopedTournamentIds, tournamentOrder]);

  const groups = useMemo(() => (
    sortByTournamentThenName(
      Object.values(groupsById).filter((group) => scopedTournamentIds.has(group.tournamentId)),
      tournamentOrder,
      (group) => group.name
    )
  ), [groupsById, scopedTournamentIds, tournamentOrder]);

  const allMatches = useMemo(() => (
    Object.values(matchesById).filter((match) => scopedTournamentIds.has(match.tournamentId))
  ), [matchesById, scopedTournamentIds]);
  const resolvedMatches = useMemo(() => allMatches.map(m => withBracketSlotTeams(tournamentsById[m.tournamentId], m)), [allMatches, tournamentsById]);
  // Nothing is "live" before the event starts (see isEventUnderway).
  const underway = isEventUnderway(startMs, clock.getTime(), allMatches);
  // Categories whose results are final (podium decided): a match still marked as playing there is a
  // leftover, so it neither counts as live nor as unplayed. Categories with no teams and no matches
  // (the empty parent of a multi-category event) take no part.
  const { finishedCategoryIds, eventOver } = useMemo(() => {
    const done = new Set<string>();
    let taking = 0;
    scopedTournaments.forEach((scopedTournament) => {
      const ownPairs = allPairs.filter((pair) => pair.tournamentId === scopedTournament.id);
      const ownMatches = allMatches.filter((match) => match.tournamentId === scopedTournament.id);
      if (ownPairs.length === 0 && ownMatches.length === 0) return;
      taking += 1;
      const ownGroups = groups.filter((group) => group.tournamentId === scopedTournament.id);
      if (deriveTournamentStatus(scopedTournament, ownGroups, ownMatches, ownPairs) === 'completed') done.add(scopedTournament.id);
    });
    return { finishedCategoryIds: done, eventOver: underway && taking > 0 && done.size === taking };
  }, [allMatches, allPairs, groups, scopedTournaments, underway]);
  // Once the event is over nothing is live, there is nothing to alert about and no courts to follow.
  const eventLive = underway && !eventOver;
  useMatchNotifications(notificationTournamentIds, { followedOnly: true, enabled: eventLive });

  const teamsByTournament = useMemo(() => (
    scopedTournaments
      .filter((scopedTournament) => (
        !isMultiCategoryView
        || scopedTournament.id !== tid
        || allPairs.some((pair) => pair.tournamentId === scopedTournament.id)
      ))
      .map((scopedTournament) => ({
        tournament: scopedTournament,
        pairs: allPairs.filter((pair) => pair.tournamentId === scopedTournament.id),
      }))
  ), [allPairs, isMultiCategoryView, scopedTournaments, tid]);

  const pairNames = useMemo(() => {
    const m = new Map<string, string>();
    allPairs.forEach((pair) => m.set(pair.id, pair.teamName));
    allMatches.forEach((match) => {
      const p1 = pairsById[match.pair1Id];
      const p2 = pairsById[match.pair2Id];
      if (p1) m.set(p1.id, p1.teamName);
      if (p2) m.set(p2.id, p2.teamName);
    });
    return m;
  }, [allMatches, allPairs, pairsById]);

  const withdrawnPairIds = useMemo(
    () => new Set(allPairs.filter((pair) => pair.withdrawn || pair.withdrawnAt).map((pair) => pair.id)),
    [allPairs],
  );

  const pairSkills = useMemo(() => {
    const m = new Map<string, SkillLevel | undefined>();
    allPairs.forEach((pair) => m.set(pair.id, pair.skillLevel));
    return m;
  }, [allPairs]);

  if (!tid || !tournament) {
    if (tid && (syncStatus === 'syncing' || syncStatus === 'disconnected')) {
      return <SpectatorSkeleton />;
    }

    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
        <div className="max-w-sm text-center">
          <p className="mb-2 text-2xl font-bold text-slate-700 dark:text-slate-200">Tournament not found</p>
          <p className="mb-6 text-sm text-slate-500 dark:text-slate-400">It may have been deleted, or the link is incorrect.</p>
          <a href="#/" className="inline-flex items-center gap-2 rounded-lg bg-primary-600 px-4 py-2.5 text-sm font-medium text-white transition-colors hover:bg-primary-700">
            Back to Home
          </a>
        </div>
      </div>
    );
  }

  const handleRefresh = () => {
    setRefreshing(true);
    setClock(new Date());
    setTimeout(() => setRefreshing(false), 600);
  };

  const nextMatchProps = {
    rootId: tournament.parentTournamentId || tid, underway, pairs: allPairs, pairRecords: pairsById, tournaments: scopedTournaments,
    groups, matches: allMatches, names: pairNames,
  };
  // Before any match exists the page is an event landing (facts, categories, teams, how to join).
  if (getSpectatorPhase(tournament.status, allMatches.length) === 'registration') {
    return (
      <>
        <RegistrationLanding
          nextMatch={<MyNextMatch key={tid} {...nextMatchProps} displayMatches={[]} variant="hint" />}
          tournament={tournament}
          syncStatus={syncStatus}
          updatedAt={clock.toLocaleTimeString('en-GB', { timeZone: 'Europe/Stockholm', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })}
          onShare={() => void shareSpectatorLink()}
          organizerHref={canShareTournament ? `#/tournament/${tid}/dashboard` : undefined}
          onRefresh={handleRefresh}
          refreshing={refreshing}
          logoSrc={shuttleSmashersLogo}
          clubName="Shuttle Smashers Club"
        />
        <ToastContainer />
      </>
    );
  }

  // Byes and knockout slots still waiting for their teams are not matches anyone can watch or count.
  const displayMatches = resolvedMatches
    // A start with no points after 90 minutes is stale. Pre-event test scores are also hidden.
    .map(match => underway && !isStaleLiveMatch(match, clock.getTime()) ? match : asUpcoming(match));
  const shownMatches = displayMatches.filter(isRealMatch)
    .filter(match => isFinished(match) || match.status === 'cancelled' || !finishedCategoryIds.has(match.tournamentId));
  const liveMatches = shownMatches
    .filter((m) => m.status === 'in_progress')
    .sort(byScheduledTime);
  const completedMatches = shownMatches
    .filter(isFinished)
    .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
  const scheduledMatches = shownMatches
    .filter((m) => m.status === 'scheduled')
    .sort((a, b) => byScheduledTime(a, b) || (a.round || 0) - (b.round || 0));
  const completedMatchCount = completedMatches.length;
  const totalMatches = shownMatches.filter((m) => m.status !== 'cancelled').length;
  const eventStatus = deriveNavContext(tournamentsById, Object.values(groupsById), Object.values(matchesById), Object.values(pairsById), tid).displayStatus ?? tournament.status;
  const starts = !underway && startMs !== null ? { time: STARTS_TIME.format(startMs), day: STARTS_DAY.format(startMs) } : undefined;
  const followedTeams = getFollowedTeams(tid);
  const showDrawColumn = scopedTournaments.some((scopedTournament) => scopedTournament.settings.allowMatchDraws);
  const eventDateLabel = formatDateRange(tournament.startsAt, tournament.endsAt, tournament.date);

  const categorySummaries = scopedTournaments
    .filter((scopedTournament) => !isMultiCategoryView || scopedTournament.id !== tid)
    .map((scopedTournament) => {
      const categoryPairs = allPairs.filter((pair) => pair.tournamentId === scopedTournament.id);
      const categoryGroups = groups.filter((group) => group.tournamentId === scopedTournament.id);
      const categoryMatches = shownMatches.filter((match) => match.tournamentId === scopedTournament.id && match.status !== 'cancelled');
      const categoryCompleted = categoryMatches.filter(isFinished).length;
      const placementSummary = getTournamentPlacementSummary(scopedTournament, categoryMatches, pairNames);
      return {
        tournament: scopedTournament,
        pairs: categoryPairs.filter((pair) => !withdrawnPairIds.has(pair.id)).length,
        groups: categoryGroups.length,
        matches: categoryMatches.length,
        completed: categoryCompleted,
        placementSummary,
        progress: progressPercent(categoryCompleted, categoryMatches.length),
      };
    });
  const scheduledMatchesByTournament = scheduledMatches.reduce<Map<string, Match[]>>((acc, match) => {
    const existing = acc.get(match.tournamentId) || [];
    existing.push(match);
    acc.set(match.tournamentId, existing);
    return acc;
  }, new Map());
  const groupsByTournament = groups.reduce<Map<string, Group[]>>((acc, group) => {
    const existing = acc.get(group.tournamentId) || [];
    existing.push(group);
    acc.set(group.tournamentId, existing);
    return acc;
  }, new Map());
  const standingsByGroupId = new Map<string, ReturnType<typeof calculateGroupStandings>>();
  const plateBadgeByPairId = new Map<string, QualificationBadge>();
  groupsByTournament.forEach((tournamentGroups, tournamentId) => {
    const groupTournament = tournamentsById[tournamentId] || tournament;
    const advancersPerGroup = groupTournament.settings.pairsAdvancingPerGroup || 1;
    const rawByName = new Map<string, ReturnType<typeof calculateGroupStandings>>();
    const withdrawnRows = new Map<string, ReturnType<typeof calculateGroupStandings>>();
    // Qualified / lower-tier marks only once a group has played all its matches: at 0-0 they would be guesses.
    const finishedGroupNames = new Set<string>();
    tournamentGroups.forEach((group) => {
      const ms = shownMatches.filter((match) => match.groupId === group.id);
      if (ms.length > 0 && ms.every((match) => isFinished(match) || match.status === 'cancelled')) finishedGroupNames.add(group.name);
      // Withdrawn teams leave the ranking (ranks close up, qualification follows) and are listed below the real teams.
      const all = calculateGroupStandings(group.pairIds, ms, pairNames, advancersPerGroup);
      rawByName.set(group.name, removeWithdrawnFromStandings(all, withdrawnPairIds, advancersPerGroup));
      withdrawnRows.set(group.id, all.filter((row) => withdrawnPairIds.has(row.pairId)));
    });
    const groupNames = tournamentGroups.map((group) => group.name).sort();
    const markedByName = markWildcardQualification(rawByName, groupNames, advancersPerGroup, {
      wildcardAdvancers: groupTournament.settings.wildcardAdvancers,
      qualifiedTeamsCount: groupTournament.settings.qualifiedTeamsCount,
    });
    tournamentGroups.forEach((group) => {
      const rows = markedByName.get(group.name) || rawByName.get(group.name) || [];
      const shown = finishedGroupNames.has(group.name) ? rows : rows.map((row) => ({ ...row, qualified: false }));
      const withdrawn = (withdrawnRows.get(group.id) ?? []).map((row, index) => {
        const { tieUnresolved: _tie, tiedWithRank: _tied, ...rest } = row as typeof row & { tieUnresolved?: boolean; tiedWithRank?: number };
        return { ...rest, rank: shown.length + index + 1, qualified: false };
      });
      standingsByGroupId.set(group.id, [...shown, ...withdrawn]);
    });
    if (groupTournament.settings.knockoutSettings?.plateEnabled) {
      getQualificationBadges(groupTournament, rawByName, groupNames, advancersPerGroup, {
        wildcardAdvancers: groupTournament.settings.wildcardAdvancers,
        qualifiedTeamsCount: groupTournament.settings.qualifiedTeamsCount,
      }).forEach((badge, pairId) => {
        if (badge.status === 'plate' && finishedGroupNames.has(tournamentGroups.find((group) => group.pairIds.includes(pairId))?.name ?? '')) {
          plateBadgeByPairId.set(pairId, badge);
        }
      });
    }
  });
  const activeStandingsSummary = activeStandingsCategoryId
    ? categorySummaries.find((summary) => summary.tournament.id === activeStandingsCategoryId) || null
    : null;
  const visibleStandingGroups = isMultiCategoryView && activeStandingsSummary
    ? groupsByTournament.get(activeStandingsSummary.tournament.id) || []
    : groups;
  // With a Plate the main podium is shown as soon as the main bracket is decided; the Plate podium follows when it finishes.
  const podiumPlacements = (summary: (typeof categorySummaries)[number]) => (
    summary.placementSummary.plate
      ? summary.placementSummary.mainPlacements ?? []
      : summary.placementSummary.complete ? summary.placementSummary.placements : []
  );
  const completedPodiums = categorySummaries.filter((summary) => podiumPlacements(summary).length > 0);
  // The Plate winner is the event's 3rd place and the Plate is still running: the podium has no 3rd yet.
  const platePending = (summary: (typeof categorySummaries)[number]) => (
    plateWinnerTakesThird(summary.tournament)
    && !!summary.placementSummary.plate
    && !summary.placementSummary.plate.complete
    && podiumPlacements(summary).length > 0
    && !podiumPlacements(summary).some((placement) => placement.place === 3)
  );
  const platePodium = (summary: (typeof categorySummaries)[number]) => {
    const plate = summary.placementSummary.plate;
    // When the Plate winner is 3rd place it already stands on the main podium.
    if (plateWinnerTakesThird(summary.tournament)) return undefined;
    return plate?.complete && plate.placements.length > 0 ? plate : undefined;
  };

  const getTournamentLabel = (tournamentId: string) => tournamentDisplayLabel(tournamentsById[tournamentId]);
  const getGroupForPair = (pair: Pair) => groups.find((group) => (
    group.tournamentId === pair.tournamentId && group.pairIds.includes(pair.id)
  ));

  const countLabel = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const nowMs = clock.getTime();

  const bracketBoards = scopedTournaments.flatMap((scopedTournament) => (
    getTournamentBrackets(scopedTournament).map(({ kind, bracket }) => {
      const matches = getBracketMatches(bracket, allMatches);
      const status = getBracketPlacementStatus(bracket, matches);
      const played = matches.filter((m) => !m.isBye);
      return {
        key: `${scopedTournament.id}-${kind}`,
        kind,
        tournament: scopedTournament,
        bracket,
        done: played.filter(isFinished).length,
        total: played.length,
        showThirdPlace: status.thirdPlaceMatchRequired,
      };
    })
  ));
  const liveDraws = scopedTournaments.filter(t => hasLiveDraw(t, groups, allMatches));
  const mainBoards = bracketBoards.filter((board) => board.kind === 'main');
  const plateBoards = bracketBoards.filter((board) => board.kind === 'plate');
  const plateNavLabel = plateBoards[0] ? getPlateLabel(plateBoards[0].tournament) : 'Plate';
  const courtNameMap = new Map<string, string>();
  allMatches.forEach((match) => {
    const name = match.courtId ? getCourt(match.courtId)?.name : undefined;
    if (match.courtId && name) courtNameMap.set(match.courtId, name);
  });
  const plateLabelByPairId = new Map<string, string>();
  plateBadgeByPairId.forEach((badge, pairId) => plateLabelByPairId.set(pairId, badge.label));

  const announcements = Object.values(announcementsById).filter((a) => scopedTournamentIds.has(a.tournamentId));
  const courtsInUse = new Set(liveMatches.map((m) => m.courtId).filter(Boolean)).size;
  // Courts play back to back with no fixed times: one queue per court (see utils/courtQueue).
  const groupNameById = new Map(groups.map((group) => [group.id, group.name]));
  const allCourts = Object.values(courtsById);
  const courtSections = scopedTournaments
    .filter((scopedTournament) => !isMultiCategoryView || scopedTournament.id !== tid)
    .map((scopedTournament) => ({
      tournament: scopedTournament,
      label: isMultiCategoryView ? tournamentDisplayLabel(scopedTournament) : undefined,
      groupNameById,
      finished: finishedCategoryIds.has(scopedTournament.id),
      // Matches still to be played, with or without teams yet (a final waiting for its semi-final winners).
      moreToCome: allMatches.some((match) => (
        match.tournamentId === scopedTournament.id && !match.isBye && match.status === 'scheduled' && !finishedCategoryIds.has(match.tournamentId)
      )),
      board: buildCourtBoard(
        shownMatches.filter((match) => match.tournamentId === scopedTournament.id),
        allCourts.filter((court) => court.tournamentId === scopedTournament.id),
        groups.filter((group) => group.tournamentId === scopedTournament.id),
        bracketPositions([scopedTournament]),
      ),
    }));
  const courtsWithPlay = courtSections.reduce((sum, section) => sum + section.board.courts.filter((entry) => entry.now || entry.queue.length > 0).length, 0);
  const showCourts = !eventOver && (courtsWithPlay > 0 || courtSections.some((section) => section.board.waiting.length > 0));
  const visibleCourtSections = isMultiCategoryView && activeScheduleCategoryId
    ? courtSections.filter((section) => section.tournament.id === activeScheduleCategoryId)
    : courtSections;
  const placementLabel = new Map<string, string>();
  completedPodiums.forEach((summary) => podiumPlacements(summary).forEach((placement) => {
    placementLabel.set(placement.pairId, placement.place === 1 ? 'Champions' : placement.place === 2 ? 'Runners-up' : 'Third place');
  }));
  const yourTeams = followedTeams
    .map((pairId) => {
      const pair = pairsById[pairId];
      const section = courtSections.find((candidate) => candidate.tournament.id === pair?.tournamentId);
      if (!pair || !section) return null;
      return {
        pairId,
        name: pair.teamName,
        category: isMultiCategoryView ? section.label : undefined,
        where: findTeamOnBoard(pairId, section.board),
        note: withdrawnPairIds.has(pairId) ? 'Withdrawn' : placementLabel.get(pairId) ?? (section.finished ? 'Finished: see the results below' : undefined),
      };
    })
    .filter((team): team is NonNullable<typeof team> => !!team);
  const categorySummaryItems = isMultiCategoryView
    ? categorySummaries.map((summary) => ({
        id: summary.tournament.id,
        label: tournamentDisplayLabel(summary.tournament),
        teams: summary.pairs,
        completed: summary.completed,
        matches: summary.matches,
        progress: summary.progress,
      }))
    : [];

  const hasPodium = completedPodiums.length > 0;
  // Only sections that have something to show get a pill; the order follows the page.
  const navItems: SpectatorNavItem[] = [
    ...(hasPodium ? [{ key: 'winners', label: 'Winners', icon: Trophy }] : []),
    ...(announcements.length > 0 ? [{ key: 'announcements', label: 'News', count: announcements.length, icon: Megaphone }] : []),
    ...(eventLive ? [{ key: 'live', label: 'Live', count: liveMatches.length, live: liveMatches.length > 0, icon: Radio }] : []),
    ...(showCourts ? [{ key: 'schedule', label: 'Courts', count: courtsWithPlay, icon: MapPin }] : []),
    ...(groups.length > 0 ? [{ key: 'groups', label: 'Groups', count: groups.length, icon: Table2 }] : []),
    ...(mainBoards.length > 0 || liveDraws.length > 0 ? [{ key: 'bracket', label: 'Bracket', icon: GitBranch }] : []),
    ...(plateBoards.length > 0 ? [{ key: 'plate', label: plateNavLabel, icon: GitBranch }] : []),
    ...(completedMatches.length > 0 ? [{ key: 'results', label: 'Results', count: completedMatches.length, icon: CheckCircle2 }] : []),
    ...(allPairs.length > 0 ? [{ key: 'teams', label: 'Teams', count: allPairs.length, icon: UsersRound }] : []),
  ];

  const toggleFollow = (pairId: string) => {
    if (isFollowing(tid, pairId)) unfollowTeam(tid, pairId);
    else followTeam(tid, pairId);
  };

  const renderMatch = (match: Match, mode: SpectatorMatchMode, hideTime = false) => (
    <SpectatorMatchCard
      key={match.id}
      match={match}
      mode={mode}
      tournament={tournamentsById[match.tournamentId] ?? tournament}
      pairNames={pairNames}
      pairSkills={pairSkills}
      courtName={match.courtId ? getCourt(match.courtId)?.name : undefined}
      categoryLabel={isMultiCategoryView ? getTournamentLabel(match.tournamentId) : undefined}
      isFollowing={(pairId) => isFollowing(tid, pairId)}
      isWithdrawn={(pairId) => withdrawnPairIds.has(pairId)}
      onToggleFollow={toggleFollow}
      now={nowMs}
      hideTime={hideTime}
    />
  );

  /** "All categories" plus one pill per category. `selectedId === null` means every category is shown. */
  const renderCategoryPicker = ({
    selectedId,
    onSelect,
    mode,
  }: {
    selectedId: string | null;
    onSelect: (id: string | null) => void;
    mode: 'schedule' | 'standings';
  }) => {
    if (!isMultiCategoryView || categorySummaries.length === 0) return null;
    const pill = (selected: boolean) => `shrink-0 rounded-lg border px-3 py-1.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${
      selected
        ? 'border-primary-700 bg-primary-700 text-white'
        : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
    }`;
    return (
      <div className="mb-3">
        <div className="sp-scroll-x flex gap-1.5 pb-0.5" role="group" aria-label="Categories">
          <button type="button" onClick={() => onSelect(null)} aria-pressed={selectedId === null} className={pill(selectedId === null)}>
            <span className="block text-sm font-semibold">All categories</span>
            <span className={`block text-xs ${selectedId === null ? 'text-white/90' : 'text-slate-600 dark:text-slate-400'}`}>
              {mode === 'schedule' ? `${scheduledMatches.length} to play` : countLabel(groups.length, 'group')}
            </span>
          </button>
          {categorySummaries.map((summary) => {
            const selected = selectedId === summary.tournament.id;
            const categorySchedule = scheduledMatchesByTournament.get(summary.tournament.id) || [];
            const categoryGroups = groupsByTournament.get(summary.tournament.id) || [];
            const meta = mode === 'schedule'
              ? `${categorySchedule.length} to play`
              : `${countLabel(categoryGroups.length, 'group')} · ${summary.completed}/${summary.matches} played`;
            return (
              <button key={summary.tournament.id} type="button" onClick={() => onSelect(summary.tournament.id)} aria-pressed={selected} className={pill(selected)}>
                <span className="block text-sm font-semibold">{tournamentDisplayLabel(summary.tournament)}</span>
                <span className={`block text-xs ${selected ? 'text-white/90' : 'text-slate-600 dark:text-slate-400'}`}>{meta}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const renderStandingsCard = (group: Group) => {
    const ms = shownMatches.filter((match) => match.groupId === group.id && match.status !== 'cancelled');
    const groupTournament = tournamentsById[group.tournamentId] ?? tournament;
    return (
      <SpectatorStandings
        key={group.id}
        groupName={group.name}
        categoryLabel={isMultiCategoryView ? getTournamentLabel(group.tournamentId) : undefined}
        progress={`${ms.filter(isFinished).length}/${ms.length}`}
        rows={standingsByGroupId.get(group.id) || []}
        showDraws={showDrawColumn}
        withdrawnPairIds={withdrawnPairIds}
        plateLabelByPairId={plateLabelByPairId}
        plateLegend={plateBracketName(getPlateLabel(groupTournament))}
      />
    );
  };

  const renderBoards = (boards: typeof bracketBoards, key: 'bracket' | 'plate') => (
    <section id={sectionId(key)} className="scroll-mt-20">
      <div className="space-y-4">
        {boards.map((board) => (
          <div key={board.key}>
            <SectionHeading
              icon={GitBranch}
              title={isMultiCategoryView ? `${tournamentDisplayLabel(board.tournament)} · ${board.kind === 'plate' ? getPlateLabel(board.tournament) : 'Main'}` : board.kind === 'plate' ? plateBracketName(getPlateLabel(board.tournament)) : 'Main bracket'}
              count={`${board.done}/${board.total}`}
            />
            <SpectatorBracket
              bracket={board.bracket}
              getMatch={(id) => matchesById[id]}
              pairNames={pairNames}
              courtNames={courtNameMap}
              showThirdPlace={board.showThirdPlace}
              title={board.kind === 'plate' ? getPlateLabel(board.tournament) : 'Main'}
            />
          </div>
        ))}
      </div>
    </section>
  );

  const section = 'scroll-mt-20';

  return (
    <div ref={displayRootRef} data-display-mode={displayMode || undefined} className={`sp-tv min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 ${displayMode ? 'sp-display overflow-y-auto' : ''}`}>
      <SpectatorHeader
        title={tournament.name}
        venue={tournament.venue}
        dateLabel={eventDateLabel}
        statusLabel={underway ? formatTournamentStatus(eventStatus) : 'Upcoming'}
        eventLive={eventLive}
        logoSrc={shuttleSmashersLogo}
        clubName="Shuttle Smashers Club"
        syncStatus={syncStatus}
        updatedAt={clock.toLocaleTimeString('en-GB', { timeZone: 'Europe/Stockholm', hourCycle: 'h23', hour: '2-digit', minute: '2-digit' })}
        onShare={() => void shareSpectatorLink()}
        organizerHref={canShareTournament ? `#/tournament/${tid}/dashboard` : undefined}
        alertsOpen={showNotifSettings}
        onToggleAlerts={() => setShowNotifSettings(!showNotifSettings)}
        onRefresh={handleRefresh}
        refreshing={refreshing}
        displayMode={displayMode}
        onToggleDisplayMode={toggleDisplayMode}
      >
        {!eventOver && <MyNextMatch key={tid} {...nextMatchProps} displayMatches={displayMatches} sections={courtSections} />}
        <div className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,26rem)] lg:items-start" data-testid="spectator-summary">
          <SpectatorStatTiles
            teams={allPairs.length - withdrawnPairIds.size}
            groups={groups.length}
            live={liveMatches.length}
            courtsInUse={courtsInUse}
            played={completedMatchCount}
            total={totalMatches}
            starts={starts}
            finished={eventOver}
          />
          <div className="space-y-3">
            <SpectatorProgressCard played={completedMatchCount} total={totalMatches} live={liveMatches.length} preEvent={!underway} finished={eventOver} />
            <SpectatorCategorySummary title="Categories" items={categorySummaryItems} />
          </div>
        </div>
      </SpectatorHeader>

      <div className="mx-auto max-w-7xl space-y-2 px-3 sm:px-4 2xl:max-w-[96rem] empty:hidden">
        {/* A finished event has nothing left to register for. */}
        {!eventOver && (
          <>
            <div className="mt-3 empty:hidden">
              <RegistrationBanner tournament={tournament} />
            </div>
            <div className="empty:hidden">
              <SeekingPartnersScoreboardCard tournament={tournament} />
            </div>
          </>
        )}
      </div>

      <SpectatorSectionNav items={navItems} />

      {showNotifSettings && (
        <div className="mx-auto max-w-7xl px-3 pt-3 sm:px-4 2xl:max-w-[96rem]">
          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <SectionHeading title="Alerts" count={followedTeams.length > 0 ? `${followedTeams.length} followed` : undefined} />
            <div className="grid gap-2 sm:grid-cols-3">
              <ToggleRow
                icon={Bell}
                label="Push"
                checked={notifEnabled && pushSupport !== 'denied'}
                onClick={toggleNotif}
                disabled={pushSupport === 'unsupported' || pushSupport === 'denied'}
                hint={pushSupport === 'unsupported' ? 'Not available in this browser' : pushSupport === 'denied' ? 'Blocked in browser settings' : undefined}
              />
              <ToggleRow icon={Volume2} label="Sound" checked={soundEnabled} onClick={toggleSound} />
              <ToggleRow icon={Vibrate} label="Vibration" checked={vibrationEnabled} onClick={toggleVibration} />
            </div>
            {followedTeams.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {followedTeams.map((pairId) => (
                  <button
                    key={pairId}
                    type="button"
                    onClick={() => unfollowTeam(tid, pairId)}
                    aria-label={`Unfollow ${pairNames.get(pairId) || 'team'}`}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-left text-xs font-semibold text-amber-900 hover:bg-red-50 hover:text-red-800"
                  >
                    <Star size={12} fill="currentColor" aria-hidden="true" />
                    {pairNames.get(pairId) || pairId}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-3 py-4 pb-10 sm:px-4 sm:py-5 2xl:max-w-[96rem]">
        <div className="flex flex-col">
        {yourTeams.length > 0 && (
          <div className={`mb-6 ${eventOver ? 'order-2' : ''}`}>
            <SpectatorYourTeams teams={yourTeams} />
          </div>
        )}
        {(hasPodium || announcements.length > 0) && (
          <div className="mb-6 space-y-6">
            {hasPodium && (
              <section id={sectionId('winners')} className={`${section} space-y-3`} aria-label="Final results">
                {completedPodiums.map((summary) => (
                  <div key={summary.tournament.id} className="grid gap-3 lg:grid-cols-2">
                    <SpectatorPodium
                      placements={podiumPlacements(summary)}
                      pendingThird={platePending(summary) ? `3rd place is decided in the ${getPlateLabel(summary.tournament)} final.` : undefined}
                      title={summary.placementSummary.plate && !plateWinnerTakesThird(summary.tournament) ? 'Main bracket podium' : completedPodiums.length === 1 ? 'Final podium' : 'Podium'}
                      subtitle={completedPodiums.length === 1 && !isMultiCategoryView ? undefined : tournamentDisplayLabel(summary.tournament)}
                    />
                    {platePodium(summary) && (
                      <SpectatorPodium
                        placements={platePodium(summary)!.placements}
                        title={`${platePodium(summary)!.label} podium`}
                        championLabel={`${platePodium(summary)!.label} winners`}
                        subtitle={isMultiCategoryView ? tournamentDisplayLabel(summary.tournament) : undefined}
                      />
                    )}
                  </div>
                ))}
              </section>
            )}
            {announcements.length > 0 && (
              <section id={sectionId('announcements')} className={section}>
                <SpectatorAnnouncements announcements={announcements} />
              </section>
            )}
          </div>
        )}
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[auto_1fr] 2xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)]">
          {eventLive && (
            <section id={sectionId('live')} className={`${section} lg:col-start-1 lg:row-start-1`}>
              <SectionHeading title="Live now" icon={Radio} count={liveMatches.length} />
              {liveMatches.length === 0 ? (
                <EmptyNote icon={Radio} title="No matches in progress" detail={showCourts ? 'The courts below show what is coming up on each court.' : 'Live courts appear here as soon as a match starts.'} />
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                  {liveMatches.map((match) => renderMatch(match, 'live'))}
                </div>
              )}
            </section>
          )}

          <div className="contents lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block lg:space-y-6 2xl:contents 2xl:space-y-0">
            {showCourts && (
              <section id={sectionId('schedule')} className={`${section} 2xl:col-start-2 2xl:row-span-2 2xl:row-start-1`}>
                <SectionHeading title={isMultiCategoryView ? 'Courts by category' : 'Courts'} icon={MapPin} count={courtsWithPlay} />
                {renderCategoryPicker({ selectedId: activeScheduleCategoryId, onSelect: setActiveScheduleCategoryId, mode: 'schedule' })}
                <SpectatorCourtBoard
                  sections={visibleCourtSections}
                  preEvent={!underway}
                  startsLabel={starts?.time}
                  pairNames={pairNames}
                  isFollowing={(pairId) => isFollowing(tid, pairId)}
                />
              </section>
            )}
            {groups.length > 0 && (
              <section id={sectionId('groups')} className={`${section} 2xl:col-start-3 2xl:row-span-2 2xl:row-start-1`}>
                <SectionHeading title={isMultiCategoryView ? 'Standings by category' : 'Group standings'} icon={Table2} count={visibleStandingGroups.length} />
                {renderCategoryPicker({ selectedId: activeStandingsCategoryId, onSelect: setActiveStandingsCategoryId, mode: 'standings' })}
                {visibleStandingGroups.length === 0 ? (
                  <EmptyNote icon={Table2} title="No group standings in this category yet" />
                ) : (
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-1">
                    {visibleStandingGroups.map(renderStandingsCard)}
                  </div>
                )}
              </section>
            )}
          </div>

          <div className="space-y-6 lg:col-start-1 lg:row-start-2 2xl:col-start-1">
            {liveDraws.length > 0 && <div id={mainBoards.length ? undefined : sectionId('bracket')} className="space-y-4">
              {liveDraws.map(t => <LiveKnockoutDraw key={t.id} tournament={t} publicView />)}
            </div>}
            {mainBoards.length > 0 && renderBoards(mainBoards, 'bracket')}
            {plateBoards.length > 0 && renderBoards(plateBoards, 'plate')}
            {completedMatches.length > 0 && (
              <section id={sectionId('results')} className={section}>
                <SectionHeading title="Results" icon={CheckCircle2} count={completedMatches.length} />
                <ExpandableList
                  items={completedMatches}
                  preview={8}
                  className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2 2xl:grid-cols-1"
                  render={(match) => renderMatch(match, 'result')}
                />
              </section>
            )}
            {allPairs.length > 0 && (
              <section id={sectionId('teams')} className={section}>
                <SectionHeading title="Teams" icon={UsersRound} count={allPairs.length} />
                <SpectatorTeams
                  sections={teamsByTournament}
                  multiCategory={isMultiCategoryView}
                  categoryLabel={tournamentDisplayLabel}
                  pairSkills={pairSkills}
                  groupFor={getGroupForPair}
                  isFollowing={(pairId) => isFollowing(tid, pairId)}
                  onToggleFollow={toggleFollow}
                  withdrawnPairIds={withdrawnPairIds}
                  pairName={(pairId) => pairNames.get(pairId) || 'team'}
                />
              </section>
            )}
          </div>
        </div>

        <footer className="mt-10 border-t border-slate-200 pt-4 text-center text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <p>Designed &amp; developed by <span className="font-semibold text-slate-800 dark:text-slate-200">Manjunath K</span></p>
          <p className="mt-1">Shuttle Smashers Tournament v{APP_VERSION}</p>
        </footer>
      </main>
      <ToastContainer />
    </div>
  );
}

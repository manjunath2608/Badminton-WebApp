import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Bell,
  CalendarDays,
  CheckCircle2,
  Clock3,
  GitBranch,
  Radio,
  Star,
  Table2,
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
  formatMatchSchedule,
  formatSkillLevel,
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
import { SpectatorTabs, type SpectatorTabItem } from '../components/spectator/SpectatorTabs';
import { useStoredTab } from '../hooks/useStoredTab';
import { SpectatorMatchCard, type SpectatorMatchMode } from '../components/spectator/SpectatorMatchCard';
import { SpectatorStandings } from '../components/spectator/SpectatorStandings';
import { SpectatorBracket } from '../components/spectator/SpectatorBracket';
import { SpectatorPodium } from '../components/spectator/SpectatorPodium';
import { EmptyNote, SectionHeading } from '../components/spectator/SpectatorUi';
import { getTournamentPlacementSummary } from '../utils/tournamentPlacements';
import { getQualificationBadges, type QualificationBadge } from '../utils/groupQualification';
import { getBracketMatches, getPlateLabel, getTournamentBrackets } from '../utils/plateBracket';
import { getBracketPlacementStatus } from '../utils/algorithms/bracketGenerator';
import { APP_VERSION } from '../version';
import shuttleSmashersLogo from '../assets/shuttle-smashers-logo.jpg';

type Tab = 'live' | 'schedule' | 'groups' | 'bracket' | 'plate' | 'results' | 'teams';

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

function ToggleRow({ icon: Icon, label, checked, onClick }: { icon: LucideIcon; label: string; checked: boolean; onClick: () => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-3 py-1.5 dark:border-slate-800 dark:bg-slate-950">
      <span className="inline-flex items-center gap-2 text-sm font-medium text-slate-800 dark:text-slate-200">
        <Icon size={15} aria-hidden="true" />
        {label}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onClick}
        className={`h-6 w-10 rounded-full p-1 transition-colors ${checked ? 'bg-primary-700' : 'bg-slate-400 dark:bg-slate-600'}`}
      >
        <span className={`block h-4 w-4 rounded-full bg-white transition-transform ${checked ? 'translate-x-4' : ''}`} />
      </button>
    </div>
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
  const [clock, setClock] = useState(new Date());
  const [refreshing, setRefreshing] = useState(false);
  const [showNotifSettings, setShowNotifSettings] = useState(false);
  const [activeScheduleCategoryId, setActiveScheduleCategoryId] = useState<string | null>(null);
  const [activeStandingsCategoryId, setActiveStandingsCategoryId] = useState<string | null>(null);
  const syncStatus = useSyncStatus();
  const [storedTab, selectTab] = useStoredTab(`spectator-tab:${tid ?? ''}`);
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
    const children = Object.values(tournamentsById)
      .filter((candidate) => candidate.parentTournamentId === tid)
      .sort((a, b) => tournamentDisplayLabel(a).localeCompare(tournamentDisplayLabel(b)));
    return [tournament, ...children];
  }, [tid, tournament, tournamentsById]);

  const notificationTournamentIds = useMemo(
    () => scopedTournaments.length > 0 ? scopedTournaments.map((scopedTournament) => scopedTournament.id) : [tid || ''],
    [scopedTournaments, tid]
  );
  useMatchNotifications(notificationTournamentIds);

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

  const pairSkills = useMemo(() => {
    const m = new Map<string, SkillLevel | undefined>();
    allPairs.forEach((pair) => m.set(pair.id, pair.skillLevel));
    return m;
  }, [allPairs]);

  if (!tid || !tournament) {
    if (tid && (syncStatus === 'syncing' || syncStatus === 'disconnected')) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6 dark:bg-slate-950">
          <div className="text-center">
            <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-primary-200 border-t-primary-600 dark:border-primary-800 dark:border-t-primary-400" />
            <p className="font-semibold text-slate-700 dark:text-slate-200">Loading live tournament...</p>
          </div>
        </div>
      );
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

  const liveMatches = allMatches
    .filter((m) => m.status === 'in_progress')
    .sort((a, b) => (a.scheduledTime || '').localeCompare(b.scheduledTime || ''));
  const completedMatches = allMatches
    .filter((m) => m.status === 'completed' || m.status === 'forfeit')
    .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
  const scheduledMatches = allMatches
    .filter((m) => m.status === 'scheduled')
    .sort((a, b) => (a.scheduledTime || '').localeCompare(b.scheduledTime || '') || (a.round || 0) - (b.round || 0));
  const upNextMatches = scheduledMatches.slice(0, 3);
  const recentResults = completedMatches.slice(0, 3);
  const completedMatchCount = completedMatches.length;
  const totalMatches = allMatches.length;
  const progressPct = totalMatches > 0 ? Math.round((completedMatchCount / totalMatches) * 100) : 0;
  const followedTeams = getFollowedTeams(tid);
  const showDrawColumn = scopedTournaments.some((scopedTournament) => scopedTournament.settings.allowMatchDraws);
  const eventDateLabel = formatDateRange(tournament.startsAt, tournament.endsAt, tournament.date);

  const categorySummaries = scopedTournaments
    .filter((scopedTournament) => !isMultiCategoryView || scopedTournament.id !== tid)
    .map((scopedTournament) => {
      const categoryPairs = allPairs.filter((pair) => pair.tournamentId === scopedTournament.id);
      const categoryGroups = groups.filter((group) => group.tournamentId === scopedTournament.id);
      const categoryMatches = allMatches.filter((match) => match.tournamentId === scopedTournament.id);
      const categoryCompleted = categoryMatches.filter((match) => match.status === 'completed' || match.status === 'forfeit').length;
      const placementSummary = getTournamentPlacementSummary(scopedTournament, categoryMatches, pairNames);
      return {
        tournament: scopedTournament,
        pairs: categoryPairs.length,
        groups: categoryGroups.length,
        matches: categoryMatches.length,
        completed: categoryCompleted,
        placementSummary,
        progress: categoryMatches.length > 0 ? Math.round((categoryCompleted / categoryMatches.length) * 100) : 0,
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
    tournamentGroups.forEach((group) => {
      const ms = allMatches.filter((match) => match.groupId === group.id);
      rawByName.set(group.name, calculateGroupStandings(group.pairIds, ms, pairNames, advancersPerGroup));
    });
    const groupNames = tournamentGroups.map((group) => group.name).sort();
    const markedByName = markWildcardQualification(rawByName, groupNames, advancersPerGroup, {
      wildcardAdvancers: groupTournament.settings.wildcardAdvancers,
      qualifiedTeamsCount: groupTournament.settings.qualifiedTeamsCount,
    });
    tournamentGroups.forEach((group) => {
      standingsByGroupId.set(group.id, markedByName.get(group.name) || rawByName.get(group.name) || []);
    });
    if (groupTournament.settings.knockoutSettings?.plateEnabled) {
      getQualificationBadges(groupTournament, rawByName, groupNames, advancersPerGroup, {
        wildcardAdvancers: groupTournament.settings.wildcardAdvancers,
        qualifiedTeamsCount: groupTournament.settings.qualifiedTeamsCount,
      }).forEach((badge, pairId) => {
        if (badge.status === 'plate') plateBadgeByPairId.set(pairId, badge);
      });
    }
  });
  const activeScheduleSummary = activeScheduleCategoryId
    ? categorySummaries.find((summary) => summary.tournament.id === activeScheduleCategoryId) || null
    : null;
  const activeStandingsSummary = activeStandingsCategoryId
    ? categorySummaries.find((summary) => summary.tournament.id === activeStandingsCategoryId) || null
    : null;
  const visibleScheduledMatches = isMultiCategoryView && activeScheduleSummary
    ? scheduledMatchesByTournament.get(activeScheduleSummary.tournament.id) || []
    : scheduledMatches;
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
  const platePodium = (summary: (typeof categorySummaries)[number]) => {
    const plate = summary.placementSummary.plate;
    return plate?.complete && plate.placements.length > 0 ? plate : undefined;
  };

  const getTournamentLabel = (tournamentId: string) => tournamentDisplayLabel(tournamentsById[tournamentId]);
  const getGroupForPair = (pair: Pair) => groups.find((group) => (
    group.tournamentId === pair.tournamentId && group.pairIds.includes(pair.id)
  ));

  const handleRefresh = () => {
    setRefreshing(true);
    setClock(new Date());
    setTimeout(() => setRefreshing(false), 600);
  };
  const countLabel = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

  const bracketBoards = scopedTournaments.flatMap((scopedTournament) => (
    getTournamentBrackets(scopedTournament).map(({ kind, bracket }) => {
      const matches = getBracketMatches(bracket, allMatches);
      const status = getBracketPlacementStatus(bracket, matches);
      return {
        key: `${scopedTournament.id}-${kind}`,
        kind,
        tournament: scopedTournament,
        bracket,
        done: matches.filter((m) => m.status === 'completed' || m.status === 'forfeit').length,
        total: matches.length,
        showThirdPlace: status.thirdPlaceMatchRequired,
      };
    })
  ));
  const mainBoards = bracketBoards.filter((board) => board.kind === 'main');
  const plateBoards = bracketBoards.filter((board) => board.kind === 'plate');
  const plateTabLabel = plateBoards[0] ? getPlateLabel(plateBoards[0].tournament) : 'Plate';
  const courtNameMap = new Map<string, string>();
  allMatches.forEach((match) => {
    const name = match.courtId ? getCourt(match.courtId)?.name : undefined;
    if (match.courtId && name) courtNameMap.set(match.courtId, name);
  });
  const plateLabelByPairId = new Map<string, string>();
  plateBadgeByPairId.forEach((badge, pairId) => plateLabelByPairId.set(pairId, badge.label));

  // Only sections that have something to show get a tab.
  const tabs: (SpectatorTabItem & { key: Tab })[] = [
    { key: 'live', label: 'Live', count: liveMatches.length, live: true, icon: Radio },
    ...(scheduledMatches.length > 0 ? [{ key: 'schedule' as const, label: 'Schedule', count: scheduledMatches.length, icon: CalendarDays }] : []),
    ...(groups.length > 0 ? [{ key: 'groups' as const, label: 'Groups', count: groups.length, icon: Table2 }] : []),
    ...(mainBoards.length > 0 ? [{ key: 'bracket' as const, label: 'Bracket', icon: GitBranch }] : []),
    ...(plateBoards.length > 0 ? [{ key: 'plate' as const, label: plateTabLabel, icon: GitBranch }] : []),
    ...(completedMatches.length > 0 ? [{ key: 'results' as const, label: 'Results', count: completedMatches.length, icon: CheckCircle2 }] : []),
    ...(allPairs.length > 0 ? [{ key: 'teams' as const, label: 'Teams', count: allPairs.length, icon: UsersRound }] : []),
  ];
  const activeTab: Tab = tabs.some((tab) => tab.key === storedTab) ? (storedTab as Tab) : 'live';

  const toggleFollow = (pairId: string) => {
    if (isFollowing(tid, pairId)) unfollowTeam(tid, pairId);
    else followTeam(tid, pairId);
  };

  const renderMatch = (match: Match, mode: SpectatorMatchMode) => (
    <SpectatorMatchCard
      key={match.id}
      match={match}
      mode={mode}
      tournament={tournamentsById[match.tournamentId] ?? tournament}
      pairNames={pairNames}
      courtName={match.courtId ? getCourt(match.courtId)?.name : undefined}
      categoryLabel={isMultiCategoryView ? getTournamentLabel(match.tournamentId) : undefined}
      isFollowing={(pairId) => isFollowing(tid, pairId)}
      onToggleFollow={toggleFollow}
    />
  );

  const renderCategoryPicker = ({
    selectedId,
    onSelect,
    mode,
  }: {
    selectedId: string | null;
    onSelect: (id: string) => void;
    mode: 'schedule' | 'standings';
  }) => {
    if (!isMultiCategoryView || categorySummaries.length === 0) return null;
    return (
      <div className="mb-3">
        <p className="mb-1 text-xs font-medium text-slate-600 dark:text-slate-400">
          {mode === 'schedule' ? 'Choose a category schedule' : 'Choose a category table'}
        </p>
        <div className="sp-scroll-x flex gap-1.5 pb-0.5" role="group" aria-label="Categories">
          {categorySummaries.map((summary) => {
            const selected = selectedId === summary.tournament.id;
            const categorySchedule = scheduledMatchesByTournament.get(summary.tournament.id) || [];
            const categoryGroups = groupsByTournament.get(summary.tournament.id) || [];
            const nextMatch = categorySchedule[0];
            const nextSchedule = nextMatch
              ? formatMatchSchedule(nextMatch.scheduledTime, nextMatch.courtId ? getCourt(nextMatch.courtId)?.name : undefined)
              : '';
            const meta = mode === 'schedule'
              ? `${categorySchedule.length} upcoming${nextSchedule ? ` · next ${nextSchedule}` : ''}`
              : `${countLabel(categoryGroups.length, 'group')} · ${summary.completed}/${summary.matches} played`;
            return (
              <button
                key={summary.tournament.id}
                type="button"
                onClick={() => onSelect(summary.tournament.id)}
                aria-pressed={selected}
                className={`shrink-0 rounded-lg border px-3 py-1.5 text-left transition-colors ${
                  selected
                    ? 'border-primary-700 bg-primary-700 text-white'
                    : 'border-slate-300 bg-white text-slate-900 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="block text-sm font-semibold">{tournamentDisplayLabel(summary.tournament)}</span>
                <span className={`block text-xs ${selected ? 'text-white/90' : 'text-slate-600 dark:text-slate-400'}`}>{meta}</span>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const renderSkillBadge = (pairId: string) => {
    const level = pairSkills.get(pairId);
    if (!level) return null;
    const colors: Record<SkillLevel, string> = {
      beginner: 'bg-green-600',
      intermediate: 'bg-amber-500',
      advanced: 'bg-red-600',
    };
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-px text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
        <span className={`h-1.5 w-1.5 rounded-full ${colors[level]}`} />
        {formatSkillLevel(level)}
      </span>
    );
  };

  const renderFollowButton = (pairId: string) => {
    const following = isFollowing(tid, pairId);
    return (
      <button
        type="button"
        onClick={() => toggleFollow(pairId)}
        aria-pressed={following}
        className={`inline-flex h-8 shrink-0 items-center justify-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition-colors ${
          following
            ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-800/60 dark:bg-amber-900/25 dark:text-amber-200'
            : 'border-slate-300 bg-white text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200'
        }`}
        aria-label={following ? `Unfollow ${pairNames.get(pairId) || 'team'}` : `Follow ${pairNames.get(pairId) || 'team'}`}
      >
        <Star size={13} aria-hidden="true" fill={following ? 'currentColor' : 'none'} />
        {following ? 'Following' : 'Follow'}
      </button>
    );
  };

  const renderStandingsCard = (group: Group) => {
    const ms = allMatches.filter((match) => match.groupId === group.id);
    return (
      <SpectatorStandings
        key={group.id}
        groupName={group.name}
        categoryLabel={isMultiCategoryView ? getTournamentLabel(group.tournamentId) : undefined}
        progress={`${ms.filter((m) => m.status === 'completed' || m.status === 'forfeit').length}/${ms.length}`}
        rows={standingsByGroupId.get(group.id) || []}
        showDraws={showDrawColumn}
        plateLabelByPairId={plateLabelByPairId}
      />
    );
  };

  const renderBoards = (boards: typeof bracketBoards) => (
    <div className="space-y-4">
      {boards.map((board) => (
        <section key={board.key}>
          <SectionHeading
            title={isMultiCategoryView ? tournamentDisplayLabel(board.tournament) : board.kind === 'plate' ? `${getPlateLabel(board.tournament)} bracket` : 'Main bracket'}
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
        </section>
      ))}
    </div>
  );

  const hasAnyContent = liveMatches.length + upNextMatches.length + recentResults.length > 0;

  return (
    <div className="sp-tv min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      <SpectatorHeader
        title={tournament.name}
        venue={tournament.venue}
        dateLabel={eventDateLabel}
        statusLabel={formatTournamentStatus(tournament.status)}
        logoSrc={shuttleSmashersLogo}
        clubName="Shuttle Smashers Club"
        syncStatus={syncStatus}
        updatedAt={clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
        onShare={() => void shareSpectatorLink()}
        organizerHref={canShareTournament ? `#/tournament/${tid}/dashboard` : undefined}
        alertsOpen={showNotifSettings}
        onToggleAlerts={() => setShowNotifSettings(!showNotifSettings)}
        onRefresh={handleRefresh}
        refreshing={refreshing}
      >
        <div className="mt-2.5 flex items-center gap-3" data-testid="spectator-summary">
          <p className="shrink-0 text-xs tabular-nums text-slate-700 dark:text-slate-300">
            {countLabel(allPairs.length, 'team')}
            {groups.length > 0 && <> · {countLabel(groups.length, 'group')}</>}
            {' · '}{completedMatchCount}/{totalMatches} played
          </p>
          <div
            className="h-1.5 min-w-8 flex-1 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800"
            role="progressbar"
            aria-label="Tournament progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progressPct}
          >
            <div className="h-full rounded-full bg-primary-600 transition-all duration-700" style={{ width: `${progressPct}%` }} />
          </div>
          <span className="shrink-0 text-xs font-semibold tabular-nums text-slate-800 dark:text-slate-200">{progressPct}%</span>
        </div>
      </SpectatorHeader>

      <div className="mx-auto max-w-7xl px-3 sm:px-4">
        <div className="mt-3 empty:hidden">
          <RegistrationBanner tournament={tournament} />
        </div>
        <div className="mt-2 empty:hidden">
          <SeekingPartnersScoreboardCard tournament={tournament} defaultCollapsed />
        </div>
      </div>

      {completedPodiums.length > 0 && (
        <section className="mx-auto max-w-7xl space-y-2 px-3 pt-3 sm:px-4" aria-label="Final results">
          {completedPodiums.map((summary) => (
            <div key={summary.tournament.id} className="space-y-2">
              <SpectatorPodium
                placements={podiumPlacements(summary)}
                title={summary.placementSummary.plate ? 'Main bracket podium' : completedPodiums.length === 1 ? 'Final podium' : 'Podium'}
                subtitle={completedPodiums.length === 1 && !isMultiCategoryView ? undefined : tournamentDisplayLabel(summary.tournament)}
              />
              {platePodium(summary) && (
                <SpectatorPodium
                  placements={platePodium(summary)!.placements}
                  title={`${platePodium(summary)!.label} podium`}
                  subtitle={isMultiCategoryView ? tournamentDisplayLabel(summary.tournament) : undefined}
                />
              )}
            </div>
          ))}
        </section>
      )}

      <div className="mt-3">
        <SpectatorTabs tabs={tabs} active={activeTab} onChange={(key) => selectTab(key)} />
      </div>

      {showNotifSettings && (
        <div className="mx-auto max-w-7xl px-3 pt-3 sm:px-4">
          <div className="rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900">
            <SectionHeading title="Alerts" count={followedTeams.length > 0 ? `${followedTeams.length} followed` : undefined} />
            <div className="grid gap-2 sm:grid-cols-3">
              <ToggleRow icon={Bell} label="Push" checked={notifEnabled} onClick={toggleNotif} />
              <ToggleRow icon={Volume2} label="Sound" checked={soundEnabled} onClick={toggleSound} />
              <ToggleRow icon={Vibrate} label="Vibration" checked={vibrationEnabled} onClick={toggleVibration} />
            </div>
            {followedTeams.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {followedTeams.map((pairId) => (
                  <button
                    key={pairId}
                    onClick={() => unfollowTeam(tid, pairId)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-900 hover:bg-red-50 hover:text-red-800 dark:bg-amber-900/25 dark:text-amber-200 dark:hover:bg-red-900/25 dark:hover:text-red-200"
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

      <main
        id="sp-panel"
        role="tabpanel"
        aria-labelledby={`sp-tab-${activeTab}`}
        className="mx-auto max-w-7xl px-3 py-3 pb-10 sm:px-4 sm:py-4"
      >
        {activeTab === 'live' && (
          !hasAnyContent ? (
            <EmptyNote icon={Radio} title="No matches in progress" detail="Live courts and upcoming matches appear here." />
          ) : (
            <div className="grid gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(20rem,1fr)]">
              <section>
                <SectionHeading title="Live now" count={liveMatches.length} />
                {liveMatches.length === 0 ? (
                  <EmptyNote icon={Radio} title="No matches in progress" detail={upNextMatches.length > 0 ? 'Up next is listed beside the live board.' : undefined} />
                ) : (
                  <div className="grid gap-2 xl:grid-cols-2">
                    {liveMatches.map((match) => renderMatch(match, 'live'))}
                  </div>
                )}
              </section>

              <aside className="space-y-4">
                {upNextMatches.length > 0 && (
                  <section>
                    <SectionHeading title="Up next" count={upNextMatches.length} />
                    <div className="space-y-2">
                      {upNextMatches.map((match) => renderMatch(match, 'scheduled'))}
                    </div>
                  </section>
                )}
                {recentResults.length > 0 && (
                  <section>
                    <SectionHeading title="Latest results" />
                    <div className="space-y-2">
                      {recentResults.map((match) => renderMatch(match, 'result'))}
                    </div>
                  </section>
                )}
                {groups.length > 0 && (
                  <section className="hidden 2xl:block">
                    <SectionHeading title="Standings" count={groups.length} />
                    <div className="space-y-2">
                      {groups.slice(0, 4).map(renderStandingsCard)}
                    </div>
                  </section>
                )}
              </aside>
            </div>
          )
        )}

        {activeTab === 'teams' && (
          <section>
            <SectionHeading title="Teams" count={allPairs.length} />
            <div className="grid gap-3 lg:grid-cols-2">
              {teamsByTournament.map(({ tournament: sectionTournament, pairs }) => (
                <div key={sectionTournament.id} className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
                  <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
                    <h3 className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {isMultiCategoryView ? tournamentDisplayLabel(sectionTournament) : 'All teams'}
                    </h3>
                    <span className="rounded-full bg-slate-200 px-2 py-px text-xs font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300">{pairs.length}</span>
                  </div>
                  <div className="divide-y divide-slate-100 dark:divide-slate-800">
                    {pairs.length === 0 ? (
                      <div className="px-3 py-4 text-center text-sm text-slate-600 dark:text-slate-400">No teams in this category yet</div>
                    ) : pairs.map((pair) => {
                      const group = getGroupForPair(pair);
                      return (
                        <div key={pair.id} className="flex items-center gap-3 px-3 py-2">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2">
                              <span className="truncate text-sm font-semibold text-slate-900 dark:text-slate-100">{pair.teamName}</span>
                              {pair.seeding !== undefined && <span className="shrink-0 rounded bg-slate-100 px-1.5 py-px text-[11px] font-semibold tabular-nums text-slate-700 dark:bg-slate-800 dark:text-slate-300">Seed {pair.seeding}</span>}
                            </div>
                            <div className="mt-1 flex flex-wrap items-center gap-1">
                              {renderSkillBadge(pair.id)}
                              {group && <span className="rounded-full bg-slate-100 px-2 py-px text-[11px] font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">Group {group.name}</span>}
                              {pair.checkedIn && <span className="rounded-full bg-emerald-50 px-2 py-px text-[11px] font-medium text-emerald-800 dark:bg-emerald-900/25 dark:text-emerald-300">Checked in</span>}
                            </div>
                          </div>
                          {renderFollowButton(pair.id)}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}

        {activeTab === 'groups' && (
          <section>
            <SectionHeading
              title={isMultiCategoryView ? 'Standings by category' : 'Group standings'}
              count={isMultiCategoryView && activeStandingsSummary ? visibleStandingGroups.length : groups.length}
            />
            {isMultiCategoryView && renderCategoryPicker({
              selectedId: activeStandingsCategoryId,
              onSelect: setActiveStandingsCategoryId,
              mode: 'standings',
            })}
            {isMultiCategoryView && !activeStandingsSummary ? (
              <EmptyNote icon={Table2} title="Choose a category" detail="Select a category above to open its standings table." />
            ) : visibleStandingGroups.length === 0 ? (
              <EmptyNote icon={Table2} title="No group standings yet" />
            ) : (
              <div className="grid gap-3 lg:grid-cols-2 2xl:grid-cols-3">
                {visibleStandingGroups.map(renderStandingsCard)}
              </div>
            )}
          </section>
        )}

        {activeTab === 'bracket' && renderBoards(mainBoards)}
        {activeTab === 'plate' && renderBoards(plateBoards)}

        {activeTab === 'schedule' && (
          <section>
            <SectionHeading
              title={isMultiCategoryView ? 'Schedule by category' : 'Schedule'}
              count={isMultiCategoryView && activeScheduleSummary ? visibleScheduledMatches.length : scheduledMatches.length}
            />
            {isMultiCategoryView && renderCategoryPicker({
              selectedId: activeScheduleCategoryId,
              onSelect: setActiveScheduleCategoryId,
              mode: 'schedule',
            })}
            {isMultiCategoryView && !activeScheduleSummary ? (
              <EmptyNote icon={CalendarDays} title="Choose a category" detail="Select a category above to open its match schedule." />
            ) : visibleScheduledMatches.length === 0 ? (
              <EmptyNote icon={CalendarDays} title="No upcoming matches" />
            ) : (
              <div className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
                {visibleScheduledMatches.map((match) => renderMatch(match, 'scheduled'))}
              </div>
            )}
          </section>
        )}

        {activeTab === 'results' && (
          <section>
            <SectionHeading title="Results" count={completedMatches.length} />
            {completedMatches.length === 0 ? (
              <EmptyNote icon={Clock3} title="No completed matches yet" />
            ) : (
              <div className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
                {completedMatches.map((match) => renderMatch(match, 'result'))}
              </div>
            )}
          </section>
        )}

        <footer className="mt-8 border-t border-slate-200 pt-4 text-center text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400">
          <p>Designed &amp; developed by <span className="font-semibold text-slate-800 dark:text-slate-200">Manjunath K</span></p>
          <p className="mt-1">Shuttle Smashers Tournament v{APP_VERSION}</p>
        </footer>
      </main>
      <ToastContainer />
    </div>
  );
}

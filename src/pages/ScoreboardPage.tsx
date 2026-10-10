import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import {
  Activity,
  ArrowLeft,
  Bell,
  CalendarDays,
  CheckCircle2,
  Clock3,
  Code2,
  ListChecks,
  MapPin,
  Medal,
  RefreshCw,
  Radio,
  Share2,
  ShieldCheck,
  Star,
  Table2,
  Trophy,
  UsersRound,
  Vibrate,
  Volume2,
  Wifi,
  WifiOff,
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
  formatMatchScoreLine,
  formatSkillLevel,
  formatTournamentStatus,
} from '../utils/formatters';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { markWildcardQualification } from '../utils/qualification';
import { useNotificationStore } from '../stores/notificationStore';
import { useMatchNotifications } from '../hooks/useMatchNotifications';
import { Group, Match, Pair, SkillLevel, Tournament } from '../types';
import { useSyncStatus } from '../components/FirebaseSyncProvider';
import { AppBackground } from '../components/AppBackground';
import { ToastContainer } from '../components/common/Toast';
import { usePermissions } from '../hooks/usePermissions';
import { useShareLinks } from '../hooks/useShareLinks';
import { WinnerPodium } from '../components/WinnerPodium';
import { RegistrationBanner } from '../components/RegistrationBanner';
import { SeekingPartnersScoreboardCard } from '../components/SeekingPartnersScoreboardCard';
import { getTournamentPlacementSummary } from '../utils/tournamentPlacements';
import { getMatchStageLabel } from '../utils/matchStageLabel';
import { getQualificationBadges, type QualificationBadge } from '../utils/groupQualification';
import { APP_VERSION } from '../version';
import shuttleSmashersLogo from '../assets/shuttle-smashers-logo.jpg';

type Tab = 'live' | 'teams' | 'standings' | 'schedule' | 'results';
type MatchCardMode = 'live' | 'scheduled' | 'result';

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

function syncPresentation(syncStatus: ReturnType<typeof useSyncStatus>) {
  if (syncStatus === 'synced') {
    return {
      label: 'Live sync',
      Icon: Wifi,
      className: 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-900/25 dark:text-emerald-300',
    };
  }
  if (syncStatus === 'syncing') {
    return {
      label: 'Updating',
      Icon: RefreshCw,
      className: 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/60 dark:bg-sky-900/25 dark:text-sky-300',
    };
  }
  return {
    label: 'Offline',
    Icon: WifiOff,
    className: 'border-red-200 bg-red-50 text-red-700 dark:border-red-800/60 dark:bg-red-900/25 dark:text-red-300',
  };
}

function SectionTitle({ icon: Icon, title, meta }: { icon: LucideIcon; title: string; meta?: string }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-center gap-2">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-primary-100 bg-primary-50 text-primary-700 dark:border-primary-800/60 dark:bg-primary-900/20 dark:text-primary-300">
          <Icon size={16} />
        </span>
        <h2 className="truncate text-base font-black text-slate-950 dark:text-slate-100">{title}</h2>
      </div>
      {meta && (
        <span className="shrink-0 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-500 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
          {meta}
        </span>
      )}
    </div>
  );
}

function EmptyPanel({ icon: Icon, title, detail }: { icon: LucideIcon; title: string; detail?: string }) {
  return (
    <div className="surface-glass rounded-lg border-dashed px-4 py-8 text-center sm:px-5 sm:py-12">
      <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-lg bg-white/80 text-slate-400 shadow-sm sm:h-12 sm:w-12 dark:bg-slate-900/70 dark:text-slate-500">
        <Icon size={20} />
      </span>
      <p className="mt-4 text-sm font-bold text-slate-700 dark:text-slate-200">{title}</p>
      {detail && <p className="mx-auto mt-1 max-w-xs text-xs leading-5 text-slate-500 dark:text-slate-400">{detail}</p>}
    </div>
  );
}

function StatTile({ icon: Icon, label, value, tone }: { icon: LucideIcon; label: string; value: string | number; tone: string }) {
  return (
    <div className="rounded-lg border border-white/75 bg-white/76 p-2.5 shadow-sm shadow-slate-950/5 backdrop-blur sm:p-3.5 dark:border-slate-800/80 dark:bg-slate-900/72">
      <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg sm:h-11 sm:w-11 ${tone}`}>
          <Icon size={18} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="whitespace-nowrap text-xl font-black leading-none text-slate-950 tabular-nums sm:text-2xl dark:text-slate-100">{value}</div>
          <div className="mt-1 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-500 sm:text-[11px] dark:text-slate-400">{label}</div>
        </div>
      </div>
    </div>
  );
}

function MobileStatChip({ icon: Icon, label, value, tone }: { icon: LucideIcon; label: string; value: string | number; tone: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-white/70 bg-white/74 px-2 py-2 text-center shadow-sm">
      <span className={`mx-auto mb-1 flex h-7 w-7 items-center justify-center rounded-lg ${tone}`}>
        <Icon size={15} />
      </span>
      <div className="truncate text-base font-black leading-none text-slate-950 tabular-nums">{value}</div>
      <div className="mt-1 truncate text-[9px] font-black uppercase tracking-[0.08em] text-slate-500">{label}</div>
    </div>
  );
}

function ToggleRow({ icon: Icon, label, checked, onClick }: { icon: LucideIcon; label: string; checked: boolean; onClick: () => void }) {
  return (
    <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-200 bg-white px-3 py-2 dark:border-slate-800 dark:bg-slate-950/40">
      <span className="inline-flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
        <Icon size={15} />
        {label}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        onClick={onClick}
        className={`h-6 w-10 rounded-full p-1 transition-colors ${checked ? 'bg-primary-500' : 'bg-slate-300 dark:bg-slate-700'}`}
      >
        <span className={`block h-4 w-4 rounded-full bg-white shadow-sm transition-transform ${checked ? 'translate-x-4' : ''}`} />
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
  const [activeTab, setActiveTab] = useState<Tab>('live');
  const [refreshing, setRefreshing] = useState(false);
  const [showNotifSettings, setShowNotifSettings] = useState(false);
  const [activeScheduleCategoryId, setActiveScheduleCategoryId] = useState<string | null>(null);
  const [activeStandingsCategoryId, setActiveStandingsCategoryId] = useState<string | null>(null);
  const syncStatus = useSyncStatus();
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
  const syncInfo = syncPresentation(syncStatus);
  const SyncIcon = syncInfo.Icon;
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

  const tabs: { key: Tab; label: string; count?: number; icon: LucideIcon }[] = [
    { key: 'live', label: 'Live', count: liveMatches.length, icon: Radio },
    { key: 'teams', label: 'Teams', count: allPairs.length, icon: UsersRound },
    { key: 'standings', label: 'Standings', icon: Table2 },
    { key: 'schedule', label: 'Schedule', count: scheduledMatches.length, icon: CalendarDays },
    { key: 'results', label: 'Results', count: completedMatches.length, icon: CheckCircle2 },
  ];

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
      <div className="mb-4 rounded-lg border border-white/70 bg-white/72 p-3 shadow-sm backdrop-blur dark:border-slate-800 dark:bg-slate-900/70 sm:p-4">
        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-[11px] font-black uppercase tracking-[0.16em] text-primary-700 dark:text-primary-300">
              Choose Category
            </p>
            <h3 className="text-base font-black text-slate-950 dark:text-slate-100">
              {mode === 'schedule' ? 'Open one category schedule' : 'Open one category table'}
            </h3>
          </div>
          <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
            {categorySummaries.length} categories
          </span>
        </div>
        <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
          {categorySummaries.map((summary) => {
            const selected = selectedId === summary.tournament.id;
            const categorySchedule = scheduledMatchesByTournament.get(summary.tournament.id) || [];
            const categoryGroups = groupsByTournament.get(summary.tournament.id) || [];
            const nextMatch = categorySchedule[0];
            const nextSchedule = nextMatch
              ? formatMatchSchedule(nextMatch.scheduledTime, nextMatch.courtId ? getCourt(nextMatch.courtId)?.name : undefined)
              : '';
            const primaryMeta = mode === 'schedule'
              ? `${categorySchedule.length} upcoming`
              : `${categoryGroups.length} group${categoryGroups.length === 1 ? '' : 's'}`;
            const secondaryMeta = mode === 'schedule'
              ? nextSchedule || 'No scheduled matches'
              : `${summary.completed}/${summary.matches} matches complete`;

            return (
              <button
                key={summary.tournament.id}
                type="button"
                onClick={() => onSelect(summary.tournament.id)}
                className={`group min-h-24 rounded-lg border p-3 text-left shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 dark:focus:ring-offset-slate-950 ${
                  selected
                    ? 'border-primary-300 bg-primary-50/90 text-primary-950 ring-2 ring-primary-100 dark:border-primary-700 dark:bg-primary-950/35 dark:text-primary-100 dark:ring-primary-900/40'
                    : 'border-white/80 bg-white/76 text-slate-900 hover:border-primary-200 hover:bg-primary-50/55 dark:border-slate-800 dark:bg-slate-950/35 dark:text-slate-100 dark:hover:border-primary-800/70 dark:hover:bg-primary-950/20'
                }`}
                aria-pressed={selected}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-black">{tournamentDisplayLabel(summary.tournament)}</div>
                    <div className={`mt-1 text-xs font-bold ${selected ? 'text-primary-700 dark:text-primary-200' : 'text-slate-500 dark:text-slate-400'}`}>
                      {primaryMeta}
                    </div>
                  </div>
                  <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-black ${
                    selected
                      ? 'bg-primary-600 text-white dark:bg-primary-300 dark:text-primary-950'
                      : 'bg-slate-100 text-slate-500 group-hover:bg-primary-100 group-hover:text-primary-700 dark:bg-slate-800 dark:text-slate-300 dark:group-hover:bg-primary-900/40 dark:group-hover:text-primary-200'
                  }`}>
                    {selected ? 'Open' : 'View'}
                  </span>
                </div>
                <div className="mt-3 flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                  {mode === 'schedule' ? <Clock3 size={13} /> : <Table2 size={13} />}
                  <span className="truncate">{secondaryMeta}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const SkillBadge = ({ pairId }: { pairId: string }) => {
    const level = pairSkills.get(pairId);
    if (!level) return null;
    const colors: Record<SkillLevel, string> = {
      beginner: 'bg-green-500',
      intermediate: 'bg-amber-500',
      advanced: 'bg-red-500',
    };
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
        <span className={`h-1.5 w-1.5 rounded-full ${colors[level]}`} />
        {formatSkillLevel(level)}
      </span>
    );
  };

  const FollowButton = ({ pairId, compact = false }: { pairId: string; compact?: boolean }) => {
    const following = isFollowing(tid, pairId);
    return (
      <button
        type="button"
        onClick={() => following ? unfollowTeam(tid, pairId) : followTeam(tid, pairId)}
        className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border font-bold transition-colors ${
          compact ? 'h-8 w-8 p-0' : 'px-3 py-1.5 text-xs'
        } ${
          following
            ? 'border-amber-200 bg-amber-50 text-amber-700 hover:bg-amber-100 dark:border-amber-800/60 dark:bg-amber-900/25 dark:text-amber-300'
            : 'border-primary-200 bg-primary-50 text-primary-700 hover:bg-primary-100 dark:border-primary-800/60 dark:bg-primary-900/25 dark:text-primary-300'
        }`}
        aria-label={following ? `Unfollow ${pairNames.get(pairId) || 'team'}` : `Follow ${pairNames.get(pairId) || 'team'}`}
      >
        <Star size={14} fill={following ? 'currentColor' : 'none'} />
        {!compact && (following ? 'Following' : 'Follow')}
      </button>
    );
  };

  const MatchCard = ({ match, mode }: { match: Match; mode: MatchCardMode }) => {
    const courtName = match.courtId ? getCourt(match.courtId)?.name : undefined;
    const scheduleLabel = formatMatchSchedule(match.scheduledTime, courtName);
    const categoryLabel = isMultiCategoryView ? getTournamentLabel(match.tournamentId) : undefined;
    const scoreLine = formatMatchScoreLine(match.score.sets);
    const winner = match.score.winnerId;
    const isDraw = mode === 'result' && !winner && match.status !== 'forfeit';
    const cardTone = mode === 'live'
      ? 'surface-glass border-red-300/70 live-ring'
      : 'surface-glass shadow-sm';
    const statusTone = mode === 'live'
      ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-800/60 dark:bg-red-900/25 dark:text-red-300'
      : mode === 'result'
      ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-900/25 dark:text-emerald-300'
      : 'border-sky-200 bg-sky-50 text-sky-700 dark:border-sky-800/60 dark:bg-sky-900/25 dark:text-sky-300';

    const TeamLine = ({ pairId, score, align = 'left' }: { pairId: string; score?: number; align?: 'left' | 'right' }) => {
      const teamName = pairNames.get(pairId) || 'TBD';
      const won = winner === pairId;
      return (
        <div className={`flex items-center gap-3 ${align === 'right' ? 'text-right' : ''}`}>
          <button
            type="button"
            onClick={() => isFollowing(tid, pairId) ? unfollowTeam(tid, pairId) : followTeam(tid, pairId)}
            className={`min-w-0 flex-1 ${align === 'right' ? 'order-2' : ''}`}
          >
            <div className={`flex items-center gap-1.5 ${align === 'right' ? 'justify-end' : ''}`}>
              {isFollowing(tid, pairId) && <Star size={13} className="shrink-0 text-amber-500" fill="currentColor" />}
              {mode === 'result' && won && <Trophy size={14} className="shrink-0 text-emerald-600 dark:text-emerald-300" />}
              <span className={`truncate text-sm font-black 2xl:text-lg ${won ? 'text-emerald-700 dark:text-emerald-300' : 'text-slate-900 dark:text-slate-100'}`}>
                {teamName}
              </span>
            </div>
            <div className={`mt-1 flex items-center gap-1.5 ${align === 'right' ? 'justify-end' : ''}`}>
              <SkillBadge pairId={pairId} />
            </div>
          </button>
          {score !== undefined && (
            <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border text-2xl font-black tabular-nums tracking-tight 2xl:h-16 2xl:w-16 2xl:text-4xl ${
              mode === 'live'
                ? 'border-primary-200 bg-primary-50 text-primary-700 dark:border-primary-800/60 dark:bg-primary-900/25 dark:text-primary-300'
                : won
                ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-900/25 dark:text-emerald-300'
                : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}>
              {score}
            </div>
          )}
        </div>
      );
    };

    return (
      <article className={`overflow-hidden rounded-xl border animate-fadeIn ${cardTone}`}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-1 text-[11px] font-bold ${statusTone}`}>
              {mode === 'live' && <span className="h-1.5 w-1.5 animate-pulse-live rounded-full bg-red-600" />}
              {mode === 'live' ? 'Live' : mode === 'result' ? (isDraw ? 'Draw' : 'Result') : 'Scheduled'}
            </span>
            {categoryLabel && <span className="truncate text-xs font-bold text-primary-700 dark:text-primary-300">{categoryLabel}</span>}
            <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">{getMatchStageLabel(match, tournamentsById[match.tournamentId] ?? tournament)}</span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {scheduleLabel && (
              <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                <Clock3 size={12} />
                {scheduleLabel}
              </span>
            )}
          </div>
        </div>

        <div className="grid gap-4 px-4 py-4 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center">
          <TeamLine pairId={match.pair1Id} score={mode === 'scheduled' ? undefined : match.score.setsWonByPair1} />
          <div className="hidden h-px w-10 bg-slate-200 sm:block dark:bg-slate-700" />
          <TeamLine pairId={match.pair2Id} score={mode === 'scheduled' ? undefined : match.score.setsWonByPair2} align="right" />
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 dark:border-slate-800">
          <span className="truncate font-mono text-xs font-bold text-slate-500 dark:text-slate-400">{scoreLine}</span>
          <div className="flex shrink-0 items-center gap-2">
            {match.status === 'forfeit' && (
              <span className="rounded-full bg-amber-50 px-2 py-1 text-[10px] font-bold text-amber-700 dark:bg-amber-900/25 dark:text-amber-300">Forfeit</span>
            )}
            <FollowButton pairId={match.pair1Id} compact />
            <FollowButton pairId={match.pair2Id} compact />
          </div>
        </div>
      </article>
    );
  };

  return (
    <div className="relative min-h-screen overflow-x-hidden text-slate-900 dark:text-slate-100">
      <AppBackground />
      <header className="relative border-b border-white/55 bg-white/20 backdrop-blur-sm dark:border-slate-800/60 dark:bg-slate-950/20">
        <div className="mx-auto max-w-7xl px-3 pb-3 pt-4 sm:px-4 sm:pb-5 sm:pt-10 lg:pb-7">
          <section className="surface-glass surface-glass-strong relative overflow-hidden rounded-lg p-4 sm:p-6 lg:p-7">
            <div className="accent-bar absolute inset-x-0 top-0" />

            <div className="grid gap-4 sm:gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(34rem,38rem)] xl:items-start">
              <div className="min-w-0">
                <div className="mb-3 flex flex-wrap items-center gap-2 sm:mb-4">
                  <span className="inline-flex items-center gap-2 rounded-full border border-white/75 bg-white/82 py-1 pl-1 pr-3 text-[10px] font-black uppercase tracking-[0.12em] text-slate-800 shadow-sm shadow-slate-950/5 backdrop-blur dark:border-slate-800/70 dark:bg-slate-900/82 dark:text-slate-100">
                    <img
                      src={shuttleSmashersLogo}
                      alt=""
                      className="h-7 w-7 rounded-full object-cover ring-1 ring-white/80 dark:ring-slate-700"
                    />
                    Shuttle Smashers Club
                  </span>
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-primary-200 bg-primary-50 px-2.5 py-1 text-[10px] font-black uppercase tracking-[0.14em] text-primary-800 sm:px-3 sm:py-1.5 sm:text-[11px] dark:border-primary-800/60 dark:bg-primary-900/25 dark:text-primary-200">
                    <Activity size={13} />
                    Participant View
                  </span>
                  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-bold sm:px-3 sm:py-1.5 sm:text-[11px] ${syncInfo.className}`}>
                    <SyncIcon size={13} className={syncStatus === 'syncing' ? 'animate-spin' : ''} />
                    {syncInfo.label}
                  </span>
                  <button
                    type="button"
                    onClick={() => void shareSpectatorLink()}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-primary-200 bg-white/90 px-3 py-1 text-[11px] font-bold text-primary-800 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 sm:min-h-0 sm:py-1.5"
                  >
                    <Share2 size={13} />
                    Share
                  </button>
                  {canShareTournament && (
                    <a
                      href={`#/tournament/${tid}/dashboard`}
                      className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-slate-200 bg-white/90 px-3 py-1 text-[11px] font-bold text-slate-700 shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-400 sm:min-h-0 sm:py-1.5"
                    >
                      <ArrowLeft size={13} />
                      Organizer view
                    </a>
                  )}
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white/84 px-2.5 py-1 text-[10px] font-bold text-slate-600 shadow-sm sm:px-3 sm:py-1.5 sm:text-[11px] dark:border-slate-800 dark:bg-slate-900/84 dark:text-slate-300">
                    <Clock3 size={13} />
                    <span className="tabular-nums">{clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                  </span>
                </div>

                <p className="mb-1.5 text-[10px] font-black uppercase tracking-[0.18em] text-primary-800 sm:mb-2 sm:text-[11px] dark:text-primary-200">
                  Public tournament board
                </p>
                <h1 className="max-w-4xl text-2xl font-black leading-tight tracking-[-0.03em] text-slate-950 sm:text-4xl 2xl:text-5xl dark:text-white">
                  {tournament.name}
                </h1>
                <div className="mt-3 flex flex-wrap gap-2 text-xs font-semibold text-slate-600 sm:mt-4 dark:text-slate-300">
                  {tournament.venue && (
                    <span className="inline-flex max-w-full items-center gap-1.5 rounded-lg border border-white/70 bg-white/72 px-2.5 py-1.5 shadow-sm sm:px-3 dark:border-slate-800 dark:bg-slate-900/72">
                      <MapPin size={13} />
                      <span className="truncate">{tournament.venue}</span>
                    </span>
                  )}
                  {eventDateLabel && (
                    <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/70 bg-white/72 px-2.5 py-1.5 shadow-sm sm:px-3 dark:border-slate-800 dark:bg-slate-900/72">
                      <CalendarDays size={13} />
                      {eventDateLabel}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/70 bg-white/72 px-2.5 py-1.5 shadow-sm sm:px-3 dark:border-slate-800 dark:bg-slate-900/72">
                    <ShieldCheck size={13} />
                    {formatTournamentStatus(tournament.status)}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-4 gap-1.5 sm:hidden">
                <MobileStatChip icon={UsersRound} label="Teams" value={allPairs.length} tone="bg-blue-50 text-blue-700" />
                <MobileStatChip icon={Table2} label="Groups" value={groups.length} tone="bg-amber-50 text-amber-700" />
                <MobileStatChip icon={Radio} label="Live" value={liveMatches.length} tone="bg-red-50 text-red-700" />
                <MobileStatChip icon={Trophy} label="Done" value={`${completedMatchCount}/${totalMatches}`} tone="bg-emerald-50 text-emerald-700" />
              </div>

              <div className="hidden grid-cols-2 gap-2 sm:grid sm:grid-cols-4 sm:gap-3 xl:grid-cols-2 2xl:grid-cols-4">
                <StatTile icon={UsersRound} label="Teams" value={allPairs.length} tone="bg-blue-50 text-blue-700 dark:bg-blue-900/25 dark:text-blue-300" />
                <StatTile icon={Table2} label="Groups" value={groups.length} tone="bg-amber-50 text-amber-700 dark:bg-amber-900/25 dark:text-amber-300" />
                <StatTile icon={Radio} label="Live" value={liveMatches.length} tone="bg-red-50 text-red-700 dark:bg-red-900/25 dark:text-red-300" />
                <StatTile icon={Trophy} label="Matches" value={`${completedMatchCount}/${totalMatches}`} tone="bg-emerald-50 text-emerald-700 dark:bg-emerald-900/25 dark:text-emerald-300" />
              </div>
            </div>

            <div className="mt-4 sm:mt-6 empty:hidden">
              <RegistrationBanner tournament={tournament} />
            </div>

            <SeekingPartnersScoreboardCard tournament={tournament} />

            <div className="mt-4 grid gap-3 sm:mt-6 lg:grid-cols-[minmax(0,1fr)_minmax(18rem,0.58fr)]">
              <div className={`rounded-lg border border-white/72 bg-white/70 p-3 shadow-sm sm:p-4 dark:border-slate-800 dark:bg-slate-900/68 ${progressPct === 100 && completedPodiums.length > 0 ? 'hidden sm:block' : ''}`}>
                <div className="mb-2 flex items-center justify-between gap-3 sm:mb-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500 sm:text-xs dark:text-slate-400">Tournament Progress</span>
                    <p className="mt-1 text-xs font-semibold text-slate-600 sm:text-sm dark:text-slate-300">
                      {completedMatchCount} of {totalMatches} matches completed
                    </p>
                  </div>
                  <span className="shrink-0 text-2xl font-black text-slate-950 tabular-nums dark:text-slate-100">{progressPct}%</span>
                </div>
                <div className="h-2.5 overflow-hidden rounded-full bg-slate-100 shadow-inner sm:h-3 dark:bg-slate-800">
                  <div className="h-full rounded-full bg-[linear-gradient(90deg,#0d9488,#0ea5e9,#f59e0b)] transition-all duration-700" style={{ width: `${progressPct}%` }} />
                </div>
              </div>

              {categorySummaries.length > 0 && (
                <div className={`rounded-lg border border-white/72 bg-white/70 p-3 shadow-sm sm:p-4 dark:border-slate-800 dark:bg-slate-900/68 ${completedPodiums.length > 0 ? 'hidden sm:block' : ''}`}>
                  <div className="mb-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                      {isMultiCategoryView ? 'Categories' : 'Event Summary'}
                    </span>
                    <span className="rounded-full bg-white px-2.5 py-1 text-[11px] font-black text-primary-800 shadow-sm dark:bg-slate-950/60 dark:text-primary-200">
                      {categorySummaries.length}
                    </span>
                  </div>
                  <div className="space-y-2">
                    {categorySummaries.slice(0, 4).map((summary) => (
                      <div key={summary.tournament.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3">
                        <div className="min-w-0">
                          <div className="truncate text-sm font-black text-slate-900 dark:text-slate-100">{tournamentDisplayLabel(summary.tournament)}</div>
                          <div className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                            {summary.pairs} teams - {summary.completed}/{summary.matches} matches
                          </div>
                        </div>
                        <span className="text-xs font-black text-primary-800 tabular-nums dark:text-primary-200">{summary.progress}%</span>
                      </div>
                    ))}
                    {categorySummaries.length > 4 && (
                      <div className="rounded-lg bg-white/72 px-3 py-2 text-[11px] font-bold text-slate-500 shadow-sm dark:bg-slate-950/40 dark:text-slate-400">
                        +{categorySummaries.length - 4} more categories
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>
          </section>
        </div>
      </header>

      {completedPodiums.length > 0 && (
        <section className="mx-auto max-w-7xl px-3 pb-3 pt-1 sm:px-4 sm:pb-5">
          {completedPodiums.length === 1 ? (
            <div className="space-y-4">
              <WinnerPodium
                placements={podiumPlacements(completedPodiums[0])}
                title={completedPodiums[0].placementSummary.plate ? 'Main Bracket Podium' : 'Final Podium'}
                subtitle={tournamentDisplayLabel(completedPodiums[0].tournament)}
              />
              {platePodium(completedPodiums[0]) && (
                <WinnerPodium
                  placements={platePodium(completedPodiums[0])!.placements}
                  title={`${platePodium(completedPodiums[0])!.label} Podium`}
                  subtitle={tournamentDisplayLabel(completedPodiums[0].tournament)}
                />
              )}
            </div>
          ) : (
            <div>
              <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-xs font-black uppercase tracking-[0.18em] text-amber-700 dark:text-amber-300">Final Results</p>
                  <h2 className="text-2xl font-black text-slate-950 dark:text-slate-100">Category Podiums</h2>
                </div>
                <span className="text-xs font-bold text-slate-500 dark:text-slate-400">
                  {completedPodiums.length}/{categorySummaries.length} categories complete
                </span>
              </div>
              <div className="grid gap-4 lg:grid-cols-2">
                {completedPodiums.map((summary) => (
                  <div key={summary.tournament.id} className="space-y-3">
                    <WinnerPodium
                      placements={podiumPlacements(summary)}
                      subtitle={tournamentDisplayLabel(summary.tournament)}
                      compact
                    />
                    {platePodium(summary) && (
                      <WinnerPodium
                        placements={platePodium(summary)!.placements}
                        title={`${platePodium(summary)!.label} Podium`}
                        subtitle={tournamentDisplayLabel(summary.tournament)}
                        compact
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <div className="mx-auto max-w-7xl px-3 pb-3 sm:hidden">
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setShowNotifSettings(!showNotifSettings)}
            className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border text-sm font-black shadow-sm transition-colors ${
              showNotifSettings
                ? 'border-primary-200 bg-primary-50 text-primary-700'
                : 'border-white/70 bg-white/76 text-slate-700'
            }`}
          >
            <Bell size={16} />
            Alerts
          </button>
          <button
            type="button"
            onClick={handleRefresh}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-white/70 bg-white/76 text-sm font-black text-slate-700 shadow-sm"
          >
            <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
            Refresh
          </button>
        </div>
      </div>

      <nav className="sticky top-0 z-20 hidden border-y border-white/60 bg-white/74 shadow-sm shadow-slate-950/5 backdrop-blur-xl sm:block dark:border-slate-800/70 dark:bg-slate-950/76">
        <div className="mx-auto max-w-7xl px-4 py-3">
          <div className="flex gap-1 overflow-x-auto rounded-lg border border-white/70 bg-white/70 p-1 shadow-sm dark:border-slate-800/80 dark:bg-slate-900/68">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const active = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-bold transition-colors ${
                    active
                      ? 'bg-slate-950 text-white shadow-sm dark:bg-white dark:text-slate-950'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Icon size={16} />
                  {tab.label}
                  {tab.count !== undefined && tab.count > 0 && (
                    <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${active ? 'bg-white/18 text-white dark:bg-slate-950/10 dark:text-slate-950' : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              onClick={() => setShowNotifSettings(!showNotifSettings)}
              className={`ml-auto inline-flex min-h-10 shrink-0 items-center gap-2 rounded-lg px-3 text-sm font-bold transition-colors ${
                showNotifSettings
                  ? 'bg-primary-50 text-primary-700 dark:bg-primary-900/25 dark:text-primary-300'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white'
              }`}
            >
              <Bell size={16} />
              Alerts
            </button>
            <button
              onClick={handleRefresh}
              className="inline-flex min-h-10 shrink-0 items-center justify-center rounded-lg px-3 text-sm font-bold text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-950 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white"
              aria-label="Refresh"
            >
              <RefreshCw size={16} className={refreshing ? 'animate-spin' : ''} />
            </button>
          </div>
        </div>
      </nav>

      {showNotifSettings && (
        <div className="mx-auto max-w-7xl px-3 pt-2 sm:px-4 sm:pt-4">
          <div className="surface-glass surface-glass-strong rounded-lg p-4">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-black text-slate-950 dark:text-slate-100">Alerts</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">{followedTeams.length} followed team{followedTeams.length === 1 ? '' : 's'}</p>
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              <ToggleRow icon={Bell} label="Push" checked={notifEnabled} onClick={toggleNotif} />
              <ToggleRow icon={Volume2} label="Sound" checked={soundEnabled} onClick={toggleSound} />
              <ToggleRow icon={Vibrate} label="Vibration" checked={vibrationEnabled} onClick={toggleVibration} />
            </div>
            {followedTeams.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {followedTeams.map((pairId) => (
                  <button
                    key={pairId}
                    onClick={() => unfollowTeam(tid, pairId)}
                    className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-700 hover:bg-red-50 hover:text-red-700 dark:bg-amber-900/25 dark:text-amber-300 dark:hover:bg-red-900/25 dark:hover:text-red-300"
                  >
                    <Star size={12} fill="currentColor" />
                    {pairNames.get(pairId) || pairId}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <main className="mx-auto max-w-7xl px-3 py-4 pb-28 sm:px-4 sm:py-6 sm:pb-16">
        {activeTab === 'live' && (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(20rem,0.8fr)]">
            <section>
              <SectionTitle icon={Radio} title="Live on court" meta={`${liveMatches.length} active`} />
              {liveMatches.length === 0 ? (
                <EmptyPanel icon={Radio} title="No matches in progress" detail="Upcoming matches are listed beside the live board." />
              ) : (
                <div className="space-y-3">
                  {liveMatches.map((match) => <MatchCard key={match.id} match={match} mode="live" />)}
                </div>
              )}
            </section>

            <aside className="space-y-5">
              <section>
                <SectionTitle icon={Clock3} title="Up next" meta={`${upNextMatches.length} queued`} />
                {upNextMatches.length === 0 ? (
                  <EmptyPanel icon={Clock3} title="No upcoming matches" />
                ) : (
                  <div className="space-y-3">
                    {upNextMatches.map((match) => <MatchCard key={match.id} match={match} mode="scheduled" />)}
                  </div>
                )}
              </section>

              {recentResults.length > 0 && (
                <section>
                  <SectionTitle icon={Medal} title="Latest results" />
                  <div className="space-y-3">
                    {recentResults.map((match) => <MatchCard key={match.id} match={match} mode="result" />)}
                  </div>
                </section>
              )}
            </aside>
          </div>
        )}

        {activeTab === 'teams' && (
          <section>
            <SectionTitle icon={UsersRound} title="Teams" meta={`${allPairs.length} registered`} />
            {allPairs.length === 0 ? (
              <EmptyPanel icon={UsersRound} title="No teams registered yet" />
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {teamsByTournament.map(({ tournament: sectionTournament, pairs }) => (
                  <div key={sectionTournament.id} className="surface-glass overflow-hidden rounded-lg">
                    <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                      <h3 className="truncate text-sm font-black text-slate-900 dark:text-slate-100">
                        {isMultiCategoryView ? tournamentDisplayLabel(sectionTournament) : 'All Teams'}
                      </h3>
                      <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                        {pairs.length}
                      </span>
                    </div>
                    <div className="divide-y divide-slate-100/80 dark:divide-slate-800/80">
                      {pairs.length === 0 ? (
                        <div className="px-4 py-6 text-center text-sm text-slate-400 dark:text-slate-500">No teams in this category yet</div>
                      ) : pairs.map((pair) => {
                        const group = getGroupForPair(pair);
                        return (
                          <div key={pair.id} className="flex items-center gap-3 px-4 py-3">
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-2">
                                <span className="truncate text-sm font-black text-slate-900 dark:text-slate-100">{pair.teamName}</span>
                                {pair.seeding !== undefined && <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-300">Seed {pair.seeding}</span>}
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <SkillBadge pairId={pair.id} />
                                {group && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-300">Group {group.name}</span>}
                                {pair.checkedIn && <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-900/25 dark:text-emerald-300">Checked in</span>}
                              </div>
                            </div>
                            <FollowButton pairId={pair.id} />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === 'standings' && (
          <section>
            <SectionTitle
              icon={Table2}
              title={isMultiCategoryView ? 'Standings by category' : 'Group standings'}
              meta={isMultiCategoryView && activeStandingsSummary ? `${visibleStandingGroups.length} groups` : `${groups.length} groups`}
            />
            {isMultiCategoryView && renderCategoryPicker({
              selectedId: activeStandingsCategoryId,
              onSelect: setActiveStandingsCategoryId,
              mode: 'standings',
            })}
            {isMultiCategoryView && !activeStandingsSummary ? (
              <EmptyPanel icon={Table2} title="Choose a category" detail="Select a category above to open its standings table." />
            ) : visibleStandingGroups.length === 0 ? (
              <EmptyPanel icon={Table2} title="No group standings yet" />
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {visibleStandingGroups.map((group) => {
                  const ms = allMatches.filter((match) => match.groupId === group.id);
                  const st = standingsByGroupId.get(group.id) || [];
                  const categoryLabel = isMultiCategoryView ? getTournamentLabel(group.tournamentId) : undefined;
                  return (
                    <div key={group.id} className="surface-glass overflow-hidden rounded-lg">
                      <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
                        <div className="min-w-0">
                          {categoryLabel && <p className="truncate text-[11px] font-bold uppercase tracking-[0.12em] text-primary-700 dark:text-primary-300">{categoryLabel}</p>}
                          <h3 className="truncate text-sm font-black text-slate-900 dark:text-slate-100">Group {group.name}</h3>
                        </div>
                        <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-300">{ms.filter((m) => m.status === 'completed' || m.status === 'forfeit').length}/{ms.length}</span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-slate-100 text-[11px] uppercase tracking-[0.1em] text-slate-400 dark:border-slate-800 dark:text-slate-500">
                              <th className="px-3 py-2 text-left font-bold">#</th>
                              <th className="px-3 py-2 text-left font-bold">Team</th>
                              <th className="px-2 py-2 text-center font-bold">P</th>
                              <th className="px-2 py-2 text-center font-bold">W</th>
                              {showDrawColumn && <th className="px-2 py-2 text-center font-bold">D</th>}
                              <th className="px-2 py-2 text-center font-bold">L</th>
                              <th className="px-2 py-2 text-center font-bold">PD</th>
                            </tr>
                          </thead>
                          <tbody>
                            {st.map((s) => (
                              <tr key={s.pairId} className={`border-b border-slate-50 last:border-0 dark:border-slate-800 ${s.qualified ? 'bg-emerald-50/55 dark:bg-emerald-900/10' : ''}`}>
                                <td className="px-3 py-2.5">
                                  <span className={`inline-flex h-6 w-6 items-center justify-center rounded-lg text-[11px] font-black ${s.qualified ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-300' : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-300'}`}>{s.rank}</span>
                                </td>
                                <td className="min-w-[9rem] px-3 py-2.5">
                                  <div className="truncate font-bold text-slate-900 dark:text-slate-100">{s.teamName}</div>
                                  {s.qualified && <div className="mt-0.5 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">Qualified</div>}
                                  {!s.qualified && plateBadgeByPairId.get(s.pairId) && (
                                    <div className="mt-0.5 text-[10px] font-bold text-primary-700 dark:text-primary-300">{plateBadgeByPairId.get(s.pairId)?.label}</div>
                                  )}
                                </td>
                                <td className="px-2 py-2.5 text-center font-semibold text-slate-600 dark:text-slate-300">{s.played}</td>
                                <td className="px-2 py-2.5 text-center font-semibold text-emerald-600 dark:text-emerald-300">{s.wins}</td>
                                {showDrawColumn && <td className="px-2 py-2.5 text-center font-semibold text-amber-600 dark:text-amber-300">{s.draws || 0}</td>}
                                <td className="px-2 py-2.5 text-center font-semibold text-red-500 dark:text-red-300">{s.losses}</td>
                                <td className="px-2 py-2.5 text-center font-bold text-slate-600 dark:text-slate-300">{s.pointDifference > 0 ? '+' : ''}{s.pointDifference}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {activeTab === 'schedule' && (
          <section>
            <SectionTitle
              icon={CalendarDays}
              title={isMultiCategoryView ? 'Schedule by category' : 'Schedule'}
              meta={isMultiCategoryView && activeScheduleSummary ? `${visibleScheduledMatches.length} upcoming` : `${scheduledMatches.length} upcoming`}
            />
            {isMultiCategoryView && renderCategoryPicker({
              selectedId: activeScheduleCategoryId,
              onSelect: setActiveScheduleCategoryId,
              mode: 'schedule',
            })}
            {isMultiCategoryView && !activeScheduleSummary ? (
              <EmptyPanel icon={CalendarDays} title="Choose a category" detail="Select a category above to open its match schedule." />
            ) : visibleScheduledMatches.length === 0 ? (
              <EmptyPanel icon={CalendarDays} title="No upcoming matches" />
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {visibleScheduledMatches.map((match) => <MatchCard key={match.id} match={match} mode="scheduled" />)}
              </div>
            )}
          </section>
        )}

        {activeTab === 'results' && (
          <section>
            <SectionTitle icon={ListChecks} title="Results" meta={`${completedMatches.length} completed`} />
            {completedMatches.length === 0 ? (
              <EmptyPanel icon={ListChecks} title="No completed matches yet" />
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {completedMatches.map((match) => <MatchCard key={match.id} match={match} mode="result" />)}
              </div>
            )}
          </section>
        )}

        <footer className="mt-10 border-t border-white/60 pt-5 text-center dark:border-slate-800/70">
          <div className="flex items-center justify-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <Code2 size={12} />
            <span>Designed & Developed by <span className="font-semibold text-slate-700 dark:text-slate-200">Manjunath K</span></span>
          </div>
          <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
            Shuttle Smashers Tournament v{APP_VERSION}
          </p>
        </footer>
      </main>
      <ToastContainer />
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-white/70 bg-white/90 shadow-[0_-14px_35px_rgba(15,23,42,0.12)] backdrop-blur-xl safe-area-pb sm:hidden dark:border-slate-800/80 dark:bg-slate-950/92">
        <div className="grid grid-cols-5 gap-1 px-2 py-2">
          {tabs.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.key;
            const mobileLabel = tab.key === 'standings' ? 'Tables' : tab.key === 'schedule' ? 'Games' : tab.label;
            return (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg text-[10px] font-black transition-colors ${
                  active
                    ? 'bg-slate-950 text-white dark:bg-white dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-900'
                }`}
              >
                <Icon size={18} />
                <span>{mobileLabel}</span>
                {tab.count !== undefined && tab.count > 0 && (
                  <span className={`absolute right-1.5 top-1 rounded-full px-1.5 py-0.5 text-[9px] leading-none ${active ? 'bg-white/20 text-white dark:bg-slate-950/10 dark:text-slate-950' : 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-300'}`}>
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

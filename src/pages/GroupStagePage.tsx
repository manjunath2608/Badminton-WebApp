import { useNavigate, useParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useCourtStore } from '../stores/courtStore';
import { Card, CardHeader } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { EmptyState } from '../components/common/EmptyState';
import { ScrollableTable } from '../components/common/ScrollableTable';
import { HorizontalScroller } from '../components/common/HorizontalScroller';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { Grid3X3, Play, CheckCircle, Users, Eye, Clock, AlertTriangle } from 'lucide-react';
import { ScoringModal } from '../components/ScoringModal';
import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { useKeyboardScoring } from '../hooks/useKeyboardScoring';
import { useSwipeGesture } from '../hooks/useSwipeGesture';
import { useConflictDetection } from '../hooks/useConflictDetection';
import { ConflictBanner } from '../components/ConflictBanner';
import { useToastStore } from '../stores/toastStore';
import { usePermissions } from '../hooks/usePermissions';
import { distributeIntoGroups, generateRoundRobinMatches, getBalancedGroupCount } from '../utils/algorithms/roundRobinGenerator';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { calculateMatchScore, getSetWinner, normalizeScoringSettings } from '../utils/scoring/badmintonRules';
import { validateMatchSets } from '../utils/scoring/matchValidation';
import { incompleteMatchMessage } from '../utils/scoring/scoreMessages';
import { formatMatchSchedule, formatMatchScoreLine } from '../utils/formatters';
import { Match, SetScore, TournamentSettings } from '../types';
import { ensureArray } from '../utils/firebaseSanitize';
import { getMatchScoreRevision } from '../utils/scoreRevision';
import { getMinimumTeamsForFormat } from '../utils/tournamentFormats';
import { getCompetingPairs } from '../utils/tournamentEligibility';
import { markWildcardQualification } from '../utils/qualification';
import { getCutLineTies, getQualificationBadges, type QualificationBadge } from '../utils/groupQualification';
import { getPlateGenerationSettings, getPlateLabel } from '../utils/plateBracket';
import { getWithdrawnPairIds } from '../utils/tournamentEligibility';
import { v4 as uuidv4 } from 'uuid';

const DEFAULT_GROUP_SETTINGS: TournamentSettings = {
  pointsPerSet: 21,
  numberOfSets: 3,
  deuceRule: 'standard',
  pairsAdvancingPerGroup: 1,
  thirdPlacePlayoff: true,
  numberOfGroups: 0,
};

const isPlayableGroupMatch = (match: Match) => match.status === 'scheduled' || match.status === 'in_progress';

const compareScheduledMatches = (a: Match, b: Match, groupOrder: Map<string, number>) => {
  const statusDelta = (a.status === 'in_progress' ? 0 : 1) - (b.status === 'in_progress' ? 0 : 1);
  if (statusDelta !== 0) return statusDelta;

  if (a.scheduledTime && b.scheduledTime && a.scheduledTime !== b.scheduledTime) {
    return a.scheduledTime.localeCompare(b.scheduledTime);
  }
  if (a.scheduledTime !== b.scheduledTime) {
    return a.scheduledTime ? -1 : 1;
  }

  const roundDelta = (a.round || 0) - (b.round || 0);
  if (roundDelta !== 0) return roundDelta;

  const groupDelta = (groupOrder.get(a.groupId || '') ?? Number.MAX_SAFE_INTEGER)
    - (groupOrder.get(b.groupId || '') ?? Number.MAX_SAFE_INTEGER);
  if (groupDelta !== 0) return groupDelta;

  return a.createdAt.localeCompare(b.createdAt);
};

export function GroupStagePage() {
  const { id: tid } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const setStatus = useTournamentStore((s) => s.setTournamentStatus);
  const { getGroupsByTournament, createGroups, updateGroupCourt } = useGroupStore();
  const addGroups = useGroupStore((s) => s.addGroups);
  const { addMatches, getMatchesByGroup, getMatchesByTournament, startMatch, completeMatch, getMatch, assignCourt } = useMatchStore();
  const { getPairsByTournament, getPair } = usePairStore();
  const getCourtsByTournament = useCourtStore((s) => s.getCourtsByTournament);
  const groups = getGroupsByTournament(tid || '');
  const pairs = getPairsByTournament(tid || '');
  const competingPairs = useMemo(() => getCompetingPairs(pairs), [pairs]);
  const courts = getCourtsByTournament(tid || '');
  const allTournamentMatches = getMatchesByTournament(tid || '');
  const [activeTab, setActiveTab] = useState<string>('overview');
  const addToast = useToastStore((s) => s.addToast);
  const { canEditScores, canManageCourts, canManageGroups, canManageKnockout } = usePermissions();
  const [scoringId, setScoringId] = useState<string | null>(null);
  const emptySet = (): SetScore => ({ pair1Points: 0, pair2Points: 0, isComplete: false });
  const [sets, setSets] = useState<SetScore[]>([emptySet(), emptySet(), emptySet()]);
  const [initialScoringSets, setInitialScoringSets] = useState<SetScore[]>([]);
  const [scoringBaseRevision, setScoringBaseRevision] = useState<string | null>(null);
  const [showDiscardScoreConfirm, setShowDiscardScoreConfirm] = useState(false);

  // Validation & confirm dialog state
  const [scoreErrors, setScoreErrors] = useState<string[]>([]);
  const [confirmAction, setConfirmAction] = useState<{ action: () => void; title: string; message: string } | null>(null);

  // Manual assignment state
  const [assignMode, setAssignMode] = useState<'auto' | 'manual'>('auto');
  const [manualGroups, setManualGroups] = useState<{ id: string; name: string; pairIds: string[]; courtId?: string }[]>([]);
  const [assignments, setAssignments] = useState<Record<string, string>>({}); // pairId -> groupId

  const saveScoreRef = useRef<() => void>(() => {});
  const { conflicts, resolveConflict, dismissConflict, markEditing, clearEditing } = useConflictDetection(tid || '');

  // Active set index for swipe scoring (0-based)
  const [activeSetIndex, setActiveSetIndex] = useState(0);
  const rawSettings = tournament?.settings;

  const incrementScore = useCallback((setIdx: number, pairSide: 'pair1' | 'pair2', delta: number) => {
    setSets((prev) => {
      const n = [...prev];
      const key = pairSide === 'pair1' ? 'pair1Points' : 'pair2Points';
      n[setIdx] = { ...n[setIdx], [key]: Math.max(0, (n[setIdx][key] || 0) + delta) };
      return n;
    });
  }, [setSets]);

  // Swipe left = +1 for pair2, swipe right = +1 for pair1 on active set
  const swipeHandlers = useSwipeGesture({
    onSwipeLeft: () => incrementScore(activeSetIndex, 'pair2', 1),
    onSwipeRight: () => incrementScore(activeSetIndex, 'pair1', 1),
  });

  // Compute maxSets safely for the keyboard hook (tournament may be undefined)
  const _kbRawSets = rawSettings?.numberOfSets || 1;
  const _kbUsesKillGame = _kbRawSets === 2 && !rawSettings?.allowMatchDraws;
  const _kbSetCount = Math.max(1, _kbUsesKillGame ? 3 : _kbRawSets);
  const _kbKillGamePts = _kbUsesKillGame ? (rawSettings?.killGamePoints || 3) : (rawSettings?.killGamePoints ?? 0);
  const _kbHasKillGame = _kbSetCount === 3 && _kbKillGamePts > 0;

  // Keyboard shortcuts for desktop scoring (must be called before any early returns)
  useKeyboardScoring({
    isOpen: !!scoringId,
    activeSetIndex,
    setActiveSetIndex,
    incrementScore,
    maxSets: _kbHasKillGame ? 3 : _kbSetCount,
    onSave: () => saveScoreRef.current(),
  });

  const baseSettings = rawSettings ?? DEFAULT_GROUP_SETTINGS;
  const effectiveSettings = baseSettings;

  const getDesiredGroupCount = (pairCount: number) => {
    return getBalancedGroupCount(pairCount, effectiveSettings.numberOfGroups || 0);
  };

  const getDefaultCourtId = (groupIndex: number) => {
    if (courts.length === 0) return undefined;
    return courts[groupIndex % courts.length].id;
  };

  // If best-of-2 is not draw-enabled, auto-upgrade to best-of-3 with a kill game tiebreaker.
  const groupScoringSettings = useMemo(
    () => normalizeScoringSettings(effectiveSettings),
    [effectiveSettings]
  );
  const configuredSetCount = Math.max(1, groupScoringSettings.numberOfSets || 1);
  const killGamePoints = groupScoringSettings.killGamePoints;
  const hasKillGame = configuredSetCount === 3 && !!killGamePoints && killGamePoints > 0;
  const configuredAdvancersPerGroup = effectiveSettings.pairsAdvancingPerGroup || 1;
  const knockoutAdvancersPerGroup = groups.length === 1
    ? Math.max(2, configuredAdvancersPerGroup)
    : configuredAdvancersPerGroup;
  const minimumTeams = getMinimumTeamsForFormat(tournament?.format);
  const hasKnockoutStage = tournament?.format !== 'round_robin';
  const groupResultsLocked = !!(
    tournament
    && hasKnockoutStage
    && (
      (tournament.knockoutBracket?.slots?.length || 0) > 0
      || allTournamentMatches.some(match => match.stage !== 'group')
    )
  );

  const getScoringSlotCount = () => (hasKillGame ? 3 : configuredSetCount);
  const createEmptySets = () => Array.from({ length: getScoringSlotCount() }, () => emptySet());
  const normalizeSets = (incomingSets: SetScore[]) =>
    Array.from({ length: getScoringSlotCount() }, (_, idx) => {
      const set = incomingSets[idx];
      return set
        ? {
            pair1Points: set.pair1Points ?? 0,
            pair2Points: set.pair2Points ?? 0,
            isComplete: set.isComplete ?? false,
            ...(set.winnerId ? { winnerId: set.winnerId } : {}),
            ...(set.isKillGame ? { isKillGame: set.isKillGame } : {}),
          }
        : emptySet();
    });

  const pairNames = useMemo(() => {
    const m = new Map<string, string>();
    pairs.forEach(p => m.set(p.id, p.teamName));
    return m;
  }, [pairs]);

  // Pre-compute standings for all groups to avoid redundant recalculations in render
  const groupStandingsCache = useMemo(() => {
    const cache = new Map<string, ReturnType<typeof calculateGroupStandings>>();
    const rawByName = new Map<string, ReturnType<typeof calculateGroupStandings>>();
    groups.forEach(group => {
      const ms = getMatchesByGroup(group.id);
      rawByName.set(group.name, calculateGroupStandings(group.pairIds, ms, pairNames, knockoutAdvancersPerGroup));
    });
    const groupNames = groups.map(group => group.name).sort();
    const markedByName = markWildcardQualification(rawByName, groupNames, knockoutAdvancersPerGroup, {
      wildcardAdvancers: effectiveSettings.wildcardAdvancers,
      qualifiedTeamsCount: effectiveSettings.qualifiedTeamsCount,
    });
    groups.forEach(group => {
      cache.set(group.id, markedByName.get(group.name) || rawByName.get(group.name) || []);
    });
    return cache;
  }, [effectiveSettings.qualifiedTeamsCount, effectiveSettings.wildcardAdvancers, groups, pairNames, knockoutAdvancersPerGroup, getMatchesByGroup]);

  // Qualification badges (main / plate / eliminated) and unresolved ties, derived with the same split the knockout uses.
  const qualification = useMemo(() => {
    if (!tournament || tournament.format === 'round_robin' || groups.length === 0) return null;
    const names = groups.map(group => group.name).sort();
    const byName = new Map(groups.map(group => [group.name, groupStandingsCache.get(group.id) ?? []]));
    const badges = getQualificationBadges(tournament, byName, names, knockoutAdvancersPerGroup, {
      wildcardAdvancers: effectiveSettings.wildcardAdvancers,
      qualifiedTeamsCount: effectiveSettings.qualifiedTeamsCount,
      excludePairIds: getWithdrawnPairIds(pairs),
      placementPlayoffType: effectiveSettings.placementPlayoffType,
    });
    const plate = getPlateGenerationSettings(tournament);
    const completeGroupNames = new Set(
      groups
        .filter(group => {
          const ms = getMatchesByGroup(group.id);
          return ms.length > 0 && ms.every(m => m.status === 'completed' || m.status === 'forfeit');
        })
        .map(group => group.name)
    );
    const cutTies = getCutLineTies(byName, knockoutAdvancersPerGroup, plate.enabled ? plate.maxRank : undefined)
      .filter(tie => completeGroupNames.has(tie.groupName));
    return { badges, cutTies, completeGroupNames };
  }, [tournament, groups, groupStandingsCache, knockoutAdvancersPerGroup, effectiveSettings.wildcardAdvancers, effectiveSettings.qualifiedTeamsCount, effectiveSettings.placementPlayoffType, pairs, getMatchesByGroup]);

  const handleAutoGenerate = () => {
    if (!tid) return;
    const ids = competingPairs.map(p => p.id);
    const ng = getDesiredGroupCount(ids.length);
    const dist = distributeIntoGroups(ids, ng);
    const newGroups = createGroups(tid, dist);
    const groupCourtMap = new Map<string, string | undefined>();
    newGroups.forEach((g, idx) => {
      groupCourtMap.set(g.id, getDefaultCourtId(idx));
    });
    const allM = newGroups.flatMap(g =>
      generateRoundRobinMatches(tid, g.id, g.pairIds).map(m => ({
        ...m,
        courtId: groupCourtMap.get(g.id),
      }))
    );
    addMatches(allM);
    const updated = newGroups.map(g => ({
      ...g,
      courtId: groupCourtMap.get(g.id),
      matchIds: allM.filter(m => m.groupId === g.id).map(m => m.id),
    }));
    addGroups(updated);
    addToast({ type: 'success', message: `${ng} groups generated with ${allM.length} matches` });
  };

  const handleStartManual = () => {
    const count = getDesiredGroupCount(competingPairs.length);
    const newGroups = Array.from({ length: count }, (_, i) => ({
      id: uuidv4(),
      name: String.fromCharCode(65 + i),
      pairIds: [] as string[],
      courtId: getDefaultCourtId(i),
    }));
    setManualGroups(newGroups);
    setAssignments({});
    setAssignMode('manual');
  };

  const handleAssign = (pairId: string, groupId: string) => {
    setAssignments(prev => {
      if (groupId === '') {
        const copy = { ...prev };
        delete copy[pairId];
        return copy;
      }
      return { ...prev, [pairId]: groupId };
    });
  };

  const handleConfirmManual = () => {
    if (!tid) return;
    // Build group distributions from assignments
    const groupPairMap = new Map<string, string[]>();
    manualGroups.forEach(g => groupPairMap.set(g.id, []));
    Object.entries(assignments).forEach(([pairId, groupId]) => {
      groupPairMap.get(groupId)?.push(pairId);
    });

    const groupDistribution = manualGroups.map(g => groupPairMap.get(g.id) || []);
    const undersizedGroups = groupDistribution
      .map((pairIds, idx) => ({ name: manualGroups[idx]?.name || String.fromCharCode(65 + idx), count: pairIds.length }))
      .filter((group) => group.count < 3);
    if (manualGroups.length > 1 && undersizedGroups.length > 0) {
      addToast({
        type: 'error',
        message: `Avoid 2-team groups: Group ${undersizedGroups[0].name} has ${undersizedGroups[0].count} team${undersizedGroups[0].count === 1 ? '' : 's'}`,
      });
      return;
    }

    const groupNames = manualGroups.map(g => g.name);
    const createdGroups = createGroups(tid, groupDistribution, groupNames);

    // Generate matches for groups with >= 2 pairs
    const allM: ReturnType<typeof generateRoundRobinMatches> = [];
    const updatedGroups = createdGroups.map((g, idx) => {
      const pairIds = g.pairIds;
      const courtId = manualGroups[idx]?.courtId;
      if (pairIds.length >= 2) {
        const matches = generateRoundRobinMatches(tid, g.id, pairIds).map(m => ({ ...m, courtId }));
        allM.push(...matches);
        return { ...g, pairIds, courtId, matchIds: matches.map(m => m.id) };
      }
      return { ...g, pairIds, courtId, matchIds: [] };
    });
    addMatches(allM);
    addGroups(updatedGroups);
    setAssignMode('auto');
    setManualGroups([]);
    addToast({ type: 'success', message: `Groups assigned with ${allM.length} matches generated` });
  };

  const handleManualGroupCourtChange = (groupId: string, courtId: string) => {
    setManualGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, courtId } : g)));
  };

  const handleGroupCourtChange = (groupId: string, courtId: string) => {
    updateGroupCourt(groupId, courtId);
    const ms = getMatchesByGroup(groupId);
    ms.forEach((m) => assignCourt(m.id, courtId));
    addToast({ type: 'info', message: 'Group court updated' });
  };

  const renderCourtSelector = (groupId: string, selectedCourtId?: string) => {
    if (courts.length === 0) return null;
    return (
      <select
        value={selectedCourtId || ''}
        onChange={(e) => handleGroupCourtChange(groupId, e.target.value)}
        aria-label="Court for this group"
        className="min-h-10 w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 sm:w-auto sm:text-sm dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-primary-900/40"
      >
        <option value="" disabled>Select court</option>
        {courts.map((court) => (
          <option key={court.id} value={court.id}>{court.name}</option>
        ))}
      </select>
    );
  };

  const allAssigned = competingPairs.every(p => assignments[p.id]);
  const groupOrder = new Map(groups.map((group, index) => [group.id, index]));

  const getNextPlayableMatchId = (excludeId?: string) => groups
    .flatMap(group => getMatchesByGroup(group.id))
    .filter(match => match.id !== excludeId)
    .filter(isPlayableGroupMatch)
    .sort((a, b) => compareScheduledMatches(a, b, groupOrder))[0]?.id;

  const openScoring = (mid: string) => {
    const m = getMatch(mid);
    if (groupResultsLocked) {
      addToast({ type: 'error', message: 'Group-stage results are locked after knockout has been generated' });
      return;
    }
    const safeSets = m ? ensureArray(m.score.sets) : [];
    const nextSets = m && safeSets.length > 0 ? normalizeSets(safeSets) : createEmptySets();
    setSets(nextSets);
    setInitialScoringSets(nextSets.map(set => ({ ...set })));
    let currentMatch = m;
    if (m?.status === 'scheduled') {
      const result = startMatch(mid);
      if (!result.ok) {
        setScoreErrors([result.message]);
        addToast({ type: 'error', message: result.message });
        return;
      }
      currentMatch = result.nextMatch || getMatch(mid) || m;
    }
    setScoringBaseRevision(currentMatch ? getMatchScoreRevision(currentMatch) : null);
    markEditing(mid);
    setActiveSetIndex(0);
    setScoreErrors([]);
    setScoringId(mid);
  };

  const closeScoring = (force = false) => {
    if (!force && scoringId && JSON.stringify(sets) !== JSON.stringify(initialScoringSets)) {
      setShowDiscardScoreConfirm(true);
      return;
    }
    clearEditing(scoringId || '');
    setScoreErrors([]);
    setScoringId(null);
    setScoringBaseRevision(null);
    setInitialScoringSets([]);
    setShowDiscardScoreConfirm(false);
  };

  const saveScore = (options?: { openNext?: boolean }) => {
    if (!scoringId || !tournament) return;
    const m = getMatch(scoringId);
    if (!m) return;
    if (scoringBaseRevision && getMatchScoreRevision(m) !== scoringBaseRevision) {
      setScoreErrors(['This match changed on another device. Close and reopen the score entry before saving.']);
      return;
    }

    // Validate before saving (use groupScoringSettings which includes kill game auto-upgrade)
    const validation = validateMatchSets(sets, groupScoringSettings);
    if (!validation.valid) {
      setScoreErrors(validation.errors);
      return;
    }
    setScoreErrors([]);

    const score = calculateMatchScore(sets, m.pair1Id, m.pair2Id, groupScoringSettings);
    if (!score.isComplete) {
      setScoreErrors([incompleteMatchMessage(groupScoringSettings)]);
      return;
    }

    // Clear editing BEFORE store update so the subscription doesn't false-flag our own save
    const nextMatchId = options?.openNext ? getNextPlayableMatchId(scoringId) : undefined;
    clearEditing(scoringId);
    const result = completeMatch(scoringId, score, { expectedRevision: scoringBaseRevision });
    if (!result.ok) {
      markEditing(scoringId);
      setScoreErrors([result.message]);
      addToast({ type: 'error', message: result.message });
      return;
    }
    addToast({ type: 'success', message: 'Match completed' });
    // Notification handled by useMatchNotifications hook (avoids duplicates)
    setScoringId(null);
    setScoringBaseRevision(null);
    setInitialScoringSets([]);
    if (nextMatchId) {
      setTimeout(() => openScoring(nextMatchId), 0);
    }
  };
  useEffect(() => {
    saveScoreRef.current = () => saveScore();
  });

  if (!tid || !tournament) return null;

  const allDone = groups.length > 0 && groups.every(g => {
    const ms = getMatchesByGroup(g.id);
    return ms.length > 0 && ms.every(m => m.status === 'completed' || m.status === 'forfeit');
  });
  const showDrawColumn = !!groupScoringSettings.allowMatchDraws;
  const renderStatusBadges = (standing: { pairId: string; tieUnresolved?: boolean }, groupName: string) => {
    const badge: QualificationBadge | undefined = qualification?.badges.get(standing.pairId);
    const showTie = !!standing.tieUnresolved && !!qualification?.completeGroupNames.has(groupName);
    if (!badge && !showTie) return null;
    return (
      <span className="mt-1 flex flex-wrap items-center gap-1">
        {badge && (
          <Badge variant={badge.status === 'main' ? 'success' : badge.status === 'plate' ? 'info' : 'default'} size="sm">
            {badge.label}
          </Badge>
        )}
        {showTie && <Badge variant="warning" size="sm"><AlertTriangle size={10} aria-hidden="true" /> Tied – decide manually</Badge>}
      </span>
    );
  };
  const baseQualifiedPairCount = groups.reduce((sum, group) => sum + Math.min(knockoutAdvancersPerGroup, group.pairIds.length), 0);
  const maxQualifiedPairCount = groups.reduce((sum, group) => sum + group.pairIds.length, 0);
  const qualifiedPairCount = effectiveSettings.qualifiedTeamsCount
    ? Math.min(effectiveSettings.qualifiedTeamsCount, maxQualifiedPairCount)
    : baseQualifiedPairCount;
  const canGenerateKnockout = hasKnockoutStage && allDone && qualifiedPairCount >= 2;

  const totalGroupMatches = groups.reduce((sum, g) => sum + getMatchesByGroup(g.id).length, 0);
  const completedGroupMatches = groups.reduce(
    (sum, g) => sum + getMatchesByGroup(g.id).filter(m => m.status === 'completed' || m.status === 'forfeit').length,
    0
  );
  const nextPlayableMatchId = groups
    .flatMap(group => getMatchesByGroup(group.id))
    .filter(isPlayableGroupMatch)
    .sort((a, b) => compareScheduledMatches(a, b, groupOrder))[0]?.id;

  const renderOverviewNextMatch = (match: Match | undefined) => {
    if (!match) return null;

    const pair1 = getPair(match.pair1Id);
    const pair2 = getPair(match.pair2Id);
    const courtName = match.courtId ? courts.find(court => court.id === match.courtId)?.name : undefined;
    const scheduleLabel = formatMatchSchedule(match.scheduledTime, courtName);
    const scoreLine = formatMatchScoreLine(match.score.sets);
    const hasScoreLine = scoreLine !== 'vs';
    const isStageNext = match.id === nextPlayableMatchId;
    const isLive = match.status === 'in_progress';

    return (
      <div className={`mt-4 rounded-xl border p-3 ${
        isStageNext
          ? 'border-primary-300 bg-primary-50/80 shadow-sm ring-1 ring-primary-200 dark:border-primary-700/70 dark:bg-primary-900/20 dark:ring-primary-800/70'
          : 'border-slate-100 bg-slate-50/70 dark:border-slate-700/70 dark:bg-slate-900/30'
      }`}>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 gap-3">
            <div className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
              isStageNext
                ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/50 dark:text-primary-300'
                : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
            }`}>
              <Clock size={18} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={isLive ? 'live' : isStageNext ? 'info' : 'default'} size="sm">
                  {isLive ? 'Live' : isStageNext ? 'Up next' : 'Next'}
                </Badge>
                {scheduleLabel && (
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">{scheduleLabel}</span>
                )}
              </div>
              <div className="mt-2 min-w-0 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <div title={pair1?.teamName} className={`line-clamp-2 break-words ${match.score.winnerId === match.pair1Id ? 'text-green-700 dark:text-green-400' : ''}`}>
                  {pair1?.teamName || 'Team 1'}
                </div>
                <div className="my-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-400" aria-hidden="true">vs</div>
                <div title={pair2?.teamName} className={`line-clamp-2 break-words ${match.score.winnerId === match.pair2Id ? 'text-green-700 dark:text-green-400' : ''}`}>
                  {pair2?.teamName || 'Team 2'}
                </div>
              </div>
              {hasScoreLine && (
                <div className="mt-2 text-xs font-mono text-slate-500 dark:text-slate-400">{scoreLine}</div>
              )}
            </div>
          </div>
          {canEditScores && !groupResultsLocked ? (
            <Button
              variant={isLive ? 'success' : 'secondary'}
              className="w-full sm:w-auto"
              aria-label={`${isLive ? 'Continue scoring' : 'Score'} ${pair1?.teamName || 'Team 1'} vs ${pair2?.teamName || 'Team 2'}`}
              onClick={() => openScoring(match.id)}
            >
              <Play size={16} /> {isLive ? 'Continue' : 'Score'}
            </Button>
          ) : (
            <Badge variant="info" size="sm" className="self-start sm:self-center">
              <Eye size={12} /> {groupResultsLocked ? 'Locked' : isLive ? 'In Progress' : 'Pending'}
            </Badge>
          )}
        </div>
      </div>
    );
  };

  // Check if kill game should be shown (sets tied 1-1)
  const getShowKillGame = () => {
    if (!hasKillGame || sets.length < 3) return false;
    const firstWinner = getSetWinner(sets[0], groupScoringSettings, 0);
    const secondWinner = getSetWinner(sets[1], groupScoringSettings, 1);
    return !!firstWinner && !!secondWinner && firstWinner !== secondWinner;
  };
  const showKillGame = getShowKillGame();

  if (groups.length === 0) {
    if (!canManageGroups) {
      return (
        <div className="space-y-6">
          <PageHeader
            eyebrow="Group Stage"
            title="Groups Not Ready"
            description="An owner, admin, or editor needs to generate groups before scorekeepers can enter match results."
            icon={Grid3X3}
            meta={<HeaderChip>{competingPairs.length} pairs ready</HeaderChip>}
          />
          <EmptyState
            icon={Grid3X3}
            title="Waiting for groups"
            description="Once groups and matches are generated, score entry will be available here."
          />
        </div>
      );
    }

    // Check if we're in manual assignment mode
    if (assignMode === 'manual' && manualGroups.length > 0) {
      return (
        <div className="space-y-6">
          <PageHeader
            eyebrow="Group Stage"
            title="Manual Group Assignment"
            description="Assign each team to a group and court before generating round-robin matches."
            icon={Grid3X3}
            meta={<HeaderChip>{Object.keys(assignments).length}/{competingPairs.length} teams assigned</HeaderChip>}
          />

          <Card>
            <CardHeader title="Assign Teams to Groups" subtitle={`${Object.keys(assignments).length}/${competingPairs.length} teams assigned`} />
            {courts.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2 mb-4">
                {manualGroups.map((g) => (
                  <div key={g.id} className="flex items-center gap-2 p-2 rounded-lg border border-slate-100 dark:border-slate-700">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 min-w-[56px]">Group {g.name}</span>
                    <select
                      value={g.courtId || ''}
                      onChange={(e) => handleManualGroupCourtChange(g.id, e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs bg-white dark:bg-slate-800 dark:text-slate-100 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 outline-none"
                    >
                      <option value="" disabled>Select court</option>
                      {courts.map((court) => (
                        <option key={court.id} value={court.id}>{court.name}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-2">
              {competingPairs.map(pair => (
                <div key={pair.id} className="flex items-center gap-3 p-3 rounded-lg border border-slate-100 dark:border-slate-700">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{pair.teamName}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {pair.player1.name} & {pair.player2.name}
                    </div>
                  </div>
                  <select
                    value={assignments[pair.id] || ''}
                    onChange={(e) => handleAssign(pair.id, e.target.value)}
                    className="min-h-11 rounded-lg border border-slate-200 dark:border-slate-600 px-3 py-2 text-base sm:text-sm bg-white dark:bg-slate-800 dark:text-slate-100 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 outline-none"
                  >
                    <option value="">Select group...</option>
                    {manualGroups.map(g => (
                      <option key={g.id} value={g.id}>Group {g.name}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:gap-3">
              <Button onClick={handleConfirmManual} disabled={!allAssigned} size="lg">
                <CheckCircle size={16} /> Confirm & Generate Matches
              </Button>
              <Button variant="ghost" onClick={() => { setAssignMode('auto'); setManualGroups([]); }}>Cancel</Button>
            </div>
            {!allAssigned && (
              <p className="text-xs text-amber-600 dark:text-amber-400 mt-2">
                Assign all teams before generating matches
              </p>
            )}
          </Card>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Group Stage"
          title="Generate Groups"
          description="Create balanced group-stage matches once enough pairs are registered."
          icon={Grid3X3}
          meta={<HeaderChip>{competingPairs.length} pairs ready</HeaderChip>}
        />
        {competingPairs.length < minimumTeams ? (
          <EmptyState icon={Grid3X3} title="Not enough pairs" description={`You need at least ${minimumTeams} pairs to generate this stage.`} />
        ) : (
          <Card className="text-center py-10">
            <p className="text-slate-600 dark:text-slate-400 mb-2">{competingPairs.length} pairs ready to be divided into groups</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Using {getDesiredGroupCount(competingPairs.length)} balanced group{getDesiredGroupCount(competingPairs.length) === 1 ? '' : 's'} with no 2-team groups where possible
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button onClick={() => setConfirmAction({
                action: handleAutoGenerate,
                title: 'Auto Generate Groups',
                message: `This will randomly distribute ${competingPairs.length} pairs into ${getDesiredGroupCount(competingPairs.length)} group${getDesiredGroupCount(competingPairs.length) === 1 ? '' : 's'} and generate all round-robin matches. Continue?`,
              })} size="lg"><Grid3X3 size={18} /> Auto Generate Groups</Button>
              <Button onClick={handleStartManual} size="lg" variant="secondary"><Users size={18} /> Manual Assignment</Button>
            </div>
          </Card>
        )}

        {/* ConfirmDialog must render here — otherwise it's unreachable due to early return */}
        <ConfirmDialog
          isOpen={!!confirmAction}
          title={confirmAction?.title || ''}
          message={confirmAction?.message || ''}
          confirmLabel="Continue"
          variant="warning"
          onConfirm={() => { confirmAction?.action(); setConfirmAction(null); }}
          onCancel={() => setConfirmAction(null)}
        />
      </div>
    );
  }

  const scoringMatch = scoringId ? getMatch(scoringId) : null;
  const scoreConflictWarning = scoringMatch && scoringBaseRevision && getMatchScoreRevision(scoringMatch) !== scoringBaseRevision
    ? 'This match changed on another device. Close and reopen the score entry before saving.'
    : undefined;
  const nextScoringMatchId = scoringId ? getNextPlayableMatchId(scoringId) : undefined;

  return (
    <div className="space-y-6">
      {/* Conflict Banner */}
      <ConflictBanner conflicts={conflicts} onResolve={resolveConflict} onDismiss={dismissConflict} />

      <PageHeader
        eyebrow="Group Stage"
        title="Group Stage"
        description="Manage group standings, match scoring, and court assignments."
        icon={Grid3X3}
        meta={<HeaderChip>{completedGroupMatches}/{totalGroupMatches} matches completed</HeaderChip>}
        actions={hasKnockoutStage && canManageKnockout ? (
          <div className="w-full sm:w-auto sm:text-right">
          <Button
            className="w-full sm:w-auto"
            variant="success"
            onClick={() => setConfirmAction({
              action: () => {
                setStatus(tid, 'knockout');
                navigate(`/tournament/${tid}/knockout`);
              },
              title: 'Advance to Knockout Stage',
              message: 'This will move the tournament to the knockout stage. Group stage results will be locked. Continue?',
            })}
            disabled={!canGenerateKnockout}
          >
            Advance to Knockout →
          </Button>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {qualifiedPairCount < 2
              ? 'Need at least 2 qualified teams. Increase teams advancing in Setup.'
              : `${completedGroupMatches}/${totalGroupMatches} matches completed`}
          </p>
          </div>
        ) : undefined}
      />

      <HorizontalScroller label="Group tabs" innerClassName="flex gap-2 py-0.5" fadeFrom="from-slate-50">
        {[{ id: 'overview', label: 'Overview' }, ...groups.map(g => ({ id: g.id, label: `Group ${g.name}` }))].map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-pressed={activeTab === tab.id}
            onClick={() => setActiveTab(tab.id)}
            className={`inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-lg border px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${activeTab === tab.id ? 'border-primary-300 bg-primary-50 text-primary-800 dark:border-primary-700 dark:bg-primary-900/40 dark:text-primary-300' : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'}`}
          >
            {tab.label}
          </button>
        ))}
      </HorizontalScroller>

      {qualification && qualification.cutTies.length > 0 && (
        <div role="alert" className="flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" data-testid="cut-line-tie-warning">
          <AlertTriangle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <div>
            <div className="font-bold">A tie decides who qualifies</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {qualification.cutTies.map((tie) => (
                <li key={`${tie.groupName}-${tie.rank}`}>
                  Group {tie.groupName}: {tie.teamNames.join(', ')} are level after every tiebreak and straddle the {tie.cut === 'main' ? 'main knockout' : `${tournament ? getPlateLabel(tournament) : 'Plate'}`} cut line. Decide this manually (for example a play-off) before generating the knockout.
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {activeTab === 'overview' ? (
        <div className="grid gap-6 lg:grid-cols-2">
          {groups.map(group => {
            const ms = getMatchesByGroup(group.id);
            const st = groupStandingsCache.get(group.id) ?? [];
            const groupNextMatch = ms
              .filter(isPlayableGroupMatch)
              .sort((a, b) => compareScheduledMatches(a, b, groupOrder))[0];
            return (
              <Card key={group.id}>
                <CardHeader
                  title={`Group ${group.name}`}
                  subtitle={`${ms.filter(m=>m.status==='completed').length}/${ms.length} matches`}
                  action={canManageCourts ? renderCourtSelector(group.id, group.courtId) : undefined}
                />
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-slate-100 dark:border-slate-700">
                    <th className="text-left py-2 px-2 font-medium text-slate-500 dark:text-slate-400">#</th>
                    <th className="text-left py-2 px-2 font-medium text-slate-500 dark:text-slate-400">Team</th>
                    <th className="text-center py-2 px-1 font-medium text-slate-500 dark:text-slate-400">W</th>
                    {showDrawColumn && <th className="text-center py-2 px-1 font-medium text-slate-500 dark:text-slate-400">D</th>}
                    <th className="text-center py-2 px-1 font-medium text-slate-500 dark:text-slate-400">L</th>
                    <th className="text-center py-2 px-1 font-medium text-slate-500 dark:text-slate-400">PD</th>
                  </tr></thead>
                  <tbody>{st.map(s => (
                    <tr key={s.pairId} className={`border-b border-slate-50 transition-colors hover:bg-slate-50/70 dark:border-slate-700/50 dark:hover:bg-slate-800/40 ${s.qualified ? 'bg-green-50/50 dark:bg-green-900/20' : ''}`}>
                      <td className="py-2 px-2 text-slate-700 dark:text-slate-300">{s.rank}</td>
                      <td className="max-w-0 px-2 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                        <span title={s.teamName} className="block truncate">{s.teamName}</span>
                        {renderStatusBadges(s, group.name)}
                      </td>
                      <td className="py-2 px-1 text-center text-green-600 dark:text-green-400 font-medium">{s.wins}</td>
                      {showDrawColumn && <td className="py-2 px-1 text-center text-amber-600 dark:text-amber-400">{s.draws || 0}</td>}
                      <td className="py-2 px-1 text-center text-red-500 dark:text-red-400">{s.losses}</td>
                      <td className="py-2 px-1 text-center text-slate-700 dark:text-slate-300">{s.pointDifference > 0 ? '+' : ''}{s.pointDifference}</td>
                    </tr>
                  ))}</tbody>
                </table>
                {renderOverviewNextMatch(groupNextMatch)}
              </Card>
            );
          })}
        </div>
      ) : (() => {
        const group = groups.find(g => g.id === activeTab);
        if (!group) return null;
        const ms = getMatchesByGroup(group.id);
        const st = groupStandingsCache.get(group.id) ?? [];
        const rounds = [...new Set(ms.map(m => m.round || 1))].sort((a, b) => a - b);
        return (
          <div className="space-y-6">
            <Card padding={false}>
              <div className="p-5 pb-3">
                <CardHeader title={`Group ${group.name} Standings`} action={canManageCourts ? renderCourtSelector(group.id, group.courtId) : undefined} />
              </div>
              <ScrollableTable>
                <table className="w-full text-sm">
                  <thead><tr className="border-y border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50">
                    <th className="text-left py-2.5 px-2 sm:px-3 font-medium text-slate-500 dark:text-slate-400">#</th>
                    <th className="text-left py-2.5 px-2 sm:px-3 font-medium text-slate-500 dark:text-slate-400">Team</th>
                    <th className="text-center py-2.5 px-1 sm:px-2 font-medium text-slate-500 dark:text-slate-400">P</th>
                    <th className="text-center py-2.5 px-1 sm:px-2 font-medium text-slate-500 dark:text-slate-400">W</th>
                    {showDrawColumn && <th className="text-center py-2.5 px-1 sm:px-2 font-medium text-slate-500 dark:text-slate-400">D</th>}
                    <th className="text-center py-2.5 px-1 sm:px-2 font-medium text-slate-500 dark:text-slate-400">L</th>
                    <th className="text-center py-2.5 px-1 sm:px-2 font-medium text-slate-500 dark:text-slate-400">Sets</th>
                    <th className="text-center py-2.5 px-1 sm:px-2 font-medium text-slate-500 dark:text-slate-400">PD</th>
                  </tr></thead>
                  <tbody>{st.map(s => (
                    <tr key={s.pairId} className={`border-b border-slate-50 transition-colors hover:bg-slate-50/70 dark:border-slate-700/50 dark:hover:bg-slate-800/40 ${s.qualified ? 'bg-green-50/50 dark:bg-green-900/20' : ''}`}>
                      <td className="py-2.5 px-3"><span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${s.qualified ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400'}`}>{s.rank}</span></td>
                      <td className="min-w-[7.5rem] px-2 py-2.5 sm:px-3 font-medium text-slate-900 dark:text-slate-100">
                        <span title={s.teamName} className="line-clamp-2 break-words">{s.teamName}</span>
                        {renderStatusBadges(s, group.name)}
                      </td>
                      <td className="py-2.5 px-1 sm:px-2 text-center text-slate-700 dark:text-slate-300">{s.played}</td>
                      <td className="py-2.5 px-1 sm:px-2 text-center font-medium text-green-600 dark:text-green-400">{s.wins}</td>
                      {showDrawColumn && <td className="py-2.5 px-1 sm:px-2 text-center text-amber-600 dark:text-amber-400">{s.draws || 0}</td>}
                      <td className="py-2.5 px-1 sm:px-2 text-center text-red-500 dark:text-red-400">{s.losses}</td>
                      <td className="py-2.5 px-1 sm:px-2 text-center text-slate-700 dark:text-slate-300">{s.setsWon}-{s.setsLost}</td>
                      <td className="py-2.5 px-1 sm:px-2 text-center text-slate-700 dark:text-slate-300">{s.pointDifference > 0 ? '+' : ''}{s.pointDifference}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </ScrollableTable>
            </Card>
            <Card>
              <CardHeader title="Matches" />
              {rounds.map(round => (
                <div key={round} className="mb-4">
                  <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Round {round}</h4>
                  <div className="space-y-2">
                    {ms.filter(m => (m.round || 1) === round).map(match => {
                      const a = getPair(match.pair1Id); const b = getPair(match.pair2Id);
                      const scheduleLabel = formatMatchSchedule(match.scheduledTime, match.courtId ? courts.find(court => court.id === match.courtId)?.name : undefined);
                      return (
                        <div key={match.id} className="flex items-stretch gap-3 rounded-lg border border-slate-200 p-3 hover:border-slate-300 dark:border-slate-700 dark:hover:border-slate-600">
                          <div className="flex min-w-0 flex-1 flex-col justify-center">
                            <div title={a?.teamName} className={`line-clamp-2 break-words text-sm font-semibold ${match.score.winnerId === match.pair1Id ? 'text-green-700 dark:text-green-400' : 'text-slate-900 dark:text-slate-100'}`}>{a?.teamName || '?'}</div>
                            <div className="my-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-400" aria-hidden="true">vs</div>
                            <div title={b?.teamName} className={`line-clamp-2 break-words text-sm font-semibold ${match.score.winnerId === match.pair2Id ? 'text-green-700 dark:text-green-400' : 'text-slate-900 dark:text-slate-100'}`}>{b?.teamName || '?'}</div>
                            {scheduleLabel && <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">{scheduleLabel}</div>}
                          </div>
                          {match.status === 'completed' ? (
                            <div className="flex w-28 shrink-0 flex-col items-end justify-center gap-1.5 text-right">
                              <div className="font-mono text-sm font-semibold text-slate-800 dark:text-slate-200">{formatMatchScoreLine(match.score.sets)}</div>
                              <Badge variant="success" size="sm"><CheckCircle size={12} /> Done</Badge>
                              {canEditScores && !groupResultsLocked && (
                                <Button size="sm" variant="secondary" className="w-full" onClick={() => openScoring(match.id)}>
                                  Edit Score
                                </Button>
                              )}
                            </div>
                          ) : (
                            <div className="flex w-28 shrink-0 flex-col items-end justify-center gap-1.5 text-right">
                              {ensureArray(match.score.sets).length > 0 && (
                                <div className="font-mono text-sm font-semibold text-slate-700 dark:text-slate-300">{formatMatchScoreLine(match.score.sets)}</div>
                              )}
                              {canEditScores && !groupResultsLocked ? (
                                <Button variant={match.status === 'in_progress' ? 'success' : 'secondary'} className="w-full" onClick={() => openScoring(match.id)}>
                                  <Play size={16} /> {match.status === 'in_progress' ? 'Continue' : 'Score'}
                                </Button>
                              ) : (
                                <Badge variant="info" size="sm"><Eye size={12} /> {groupResultsLocked ? 'Locked' : match.status === 'in_progress' ? 'In Progress' : 'Pending'}</Badge>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </Card>
          </div>
        );
      })()}

      <ScoringModal
        isOpen={!!scoringId}
        onClose={() => closeScoring()}
        pair1Name={scoringMatch ? getPair(scoringMatch.pair1Id)?.teamName ?? 'Team 1' : 'Team 1'}
        pair2Name={scoringMatch ? getPair(scoringMatch.pair2Id)?.teamName ?? 'Team 2' : 'Team 2'}
        sets={sets}
        setSets={setSets}
        hasKillGame={hasKillGame}
        killGamePoints={killGamePoints}
        configuredSetCount={configuredSetCount}
        showKillGame={showKillGame}
        activeSetIndex={activeSetIndex}
        setActiveSetIndex={setActiveSetIndex}
        incrementScore={incrementScore}
        onSave={() => saveScore()}
        onSaveAndNext={nextScoringMatchId ? () => saveScore({ openNext: true }) : undefined}
        hasNextMatch={!!nextScoringMatchId}
        scoreErrors={scoreErrors}
        conflictWarning={scoreConflictWarning}
        saveDisabled={!!scoreConflictWarning}
        swipeHandlers={swipeHandlers}
      />

      <ConfirmDialog
        isOpen={showDiscardScoreConfirm}
        title="Discard unsaved score?"
        message="You have score changes that have not been saved. Discard them and close the score entry?"
        confirmLabel="Discard"
        variant="warning"
        onConfirm={() => closeScoring(true)}
        onCancel={() => setShowDiscardScoreConfirm(false)}
      />

      {/* Confirm Dialog */}
      <ConfirmDialog
        isOpen={!!confirmAction}
        title={confirmAction?.title || ''}
        message={confirmAction?.message || ''}
        confirmLabel="Continue"
        variant="warning"
        onConfirm={() => { confirmAction?.action(); setConfirmAction(null); }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}

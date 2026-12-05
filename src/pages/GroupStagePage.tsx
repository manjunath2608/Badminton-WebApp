import { hasLiveDraw } from '../utils/liveKnockout';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useCourtStore } from '../stores/courtStore';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { EmptyState } from '../components/common/EmptyState';
import { ScrollableTable } from '../components/common/ScrollableTable';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { Grid3X3, Play, CheckCircle, Users, Eye, Clock, AlertTriangle } from 'lucide-react';
import { PageContainer, SectionCard, SegmentedTabs } from '../components/layout/index';
import { ScoringModal } from '../components/ScoringModal';
import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { useKeyboardScoring } from '../hooks/useKeyboardScoring';
import { useSwipeGesture } from '../hooks/useSwipeGesture';
import { useConflictDetection } from '../hooks/useConflictDetection';
import { ConflictBanner } from '../components/ConflictBanner';
import { useToastStore } from '../stores/toastStore';
import { useUnstartAbandonedScoring } from '../hooks/useUnstartAbandonedScoring';
import { usePermissions } from '../hooks/usePermissions';
import { distributeIntoGroups, generateRoundRobinMatches, getBalancedGroupCount } from '../utils/algorithms/roundRobinGenerator';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { calculateMatchScore, getSetWinner, normalizeScoringSettings, usesKillGameFormat } from '../utils/scoring/badmintonRules';
import { validateMatchSets } from '../utils/scoring/matchValidation';
import { incompleteMatchMessage } from '../utils/scoring/scoreMessages';
import { formatMatchSchedule, formatMatchScoreLine } from '../utils/formatters';
import { Match, SetScore, TournamentSettings } from '../types';
import { ensureArray } from '../utils/firebaseSanitize';
import { getMatchScoreRevision } from '../utils/scoreRevision';
import { getMinimumTeamsForFormat } from '../utils/tournamentFormats';
import { getCompetingPairs, removeWithdrawnFromStandings } from '../utils/tournamentEligibility';
import { getGroupStageProgress } from '../utils/tournamentStageGates';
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

/** Every real (non-bye) match of the group has a result: only then are qualification badges final. */
const isGroupPlayedOut = (matches: Match[]) => {
  const playable = matches.filter((match) => !match.isBye);
  return playable.length > 0 && playable.every((match) => match.status === 'completed' || match.status === 'forfeit');
};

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
  const [searchParams, setSearchParams] = useSearchParams();
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const setStatus = useTournamentStore((s) => s.setTournamentStatus);
  const { getGroupsByTournament, createGroups, updateGroupCourt } = useGroupStore();
  const addGroups = useGroupStore((s) => s.addGroups);
  const { addMatches, getMatchesByGroup, getMatchesByTournament, startMatch, unstartMatch, completeMatch, saveMatchProgress, getMatch, assignCourt } = useMatchStore();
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
  // The match this score entry started itself (tapping Score on a scheduled match starts it).
  const autoStartedMatchId = useRef<string | null>(null);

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

  // Scoring rules for this tournament, normalised ONCE (also feeds the keyboard hook below).
  // Only a stored "2 games, no draws" format has a kill game: a best of 3 never does, even when
  // stale killGamePoints is still stored. See normalizeScoringSettings.
  const baseSettings = rawSettings ?? DEFAULT_GROUP_SETTINGS;
  const effectiveSettings = baseSettings;
  const groupScoringSettings = useMemo(
    () => normalizeScoringSettings(effectiveSettings),
    [effectiveSettings]
  );
  const configuredSetCount = Math.max(1, groupScoringSettings.numberOfSets || 1);
  const hasKillGame = usesKillGameFormat(groupScoringSettings);
  const killGamePoints = hasKillGame ? groupScoringSettings.killGamePoints : undefined;

  // Keyboard shortcuts for desktop scoring (must be called before any early returns)
  useKeyboardScoring({
    isOpen: !!scoringId,
    activeSetIndex,
    setActiveSetIndex,
    incrementScore,
    maxSets: hasKillGame ? 3 : configuredSetCount,
    onSave: () => saveScoreRef.current(),
  });

  const getDesiredGroupCount = (pairCount: number) => {
    return getBalancedGroupCount(pairCount, effectiveSettings.numberOfGroups || 0);
  };

  const getDefaultCourtId = (groupIndex: number) => {
    if (courts.length === 0) return undefined;
    // "Court 2" before "Court 10": the store sorts names as plain text, which would put Court 10 second.
    const ordered = [...courts].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    return ordered[groupIndex % ordered.length].id;
  };

  const configuredAdvancersPerGroup = effectiveSettings.pairsAdvancingPerGroup || 1;
  const knockoutAdvancersPerGroup = groups.length === 1
    ? Math.max(2, configuredAdvancersPerGroup)
    : configuredAdvancersPerGroup;
  const minimumTeams = getMinimumTeamsForFormat(tournament?.format);
  const hasKnockoutStage = tournament?.format !== 'round_robin';
  const groupResultsLocked = (m: Match | undefined) => !!(
    tournament
    && hasKnockoutStage
    && (
      (tournament.knockoutBracket?.slots?.length || 0) > 0
      || !!tournament.finalPoolMatchIds?.length
      || allTournamentMatches.some(match => match.stage !== 'group' && (!match.earlyGroupIds || (!!m?.groupId && (m.status === 'completed' || m.status === 'forfeit') && match.earlyGroupIds.includes(m.groupId))))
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
  const withdrawnPairIds = useMemo(() => getWithdrawnPairIds(pairs), [pairs]);
  // `groups` / `pairs` are fresh arrays on every render, which is what makes this recompute after a score
  // is saved (getMatchesByGroup is a stable store action); keep them in the deps.
  const { groupStandingsCache, competingStandingsByName } = useMemo(() => {
    const cache = new Map<string, ReturnType<typeof calculateGroupStandings>>();
    // Withdrawn teams are taken out of the ranking (ranks close up, tie flags follow), exactly like the
    // knockout generator does, so what is shown here is what the knockout will use.
    const rawByName = new Map<string, ReturnType<typeof calculateGroupStandings>>();
    const withdrawnRows = new Map<string, ReturnType<typeof calculateGroupStandings>>();
    groups.forEach(group => {
      const ms = getMatchesByGroup(group.id);
      const all = calculateGroupStandings(group.pairIds, ms, pairNames, knockoutAdvancersPerGroup);
      rawByName.set(group.name, removeWithdrawnFromStandings(all, withdrawnPairIds, knockoutAdvancersPerGroup));
      withdrawnRows.set(group.name, all.filter(row => withdrawnPairIds.has(row.pairId)));
    });
    const groupNames = groups.map(group => group.name).sort();
    const markedByName = markWildcardQualification(rawByName, groupNames, knockoutAdvancersPerGroup, {
      wildcardAdvancers: effectiveSettings.wildcardAdvancers,
      qualifiedTeamsCount: effectiveSettings.qualifiedTeamsCount,
    });
    groups.forEach(group => {
      const competing = markedByName.get(group.name) || rawByName.get(group.name) || [];
      // Withdrawn teams stay listed below the real teams (never qualified, no tie flags).
      const withdrawn = (withdrawnRows.get(group.name) ?? []).map((row, idx) => {
        const { tieUnresolved: _tie, tiedWithRank: _tied, ...rest } = row;
        return { ...rest, rank: competing.length + idx + 1, qualified: false };
      });
      cache.set(group.id, [...competing, ...withdrawn]);
    });
    return { groupStandingsCache: cache, competingStandingsByName: markedByName };
  }, [effectiveSettings.qualifiedTeamsCount, effectiveSettings.wildcardAdvancers, groups, pairNames, knockoutAdvancersPerGroup, getMatchesByGroup, withdrawnPairIds]);

  // Qualification badges (main / plate / eliminated) and unresolved ties, derived with the same split the knockout uses.
  const qualification = useMemo(() => {
    if (!tournament || tournament.format === 'round_robin' || groups.length === 0) return null;
    const names = groups.map(group => group.name).sort();
    // Real (non-withdrawn) teams only, so badges and cut-line ties are judged on the same ranking.
    const byName = new Map(groups.map(group => [group.name, competingStandingsByName.get(group.name) ?? []]));
    const badges = getQualificationBadges(tournament, byName, names, knockoutAdvancersPerGroup, {
      wildcardAdvancers: effectiveSettings.wildcardAdvancers,
      qualifiedTeamsCount: effectiveSettings.qualifiedTeamsCount,
      placementPlayoffType: effectiveSettings.placementPlayoffType,
    });
    const plate = getPlateGenerationSettings(tournament);
    const completeGroupNames = new Set(
      groups
        .filter(group => isGroupPlayedOut(getMatchesByGroup(group.id)))
        .map(group => group.name)
    );
    const cutTies = getCutLineTies(byName, knockoutAdvancersPerGroup, plate.enabled ? plate.maxRank : undefined)
      .filter(tie => completeGroupNames.has(tie.groupName));
    // Wildcards / a fixed qualified count compare teams across groups, so those badges wait for every group.
    const crossGroupCut = !!(effectiveSettings.wildcardAdvancers || effectiveSettings.qualifiedTeamsCount);
    const badgeGroupNames = crossGroupCut && completeGroupNames.size < groups.length ? new Set<string>() : completeGroupNames;
    return { badges, cutTies, completeGroupNames, badgeGroupNames };
  }, [tournament, groups, competingStandingsByName, knockoutAdvancersPerGroup, effectiveSettings.wildcardAdvancers, effectiveSettings.qualifiedTeamsCount, effectiveSettings.placementPlayoffType, getMatchesByGroup]);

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
    // Move the group's upcoming matches; a match being played stays on the court it is on.
    getMatchesByGroup(groupId).filter((m) => m.status === 'scheduled').forEach((m) => assignCourt(m.id, courtId));
    addToast({ type: 'info', message: 'Group court updated' });
  };

  const renderCourtSelector = (groupId: string, selectedCourtId?: string) => {
    if (courts.length === 0) return null;
    return (
      <select
        // A court that was removed in Settings reads as "Select court", so the group can be put on a real one.
        value={selectedCourtId && courts.some((court) => court.id === selectedCourtId) ? selectedCourtId : ''}
        onChange={(e) => handleGroupCourtChange(groupId, e.target.value)}
        aria-label="Court for this group"
        className="min-h-11 w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 sm:w-auto sm:text-sm">
        <option value="" disabled>Select court</option>
        {courts.map((court) => (
          <option key={court.id} value={court.id}>{court.name}</option>
        ))}
      </select>
    );
  };

  const allAssigned = competingPairs.every(p => assignments[p.id]);
  const groupOrder = new Map(groups.map((group, index) => [group.id, index]));

  // Save & Next stays on the same group (its court) and only opens a match nobody has started:
  // a live match elsewhere is being scored on another device and must not be opened from here.
  const getNextPlayableMatchId = (currentId: string) => {
    const current = getMatch(currentId);
    if (!current?.groupId) return undefined;
    return getMatchesByGroup(current.groupId)
      .filter(match => match.id !== currentId && match.status === 'scheduled' && !match.isBye)
      .sort((a, b) => compareScheduledMatches(a, b, groupOrder))[0]?.id;
  };

  const openScoring = (mid: string) => {
    const m = getMatch(mid);
    if (groupResultsLocked(m)) {
      addToast({ type: 'error', message: 'Group-stage results are locked after knockout has been generated' });
      return;
    }
    const safeSets = m ? ensureArray(m.score.sets) : [];
    const nextSets = m && safeSets.length > 0 ? normalizeSets(safeSets) : createEmptySets();
    setSets(nextSets);
    setInitialScoringSets(nextSets.map(set => ({ ...set })));
    let currentMatch = m;
    autoStartedMatchId.current = null;
    if (m?.status === 'scheduled') {
      const result = startMatch(mid);
      if (!result.ok) {
        setScoreErrors([result.message]);
        addToast({ type: 'error', message: result.message });
        return;
      }
      currentMatch = result.nextMatch || getMatch(mid) || m;
      autoStartedMatchId.current = mid;
    }
    setScoringBaseRevision(currentMatch ? getMatchScoreRevision(currentMatch) : null);
    markEditing(mid);
    // Resume on the first set that has not been finished (a match saved between sets).
    const firstOpenSet = nextSets.findIndex((set) => !set.isComplete);
    setActiveSetIndex(m?.status === 'in_progress' && firstOpenSet > 0 ? firstOpenSet : 0);
    setScoreErrors([]);
    setScoringId(mid);
  };

  // Left by navigating away or reloading with nothing saved: put the auto-started match back (see the hook).
  useUnstartAbandonedScoring(() => (
    scoringId && autoStartedMatchId.current === scoringId ? { matchId: scoringId, revision: scoringBaseRevision } : null
  ));

  const closeScoring = (force = false) => {
    const untouched = JSON.stringify(sets) === JSON.stringify(initialScoringSets);
    if (!force && scoringId && !untouched) {
      setShowDiscardScoreConfirm(true);
      return;
    }
    // Clear editing BEFORE any store update so the conflict detector doesn't flag our own put-back.
    clearEditing(scoringId || '');
    // Score was tapped and the entry closed with nothing entered: the match never started, so
    // don't leave it Live. The revision check skips this when anything was saved meanwhile.
    if (scoringId && autoStartedMatchId.current === scoringId) {
      unstartMatch(scoringId, { expectedRevision: scoringBaseRevision });
    }
    autoStartedMatchId.current = null;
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
    autoStartedMatchId.current = null;
    addToast({ type: 'success', message: 'Match completed' });
    // Notification handled by useMatchNotifications hook (avoids duplicates)
    setScoringId(null);
    setScoringBaseRevision(null);
    setInitialScoringSets([]);
    if (nextMatchId) {
      setTimeout(() => openScoring(nextMatchId), 0);
    }
  };
  // Between sets: store the sets played so far. The match stays live and is not a result (no standings, no stats).
  const saveProgress = () => {
    if (!scoringId || !tournament) return;
    const m = getMatch(scoringId);
    if (!m) return;
    if (scoringBaseRevision && getMatchScoreRevision(m) !== scoringBaseRevision) {
      setScoreErrors(['This match changed on another device. Close and reopen the score entry before saving.']);
      return;
    }
    const validation = validateMatchSets(sets, groupScoringSettings);
    if (!validation.valid) {
      setScoreErrors(validation.errors);
      return;
    }
    const score = calculateMatchScore(sets, m.pair1Id, m.pair2Id, groupScoringSettings);
    if (score.isComplete) {
      setScoreErrors(['The match is already decided. Use Save Score to finish it.']);
      return;
    }
    // Clear editing BEFORE the store update so the conflict detector doesn't flag our own save.
    clearEditing(scoringId);
    const result = saveMatchProgress(scoringId, score, { expectedRevision: scoringBaseRevision });
    if (!result.ok) {
      markEditing(scoringId);
      setScoreErrors([result.message]);
      addToast({ type: 'error', message: result.message });
      return;
    }
    autoStartedMatchId.current = null;
    addToast({ type: 'success', message: 'Progress saved. The match stays live until you enter the final score.' });
    closeScoring(true);
  };

  // "Not started — put back": the match was started by mistake (or the players are not on court yet).
  const putBackMatch = () => {
    if (!scoringId) return;
    // Clear editing BEFORE the store update so the conflict detector doesn't flag our own put-back.
    clearEditing(scoringId);
    const result = unstartMatch(scoringId, { expectedRevision: scoringBaseRevision });
    if (!result.ok) {
      markEditing(scoringId);
      setScoreErrors([result.message]);
      addToast({ type: 'error', message: result.message });
      return;
    }
    autoStartedMatchId.current = null;
    addToast({ type: 'info', message: 'Match put back to not started. Its court is free again.' });
    closeScoring(true);
  };

  const requestPutBackMatch = () => {
    const m = scoringId ? getMatch(scoringId) : undefined;
    if (!m) return;
    const hasSavedSets = ensureArray(m.score.sets).some((set) => set.pair1Points > 0 || set.pair2Points > 0);
    setConfirmAction({
      action: putBackMatch,
      title: 'Put match back to not started?',
      message: hasSavedSets
        ? 'The saved set scores for this match are cleared, its court is freed and it shows as not started again.'
        : 'The match shows as not started again and its court is freed. Use this when Score was tapped by mistake.',
    });
  };
  useEffect(() => {
    saveScoreRef.current = () => saveScore();
  });

  // `?match=<id>` (Live "Continue scoring", Today "Now playing"): open the score entry of a live match once, then drop the param.
  const openScoringRef = useRef<(matchId: string) => void>(() => {});
  useEffect(() => {
    openScoringRef.current = openScoring;
  });
  const linkedMatchId = searchParams.get('match');
  useEffect(() => {
    if (!linkedMatchId) return;
    const linked = getMatch(linkedMatchId);
    const next = new URLSearchParams(searchParams);
    next.delete('match');
    setSearchParams(next, { replace: true });
    if (linked && linked.tournamentId === tid && linked.stage === 'group' && linked.status === 'in_progress' && canEditScores) {
      openScoringRef.current(linkedMatchId);
    }
  }, [linkedMatchId, getMatch, tid, canEditScores, searchParams, setSearchParams]);

  if (!tid || !tournament) return null;

  // Same "group stage finished" and qualified-team count the knockout gate uses, so this page and the Knockout page agree.
  const groupProgress = getGroupStageProgress(groups, allTournamentMatches, knockoutAdvancersPerGroup, effectiveSettings.qualifiedTeamsCount, withdrawnPairIds);
  const allDone = groupProgress.done;
  const showDrawColumn = !!groupScoringSettings.allowMatchDraws;
  // Green only once the group is played out (the table is provisional before: everyone is "top 2" at 0-0); never for a withdrawn team.
  const isQualifiedRow = (standing: { pairId: string; qualified: boolean }, groupName: string) =>
    standing.qualified && !withdrawnPairIds.has(standing.pairId) && (!hasKnockoutStage || !!qualification?.badgeGroupNames.has(groupName));
  const renderStatusBadges = (standing: { pairId: string; tieUnresolved?: boolean }, groupName: string) => {
    // Until the group is played out the table is provisional (everyone is "top 2" at 0-0): no badge yet.
    const badge: QualificationBadge | undefined = qualification?.badgeGroupNames.has(groupName)
      ? qualification.badges.get(standing.pairId)
      : undefined;
    const showTie = !!standing.tieUnresolved && !!qualification?.completeGroupNames.has(groupName);
    const withdrawn = withdrawnPairIds.has(standing.pairId);
    if (!badge && !showTie && !withdrawn) return null;
    return (
      <span className="mt-1 flex flex-wrap items-center gap-1">
        {withdrawn && <Badge variant="default" size="sm">Withdrawn</Badge>}
        {badge && (
          <Badge variant={badge.status === 'main' ? 'success' : badge.status === 'plate' ? 'info' : 'default'} size="sm">
            {badge.label}
          </Badge>
        )}
        {showTie && <Badge variant="warning" size="sm"><AlertTriangle size={10} aria-hidden="true" /> Tied – decide manually</Badge>}
      </span>
    );
  };
  const qualifiedPairCount = groupProgress.qualifiedPairCount;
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

  const renderMatchAction = (match: Match, size: 'overview' | 'row') => {
    const pair1 = getPair(match.pair1Id);
    const pair2 = getPair(match.pair2Id);
    const isLive = match.status === 'in_progress';
    const isDone = match.status === 'completed';
    if (!canEditScores || groupResultsLocked(match)) {
      return (
        <Badge variant="info" size="sm" className="self-start">
          <Eye size={12} aria-hidden="true" /> {groupResultsLocked(match) ? 'Locked' : isDone ? 'Final' : isLive ? 'In Progress' : 'Pending'}
        </Badge>
      );
    }
    return (
      <Button
        size="lg"
        variant={isLive ? 'success' : 'secondary'}
        className="w-full sm:w-auto sm:min-w-[9rem]"
        aria-label={size === 'overview'
          ? `${isLive ? 'Continue scoring' : 'Score'} ${pair1?.teamName || 'Team 1'} vs ${pair2?.teamName || 'Team 2'}`
          : undefined}
        onClick={() => openScoring(match.id)}
      >
        {isDone ? 'Edit Score' : <><Play size={16} aria-hidden="true" /> {isLive ? 'Continue' : 'Score'}</>}
      </Button>
    );
  };

  const renderTeamsBlock = (match: Match) => {
    const pair1 = getPair(match.pair1Id);
    const pair2 = getPair(match.pair2Id);
    return (
      <div className="min-w-0 text-sm font-semibold text-slate-900">
        <div title={pair1?.teamName} className={`line-clamp-2 break-words ${match.score.winnerId === match.pair1Id ? 'text-emerald-700' : ''}`}>
          {pair1?.teamName || 'Team 1'}
        </div>
        <div className="my-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-500" aria-hidden="true">vs</div>
        <div title={pair2?.teamName} className={`line-clamp-2 break-words ${match.score.winnerId === match.pair2Id ? 'text-emerald-700' : ''}`}>
          {pair2?.teamName || 'Team 2'}
        </div>
      </div>
    );
  };

  const renderOverviewNextMatch = (match: Match | undefined) => {
    if (!match) return null;

    const courtName = match.courtId ? courts.find(court => court.id === match.courtId)?.name : undefined;
    const scheduleLabel = formatMatchSchedule(match.scheduledTime, courtName);
    const scoreLine = formatMatchScoreLine(match.score.sets);
    const hasScoreLine = scoreLine !== 'vs';
    const isStageNext = match.id === nextPlayableMatchId;
    const isLive = match.status === 'in_progress';

    return (
      <div className={`mt-4 rounded-xl border p-3 ${isStageNext ? 'border-primary-300 bg-primary-50/70 ring-1 ring-primary-200' : 'border-slate-200 bg-slate-50/70'}`}>
        <div className="flex flex-wrap items-center gap-2">
          <Clock size={16} className={isStageNext ? 'text-primary-700' : 'text-slate-500'} aria-hidden="true" />
          <Badge variant={isLive ? 'live' : isStageNext ? 'info' : 'default'} size="sm">
            {isLive ? 'Live' : isStageNext ? 'Up next' : 'Next'}
          </Badge>
          {scheduleLabel && <span className="type-caption font-medium">{scheduleLabel}</span>}
        </div>
        <div className="mt-2">{renderTeamsBlock(match)}</div>
        {hasScoreLine && <div className="mt-2 font-mono text-xs text-slate-600">{scoreLine}</div>}
        <div className="mt-3">{renderMatchAction(match, 'overview')}</div>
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
        <PageContainer>
          <PageHeader
            title="Groups Not Ready"
            description="An owner, admin, or editor needs to generate groups before scorekeepers can enter match results."
            meta={<HeaderChip>{competingPairs.length} pairs ready</HeaderChip>}
          />
          <EmptyState
            icon={Grid3X3}
            title="Waiting for groups"
            description="Once groups and matches are generated, score entry will be available here."
          />
        </PageContainer>
      );
    }

    // Check if we're in manual assignment mode
    if (assignMode === 'manual' && manualGroups.length > 0) {
      return (
        <PageContainer>
          <PageHeader
            title="Manual Group Assignment"
            description="Assign each team to a group and court before generating round-robin matches."
            meta={<HeaderChip>{Object.keys(assignments).length}/{competingPairs.length} teams assigned</HeaderChip>}
          />

          <SectionCard title="Assign Teams to Groups" description={`${Object.keys(assignments).length}/${competingPairs.length} teams assigned`}>
            {courts.length > 0 && (
              <div className="mb-4 grid gap-2 sm:grid-cols-2">
                {manualGroups.map((g) => (
                  <div key={g.id} className="flex items-center gap-2 rounded-lg border border-slate-200 p-2">
                    <span className="min-w-[56px] text-xs font-semibold text-slate-700">Group {g.name}</span>
                    <select
                      value={g.courtId || ''}
                      onChange={(e) => handleManualGroupCourtChange(g.id, e.target.value)}
                      aria-label={`Court for Group ${g.name}`}
                      className="min-h-11 flex-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-base outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 sm:text-sm"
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
                <div key={pair.id} className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-center sm:gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-medium text-slate-900">{pair.teamName}</div>
                    <div className="type-caption">
                      {pair.player1.name} & {pair.player2.name}
                    </div>
                  </div>
                  <select
                    value={assignments[pair.id] || ''}
                    onChange={(e) => handleAssign(pair.id, e.target.value)}
                    aria-label={`Group for ${pair.teamName}`}
                    className="min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-base outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100 sm:w-auto sm:text-sm"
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
              <Button variant="ghost" size="lg" onClick={() => { setAssignMode('auto'); setManualGroups([]); }}>Cancel</Button>
            </div>
            {!allAssigned && (
              <p className="mt-2 text-xs text-amber-700">
                Assign all teams before generating matches
              </p>
            )}
          </SectionCard>
        </PageContainer>
      );
    }

    return (
      <PageContainer>
        <PageHeader
          title="Generate Groups"
          description="Create balanced group-stage matches once enough pairs are registered."
          meta={<HeaderChip>{competingPairs.length} pairs ready</HeaderChip>}
        />
        {competingPairs.length < minimumTeams ? (
          <EmptyState icon={Grid3X3} title="Not enough pairs" description={`You need at least ${minimumTeams} pairs to generate this stage.`} />
        ) : (
          <SectionCard
            title={`${competingPairs.length} pairs ready to be divided into groups`}
            description={`Using ${getDesiredGroupCount(competingPairs.length)} balanced group${getDesiredGroupCount(competingPairs.length) === 1 ? '' : 's'} with no 2-team groups where possible`}
          >
            <div className="flex flex-col gap-3 sm:flex-row">
              <Button onClick={() => setConfirmAction({
                action: handleAutoGenerate,
                title: 'Auto Generate Groups',
                message: `This will distribute ${competingPairs.length} pairs evenly into ${getDesiredGroupCount(competingPairs.length)} group${getDesiredGroupCount(competingPairs.length) === 1 ? '' : 's'} and generate all round-robin matches. Continue?`,
              })} size="lg"><Grid3X3 size={18} /> Auto Generate Groups</Button>
              <Button onClick={handleStartManual} size="lg" variant="secondary"><Users size={18} /> Manual Assignment</Button>
            </div>
          </SectionCard>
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
      </PageContainer>
    );
  }

  const scoringMatch = scoringId ? getMatch(scoringId) : null;
  const scoreConflictWarning = scoringMatch && scoringBaseRevision && getMatchScoreRevision(scoringMatch) !== scoringBaseRevision
    ? 'This match changed on another device. Close and reopen the score entry before saving.'
    : undefined;
  const nextScoringMatchId = scoringId ? getNextPlayableMatchId(scoringId) : undefined;

  const groupTabItems = [{ key: 'overview', label: 'Overview' }, ...groups.map(g => ({ key: g.id, label: `Group ${g.name}` }))];
  const showAdvance = hasKnockoutStage && canManageKnockout && allDone && !allTournamentMatches.some(m => m.earlyGroupIds);

  return (
    <PageContainer>
      {/* Conflict Banner */}
      <ConflictBanner conflicts={conflicts} onResolve={resolveConflict} onDismiss={dismissConflict} />

      <PageHeader
        title="Group Stage"
        description={showAdvance && qualifiedPairCount < 2
          ? 'Need at least 2 qualified teams. Increase teams advancing in Settings.'
          : 'Standings, match scoring and court assignments.'}
        meta={<HeaderChip>{completedGroupMatches}/{totalGroupMatches} matches completed</HeaderChip>}
        actions={showAdvance ? (
          <Button
            variant="success"
            size="lg"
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
        ) : hasLiveDraw(tournament, groups, allTournamentMatches) ? (
          <Button variant="secondary" onClick={() => navigate(`/tournament/${tid}/knockout`)}>View live knockout draw</Button>
        ) : undefined}
      />

      <SegmentedTabs items={groupTabItems} value={activeTab} onChange={setActiveTab} label="Group tabs" />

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
        <div className="grid gap-4 sm:gap-6 lg:grid-cols-2">
          {groups.map(group => {
            const ms = getMatchesByGroup(group.id);
            const st = groupStandingsCache.get(group.id) ?? [];
            const groupNextMatch = ms
              .filter(isPlayableGroupMatch)
              .sort((a, b) => compareScheduledMatches(a, b, groupOrder))[0];
            return (
              <SectionCard
                key={group.id}
                title={`Group ${group.name}`}
                description={`${ms.filter(m => m.status === 'completed' || m.status === 'forfeit').length}/${ms.length} matches`}
                actions={canManageCourts ? renderCourtSelector(group.id, group.courtId) : undefined}
              >
                <ScrollableTable>
                  <table className="w-full text-sm">
                    <thead><tr className="border-b border-slate-200">
                      <th className="type-eyebrow px-2 py-2 text-left">#</th>
                      <th className="type-eyebrow px-2 py-2 text-left">Team</th>
                      <th className="type-eyebrow px-1 py-2 text-center">W</th>
                      {showDrawColumn && <th className="type-eyebrow px-1 py-2 text-center">D</th>}
                      <th className="type-eyebrow px-1 py-2 text-center">L</th>
                      <th className="type-eyebrow px-1 py-2 text-center">PD</th>
                    </tr></thead>
                    <tbody>{st.map(s => (
                      <tr
                        key={s.pairId}
                        aria-label={[withdrawnPairIds.has(s.pairId) ? '–' : s.rank, s.teamName, s.wins, ...(showDrawColumn ? [s.draws || 0] : []), s.losses, `${s.pointDifference > 0 ? '+' : ''}${s.pointDifference}`, qualification?.badgeGroupNames.has(group.name) ? qualification.badges.get(s.pairId)?.label : undefined, withdrawnPairIds.has(s.pairId) ? 'Withdrawn' : undefined].filter((part) => part !== undefined && part !== '').join(' ')}
                        className={`border-b border-slate-100 ${isQualifiedRow(s, group.name) ? 'bg-emerald-50/60' : ''}`}
                      >
                        <td className="px-2 py-2.5 text-slate-700">{withdrawnPairIds.has(s.pairId) ? '–' : s.rank}</td>
                        <td className="max-w-0 px-2 py-2.5 font-medium text-slate-900">
                          <span title={s.teamName} className="block truncate">{s.teamName}</span>
                          {renderStatusBadges(s, group.name)}
                        </td>
                        <td className="px-1 py-2.5 text-center font-medium text-emerald-700">{s.wins}</td>
                        {showDrawColumn && <td className="px-1 py-2.5 text-center text-amber-700">{s.draws || 0}</td>}
                        <td className="px-1 py-2.5 text-center text-red-600">{s.losses}</td>
                        <td className="px-1 py-2.5 text-center text-slate-700">{s.pointDifference > 0 ? '+' : ''}{s.pointDifference}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </ScrollableTable>
                {renderOverviewNextMatch(groupNextMatch)}
              </SectionCard>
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
          <div className="grid gap-4 sm:gap-6 lg:grid-cols-12 lg:items-start">
            <div className="lg:col-span-5">
              <SectionCard
                title={`Group ${group.name} Standings`}
                actions={canManageCourts ? renderCourtSelector(group.id, group.courtId) : undefined}
              >
                <ScrollableTable>
                  <table className="w-full text-sm">
                    <thead><tr className="border-b border-slate-200">
                      <th className="type-eyebrow px-2 py-2.5 text-left sm:px-3">#</th>
                      <th className="type-eyebrow px-2 py-2.5 text-left sm:px-3">Team</th>
                      <th className="type-eyebrow px-1 py-2.5 text-center sm:px-2">P</th>
                      <th className="type-eyebrow px-1 py-2.5 text-center sm:px-2">W</th>
                      {showDrawColumn && <th className="type-eyebrow px-1 py-2.5 text-center sm:px-2">D</th>}
                      <th className="type-eyebrow px-1 py-2.5 text-center sm:px-2">L</th>
                      <th className="type-eyebrow px-1 py-2.5 text-center sm:px-2">Sets</th>
                      <th className="type-eyebrow px-1 py-2.5 text-center sm:px-2">PD</th>
                    </tr></thead>
                    <tbody>{st.map(s => (
                      <tr key={s.pairId} className={`border-b border-slate-100 ${isQualifiedRow(s, group.name) ? 'bg-emerald-50/60' : ''}`}>
                        <td className="px-2 py-2.5 sm:px-3"><span className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold ${isQualifiedRow(s, group.name) ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-100 text-slate-600'}`}>{withdrawnPairIds.has(s.pairId) ? '–' : s.rank}</span></td>
                        <td className="min-w-[7.5rem] px-2 py-2.5 font-medium text-slate-900 sm:px-3">
                          <span title={s.teamName} className="line-clamp-2 break-words">{s.teamName}</span>
                          {renderStatusBadges(s, group.name)}
                        </td>
                        <td className="px-1 py-2.5 text-center text-slate-700 sm:px-2">{s.played}</td>
                        <td className="px-1 py-2.5 text-center font-medium text-emerald-700 sm:px-2">{s.wins}</td>
                        {showDrawColumn && <td className="px-1 py-2.5 text-center text-amber-700 sm:px-2">{s.draws || 0}</td>}
                        <td className="px-1 py-2.5 text-center text-red-600 sm:px-2">{s.losses}</td>
                        <td className="px-1 py-2.5 text-center text-slate-700 sm:px-2">{s.setsWon}-{s.setsLost}</td>
                        <td className="px-1 py-2.5 text-center text-slate-700 sm:px-2">{s.pointDifference > 0 ? '+' : ''}{s.pointDifference}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </ScrollableTable>
              </SectionCard>
            </div>
            <div className="lg:col-span-7">
              <SectionCard title="Matches">
                {rounds.map(round => (
                  <div key={round} className="mb-4 last:mb-0">
                    <h4 className="type-eyebrow mb-2">Round {round}</h4>
                    <div className="space-y-2">
                      {ms.filter(m => (m.round || 1) === round).map(match => {
                        const scheduleLabel = formatMatchSchedule(match.scheduledTime, match.courtId ? courts.find(court => court.id === match.courtId)?.name : undefined);
                        const isDone = match.status === 'completed';
                        const isForfeit = match.status === 'forfeit';
                        const hasSets = ensureArray(match.score.sets).length > 0;
                        return (
                          <div key={match.id} className="rounded-lg border border-slate-200 bg-white p-3">
                            {renderTeamsBlock(match)}
                            {scheduleLabel && <div className="type-caption mt-1.5">{scheduleLabel}</div>}
                            <div className="mt-3 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                              <div className="flex min-w-0 flex-wrap items-center gap-2">
                                {hasSets && <span className="font-mono text-sm font-semibold text-slate-800">{formatMatchScoreLine(match.score.sets)}</span>}
                                {isDone && <Badge variant="success" size="sm"><CheckCircle size={12} aria-hidden="true" /> Done</Badge>}
                                {isForfeit && <Badge variant="default" size="sm">Walkover</Badge>}
                              </div>
                              {!isForfeit && (!isDone || (canEditScores && !groupResultsLocked(match))) && renderMatchAction(match, 'row')}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </SectionCard>
            </div>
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
        onSaveProgress={configuredSetCount > 1 ? saveProgress : undefined}
        onPutBack={scoringMatch?.status === 'in_progress' && !scoringMatch.score.isComplete && !scoringMatch.score.winnerId ? requestPutBackMatch : undefined}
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
    </PageContainer>
  );
}

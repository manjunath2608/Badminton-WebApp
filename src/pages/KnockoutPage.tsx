import { useNavigate, useParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useCourtStore } from '../stores/courtStore';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { ScoringModal } from '../components/ScoringModal';
import { Trophy, Play, Crown, Printer, Eye, Lock, GitBranch, RotateCcw } from 'lucide-react';
import { useState, useMemo, useEffect, useCallback } from 'react';
import { useKeyboardScoring } from '../hooks/useKeyboardScoring';
import { generateKnockoutBracket, advanceWinner, getBracketPlacementStatus, getLockedDependentBracketSlot } from '../utils/algorithms/bracketGenerator';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { calculateMatchScore, getSetWinner } from '../utils/scoring/badmintonRules';
import { validateMatchSets } from '../utils/scoring/matchValidation';
import { incompleteMatchMessage } from '../utils/scoring/scoreMessages';
import { formatMatchSchedule, formatMatchScoreLine, formatStageName } from '../utils/formatters';
import { KnockoutBracket, BracketSlot, SetScore, MatchStage, Match, MatchScore, TournamentSettings, GroupStanding } from '../types';
import { useToastStore } from '../stores/toastStore';
import { ensureArray } from '../utils/firebaseSanitize';
import { KnockoutRoundRobinView } from './KnockoutRoundRobinView';
import { usePermissions } from '../hooks/usePermissions';
import { shouldUseRoundRobinKnockout } from '../utils/tournamentFormats';
import { getKnockoutStageGate } from '../utils/tournamentStageGates';
import { getMatchScoreRevision } from '../utils/scoreRevision';
import { getKnockoutMatchIds, hasManualKnockoutResults, resetBracketProgressFromSlot } from '../utils/knockoutMaintenance';
import { getCompetingPairs, getWithdrawnPairIds, removeWithdrawnFromStandings } from '../utils/tournamentEligibility';
import type { StageGate } from '../utils/tournamentStageGates';

export function KnockoutPage() {
  const { id: tid } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const getGroupsByTournament = useGroupStore((s) => s.getGroupsByTournament);
  const getMatchesByTournament = useMatchStore((s) => s.getMatchesByTournament);
  const getPairsByTournament = usePairStore((s) => s.getPairsByTournament);
  const groups = getGroupsByTournament(tid || '');
  const allTournamentMatches = getMatchesByTournament(tid || '');
  const pairs = getPairsByTournament(tid || '');

  if (!tid || !tournament) return null;

  // Selected round-robin playoff formats always use final-pool scoring; the
  // classic 3-court/3-group shortcut keeps existing tournaments working too.
  const effectiveSettings = tournament.settings;
  const effectiveNumberOfCourts = tournament.numberOfCourts;
  const configuredAdvancersPerGroup = effectiveSettings.pairsAdvancingPerGroup || 1;
  const pairsAdvancingPerGroup = groups.length === 1
    ? Math.max(2, configuredAdvancersPerGroup)
    : configuredAdvancersPerGroup;
  const knockoutGate = getKnockoutStageGate(tournament, groups, allTournamentMatches, pairs, pairsAdvancingPerGroup);

  if (!knockoutGate.allowed) {
    return <BlockedKnockoutStage tournamentId={tid} gate={knockoutGate} onNavigate={navigate} />;
  }

  const useRoundRobinKnockout = shouldUseRoundRobinKnockout(
    tournament.format,
    effectiveSettings.knockoutFormat,
    effectiveNumberOfCourts,
    groups.length,
    pairsAdvancingPerGroup
  );
  if (useRoundRobinKnockout) {
    return <KnockoutRoundRobinView tournamentId={tid} />;
  }

  // Default: bracket mode
  return <BracketKnockoutView tournamentId={tid} />;
}

function BlockedKnockoutStage({
  tournamentId,
  gate,
  onNavigate,
}: {
  tournamentId: string;
  gate: StageGate;
  onNavigate: (to: string) => void;
}) {
  const target = gate.actionRoute ? `/tournament/${tournamentId}/${gate.actionRoute}` : `/tournament/${tournamentId}/groups`;
  const heading = gate.reason?.includes('no knockout stage')
    ? 'Knockout not used'
    : gate.actionRoute === 'registration'
    ? 'Register teams first'
    : 'Finish groups first';

  return (
    <div className="space-y-6 animate-fadeIn">
      <PageHeader
        eyebrow="Locked"
        title="Knockout Stage"
        description="The knockout stage opens only after the required previous stage is complete."
        icon={Trophy}
        meta={<HeaderChip>{gate.progress.completedMatches}/{gate.progress.totalMatches} group matches completed</HeaderChip>}
      />
      <Card className="text-center py-12">
        <div className="w-16 h-16 bg-slate-100 dark:bg-slate-800 rounded-2xl flex items-center justify-center mx-auto mb-5">
          <Lock size={30} className="text-slate-400 dark:text-slate-500" />
        </div>
        <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-200 mb-2">{heading}</h3>
        <p className="text-slate-500 dark:text-slate-400 mb-6 max-w-md mx-auto text-sm">
          {gate.reason || 'Finish the previous stage before generating knockout rounds.'}
        </p>
        <Button onClick={() => onNavigate(target)} size="lg" variant="secondary">
          {gate.actionLabel || 'Go to Group Stage'}
        </Button>
      </Card>
    </div>
  );
}

function normalizeBracket(raw: unknown, tournamentId: string): KnockoutBracket | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as { id?: string; tournamentId?: string; slots?: unknown; createdAt?: string };

  const slots = Array.isArray(r.slots)
    ? r.slots
    : r.slots && typeof r.slots === 'object'
      ? Object.values(r.slots as Record<string, unknown>)
      : [];

  return {
    id: r.id || `knockout-${tournamentId}`,
    tournamentId: r.tournamentId || tournamentId,
    slots: slots as BracketSlot[],
    createdAt: r.createdAt || new Date().toISOString(),
  };
}

function getPointWinner(set: SetScore | undefined): 'pair1' | 'pair2' | undefined {
  if (!set) return undefined;
  if (set.pair1Points > set.pair2Points) return 'pair1';
  if (set.pair2Points > set.pair1Points) return 'pair2';
  return undefined;
}

function isThirdPlaceResultReady(score: MatchScore, _settings: TournamentSettings): boolean {
  // 3rd place follows same rules as any knockout match — use calculateMatchScore's isComplete
  return score.isComplete;
}

function getThirdPlaceWinnerId(score: MatchScore, pair1Id: string, pair2Id: string): string | undefined {
  if (score.winnerId) return score.winnerId;

  if (score.setsWonByPair1 !== score.setsWonByPair2) {
    return score.setsWonByPair1 > score.setsWonByPair2 ? pair1Id : pair2Id;
  }

  if (score.totalPointsPair1 !== score.totalPointsPair2) {
    return score.totalPointsPair1 > score.totalPointsPair2 ? pair1Id : pair2Id;
  }

  for (let i = score.sets.length - 1; i >= 0; i--) {
    const winner = getPointWinner(score.sets[i]);
    if (winner === 'pair1') return pair1Id;
    if (winner === 'pair2') return pair2Id;
  }

  return undefined;
}

function directBracketStanding(pairId: string, teamName: string, rank: number): GroupStanding {
  return {
    pairId,
    teamName,
    played: 0,
    wins: 0,
    losses: 0,
    setsWon: 0,
    setsLost: 0,
    setDifference: 0,
    pointsFor: 0,
    pointsAgainst: 0,
    pointDifference: 0,
    rank,
    qualified: true,
  };
}

function BracketKnockoutView({ tournamentId }: { tournamentId: string }) {
  const tournament = useTournamentStore((s) => s.tournaments[tournamentId]);
  const setTournamentStatus = useTournamentStore((s) => s.setTournamentStatus);
  const updateTournament = useTournamentStore((s) => s.updateTournament);
  const { getGroupsByTournament } = useGroupStore();
  const { addMatches, getMatch, startMatch, completeMatch, getMatchesByGroup, getMatchesByTournament, deleteMatchesByIds } = useMatchStore();
  const { getPairsByTournament, getPair } = usePairStore();
  const getCourtsByTournament = useCourtStore((s) => s.getCourtsByTournament);
  const clearStaleCourtAssignment = useCourtStore((s) => s.clearStaleCourtAssignment);
  const courts = getCourtsByTournament(tournamentId);
  const groups = getGroupsByTournament(tournamentId);
  const pairs = getPairsByTournament(tournamentId);
  const competingPairs = useMemo(() => getCompetingPairs(pairs), [pairs]);
  const withdrawnPairIds = useMemo(() => getWithdrawnPairIds(pairs), [pairs]);
  const allTournamentMatches = getMatchesByTournament(tournamentId);
  const addToast = useToastStore((s) => s.addToast);
  const { canEditScores, canManageKnockout } = usePermissions();
  const [bracket, setBracket] = useState<KnockoutBracket | null>(null);
  const [scoringId, setScoringId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [showCelebration, setShowCelebration] = useState(false);
  const [scoreErrors, setScoreErrors] = useState<string[]>([]);
  const [confirmAction, setConfirmAction] = useState<{ action: () => void; title: string; message: string } | null>(null);
  const es = (): SetScore => ({ pair1Points: 0, pair2Points: 0, isComplete: false });
  const [sets, setSets] = useState<SetScore[]>([es(), es(), es()]);
  const [initialScoringSets, setInitialScoringSets] = useState<SetScore[]>([]);
  const [scoringBaseRevision, setScoringBaseRevision] = useState<string | null>(null);
  const [showDiscardScoreConfirm, setShowDiscardScoreConfirm] = useState(false);
  const [activeSetIndex, setActiveSetIndex] = useState(0);
  const baseSettings = tournament.settings;
  const configuredAdvancersPerGroup = baseSettings.pairsAdvancingPerGroup || 1;
  const knockoutAdvancersPerGroup = groups.length === 1
    ? Math.max(2, configuredAdvancersPerGroup)
    : configuredAdvancersPerGroup;

  const incrementScore = useCallback((setIdx: number, pairSide: 'pair1' | 'pair2', delta: number) => {
    setSets((prev) => {
      const n = [...prev];
      const key = pairSide === 'pair1' ? 'pair1Points' : 'pair2Points';
      n[setIdx] = { ...n[setIdx], [key]: Math.max(0, (n[setIdx][key] || 0) + delta) };
      return n;
    });
  }, []);
  const knockoutScoringSettings = useMemo(() => {
    if (!tournament) {
      return {
        pointsPerSet: 21,
        numberOfSets: 1,
        deuceRule: 'standard' as const,
        allowMatchDraws: false,
        pairsAdvancingPerGroup: 1,
        thirdPlacePlayoff: false,
        killGamePoints: undefined,
      };
    }
    const finalsSettings = baseSettings.knockoutSettings
      ? {
          ...baseSettings,
          ...baseSettings.knockoutSettings,
          allowMatchDraws: false,
        }
      : {
          ...baseSettings,
          allowMatchDraws: false,
        };

    // Knockout tie-breaker rule: if finals are best-of-2, use a kill game as set 3.
    if (finalsSettings.numberOfSets === 2) {
      return {
        ...finalsSettings,
        numberOfSets: 3,
        killGamePoints: finalsSettings.killGamePoints || 3,
      };
    }
    return finalsSettings;
  }, [baseSettings, tournament]);
  const configuredSetCount = Math.max(1, knockoutScoringSettings.numberOfSets || 1);
  const killGamePoints = knockoutScoringSettings.killGamePoints;
  const hasKillGame = configuredSetCount === 3 && !!killGamePoints && killGamePoints > 0;

  const getScoringSlotCount = () => (hasKillGame ? 3 : configuredSetCount);
  const createEmptySets = () => Array.from({ length: getScoringSlotCount() }, () => es());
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
        : es();
    });

  const pairNames = useMemo(() => {
    const m = new Map<string, string>();
    pairs.forEach(p => m.set(p.id, p.teamName));
    return m;
  }, [pairs]);
  const courtNames = useMemo(() => {
    const m = new Map<string, string>();
    courts.forEach(court => m.set(court.id, court.name));
    return m;
  }, [courts]);
  const bracketMatches = bracket
    ? bracket.slots
      .map((slot) => {
        if (!slot.matchId) return null;
        const match = getMatch(slot.matchId);
        if (!match) return null;
        return {
          ...match,
          pair1Id: slot.pair1Id || match.pair1Id,
          pair2Id: slot.pair2Id || match.pair2Id,
        };
      })
      .filter((match): match is Match => !!match)
    : [];
  const placementStatus = getBracketPlacementStatus(bracket, bracketMatches);
  const finalWinnerId = placementStatus.championId;
  const tournamentStatus = tournament?.status;

  useEffect(() => {
    if (placementStatus.complete && finalWinnerId) {
      setShowCelebration(true);
    }
  }, [placementStatus.complete, finalWinnerId]);

  useEffect(() => {
    if (!tournamentStatus || !bracket) return;

    if (placementStatus.complete && tournamentStatus !== 'completed') {
      setTournamentStatus(tournamentId, 'completed');
    } else if (!placementStatus.complete && tournamentStatus === 'completed') {
      setTournamentStatus(tournamentId, 'knockout');
    }
  }, [bracket, placementStatus.complete, setTournamentStatus, tournamentId, tournamentStatus]);

  useEffect(() => {
    const syncedBracket = normalizeBracket(tournament?.knockoutBracket, tournamentId);
    if (syncedBracket) {
      setBracket(syncedBracket);
      return;
    }

    try {
      const saved = localStorage.getItem(`badminton-bracket-${tournamentId}`);
      if (!saved) {
        setBracket(null);
        return;
      }
      const localBracket = normalizeBracket(JSON.parse(saved), tournamentId);
      if (!localBracket) {
        setBracket(null);
        return;
      }
      setBracket(localBracket);
      if (canManageKnockout) {
        updateTournament(tournamentId, { knockoutBracket: localBracket });
      }
    } catch {
      setBracket(null);
    }
  }, [canManageKnockout, tournament?.knockoutBracket, tournamentId, updateTournament]);

  const handleGenerate = useCallback(() => {
    if (!tournament) return;
    if (generating) return;
    if (!canManageKnockout) {
      addToast({ type: 'error', message: 'Only owners, admins, or editors can generate knockout brackets.' });
      return;
    }
    const gate = getKnockoutStageGate(tournament, groups, allTournamentMatches, pairs, knockoutAdvancersPerGroup);
    if (!gate.allowed) {
      addToast({ type: 'error', message: gate.reason || 'Finish the previous stage first' });
      return;
    }
    if (bracket || normalizeBracket(tournament.knockoutBracket, tournamentId)) {
      addToast({ type: 'error', message: 'A knockout bracket already exists for this tournament.' });
      return;
    }
    if (getKnockoutMatchIds(allTournamentMatches).length > 0) {
      addToast({ type: 'error', message: 'Old knockout records exist. Use Reset Old Finals before generating a new bracket.' });
      return;
    }
    if (tournament.format === 'single_elimination' && competingPairs.length < 2) {
      addToast({ type: 'error', message: 'At least 2 non-withdrawn teams are required to generate a bracket.' });
      return;
    }

    setGenerating(true);
    setTimeout(() => {
      try {
        const directSingleElimination = tournament.format === 'single_elimination';
        const sbg = new Map<string, ReturnType<typeof calculateGroupStandings>>();
        let gn: string[] = [];
        let advancersPerGroup = knockoutAdvancersPerGroup;

        if (directSingleElimination) {
          sbg.set('All Teams', competingPairs.map((pair, idx) => directBracketStanding(pair.id, pair.teamName, idx + 1)));
          gn = ['All Teams'];
          advancersPerGroup = competingPairs.length;
        } else {
          groups.forEach(g => {
            const ms = getMatchesByGroup(g.id);
            const standings = calculateGroupStandings(g.pairIds, ms, pairNames, knockoutAdvancersPerGroup);
            sbg.set(g.name, removeWithdrawnFromStandings(standings, withdrawnPairIds, knockoutAdvancersPerGroup));
            gn.push(g.name);
          });
          gn.sort();
        }

        const { bracket: nb, matches } = generateKnockoutBracket(tournamentId, sbg, gn, true, advancersPerGroup, {
          wildcardAdvancers: baseSettings.wildcardAdvancers,
          qualifiedTeamsCount: baseSettings.qualifiedTeamsCount,
          placementPlayoffType: baseSettings.placementPlayoffType,
        });
        if (matches.length === 0 || nb.slots.length === 0) {
          addToast({ type: 'error', message: 'At least 2 non-withdrawn teams must qualify before generating the bracket.' });
          return;
        }
        addMatches(matches);
        setBracket(nb);
        updateTournament(tournamentId, { knockoutBracket: nb });
        try { localStorage.setItem(`badminton-bracket-${tournamentId}`, JSON.stringify(nb)); } catch (e) { console.warn('localStorage full, bracket already in tournament record', e); }
        addToast({ type: 'success', message: 'Knockout bracket generated!' });
      } catch (err) {
        console.error('Bracket generation error:', err);
        addToast({ type: 'error', message: 'Failed to generate bracket. Check group results.' });
      } finally {
        setGenerating(false);
      }
    }, 50);
  }, [
    tournamentId,
    tournament,
    pairs,
    competingPairs,
    groups,
    allTournamentMatches,
    pairNames,
    knockoutAdvancersPerGroup,
    withdrawnPairIds,
    getMatchesByGroup,
    addMatches,
    addToast,
    updateTournament,
    canManageKnockout,
    bracket,
    generating,
    baseSettings.wildcardAdvancers,
    baseSettings.qualifiedTeamsCount,
    baseSettings.placementPlayoffType,
  ]);

  const resetKnockoutStage = () => {
    if (!canManageKnockout) return;
    const knockoutMatchIds = getKnockoutMatchIds(allTournamentMatches);
    allTournamentMatches
      .filter((match) => knockoutMatchIds.includes(match.id) && match.courtId)
      .forEach((match) => clearStaleCourtAssignment(match.courtId!));
    deleteMatchesByIds(knockoutMatchIds);
    setBracket(null);
    setScoringId(null);
    setScoringBaseRevision(null);
    setInitialScoringSets([]);
    updateTournament(tournamentId, { knockoutBracket: undefined });
    if (tournament.status === 'completed') setTournamentStatus(tournamentId, 'knockout');
    try { localStorage.removeItem(`badminton-bracket-${tournamentId}`); } catch { /* ignore storage cleanup errors */ }
    addToast({ type: 'warning', message: 'Knockout stage reset. Generate the finals again when ready.' });
  };

  const requestResetKnockoutStage = () => {
    const hasResults = hasManualKnockoutResults(allTournamentMatches);
    setConfirmAction({
      action: resetKnockoutStage,
      title: hasResults ? 'Reset Knockout Results?' : 'Reset Knockout Stage?',
      message: hasResults
        ? 'This clears every knockout match, score, and advancement path. Group results and registered teams stay intact.'
        : 'This clears the generated knockout bracket and unscored finals matches so you can generate a new format.',
    });
  };

  const resetBracketFromSlot = (slot: BracketSlot) => {
    if (!bracket || !canManageKnockout) return;
    const result = resetBracketProgressFromSlot(bracket, slot, bracketMatches);
    result.matches
      .filter((match) => result.affectedMatchIds.includes(match.id) && match.courtId)
      .forEach((match) => clearStaleCourtAssignment(match.courtId!));
    addMatches(result.matches);
    setBracket(result.bracket);
    updateTournament(tournamentId, { knockoutBracket: result.bracket });
    if (tournament.status === 'completed') setTournamentStatus(tournamentId, 'knockout');
    try { localStorage.setItem(`badminton-bracket-${tournamentId}`, JSON.stringify(result.bracket)); } catch { /* ignore storage cleanup errors */ }
    addToast({ type: 'warning', message: `${result.affectedMatchIds.length} bracket match${result.affectedMatchIds.length === 1 ? '' : 'es'} reset for correction.` });
  };

  const requestResetBracketFromSlot = (slot: BracketSlot) => {
    setConfirmAction({
      action: () => resetBracketFromSlot(slot),
      title: `Reset ${formatStageName(slot.stage)} Path?`,
      message: 'This clears this match result and every downstream match that depends on it. Use this before correcting a bracket result.',
    });
  };

  const openScoring = (mid: string) => {
    const m = getMatch(mid);
    const safeSets = m ? ensureArray(m.score.sets) : [];
    const nextSets = m && safeSets.length > 0 ? normalizeSets(safeSets) : createEmptySets();
    setSets(nextSets);
    setInitialScoringSets(nextSets.map((set) => ({ ...set })));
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
    setScoreErrors([]);
    setActiveSetIndex(0);
    setScoringId(mid);
  };

  const closeScoring = (force = false) => {
    if (!force && scoringId && JSON.stringify(sets) !== JSON.stringify(initialScoringSets)) {
      setShowDiscardScoreConfirm(true);
      return;
    }
    setScoreErrors([]);
    setScoringId(null);
    setScoringBaseRevision(null);
    setInitialScoringSets([]);
    setShowDiscardScoreConfirm(false);
  };

  const saveScore = () => {
    if (!scoringId || !bracket || !tournament) return;
    const m = getMatch(scoringId);
    if (!m) return;
    if (scoringBaseRevision && getMatchScoreRevision(m) !== scoringBaseRevision) {
      setScoreErrors(['This match changed on another device. Close and reopen the score entry before saving.']);
      return;
    }

    // Validate before saving
    const validation = validateMatchSets(sets, knockoutScoringSettings);
    if (!validation.valid) {
      setScoreErrors(validation.errors);
      return;
    }
    setScoreErrors([]);

    const currentSlot = bracket.slots.find(s => s.matchId === scoringId);
    const pair1Id = currentSlot?.pair1Id || m.pair1Id;
    const pair2Id = currentSlot?.pair2Id || m.pair2Id;
    const isThirdPlaceMatch = currentSlot?.stage === 'third_place';
    if (currentSlot && m.status === 'completed') {
      const lockedDependent = getLockedDependentBracketSlot(bracket, currentSlot, bracketMatches);
      if (lockedDependent) {
        setScoreErrors([
          `${formatStageName(lockedDependent.stage)} has already started or been scored. Reopen downstream matches before changing this result.`,
        ]);
        return;
      }
    }

    const score = calculateMatchScore(sets, pair1Id, pair2Id, knockoutScoringSettings);
    const thirdPlaceReady = isThirdPlaceMatch
      ? isThirdPlaceResultReady(score, knockoutScoringSettings)
      : false;
    const resolvedThirdPlaceWinner = isThirdPlaceMatch
      ? getThirdPlaceWinnerId(score, pair1Id, pair2Id)
      : undefined;
    const finalScore: MatchScore =
      isThirdPlaceMatch && thirdPlaceReady
        ? {
            ...score,
            isComplete: true,
            ...(resolvedThirdPlaceWinner ? { winnerId: resolvedThirdPlaceWinner } : {}),
          }
        : score;
    const canFinalizeMatch = isThirdPlaceMatch ? thirdPlaceReady : score.isComplete;

    if (!canFinalizeMatch) {
      setScoreErrors([incompleteMatchMessage(knockoutScoringSettings)]);
      return;
    }

    const p1 = getPair(pair1Id);
    const p2 = getPair(pair2Id);
    if (!p1 || !p2) {
      addToast({ type: 'error', message: 'Invalid team reference in bracket — please regenerate.' });
      setScoringId(null);
      setInitialScoringSets([]);
      return;
    }
    if (pair1Id !== m.pair1Id || pair2Id !== m.pair2Id) {
      addMatches([{ ...m, pair1Id, pair2Id }]);
    }
    const completedMatchForStatus: Match = {
      ...m,
      pair1Id,
      pair2Id,
      score: finalScore,
      status: 'completed',
      completedAt: new Date().toISOString(),
    };

    const completeResult = completeMatch(scoringId, finalScore, { expectedRevision: scoringBaseRevision });
    if (!completeResult.ok) {
      setScoreErrors([completeResult.message]);
      addToast({ type: 'error', message: completeResult.message });
      return;
    }

    if (finalScore.winnerId) {
      const loserId = finalScore.winnerId === pair1Id ? pair2Id : pair1Id;
      const allM = bracket.slots
        .map(s => {
          if (!s.matchId) return null;
          if (s.matchId === scoringId) return completedMatchForStatus;
          const match = getMatch(s.matchId);
          if (!match) return null;
          const slot = bracket.slots.find(sl => sl.matchId === s.matchId);
          return {
            ...match,
            pair1Id: slot?.pair1Id || match.pair1Id,
            pair2Id: slot?.pair2Id || match.pair2Id,
          };
        })
        .filter((x): x is Match => !!x);
      const { updatedBracket, updatedMatches } = advanceWinner(bracket, scoringId, finalScore.winnerId, loserId, allM);
      setBracket(updatedBracket);
      updateTournament(tournamentId, { knockoutBracket: updatedBracket });
      try { localStorage.setItem(`badminton-bracket-${tournamentId}`, JSON.stringify(updatedBracket)); } catch (e) { console.warn('localStorage full, bracket already in tournament record', e); }

      const matchesToSync = updatedMatches.filter(um => um.id !== scoringId);
      if (matchesToSync.length > 0) {
        addMatches(matchesToSync);
      }

      const updatedPlacementStatus = getBracketPlacementStatus(updatedBracket, updatedMatches);
      if (updatedPlacementStatus.complete) {
        setTournamentStatus(tournamentId, 'completed');
      } else if (tournament.status === 'completed') {
        setTournamentStatus(tournamentId, 'knockout');
      }
    }
    addToast({ type: 'success', message: 'Match result saved!' });
    setScoringId(null);
    setScoringBaseRevision(null);
    setInitialScoringSets([]);
  };

  // Keyboard shortcuts for desktop scoring
  useKeyboardScoring({
    isOpen: !!scoringId,
    activeSetIndex,
    setActiveSetIndex,
    incrementScore,
    maxSets: hasKillGame ? 3 : configuredSetCount,
    onSave: saveScore,
  });

  if (!tournament) return null;

  const getShowKillGame = () => {
    if (!hasKillGame || sets.length < 3) return false;
    const firstWinner = getSetWinner(sets[0], knockoutScoringSettings, 0);
    const secondWinner = getSetWinner(sets[1], knockoutScoringSettings, 1);
    return !!firstWinner && !!secondWinner && firstWinner !== secondWinner;
  };
  const showKillGame = getShowKillGame();

  /* ─── Empty State ─── */
  if (!bracket) {
    const staleKnockoutMatchCount = getKnockoutMatchIds(allTournamentMatches).length;
    const hasStaleKnockoutMatches = staleKnockoutMatchCount > 0;

    return (
      <div className="space-y-6 animate-fadeIn">
        <PageHeader
          eyebrow="Finals"
          title="Knockout Stage"
          description={tournament.format === 'single_elimination'
            ? 'Generate the elimination bracket directly from registered teams when the field is ready.'
            : 'Generate the elimination bracket from group standings when the field is ready.'}
          icon={Trophy}
        />
        <Card className="text-center py-12">
          <div className="w-16 h-16 bg-purple-100 dark:bg-purple-900/40 rounded-2xl flex items-center justify-center mx-auto mb-5">
            <Trophy size={32} className="text-purple-500 dark:text-purple-400" />
          </div>
          <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-200 mb-2">
            {hasStaleKnockoutMatches ? 'Old Finals Need Reset' : 'Ready to Generate Bracket'}
          </h3>
          <p className="text-slate-500 dark:text-slate-400 mb-6 max-w-md mx-auto text-sm">
            {hasStaleKnockoutMatches
              ? `${staleKnockoutMatchCount} old knockout match record${staleKnockoutMatchCount === 1 ? '' : 's'} still exist for this tournament, but no bracket is attached. Reset old finals to regenerate cleanly from the current group results.`
              : tournament.format === 'single_elimination'
              ? 'Generate a direct knockout bracket for all registered teams.'
              : (
                <>
                  Generate the knockout bracket from group stage results.
                  {knockoutAdvancersPerGroup >= 2
                    ? ` Top ${knockoutAdvancersPerGroup} teams from each group will advance to the quarter-finals.`
                    : ' Top team from each group will advance.'}
                </>
              )}
          </p>
          {canManageKnockout ? (
            hasStaleKnockoutMatches ? (
              <Button variant="secondary" onClick={requestResetKnockoutStage} size="lg">
                <RotateCcw size={18} /> Reset Old Finals
              </Button>
            ) : (
              <Button onClick={() => setConfirmAction({
                action: handleGenerate,
                title: 'Generate Knockout Bracket',
                message: tournament.format === 'single_elimination'
                  ? 'This will seed all registered teams into a direct elimination bracket.'
                  : knockoutAdvancersPerGroup >= 2
                  ? `This will create a Super 8 knockout bracket. Top ${knockoutAdvancersPerGroup} teams from each group advance to quarter-finals → semi-finals → final.`
                  : 'This will create the knockout bracket from group stage results. Top teams from each group will advance to the elimination rounds.',
              })} size="lg" loading={generating}>
                <Trophy size={18} /> Generate Bracket
              </Button>
            )
          ) : (
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Waiting for an owner, admin, or editor to generate the bracket.
            </p>
          )}
        </Card>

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

  /* ─── Organize stages ─── */
  const stageOrder: MatchStage[] = ['round_of_16', 'quarterfinal', 'semifinal', 'final'];
  const mainStages = stageOrder.filter(s => bracket.slots.some(sl => sl.stage === s));
  const thirdPlaceSlot = bracket.slots.find(s => s.stage === 'third_place');
  const champion = placementStatus.championId;
  const runnerUp = placementStatus.runnerUpId;
  const thirdPlaceWinner = placementStatus.thirdPlaceId;
  const showThirdPlacePodium = !!thirdPlaceWinner;
  const showThirdPlaceMatch = !!thirdPlaceSlot && placementStatus.thirdPlaceMatchRequired;

  return (
    <div className="space-y-6 animate-fadeIn">
      <PageHeader
        eyebrow="Finals"
        title="Knockout Stage"
        description="Score elimination matches and follow teams through each round."
        icon={Trophy}
        meta={<HeaderChip>{mainStages.length} active round{mainStages.length === 1 ? '' : 's'}</HeaderChip>}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2" data-print-hide>
            {canManageKnockout && (
              <Button variant="secondary" size="sm" onClick={requestResetKnockoutStage}>
                <RotateCcw size={14} /> Reset Finals
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={() => window.print()}>
              <Printer size={16} /> Print
            </Button>
          </div>
        }
      />

      {champion && placementStatus.complete && showCelebration && (
        <Card className="relative overflow-hidden border border-amber-200 dark:border-amber-700/50 bg-amber-50 dark:bg-amber-900/20 animate-scaleIn">
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute -top-10 -left-8 h-28 w-28 rounded-full bg-amber-200/30 blur-3xl" />
          </div>

          <div className="relative">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-700 dark:text-amber-300">Tournament Complete</div>
                <h3 className="text-2xl font-black text-amber-900 dark:text-amber-200">Winners Podium</h3>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setShowCelebration(false)} data-print-hide>
                Hide
              </Button>
            </div>

            <div className={`grid gap-3 ${showThirdPlacePodium ? 'md:grid-cols-3' : 'md:grid-cols-2'} animate-stagger`}>
              <div className="rounded-xl border border-amber-300/70 dark:border-amber-700/70 bg-white/60 dark:bg-slate-900/30 p-4">
                <div className="text-xs uppercase tracking-wider text-amber-700 dark:text-amber-300 font-semibold">1st Place</div>
                <div className="mt-1 text-xl font-extrabold text-amber-900 dark:text-amber-100">{pairNames.get(champion) || 'TBD'}</div>
              </div>
              <div className="rounded-xl border border-slate-300/70 dark:border-slate-600/70 bg-white/60 dark:bg-slate-900/30 p-4">
                <div className="text-xs uppercase tracking-wider text-slate-600 dark:text-slate-300 font-semibold">2nd Place</div>
                <div className="mt-1 text-xl font-extrabold text-slate-900 dark:text-slate-100">{runnerUp ? pairNames.get(runnerUp) || 'TBD' : 'TBD'}</div>
              </div>
              {showThirdPlacePodium && (
                <div className="rounded-xl border border-orange-300/70 dark:border-orange-700/70 bg-white/60 dark:bg-slate-900/30 p-4">
                  <div className="text-xs uppercase tracking-wider text-orange-700 dark:text-orange-300 font-semibold">3rd Place</div>
                  <div className="mt-1 text-xl font-extrabold text-orange-900 dark:text-orange-100">{thirdPlaceWinner ? pairNames.get(thirdPlaceWinner) || 'TBD' : 'TBD'}</div>
                </div>
              )}
            </div>
          </div>
        </Card>
      )}

      {/* Champion Banner */}
      {champion && (!showCelebration || !placementStatus.complete) && (
        <div className="relative overflow-hidden rounded-2xl border border-amber-200 dark:border-amber-700/50 bg-amber-50 dark:bg-amber-900/20">
          <div className="rounded-[14px] p-5">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-amber-500 dark:bg-amber-600 flex items-center justify-center shadow-sm">
                <Crown size={28} className="text-white" />
              </div>
              <div>
                <div className="text-sm font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider">Champion</div>
                <div className="text-2xl font-bold text-amber-900 dark:text-amber-200">{pairNames.get(champion) || 'Unknown'}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {placementStatus.thirdPlacePending && (
        <Card className="border border-orange-200 dark:border-orange-700/50 bg-orange-50/80 dark:bg-orange-900/20">
          <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-bold text-orange-900 dark:text-orange-100">3rd place playoff pending</div>
              <div className="text-sm text-orange-700 dark:text-orange-300">
                Score the 3rd place match before closing this tournament.
              </div>
            </div>
          </div>
        </Card>
      )}

      <Card padding={false} className="overflow-hidden">
        <div className="border-b border-slate-200/70 bg-white/76 p-5 dark:border-slate-700/70 dark:bg-slate-900/40">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary-100 text-primary-700 dark:bg-primary-900/35 dark:text-primary-300">
                <GitBranch size={20} />
              </span>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400 dark:text-slate-500">Bracket Map</div>
                <h3 className="mt-1 text-xl font-black text-slate-950 dark:text-slate-100">Road to the final</h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Follow winners left to right through each knockout round.</p>
              </div>
            </div>
            <HeaderChip>{placementStatus.complete ? 'Placements resolved' : `${bracketMatches.filter(m => m.status === 'completed' || m.status === 'forfeit').length}/${bracketMatches.length} matches complete`}</HeaderChip>
          </div>
        </div>
        <div className="overflow-x-auto bg-slate-50/72 p-4 dark:bg-slate-900/30 sm:p-5">
          <div className="inline-flex min-w-max gap-8">
            {mainStages.map((stage, stageIdx) => {
              const stageSlots = bracket.slots
                .filter(s => s.stage === stage)
                .sort((a, b) => a.position - b.position);

              const visibleSlots = stageSlots.filter(slot => {
                const match = slot.matchId ? getMatch(slot.matchId) : null;
                return !(match?.status === 'completed' && (!slot.pair1Id || !slot.pair2Id));
              });

              const spacingFactor = Math.pow(2, stageIdx);
              const cardGap = 14;
              const topPad = (spacingFactor - 1) * (cardGap + 46);

              return (
                <div key={stage} className="w-[250px]">
                  <div className="mb-4 rounded-2xl border border-slate-200 bg-white/86 px-3 py-2 text-center text-xs font-black uppercase tracking-[0.18em] text-slate-500 shadow-sm dark:border-slate-700 dark:bg-slate-800/78 dark:text-slate-300">
                    {formatStageName(stage)}
                  </div>
                  <div className="space-y-3" style={{ paddingTop: topPad > 0 ? `${topPad}px` : undefined }}>
                    {visibleSlots.map((slot, slotIdx) => {
                      const gapStyle = { marginBottom: `${(spacingFactor - 1) * (cardGap + 46)}px` };
                      const connectorHeight = Math.max(52, spacingFactor * 96);
                      return (
                        <div key={slot.id} className="relative" style={visibleSlots.length > 1 ? gapStyle : undefined}>
                          {stageIdx < mainStages.length - 1 && (
                            <>
                              <div className="pointer-events-none absolute left-full top-1/2 hidden h-px w-8 -translate-y-1/2 bg-slate-300 dark:bg-slate-600 sm:block" />
                              {slotIdx % 2 === 0 && visibleSlots[slotIdx + 1] && (
                                <div
                                  className="pointer-events-none absolute left-[calc(100%+2rem)] top-1/2 hidden w-px bg-slate-300 dark:bg-slate-600 sm:block"
                                  style={{ height: `${connectorHeight}px` }}
                                />
                              )}
                            </>
                          )}
                          <MatchCard
                            slot={slot}
                            getMatch={getMatch}
                            pairNames={pairNames}
                            courtNames={courtNames}
                            onScore={openScoring}
                            onReset={canManageKnockout ? requestResetBracketFromSlot : undefined}
                            canEditScores={canEditScores}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </Card>

      {/* Third Place Playoff */}
      {showThirdPlaceMatch && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-700">
          <div className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-3">
            3rd Place Playoff
          </div>
          <div className="max-w-[230px]">
            <MatchCard
              slot={thirdPlaceSlot}
              getMatch={getMatch}
              pairNames={pairNames}
              courtNames={courtNames}
              onScore={openScoring}
              onReset={canManageKnockout ? requestResetBracketFromSlot : undefined}
              canEditScores={canEditScores}
            />
          </div>
        </div>
      )}

      {/* Scoring Modal */}
      {(() => {
        const m = scoringId ? getMatch(scoringId) : null;
        const slot = scoringId ? bracket?.slots.find(s => s.matchId === scoringId) : null;
        const p1Id = slot?.pair1Id || m?.pair1Id || '';
        const p2Id = slot?.pair2Id || m?.pair2Id || '';
        const scoreConflictWarning = m && scoringBaseRevision && getMatchScoreRevision(m) !== scoringBaseRevision
          ? 'This match changed on another device. Close and reopen the score entry before saving.'
          : undefined;
        return (
          <ScoringModal
            isOpen={!!scoringId}
            onClose={() => closeScoring()}
            pair1Name={getPair(p1Id)?.teamName ?? 'Team 1'}
            pair2Name={getPair(p2Id)?.teamName ?? 'Team 2'}
            sets={sets}
            setSets={setSets}
            hasKillGame={hasKillGame}
            killGamePoints={killGamePoints}
            configuredSetCount={configuredSetCount}
            showKillGame={showKillGame}
            activeSetIndex={activeSetIndex}
            setActiveSetIndex={setActiveSetIndex}
            incrementScore={incrementScore}
            onSave={saveScore}
            scoreErrors={scoreErrors}
            conflictWarning={scoreConflictWarning}
            saveDisabled={!!scoreConflictWarning}
          />
        );
      })()}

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

/* ───── Match Card for Bracket ───── */
function MatchCard({
  slot,
  getMatch,
  pairNames,
  courtNames,
  onScore,
  onReset,
  canEditScores = true,
}: {
  slot: BracketSlot;
  getMatch: (id: string) => Match | undefined;
  pairNames: Map<string, string>;
  courtNames: Map<string, string>;
  onScore: (matchId: string) => void;
  onReset?: (slot: BracketSlot) => void;
  canEditScores?: boolean;
}) {
  const match = slot.matchId ? getMatch(slot.matchId) : undefined;
  const p1 = slot.pair1Id ? pairNames.get(slot.pair1Id) || 'TBD' : 'TBD';
  const p2 = slot.pair2Id ? pairNames.get(slot.pair2Id) || 'TBD' : 'TBD';
  const ready = !!(slot.pair1Id && slot.pair2Id);
  const done = match?.status === 'completed';
  const isLive = match?.status === 'in_progress';
  const scheduleLabel = formatMatchSchedule(match?.scheduledTime, match?.courtId ? courtNames.get(match.courtId) : undefined);

  return (
    <div className={`
      rounded-xl border-2 overflow-hidden transition-all duration-200
      ${done
        ? 'border-green-200 dark:border-green-800/60 bg-gradient-to-r from-green-50/60 dark:from-green-900/20 to-white dark:to-slate-800'
        : isLive
        ? 'border-blue-300 dark:border-blue-700/60 bg-blue-50/30 dark:bg-blue-900/20 shadow-md shadow-blue-100/40 dark:shadow-blue-900/20'
        : ready
        ? 'border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 shadow-sm hover:shadow-md hover:border-primary-200 dark:hover:border-primary-700'
        : 'border-dashed border-slate-200 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50'
      }
    `}>
      {/* Team 1 */}
      <div className={`flex items-center justify-between px-3.5 py-2.5 ${
        match?.score?.winnerId === slot.pair1Id ? 'bg-green-50/60 dark:bg-green-900/30' : ''
      }`}>
        <span className={`text-sm truncate max-w-[150px] ${
          match?.score?.winnerId === slot.pair1Id
            ? 'font-bold text-green-700 dark:text-green-400'
            : p1 === 'TBD' ? 'text-slate-300 dark:text-slate-600 italic' : 'text-slate-700 dark:text-slate-300 font-medium'
        }`}>
          {p1}
        </span>
        {done && (
          <span className={`text-xs font-bold tabular-nums ${
            match?.score?.winnerId === slot.pair1Id ? 'text-green-600 dark:text-green-400' : 'text-slate-400 dark:text-slate-500'
          }`}>
            {match?.score?.setsWonByPair1 ?? 0}
          </span>
        )}
      </div>

      <div className="h-px bg-slate-100 dark:bg-slate-700 mx-3" />

      {/* Team 2 */}
      <div className={`flex items-center justify-between px-3.5 py-2.5 ${
        match?.score?.winnerId === slot.pair2Id ? 'bg-green-50/60 dark:bg-green-900/30' : ''
      }`}>
        <span className={`text-sm truncate max-w-[150px] ${
          match?.score?.winnerId === slot.pair2Id
            ? 'font-bold text-green-700 dark:text-green-400'
            : p2 === 'TBD' ? 'text-slate-300 dark:text-slate-600 italic' : 'text-slate-700 dark:text-slate-300 font-medium'
        }`}>
          {p2}
        </span>
        {done && (
          <span className={`text-xs font-bold tabular-nums ${
            match?.score?.winnerId === slot.pair2Id ? 'text-green-600 dark:text-green-400' : 'text-slate-400 dark:text-slate-500'
          }`}>
            {match?.score?.setsWonByPair2 ?? 0}
          </span>
        )}
      </div>

      {scheduleLabel && (
        <div className="px-3.5 pb-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {scheduleLabel}
        </div>
      )}

      {/* Footer: score detail or action button */}
      {done && match?.score?.sets?.length > 0 ? (
        <div className="px-3.5 py-1.5 bg-slate-50/80 dark:bg-slate-700/50 border-t border-slate-100 dark:border-slate-700 space-y-1">
          <div>
            <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">{formatMatchScoreLine(match.score.sets)}</span>
          </div>
          {canEditScores && (
            <div className="grid gap-1 sm:grid-cols-2">
              <button
                onClick={() => onScore(match.id)}
                className="w-full px-2 py-1 rounded-lg bg-slate-200/60 dark:bg-slate-600/40 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors cursor-pointer"
              >
                Edit Score
              </button>
              {onReset && (
                <button
                  onClick={() => onReset(slot)}
                  className="w-full px-2 py-1 rounded-lg bg-amber-100/80 text-amber-800 hover:bg-amber-200 dark:bg-amber-900/30 dark:text-amber-200 dark:hover:bg-amber-900/50 text-[11px] font-semibold transition-colors cursor-pointer"
                >
                  Correct Path
                </button>
              )}
            </div>
          )}
        </div>
      ) : ready && match && canEditScores ? (
        <div className="border-t border-primary-100 dark:border-primary-800/50">
          <button
            onClick={() => onScore(match.id)}
            className="w-full px-3 py-2 bg-primary-50 dark:bg-primary-900/30 hover:bg-primary-100 dark:hover:bg-primary-900/50 text-primary-700 dark:text-primary-400 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Play size={11} /> {isLive ? 'Continue Scoring' : 'Enter Score'}
          </button>
          {isLive && onReset && (
            <button
              onClick={() => onReset(slot)}
              className="w-full px-3 py-1.5 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-900/20 dark:text-amber-200 dark:hover:bg-amber-900/40 text-[11px] font-semibold transition-colors cursor-pointer"
            >
              Reset Live Match
            </button>
          )}
        </div>
      ) : ready && match && !canEditScores && (isLive || done) ? (
        <div className="px-3.5 py-1.5 bg-slate-50/80 dark:bg-slate-700/50 border-t border-slate-100 dark:border-slate-700 flex items-center justify-center gap-1 text-[11px] text-slate-400 dark:text-slate-500">
          <Eye size={10} /> {isLive ? 'In Progress' : 'View Only'}
        </div>
      ) : null}
    </div>
  );
}

import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useCourtStore } from '../stores/courtStore';
import { Card } from '../components/common/Card';
import { HorizontalScroller } from '../components/common/HorizontalScroller';
import { Button } from '../components/common/Button';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { ActionRow } from '../components/common/ActionRow';
import { PageContainer } from '../components/layout/index';
import { ScoringModal } from '../components/ScoringModal';
import { Trophy, Play, Crown, Printer, Eye, Lock, RotateCcw, Medal } from 'lucide-react';
import { Fragment, useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useKeyboardScoring } from '../hooks/useKeyboardScoring';
import { getBracketPlacementStatus } from '../utils/algorithms/bracketGenerator';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { calculateMatchScore, getSetWinner, normalizeScoringSettings, usesKillGameFormat } from '../utils/scoring/badmintonRules';
import { validateMatchSets } from '../utils/scoring/matchValidation';
import { incompleteMatchMessage } from '../utils/scoring/scoreMessages';
import { formatMatchSchedule, formatMatchScoreLine, formatStageName } from '../utils/formatters';
import { KnockoutBracket, BracketSlot, SetScore, MatchStage, Match, MatchScore, MatchBracket, TournamentSettings, GroupStanding } from '../types';
import { useToastStore } from '../stores/toastStore';
import { ensureArray } from '../utils/firebaseSanitize';
import { KnockoutRoundRobinView } from './KnockoutRoundRobinView';
import { useUnstartAbandonedScoring } from '../hooks/useUnstartAbandonedScoring';
import { usePermissions } from '../hooks/usePermissions';
import { shouldUseRoundRobinKnockout } from '../utils/tournamentFormats';
import { getKnockoutStageGate } from '../utils/tournamentStageGates';
import { getMatchScoreRevision } from '../utils/scoreRevision';
import { getCourtIdsHeldByMatches, getKnockoutMatchIds, hasManualKnockoutResults, resolveWithdrawnWalkovers, type WalkoverBrackets } from '../utils/knockoutMaintenance';
import { getForfeitScoring } from '../utils/scoring/forfeitScoring';
import {
  advanceMatchWinner,
  findBracketForMatch,
  generateKnockoutStage,
  getBracketMatches,
  getKnockoutStageStatus,
  getLockedDependentForMatch,
  getPlateGenerationSettings,
  getPlateLabel,
  isPlateEnabled,
  isPlateViable,
  plateWinnerTakesThird,
  resetBracketFromMatch,
  splitKnockoutQualifiers,
} from '../utils/plateBracket';
import { getTournamentPlacementSummary } from '../utils/tournamentPlacements';
import { getMatchStageLabel } from '../utils/matchStageLabel';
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
    <PageContainer className="animate-fadeIn">
      <PageHeader
        title="Knockout Stage"
        description="The knockout stage opens only after the required previous stage is complete."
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
    </PageContainer>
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

  // A record with no slots (sync dropped an empty array) is no bracket: it must not block Generate.
  if (slots.length === 0) return null;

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
  const { addMatches, getMatch, startMatch, unstartMatch, completeMatch, forfeitMatch, saveMatchProgress, getMatchesByGroup, getMatchesByTournament, deleteMatchesByIds } = useMatchStore();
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
  const [activeBracketTab, setActiveBracketTab] = useState<MatchBracket>('main');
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
  // The match this score entry started itself (tapping Score on a scheduled match starts it).
  const autoStartedMatchId = useRef<string | null>(null);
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
          // Optional fields must come from the knockout settings only, otherwise the
          // group stage's cap / kill-game point leaks into the knockout rules.
          deuceCap: baseSettings.knockoutSettings.deuceCap,
          killGamePoints: baseSettings.knockoutSettings.killGamePoints,
          allowMatchDraws: false,
        }
      : {
          ...baseSettings,
          allowMatchDraws: false,
        };

    // Knockout tie-breaker rule: if finals are best-of-2, use a kill game as set 3.
    // finalsSettings always forces allowMatchDraws: false, so this upgrades 2 sets → 3 + kill game.
    return normalizeScoringSettings(finalsSettings);
  }, [baseSettings, tournament]);
  const configuredSetCount = Math.max(1, knockoutScoringSettings.numberOfSets || 1);
  // A best-of-3 knockout never has a kill game, whatever stale killGamePoints is stored.
  const hasKillGame = usesKillGameFormat(knockoutScoringSettings);
  const killGamePoints = hasKillGame ? knockoutScoringSettings.killGamePoints : undefined;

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
  // The plate bracket has its own state: it is read straight from the tournament record and never
  // goes through the main bracket's local state / localStorage mirror.
  const plateBracket = useMemo(() => {
    const normalized = normalizeBracket(tournament?.plateBracket, tournamentId);
    return normalized && normalized.slots.length > 0 ? normalized : null;
  }, [tournament?.plateBracket, tournamentId]);
  const plateLabel = getPlateLabel(tournament);
  const bracketMatches = getBracketMatches(bracket ?? undefined, allTournamentMatches);
  const plateMatches = getBracketMatches(plateBracket ?? undefined, allTournamentMatches);
  const placementStatus = getBracketPlacementStatus(bracket, bracketMatches);
  const finalWinnerId = placementStatus.championId;
  const tournamentStatus = tournament?.status;
  // Event completes only when the main bracket AND the plate bracket (if any) are finished.
  const stageStatus = getKnockoutStageStatus(tournament, allTournamentMatches);
  const plateStatus = stageStatus.plate;
  const knockoutStageComplete = placementStatus.complete && stageStatus.complete;
  const placementSummary = getTournamentPlacementSummary(tournament, allTournamentMatches, pairNames);
  const activeTab: MatchBracket = plateBracket ? activeBracketTab : 'main';

  useEffect(() => {
    if (placementStatus.complete && finalWinnerId) {
      setShowCelebration(true);
    }
  }, [placementStatus.complete, finalWinnerId]);

  useEffect(() => {
    if (!tournamentStatus || !bracket) return;

    if (knockoutStageComplete && tournamentStatus !== 'completed') {
      setTournamentStatus(tournamentId, 'completed');
    } else if (!knockoutStageComplete && tournamentStatus === 'completed') {
      setTournamentStatus(tournamentId, 'knockout');
    }
  }, [bracket, knockoutStageComplete, setTournamentStatus, tournamentId, tournamentStatus]);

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
      // Legacy mirror only: adopt it while its matches still exist. After Reset Finals on another
      // device the matches are gone, and writing this stale copy back would resurrect a bracket whose
      // slots point at deleted matches (nothing to score, and Generate refuses: "already exists").
      const liveMatches = useMatchStore.getState().matches;
      const stillLive = !!localBracket && localBracket.slots.some((slot) => !!slot.matchId && !!liveMatches[slot.matchId]);
      if (!localBracket || !stillLive) {
        if (localBracket) {
          try { localStorage.removeItem(`badminton-bracket-${tournamentId}`); } catch { /* ignore storage cleanup errors */ }
        }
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

  /** Standings per group (withdrawn teams removed) + advancing count: the single input to the knockout generator and the preview. */
  const buildStageInputs = useCallback(() => {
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
    return { sbg, gn, advancersPerGroup };
  }, [tournament.format, knockoutAdvancersPerGroup, competingPairs, groups, getMatchesByGroup, pairNames, withdrawnPairIds]);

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
        const { sbg, gn, advancersPerGroup } = buildStageInputs();
        const { bracket: nb, matches, plateBracket: np, allMatches } = generateKnockoutStage(tournamentId, sbg, gn, baseSettings.thirdPlacePlayoff ?? true, advancersPerGroup, {
          wildcardAdvancers: baseSettings.wildcardAdvancers,
          qualifiedTeamsCount: baseSettings.qualifiedTeamsCount,
          placementPlayoffType: baseSettings.placementPlayoffType,
          plate: getPlateGenerationSettings(tournament),
        });
        if (matches.length === 0 || nb.slots.length === 0) {
          addToast({ type: 'error', message: 'At least 2 non-withdrawn teams must qualify before generating the bracket.' });
          return;
        }
        addMatches(allMatches);
        setBracket(nb);
        updateTournament(tournamentId, { knockoutBracket: nb, ...(np ? { plateBracket: np } : {}) });
        try { localStorage.setItem(`badminton-bracket-${tournamentId}`, JSON.stringify(nb)); } catch (e) { console.warn('localStorage full, bracket already in tournament record', e); }
        const plateNote = np ? ` ${getPlateLabel(tournament)} bracket created for teams outside the main knockout.` : '';
        addToast({ type: 'success', message: `Knockout bracket generated!${plateNote}` });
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
    buildStageInputs,
    knockoutAdvancersPerGroup,
    addMatches,
    addToast,
    updateTournament,
    canManageKnockout,
    bracket,
    generating,
    baseSettings.wildcardAdvancers,
    baseSettings.qualifiedTeamsCount,
    baseSettings.placementPlayoffType,
    baseSettings.thirdPlacePlayoff,
  ]);

  const resetKnockoutStage = () => {
    if (!canManageKnockout) return;
    const knockoutMatchIds = getKnockoutMatchIds(allTournamentMatches);
    // Free only courts a knockout match holds; a court now running a group match stays as it is.
    getCourtIdsHeldByMatches(courts, knockoutMatchIds).forEach(clearStaleCourtAssignment);
    deleteMatchesByIds(knockoutMatchIds);
    setBracket(null);
    setScoringId(null);
    setScoringBaseRevision(null);
    setInitialScoringSets([]);
    updateTournament(tournamentId, { knockoutBracket: undefined, plateBracket: undefined });
    setActiveBracketTab('main');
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
        ? `This clears every knockout match, score, and advancement path${plateBracket ? ` in the main bracket and the ${plateLabel} bracket` : ''}. Group results and registered teams stay intact.`
        : `This clears the generated knockout bracket${plateBracket ? ` and the ${plateLabel} bracket` : ''} and unscored finals matches so you can generate a new format.`,
    });
  };

  const resetBracketFromSlot = (slot: BracketSlot) => {
    if (!bracket || !canManageKnockout || !slot.matchId) return;
    // Bracket-isolated: only the bracket that owns this match is reset, the other is untouched.
    const result = resetBracketFromMatch(tournament, slot.matchId, allTournamentMatches);
    if (!result) return;
    // result.matches already have courtId cleared, so read the court records: free a court only
    // while one of the reset matches holds it.
    getCourtIdsHeldByMatches(courts, result.affectedMatchIds).forEach(clearStaleCourtAssignment);
    addMatches(result.matches);
    if (result.kind === 'plate' && result.plateBracket) {
      updateTournament(tournamentId, { plateBracket: result.plateBracket });
    } else if (result.knockoutBracket) {
      setBracket(result.knockoutBracket);
      updateTournament(tournamentId, { knockoutBracket: result.knockoutBracket });
      try { localStorage.setItem(`badminton-bracket-${tournamentId}`, JSON.stringify(result.knockoutBracket)); } catch { /* ignore storage cleanup errors */ }
    }
    // A reset path can contain a team that withdrew: walk its opponent through again (idempotent).
    const walked = resolveWalkovers(result.kind === 'plate'
      ? { plateBracket: result.plateBracket }
      : { knockoutBracket: result.knockoutBracket });
    if (walked.walkovers.length > 0) {
      if (result.kind === 'plate' && walked.plateBracket) {
        updateTournament(tournamentId, { plateBracket: walked.plateBracket });
      } else if (walked.knockoutBracket) {
        setBracket(walked.knockoutBracket);
        updateTournament(tournamentId, { knockoutBracket: walked.knockoutBracket });
        try { localStorage.setItem(`badminton-bracket-${tournamentId}`, JSON.stringify(walked.knockoutBracket)); } catch { /* ignore storage cleanup errors */ }
      }
    }
    if (tournament.status === 'completed') setTournamentStatus(tournamentId, 'knockout');
    addToast({ type: 'warning', message: `${result.affectedMatchIds.length} ${result.kind === 'plate' ? `${plateLabel} ` : ''}bracket match${result.affectedMatchIds.length === 1 ? '' : 'es'} reset for correction.` });
  };

  const requestResetBracketFromSlot = (slot: BracketSlot) => {
    const owner = slot.matchId ? findBracketForMatch(tournament, slot.matchId)?.kind : undefined;
    setConfirmAction({
      action: () => resetBracketFromSlot(slot),
      title: `Reset ${getMatchStageLabel({ stage: slot.stage, bracket: owner }, tournament)} Path?`,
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
    setScoreErrors([]);
    // Resume on the first set that has not been finished (a match saved between sets).
    const firstOpenSet = nextSets.findIndex((set) => !set.isComplete);
    setActiveSetIndex(m?.status === 'in_progress' && firstOpenSet > 0 ? firstOpenSet : 0);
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

  // Forfeits (and advances) bracket matches where one team withdrew while its opponent was still TBD.
  const resolveWalkovers = (brackets: WalkoverBrackets): ReturnType<typeof resolveWithdrawnWalkovers> => {
    const walked = resolveWithdrawnWalkovers(brackets, withdrawnPairIds, {
      getMatches: () => useMatchStore.getState().getMatchesByTournament(tournamentId),
      forfeit: (match, winnerId) => {
        const { setsToWin, pointsPerSet } = getForfeitScoring(match, tournament.settings);
        return forfeitMatch(match.id, winnerId, setsToWin, pointsPerSet).ok;
      },
      saveMatches: (matches) => addMatches(matches),
    });
    walked.walkovers.forEach((walkover) => {
      addToast({
        type: 'info',
        message: `${pairNames.get(walkover.loserId) || 'A team'} has withdrawn: walkover to ${pairNames.get(walkover.winnerId) || 'the opponent'}.`,
      });
    });
    return walked;
  };

  // "Not started — put back": the match was started by mistake (or the players are not on court yet).
  const putBackMatch = () => {
    if (!scoringId) return;
    const result = unstartMatch(scoringId, { expectedRevision: scoringBaseRevision });
    if (!result.ok) {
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

    // Resolve the owning bracket (main or plate) so scoring, locks and advancement never cross over.
    const handle = findBracketForMatch(tournament, scoringId);
    const currentSlot = handle?.slot;
    const pair1Id = currentSlot?.pair1Id || m.pair1Id;
    const pair2Id = currentSlot?.pair2Id || m.pair2Id;
    const isThirdPlaceMatch = currentSlot?.stage === 'third_place';
    if (currentSlot && m.status === 'completed') {
      const lockedDependent = getLockedDependentForMatch(tournament, scoringId, allTournamentMatches);
      if (lockedDependent) {
        setScoreErrors([
          `${getMatchStageLabel({ stage: lockedDependent.stage, bracket: handle?.kind }, tournament)} has already started or been scored. Reopen downstream matches before changing this result.`,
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
    const pairsChanged = pair1Id !== m.pair1Id || pair2Id !== m.pair2Id;
    if (pairsChanged) {
      // The bracket slot is the source of truth for who plays; bring the match record in line first.
      addMatches([{ ...m, pair1Id, pair2Id }]);
    }
    // The revision includes the pair ids, so after that patch compare against the patched match.
    const expectedRevision = pairsChanged ? getMatchScoreRevision({ ...m, pair1Id, pair2Id }) : scoringBaseRevision;
    const completedMatchForStatus: Match = {
      ...m,
      pair1Id,
      pair2Id,
      score: finalScore,
      status: 'completed',
      completedAt: new Date().toISOString(),
    };

    const completeResult = completeMatch(scoringId, finalScore, { expectedRevision });
    if (!completeResult.ok) {
      setScoreErrors([completeResult.message]);
      addToast({ type: 'error', message: completeResult.message });
      return;
    }
    autoStartedMatchId.current = null;

    if (finalScore.winnerId && handle) {
      const loserId = finalScore.winnerId === pair1Id ? pair2Id : pair1Id;
      // Advance from the LATEST tournament and matches, not this render's copy: a score entry can stay
      // open for a long time while other phones finish matches in the same bracket, and writing the
      // bracket back from an older copy would drop their winners.
      const latestTournament = useTournamentStore.getState().tournaments[tournamentId] ?? tournament;
      const latestMatches = useMatchStore.getState().getMatchesByTournament(tournamentId);
      const latestHandle = findBracketForMatch(latestTournament, scoringId) ?? handle;
      const ownerMatches = getBracketMatches(latestHandle.bracket, latestMatches)
        .map((match) => (match.id === scoringId ? completedMatchForStatus : match));
      const routed = advanceMatchWinner(latestTournament, scoringId, finalScore.winnerId, loserId, ownerMatches);
      if (routed) {
        // Write only the matches whose teams actually changed (the next slots), never a whole stale copy.
        const latestById = new Map(latestMatches.map((existing) => [existing.id, existing]));
        const matchesToSync = routed.matches.filter((um) => {
          if (um.id === scoringId) return false;
          const existing = latestById.get(um.id);
          return !existing || existing.pair1Id !== um.pair1Id || existing.pair2Id !== um.pair2Id;
        });
        if (matchesToSync.length > 0) {
          addMatches(matchesToSync);
        }

        // A team that withdrew while waiting for this winner gets no match: walk the winner through.
        const walked = resolveWalkovers(routed.kind === 'plate'
          ? { plateBracket: routed.plateBracket }
          : { knockoutBracket: routed.knockoutBracket });
        const nextTournament = {
          ...latestTournament,
          ...(walked.knockoutBracket ? { knockoutBracket: walked.knockoutBracket } : {}),
          ...(walked.plateBracket ? { plateBracket: walked.plateBracket } : {}),
        };
        if (routed.kind === 'plate' && walked.plateBracket) {
          updateTournament(tournamentId, { plateBracket: walked.plateBracket });
        } else if (walked.knockoutBracket) {
          setBracket(walked.knockoutBracket);
          updateTournament(tournamentId, { knockoutBracket: walked.knockoutBracket });
          try { localStorage.setItem(`badminton-bracket-${tournamentId}`, JSON.stringify(walked.knockoutBracket)); } catch (e) { console.warn('localStorage full, bracket already in tournament record', e); }
        }

        // The event completes only when the main bracket AND the plate (if any) are finished.
        const mergedMatches = useMatchStore.getState().getMatchesByTournament(tournamentId);
        if (getKnockoutStageStatus(nextTournament, mergedMatches).complete) {
          setTournamentStatus(tournamentId, 'completed');
        } else if (tournament.status === 'completed') {
          setTournamentStatus(tournamentId, 'knockout');
        }
      }
    }
    addToast({ type: 'success', message: 'Match result saved!' });
    setScoringId(null);
    setScoringBaseRevision(null);
    setInitialScoringSets([]);
  };

  // Between sets: store the sets played so far. The match stays live; nothing advances in the bracket
  // and nothing counts as a result until the final score is saved.
  const saveProgress = () => {
    if (!scoringId || !bracket || !tournament) return;
    const m = getMatch(scoringId);
    if (!m) return;
    if (scoringBaseRevision && getMatchScoreRevision(m) !== scoringBaseRevision) {
      setScoreErrors(['This match changed on another device. Close and reopen the score entry before saving.']);
      return;
    }
    const validation = validateMatchSets(sets, knockoutScoringSettings);
    if (!validation.valid) {
      setScoreErrors(validation.errors);
      return;
    }
    const handle = findBracketForMatch(tournament, scoringId);
    const pair1Id = handle?.slot?.pair1Id || m.pair1Id;
    const pair2Id = handle?.slot?.pair2Id || m.pair2Id;
    const score = calculateMatchScore(sets, pair1Id, pair2Id, knockoutScoringSettings);
    if (score.isComplete) {
      setScoreErrors(['The match is already decided. Use Save Score to finish it.']);
      return;
    }
    const result = saveMatchProgress(scoringId, score, { expectedRevision: scoringBaseRevision });
    if (!result.ok) {
      setScoreErrors([result.message]);
      addToast({ type: 'error', message: result.message });
      return;
    }
    autoStartedMatchId.current = null;
    addToast({ type: 'success', message: 'Progress saved. The match stays live until you enter the final score.' });
    closeScoring(true);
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

  // `?match=<id>` (Live "Continue scoring", Today "Now playing"): open the score entry of a live match once, then drop the param.
  const [searchParams, setSearchParams] = useSearchParams();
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
    if (linked && linked.tournamentId === tournamentId && linked.stage !== 'group' && linked.status === 'in_progress' && canEditScores) {
      openScoringRef.current(linkedMatchId);
    }
  }, [linkedMatchId, getMatch, tournamentId, canEditScores, searchParams, setSearchParams]);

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

    // Name the real first round (R16 with 12 qualifiers, semi-finals with 4, ...), not a fixed "quarter-finals".
    const firstRoundPath = (() => {
      if (baseSettings.placementPlayoffType === 'direct_rank_matches') return undefined;
      const { sbg, gn, advancersPerGroup } = buildStageInputs();
      const qualifierCount = tournament.format === 'single_elimination'
        ? competingPairs.length
        : splitKnockoutQualifiers(sbg, gn, advancersPerGroup, {
            wildcardAdvancers: baseSettings.wildcardAdvancers,
            qualifiedTeamsCount: baseSettings.qualifiedTeamsCount,
          }).mainQualifiers.length;
      if (qualifierCount < 2) return undefined;
      const rounds = ['final', 'semi-finals', 'quarter-finals', 'round of 16', 'round of 32', 'round of 64'];
      const roundCount = Math.min(rounds.length, Math.ceil(Math.log2(qualifierCount)));
      return rounds.slice(0, roundCount).reverse();
    })();

    // Pre-generation preview of who goes to the main bracket vs the Plate.
    const preview = !hasStaleKnockoutMatches && isPlateEnabled(tournament) && tournament.format !== 'single_elimination'
      ? (() => {
          const { sbg, gn, advancersPerGroup } = buildStageInputs();
          const plateSettings = getPlateGenerationSettings(tournament);
          const split = splitKnockoutQualifiers(sbg, gn, advancersPerGroup, {
            wildcardAdvancers: baseSettings.wildcardAdvancers,
            qualifiedTeamsCount: baseSettings.qualifiedTeamsCount,
            plateMaxRank: plateSettings.maxRank,
          });
          const viable = isPlateViable(split, gn, baseSettings.placementPlayoffType);
          const perGroup = new Map<string, number>();
          split.plateQualifiers.forEach((q) => perGroup.set(q.groupName, (perGroup.get(q.groupName) || 0) + 1));
          const sameGroupPlate = Array.from(perGroup.values()).some((n) => n > 1);
          return { split, viable, sameGroupPlate, groupCount: gn.length };
        })()
      : null;

    return (
      <PageContainer className="animate-fadeIn">
        <PageHeader
          title="Knockout Stage"
          description={tournament.format === 'single_elimination'
            ? 'Generate the elimination bracket directly from registered teams when the field is ready.'
            : 'Generate the elimination bracket from group standings when the field is ready.'}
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
                    ? ` Top ${knockoutAdvancersPerGroup} teams from each group will advance${firstRoundPath ? ` to the ${firstRoundPath[0]}` : ''}.`
                    : ' Top team from each group will advance.'}
                </>
              )}
          </p>
          {preview && (
            <div className="mx-auto mb-6 max-w-2xl text-left" data-testid="plate-preview">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Main bracket ({preview.split.mainQualifiers.length})</div>
                  <ul className="mt-2 space-y-1 text-sm text-slate-800">
                    {preview.split.mainQualifiers.map((q) => (
                      <li key={q.pairId} className="flex justify-between gap-2">
                        <span className="truncate font-medium">{q.teamName}</span>
                        <span className="shrink-0 text-xs text-slate-500">{q.wildcard ? 'Wildcard' : `${q.groupName} #${q.groupRank}`}</span>
                      </li>
                    ))}
                  </ul>
                </div>
                <div className="rounded-lg border border-slate-200 bg-white p-3">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-500">{plateLabel} ({preview.split.plateQualifiers.length})</div>
                  {preview.viable ? (
                    <ul className="mt-2 space-y-1 text-sm text-slate-800">
                      {preview.split.plateQualifiers.map((q) => (
                        <li key={q.pairId} className="flex justify-between gap-2">
                          <span className="truncate font-medium">{q.teamName}</span>
                          <span className="shrink-0 text-xs text-slate-500">{q.groupName} #{q.groupRank}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-2 text-sm text-slate-600">
                      {preview.groupCount < 2
                        ? `A ${plateLabel} bracket needs at least 2 groups, so none will be created.`
                        : `Fewer than 2 teams would play the ${plateLabel}, so no ${plateLabel} bracket will be created.`}
                    </p>
                  )}
                </div>
              </div>
              {preview.viable && preview.sameGroupPlate && (
                <p className="mt-3 text-xs text-slate-500">
                  Teams from the same group are kept apart in the first {plateLabel} round where possible.
                </p>
              )}
              <p className="mt-2 text-xs text-slate-500">Preview from the current group standings. Ties are resolved when the bracket is generated.</p>
            </div>
          )}
          {canManageKnockout ? (
            hasStaleKnockoutMatches ? (
              <Button variant="secondary" onClick={requestResetKnockoutStage} size="lg">
                <RotateCcw size={18} /> Reset Old Finals
              </Button>
            ) : (
              <Button onClick={() => setConfirmAction({
                action: handleGenerate,
                title: 'Generate Knockout Bracket',
                message: (tournament.format === 'single_elimination'
                  ? 'This will seed all registered teams into a direct elimination bracket.'
                  : knockoutAdvancersPerGroup >= 2
                  ? `This will create the knockout bracket. Top ${knockoutAdvancersPerGroup} teams from each group advance${firstRoundPath ? ` to ${firstRoundPath.join(' → ')}` : ''}.`
                  : 'This will create the knockout bracket from group stage results. Top teams from each group will advance to the elimination rounds.')
                  + (tournament.format !== 'single_elimination' && isPlateEnabled(tournament) ? ` Teams that do not qualify will play the separate ${plateLabel} bracket.` : ''),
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
      </PageContainer>
    );
  }

  /* ─── Organize stages ─── */
  const mainStages = stageOrder.filter(s => bracket.slots.some(sl => sl.stage === s));
  const champion = placementStatus.championId;
  const runnerUp = placementStatus.runnerUpId;
  const plateSummary = placementSummary.plate;
  // With "Plate winner takes 3rd place" the third step of the podium is the Plate winner.
  const plateIsThird = plateWinnerTakesThird(tournament) && !!plateBracket;
  const thirdPlaceWinner = plateIsThird ? plateSummary?.winner?.pairId : placementStatus.thirdPlaceId;
  const showThirdPlacePodium = plateIsThird || !!thirdPlaceWinner;
  const nameOf = (pairId?: string) => (pairId ? pairNames.get(pairId) || 'TBD' : 'TBD');

  return (
    <PageContainer className="animate-fadeIn">
      <PageHeader
        title="Knockout Stage"
        description="Score elimination matches and follow teams through each round."
        meta={(
          <>
            <HeaderChip>{mainStages.length} active round{mainStages.length === 1 ? '' : 's'}</HeaderChip>
            {plateBracket && <HeaderChip>{plateLabel} bracket</HeaderChip>}
          </>
        )}
        actions={
          <ActionRow align="end" data-print-hide>
            {canManageKnockout && (
              <Button variant="secondary" onClick={requestResetKnockoutStage}>
                <RotateCcw size={14} aria-hidden="true" /> Reset Finals
              </Button>
            )}
            <Button variant="secondary" onClick={() => window.print()}>
              <Printer size={16} /> Print
            </Button>
          </ActionRow>
        }
      />

      {champion && placementStatus.complete && showCelebration && (
        <Card className="relative overflow-hidden border border-amber-200 dark:border-amber-700/50 bg-amber-50 dark:bg-amber-900/20 animate-scaleIn">
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute -top-10 -left-8 h-28 w-28 rounded-full bg-amber-200/30 blur-3xl" />
          </div>

          <div className="relative" data-testid="podium-card">
            <div className="flex items-center justify-between gap-3 mb-4">
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-700 dark:text-amber-300">
                  {knockoutStageComplete ? 'Tournament Complete' : 'Main bracket complete'}
                </div>
                <h3 className="text-2xl font-black text-amber-900 dark:text-amber-200">Winners Podium</h3>
              </div>
              <Button variant="ghost" size="sm" className="min-h-11 sm:min-h-9" onClick={() => setShowCelebration(false)} data-print-hide>
                Hide
              </Button>
            </div>

            {plateSummary && (
              <div className="mb-2 text-xs font-bold uppercase tracking-[0.16em] text-amber-700 dark:text-amber-300">Main bracket</div>
            )}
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
                  <div className="text-xs uppercase tracking-wider text-orange-700 dark:text-orange-300 font-semibold">3rd Place{plateIsThird ? ` (${plateLabel} winner)` : ''}</div>
                  <div className="mt-1 text-xl font-extrabold text-orange-900 dark:text-orange-100">{thirdPlaceWinner ? pairNames.get(thirdPlaceWinner) || 'TBD' : 'TBD'}</div>
                </div>
              )}
            </div>

            {plateSummary && (
              <div className="mt-5 border-t border-amber-200/80 pt-4" data-testid="plate-podium">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.16em] text-amber-700 dark:text-amber-300">
                  <Medal size={14} aria-hidden="true" /> {plateSummary.label}
                </div>
                {plateSummary.complete && plateSummary.winner ? (
                  <div className={`grid gap-3 ${plateSummary.third ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
                    <div className="rounded-xl border border-amber-300/70 bg-white/60 p-4">
                      <div className="text-xs uppercase tracking-wider text-amber-700 font-semibold">{plateSummary.label} winner</div>
                      <div className="mt-1 text-lg font-extrabold text-amber-900">{plateSummary.winner.teamName}</div>
                    </div>
                    {plateSummary.runnerUp && (
                      <div className="rounded-xl border border-slate-300/70 bg-white/60 p-4">
                        <div className="text-xs uppercase tracking-wider text-slate-600 font-semibold">{plateSummary.label} runner-up</div>
                        <div className="mt-1 text-lg font-extrabold text-slate-900">{plateSummary.runnerUp.teamName}</div>
                      </div>
                    )}
                    {plateSummary.third && (
                      <div className="rounded-xl border border-orange-300/70 bg-white/60 p-4">
                        <div className="text-xs uppercase tracking-wider text-orange-700 font-semibold">{plateSummary.label} third</div>
                        <div className="mt-1 text-lg font-extrabold text-orange-900">{plateSummary.third.teamName}</div>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-sm text-amber-900">The {plateSummary.label} bracket is still in progress.</p>
                )}
              </div>
            )}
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

      {plateBracket && (
        <div
          role="tablist"
          aria-label="Knockout brackets"
          className="inline-flex w-full rounded-xl border border-slate-200 bg-white p-1 shadow-sm sm:w-auto"
          data-print-hide
        >
          {([
            { kind: 'main' as const, label: 'Main bracket', done: placementStatus.complete },
            { kind: 'plate' as const, label: plateLabel, done: !!plateStatus?.complete },
          ]).map((tab) => (
            <button
              key={tab.kind}
              type="button"
              role="tab"
              id={`bracket-tab-${tab.kind}`}
              aria-selected={activeTab === tab.kind}
              aria-controls={`bracket-panel-${tab.kind}`}
              onClick={() => setActiveBracketTab(tab.kind)}
              className={`min-h-11 flex-1 cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:flex-none ${
                activeTab === tab.kind ? 'bg-primary-600 text-white' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {tab.label}
              {tab.done && <span className="ml-1.5 text-xs font-medium opacity-80">(done)</span>}
            </button>
          ))}
        </div>
      )}

      {activeTab === 'plate' && plateBracket ? (
        <div role="tabpanel" id="bracket-panel-plate" aria-labelledby="bracket-tab-plate" className="space-y-4">
          {plateStatus?.championId && (
            <div className="flex items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4" data-testid="plate-champion">
              <Medal size={24} className="text-amber-600" aria-hidden="true" />
              <div>
                <div className="text-xs font-semibold uppercase tracking-wider text-amber-700">{plateLabel} champion</div>
                <div className="text-lg font-bold text-amber-900">{nameOf(plateStatus.championId)}</div>
              </div>
            </div>
          )}
          {plateStatus?.thirdPlacePending && (
            <Card className="border border-orange-200 bg-orange-50/80">
              <div className="text-sm font-bold text-orange-900">{plateLabel} 3rd place playoff pending</div>
              <div className="text-sm text-orange-700">Score the {plateLabel} 3rd place match before closing this tournament.</div>
            </Card>
          )}
          <BracketBoard
            kind="plate"
            title={plateLabel}
            subtitle={`Teams outside the main knockout play on here. Winner is the ${plateLabel} champion.`}
            bracket={plateBracket}
            matches={plateMatches}
            status={plateStatus ?? getBracketPlacementStatus(plateBracket, plateMatches)}
            getMatch={getMatch}
            pairNames={pairNames}
            courtNames={courtNames}
            onScore={openScoring}
            onReset={canManageKnockout ? requestResetBracketFromSlot : undefined}
            canEditScores={canEditScores}
          />
        </div>
      ) : (
        <div role={plateBracket ? 'tabpanel' : undefined} id="bracket-panel-main" aria-labelledby={plateBracket ? 'bracket-tab-main' : undefined}>
          <BracketBoard
            kind="main"
            title="Road to the final"
            subtitle="Follow winners left to right through each knockout round."
            bracket={bracket}
            matches={bracketMatches}
            status={placementStatus}
            getMatch={getMatch}
            pairNames={pairNames}
            courtNames={courtNames}
            onScore={openScoring}
            onReset={canManageKnockout ? requestResetBracketFromSlot : undefined}
            canEditScores={canEditScores}
          />
        </div>
      )}

      {/* Scoring Modal */}
      {(() => {
        const m = scoringId ? getMatch(scoringId) : null;
        const slot = scoringId ? findBracketForMatch(tournament, scoringId)?.slot : null;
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
            onSaveProgress={configuredSetCount > 1 ? saveProgress : undefined}
            onPutBack={m?.status === 'in_progress' && !m.score.isComplete && !m.score.winnerId ? requestPutBackMatch : undefined}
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
    </PageContainer>
  );
}

/* ───── Bracket board (one bracket: main or plate) ───── */
const stageOrder: MatchStage[] = ['round_of_64', 'round_of_32', 'round_of_16', 'quarterfinal', 'semifinal', 'final'];

function BracketBoard({
  kind,
  title,
  subtitle,
  bracket,
  matches,
  status,
  getMatch,
  pairNames,
  courtNames,
  onScore,
  onReset,
  canEditScores,
}: {
  kind: MatchBracket;
  title: string;
  subtitle: string;
  bracket: KnockoutBracket;
  matches: Match[];
  status: ReturnType<typeof getBracketPlacementStatus>;
  getMatch: (id: string) => Match | undefined;
  pairNames: Map<string, string>;
  courtNames: Map<string, string>;
  onScore: (matchId: string) => void;
  onReset?: (slot: BracketSlot) => void;
  canEditScores: boolean;
}) {
  const stages = stageOrder.filter(stage => bracket.slots.some(sl => sl.stage === stage));
  // Rows of the bracket grid = slots in the first round (later rounds span 2, 4, ... rows).
  const firstRoundRows = Math.max(1, ...bracket.slots.filter(s => s.stage === stages[0]).map(s => s.position + 1));
  const thirdPlaceSlot = bracket.slots.find(s => s.stage === 'third_place');
  const showThirdPlaceMatch = !!thirdPlaceSlot && status.thirdPlaceMatchRequired;
  // Byes are not played, so they count neither as done nor in the total (as in knockoutProgress).
  const playableMatches = matches.filter(m => !m.isBye);
  const doneCount = playableMatches.filter(m => m.status === 'completed' || m.status === 'forfeit').length;

  return (
    <div className="space-y-4" data-testid={`bracket-board-${kind}`}>
      <Card padding={false} className="overflow-hidden">
        <div className="border-b border-slate-200 bg-white p-4 sm:p-5 dark:border-slate-700/70 dark:bg-slate-900/40">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="type-eyebrow">
                {kind === 'plate' ? `${title} bracket` : 'Bracket Map'}
              </div>
              <h3 className="type-section-title mt-1">{title}</h3>
              <p className="type-body mt-1 text-slate-500">{subtitle}</p>
            </div>
            <div className="flex sm:block"><HeaderChip>{status.complete ? 'Placements resolved' : `${doneCount}/${playableMatches.length} matches complete`}</HeaderChip></div>
          </div>
        </div>
        <HorizontalScroller label={`${title} bracket, scroll sideways for later rounds`} innerClassName="bg-slate-50 p-4 dark:bg-slate-900/30 sm:p-5" fadeFrom="from-slate-50">
          {/* One grid for the whole bracket: round r's cell for position p spans 2^r rows, so it sits exactly
              between the two cells that feed it, whatever height the cards have (wrapped names, buttons). */}
          <div
            className="inline-grid min-w-max gap-x-10"
            style={{
              gridTemplateColumns: `repeat(${stages.length}, 250px)`,
              gridTemplateRows: `auto repeat(${firstRoundRows}, 1fr)`,
            }}
          >
            {stages.map((stage, stageIdx) => {
              const stageSlots = bracket.slots
                .filter(s => s.stage === stage)
                .sort((a, b) => a.position - b.position);
              const positions = new Set(stageSlots.map(s => s.position));
              const span = Math.pow(2, stageIdx);
              const isLastRound = stageIdx === stages.length - 1;

              return (
                <Fragment key={stage}>
                  <div
                    className="mb-4 rounded-lg border border-slate-200 bg-white px-3 py-2 text-center text-xs font-black uppercase tracking-[0.18em] text-slate-500 dark:border-slate-700 dark:bg-slate-800/78 dark:text-slate-300"
                    style={{ gridColumn: stageIdx + 1, gridRow: 1 }}
                  >
                    {formatStageName(stage)}
                  </div>
                  {stageSlots.map(slot => {
                    const match = slot.matchId ? getMatch(slot.matchId) : undefined;
                    // A bye is not played: show who walks through instead of an empty card.
                    const isBye = !!match?.isBye
                      || ((match?.status === 'completed' || match?.status === 'forfeit') && (!slot.pair1Id || !slot.pair2Id));
                    const byePairId = slot.pair1Id || slot.pair2Id || match?.pair1Id || match?.pair2Id;
                    const isTop = slot.position % 2 === 0;
                    const hasSibling = positions.has(isTop ? slot.position + 1 : slot.position - 1);
                    return (
                      <div
                        key={slot.id}
                        className="relative flex items-center py-1.5"
                        style={{ gridColumn: stageIdx + 1, gridRow: `${slot.position * span + 2} / span ${span}` }}
                      >
                        {!isLastRound && (
                          <>
                            {/* Out of the card to the join, then one vertical bar shared by the pair (top card down, bottom card up). */}
                            <div className="pointer-events-none absolute left-full top-1/2 h-px w-5 bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
                            {hasSibling && (
                              <div
                                className={`pointer-events-none absolute left-[calc(100%+1.25rem)] w-px bg-slate-300 dark:bg-slate-600 ${isTop ? 'top-1/2 bottom-0' : 'top-0 bottom-1/2'}`}
                                aria-hidden="true"
                              />
                            )}
                          </>
                        )}
                        {stageIdx > 0 && (
                          <div className="pointer-events-none absolute right-full top-1/2 h-px w-5 bg-slate-300 dark:bg-slate-600" aria-hidden="true" />
                        )}
                        <div className="w-full">
                          {isBye ? (
                            <div className="rounded-xl border border-dashed border-slate-300 bg-white/70 px-3.5 py-2 dark:border-slate-600 dark:bg-slate-800/50">
                              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Bye</div>
                              <div className="line-clamp-2 break-words text-sm font-medium leading-snug text-slate-700 dark:text-slate-300">
                                {(byePairId && pairNames.get(byePairId)) || 'TBD'}
                              </div>
                            </div>
                          ) : (
                            <MatchCard
                              slot={slot}
                              getMatch={getMatch}
                              pairNames={pairNames}
                              courtNames={courtNames}
                              onScore={onScore}
                              onReset={onReset}
                              canEditScores={canEditScores}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </Fragment>
              );
            })}
          </div>
        </HorizontalScroller>
      </Card>

      {/* Third Place Playoff (inside its own bracket) */}
      {showThirdPlaceMatch && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-700">
          <div className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-3">
            {kind === 'plate' ? `${title} 3rd Place Playoff` : '3rd Place Playoff'}
          </div>
          <div className="max-w-[230px]">
            <MatchCard
              slot={thirdPlaceSlot}
              getMatch={getMatch}
              pairNames={pairNames}
              courtNames={courtNames}
              onScore={onScore}
              onReset={onReset}
              canEditScores={canEditScores}
            />
          </div>
        </div>
      )}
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
  // The slot decides who plays; when a slot lost a team (an older copy overwrote it) the match record still has both.
  const pair1Id = slot.pair1Id || match?.pair1Id;
  const pair2Id = slot.pair2Id || match?.pair2Id;
  const p1 = pair1Id ? pairNames.get(pair1Id) || 'TBD' : 'TBD';
  const p2 = pair2Id ? pairNames.get(pair2Id) || 'TBD' : 'TBD';
  const ready = !!(pair1Id && pair2Id);
  // A walkover is a result too: show its score line and Correct Path, never "Enter Score".
  const isForfeit = match?.status === 'forfeit';
  const done = match?.status === 'completed' || isForfeit;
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
        match?.score?.winnerId === pair1Id ? 'bg-green-50/60 dark:bg-green-900/30' : ''
      }`}>
        <span title={p1} className={`line-clamp-2 min-w-0 break-words text-sm leading-snug ${
          match?.score?.winnerId === pair1Id
            ? 'font-bold text-green-700 dark:text-green-400'
            : p1 === 'TBD' ? 'text-slate-300 dark:text-slate-600 italic' : 'text-slate-700 dark:text-slate-300 font-medium'
        }`}>
          {p1}
        </span>
        {done && (
          <span className={`text-xs font-bold tabular-nums ${
            match?.score?.winnerId === pair1Id ? 'text-green-600 dark:text-green-400' : 'text-slate-400 dark:text-slate-500'
          }`}>
            {match?.score?.setsWonByPair1 ?? 0}
          </span>
        )}
      </div>

      <div className="h-px bg-slate-100 dark:bg-slate-700 mx-3" />

      {/* Team 2 */}
      <div className={`flex items-center justify-between px-3.5 py-2.5 ${
        match?.score?.winnerId === pair2Id ? 'bg-green-50/60 dark:bg-green-900/30' : ''
      }`}>
        <span title={p2} className={`line-clamp-2 min-w-0 break-words text-sm leading-snug ${
          match?.score?.winnerId === pair2Id
            ? 'font-bold text-green-700 dark:text-green-400'
            : p2 === 'TBD' ? 'text-slate-300 dark:text-slate-600 italic' : 'text-slate-700 dark:text-slate-300 font-medium'
        }`}>
          {p2}
        </span>
        {done && (
          <span className={`text-xs font-bold tabular-nums ${
            match?.score?.winnerId === pair2Id ? 'text-green-600 dark:text-green-400' : 'text-slate-400 dark:text-slate-500'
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
      {done && (isForfeit || match?.score?.sets?.length > 0) ? (
        <div className="space-y-2 border-t border-slate-100 bg-slate-50/80 px-3.5 py-2 dark:border-slate-700 dark:bg-slate-700/50">
          <div>
            <span className="text-xs font-mono text-slate-500 dark:text-slate-400">{formatMatchScoreLine(match.score.sets)}</span>
          </div>
          {isForfeit && (
            <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">Walkover</div>
          )}
          {canEditScores && (!isForfeit || onReset) && (
            <div className={`grid gap-2 ${isForfeit ? 'grid-cols-1' : 'grid-cols-2'}`}>
              {/* A forfeit cannot be re-scored (the complete command refuses it); correct it via Correct Path. */}
              {!isForfeit && (
                <button
                  type="button"
                  onClick={() => onScore(match.id)}
                  className="min-h-11 w-full rounded-lg bg-slate-200/60 px-2 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:bg-slate-600/40 dark:text-slate-200 dark:hover:bg-slate-600"
                >
                  Edit Score
                </button>
              )}
              {onReset && (
                <button
                  type="button"
                  onClick={() => onReset(slot)}
                  className="min-h-11 w-full rounded-lg bg-amber-100/80 px-2 py-1 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 dark:bg-amber-900/30 dark:text-amber-200 dark:hover:bg-amber-900/50"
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
            type="button"
            onClick={() => onScore(match.id)}
            className="flex min-h-12 w-full items-center justify-center gap-1.5 bg-primary-50 px-3 py-2 text-sm font-semibold text-primary-700 transition-colors hover:bg-primary-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 dark:bg-primary-900/30 dark:text-primary-400 dark:hover:bg-primary-900/50"
          >
            <Play size={14} aria-hidden="true" /> {isLive ? 'Continue Scoring' : 'Enter Score'}
          </button>
          {isLive && onReset && (
            <button
              type="button"
              onClick={() => onReset(slot)}
              className="min-h-11 w-full bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-amber-500 dark:bg-amber-900/20 dark:text-amber-200 dark:hover:bg-amber-900/40"
            >
              Reset Live Match
            </button>
          )}
        </div>
      ) : ready && match && !canEditScores && (isLive || done) ? (
        <div className="px-3.5 py-1.5 bg-slate-50/80 dark:bg-slate-700/50 border-t border-slate-100 dark:border-slate-700 flex items-center justify-center gap-1 text-xs text-slate-500 dark:text-slate-400">
          <Eye size={12} /> {isLive ? 'In Progress' : 'View Only'}
        </div>
      ) : null}
    </div>
  );
}

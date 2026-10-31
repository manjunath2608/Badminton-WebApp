import { useMemo, useState, useCallback, useEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useKeyboardScoring } from '../hooks/useKeyboardScoring';
import { useUnstartAbandonedScoring } from '../hooks/useUnstartAbandonedScoring';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useCourtStore } from '../stores/courtStore';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { ActionRow } from '../components/common/ActionRow';
import { HorizontalScroller } from '../components/common/HorizontalScroller';
import { PageContainer } from '../components/layout/index';
import { ScoringModal } from '../components/ScoringModal';
import { Trophy, Play, Crown, Eye, RotateCcw } from 'lucide-react';
import { useToastStore } from '../stores/toastStore';
import { usePermissions } from '../hooks/usePermissions';
import { generateKnockoutRoundRobin } from '../utils/algorithms/knockoutRoundRobinGenerator';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { calculateKnockoutRRStandings } from '../utils/algorithms/standingsCalculator';
import { calculateMatchScore, normalizeScoringSettings } from '../utils/scoring/badmintonRules';
import { validateMatchSets } from '../utils/scoring/matchValidation';
import { incompleteMatchMessage } from '../utils/scoring/scoreMessages';
import { formatMatchSchedule, formatMatchScoreLine } from '../utils/formatters';
import { Match, SetScore } from '../types';
import { ensureArray } from '../utils/firebaseSanitize';
import { getKnockoutStageGate } from '../utils/tournamentStageGates';
import { getMatchScoreRevision } from '../utils/scoreRevision';
import { getCourtIdsHeldByMatches, getKnockoutMatchIds, hasManualKnockoutResults } from '../utils/knockoutMaintenance';
import { getWithdrawnPairIds, removeWithdrawnFromStandings } from '../utils/tournamentEligibility';
import { markWildcardQualification } from '../utils/qualification';

interface Props {
  tournamentId: string;
}

function compareFinalPoolMatches(a: Match, b: Match): number {
  return (a.scheduledTime || '').localeCompare(b.scheduledTime || '')
    || (a.round || 0) - (b.round || 0)
    || a.createdAt.localeCompare(b.createdAt)
    || a.id.localeCompare(b.id);
}

function buildFinalPoolColumns(matches: Match[]): Match[][] {
  const columns: { matches: Match[]; pairIds: Set<string> }[] = [];

  [...matches].sort(compareFinalPoolMatches).forEach((match) => {
    const column = columns.find(candidate => (
      !candidate.pairIds.has(match.pair1Id) && !candidate.pairIds.has(match.pair2Id)
    ));

    if (column) {
      column.matches.push(match);
      column.pairIds.add(match.pair1Id);
      column.pairIds.add(match.pair2Id);
      return;
    }

    columns.push({
      matches: [match],
      pairIds: new Set([match.pair1Id, match.pair2Id]),
    });
  });

  return columns.map(column => column.matches);
}

function getRankBadgeClass(rank: number): string {
  if (rank === 1) return 'bg-amber-100 text-amber-700 ring-amber-200 dark:bg-amber-900/45 dark:text-amber-300 dark:ring-amber-800/60';
  if (rank === 2) return 'bg-slate-200 text-slate-700 ring-slate-300 dark:bg-slate-700 dark:text-slate-200 dark:ring-slate-600';
  if (rank === 3) return 'bg-orange-100 text-orange-700 ring-orange-200 dark:bg-orange-900/40 dark:text-orange-300 dark:ring-orange-800/60';
  return 'bg-slate-100 text-slate-500 ring-slate-200 dark:bg-slate-800 dark:text-slate-400 dark:ring-slate-700';
}

function getTeamScore(match: Match, pairId: string): number | null {
  const set = ensureArray(match.score.sets)[0];
  if (!set) return null;
  return match.pair1Id === pairId ? set.pair1Points : set.pair2Points;
}

function getMatchCardClass(match: Match, isNext: boolean): string {
  if (match.status === 'completed' || match.status === 'forfeit') {
    return 'border-emerald-200 bg-emerald-50/70 dark:border-emerald-800/60 dark:bg-emerald-900/12';
  }

  if (match.status === 'in_progress') {
    return 'border-blue-300 bg-blue-50 shadow-sm shadow-blue-100/70 dark:border-blue-700/70 dark:bg-blue-900/24 dark:shadow-blue-950/30';
  }

  if (isNext) {
    return 'border-primary-300 bg-primary-50 shadow-sm shadow-primary-100/70 dark:border-primary-700/70 dark:bg-primary-900/22 dark:shadow-primary-950/30';
  }

  return 'border-slate-200 bg-white hover:border-primary-200 hover:bg-primary-50/35 dark:border-slate-700 dark:bg-slate-900/65 dark:hover:border-primary-800 dark:hover:bg-primary-900/16';
}

function FinalPoolMatchCard({
  match,
  pairNames,
  courtNames,
  pointsPerSet,
  isNext,
  onScore,
  canEditScores,
}: {
  match: Match;
  pairNames: Map<string, string>;
  courtNames: Map<string, string>;
  pointsPerSet: number;
  isNext: boolean;
  onScore: (matchId: string) => void;
  canEditScores: boolean;
}) {
  const done = match.status === 'completed' || match.status === 'forfeit';
  const live = match.status === 'in_progress';
  const scheduleLabel = formatMatchSchedule(match.scheduledTime, match.courtId ? courtNames.get(match.courtId) : undefined);
  const teams = [
    { pairId: match.pair1Id, name: pairNames.get(match.pair1Id) || 'Team 1', score: getTeamScore(match, match.pair1Id) },
    { pairId: match.pair2Id, name: pairNames.get(match.pair2Id) || 'Team 2', score: getTeamScore(match, match.pair2Id) },
  ];

  return (
    <div className={`overflow-hidden rounded-xl border-2 transition-all duration-200 ${getMatchCardClass(match, isNext)}`}>
      {teams.map((team, index) => {
        const winner = match.score.winnerId === team.pairId;

        return (
          <div
            key={`${match.id}-${team.pairId || index}`}
            className={`${index === 1 ? 'border-t border-slate-100 dark:border-slate-700' : ''} flex items-center justify-between gap-2 px-3.5 py-2.5 ${winner ? 'bg-emerald-50/70 dark:bg-emerald-900/30' : ''}`}
          >
            <span
              className={`truncate text-sm ${winner ? 'font-bold text-emerald-700 dark:text-emerald-400' : 'font-medium text-slate-700 dark:text-slate-300'}`}
              title={team.name}
            >
              {team.name}
            </span>
            {done && team.score !== null && (
              <span className={`shrink-0 text-xs font-bold tabular-nums ${winner ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-400 dark:text-slate-500'}`}>
                {team.score}
              </span>
            )}
          </div>
        );
      })}

      {scheduleLabel && (
        <div className="px-3.5 pb-2 text-[11px] font-medium text-slate-500 dark:text-slate-400">
          {scheduleLabel}
        </div>
      )}

      {done ? (
        <div className="border-t border-slate-100 bg-slate-50/80 px-3.5 py-1.5 dark:border-slate-700 dark:bg-slate-700/50">
          <div className="flex items-center justify-between gap-2">
            <span className="truncate text-[11px] font-mono text-slate-500 dark:text-slate-400">
              {formatMatchScoreLine(match.score.sets)}
            </span>
            {canEditScores && (
              <button
                onClick={() => onScore(match.id)}
                type="button"
                className="min-h-11 shrink-0 rounded-lg bg-slate-200/60 px-3 py-1 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200 dark:bg-slate-600/40 dark:text-slate-200 dark:hover:bg-slate-600"
              >
                Edit Score
              </button>
            )}
          </div>
        </div>
      ) : canEditScores ? (
        <div className="border-t border-primary-100 dark:border-primary-800/50">
          <button
            type="button"
            onClick={() => onScore(match.id)}
            className="flex min-h-12 w-full cursor-pointer items-center justify-center gap-1.5 bg-primary-50 px-3 py-2 text-sm font-semibold text-primary-700 transition-colors hover:bg-primary-100 dark:bg-primary-900/30 dark:text-primary-400 dark:hover:bg-primary-900/50"
          >
            <Play size={14} aria-hidden="true" /> {live ? 'Continue Scoring' : 'Enter Score'}
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-center gap-1 border-t border-slate-100 bg-slate-50/80 px-3.5 py-1.5 text-[11px] text-slate-400 dark:border-slate-700 dark:bg-slate-700/50 dark:text-slate-500">
          <Eye size={10} /> {live ? 'In Progress' : `${pointsPerSet} pts`}
        </div>
      )}
    </div>
  );
}

export function KnockoutRoundRobinView({ tournamentId }: Props) {
  const tournament = useTournamentStore((s) => s.tournaments[tournamentId]);
  const setTournamentStatus = useTournamentStore((s) => s.setTournamentStatus);
  const updateTournament = useTournamentStore((s) => s.updateTournament);
  const { getGroupsByTournament } = useGroupStore();
  const { addMatches, getMatch, startMatch, unstartMatch, completeMatch, getMatchesByGroup, getMatchesByStage, getMatchesByTournament, deleteMatchesByIds } = useMatchStore();
  const { getPairsByTournament, getPair } = usePairStore();
  const getCourtsByTournament = useCourtStore((s) => s.getCourtsByTournament);
  const clearStaleCourtAssignment = useCourtStore((s) => s.clearStaleCourtAssignment);
  const courts = getCourtsByTournament(tournamentId);
  const groups = getGroupsByTournament(tournamentId);
  const pairs = getPairsByTournament(tournamentId);
  const withdrawnPairIds = useMemo(() => getWithdrawnPairIds(pairs), [pairs]);
  const allTournamentMatches = getMatchesByTournament(tournamentId);
  const addToast = useToastStore((s) => s.addToast);
  const { canEditScores, canManageKnockout } = usePermissions();

  const [scoringId, setScoringId] = useState<string | null>(null);
  // The match this entry started by opening (cleared once anything is saved), so leaving puts it back.
  const autoStartedMatchId = useRef<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [scoreErrors, setScoreErrors] = useState<string[]>([]);
  const [confirmAction, setConfirmAction] = useState<{ action: () => void; title: string; message: string } | null>(null);
  const es = (): SetScore => ({ pair1Points: 0, pair2Points: 0, isComplete: false });
  const [sets, setSets] = useState<SetScore[]>([es()]);
  const [initialScoringSets, setInitialScoringSets] = useState<SetScore[]>([]);
  const [scoringBaseRevision, setScoringBaseRevision] = useState<string | null>(null);
  const [showDiscardScoreConfirm, setShowDiscardScoreConfirm] = useState(false);
  const [activeSetIndex, setActiveSetIndex] = useState(0);
  const effectiveSettings = tournament.settings;
  const finalsPointsPerSet = effectiveSettings.knockoutSettings?.pointsPerSet ?? effectiveSettings.pointsPerSet;
  const knockoutAdvancersPerGroup = effectiveSettings.pairsAdvancingPerGroup || 1;

  const incrementScore = useCallback((setIdx: number, pairSide: 'pair1' | 'pair2', delta: number) => {
    setSets((prev) => {
      const n = [...prev];
      const key = pairSide === 'pair1' ? 'pair1Points' : 'pair2Points';
      n[setIdx] = { ...n[setIdx], [key]: Math.max(0, (n[setIdx][key] || 0) + delta) };
      return n;
    });
  }, []);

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

  // Get knockout round-robin matches
  const rrMatches = getMatchesByStage(tournamentId, 'knockout_round_robin')
    .sort((a, b) => (a.scheduledTime || '').localeCompare(b.scheduledTime || '') || (a.round || 0) - (b.round || 0));
  const hasOtherKnockoutMatches = allTournamentMatches.some((match) => match.stage !== 'group' && match.stage !== 'knockout_round_robin');
  const getNextScoringMatchId = (excludeId?: string) => rrMatches
    .filter(match => match.id !== excludeId)
    .filter(match => match.status === 'scheduled' || match.status === 'in_progress')
    .sort((a, b) => (a.scheduledTime || '').localeCompare(b.scheduledTime || '') || (a.round || 0) - (b.round || 0))[0]?.id;

  const handleGenerate = () => {
    if (!tournament) return;
    if (!canManageKnockout) {
      addToast({ type: 'error', message: 'Only owners, admins, or editors can generate knockout matches.' });
      return;
    }
    const gate = getKnockoutStageGate(tournament, groups, allTournamentMatches, pairs, knockoutAdvancersPerGroup);
    if (!gate.allowed) {
      addToast({ type: 'error', message: gate.reason || 'Finish the previous stage first' });
      return;
    }
    if (hasOtherKnockoutMatches) {
      addToast({ type: 'error', message: 'A different knockout format already has matches. Reset finals before generating a final pool.' });
      return;
    }

    setGenerating(true);
    setTimeout(() => {
      try {
        const sbg = new Map<string, ReturnType<typeof calculateGroupStandings>>();
        const gn: string[] = [];
        groups.forEach(g => {
          const ms = getMatchesByGroup(g.id);
          const standings = calculateGroupStandings(g.pairIds, ms, pairNames, knockoutAdvancersPerGroup);
          sbg.set(g.name, removeWithdrawnFromStandings(standings, withdrawnPairIds, knockoutAdvancersPerGroup));
          gn.push(g.name);
        });
        gn.sort();
        const markedStandings = markWildcardQualification(sbg, gn, knockoutAdvancersPerGroup, {
          wildcardAdvancers: effectiveSettings.wildcardAdvancers,
          qualifiedTeamsCount: effectiveSettings.qualifiedTeamsCount,
        });
        const matches = generateKnockoutRoundRobin(tournamentId, markedStandings, gn);
        if (matches.length === 0) {
          addToast({ type: 'error', message: 'At least 2 non-withdrawn teams must qualify before generating the final pool.' });
          return;
        }
        addMatches(matches);
        addToast({ type: 'success', message: `Knockout round-robin generated! ${matches.length} matches` });
      } catch (err) {
        console.error('Knockout RR generation error:', err);
        addToast({ type: 'error', message: 'Failed to generate knockout matches.' });
      } finally {
        setGenerating(false);
      }
    }, 50);
  };

  const resetKnockoutRoundRobin = () => {
    if (!canManageKnockout) return;
    const knockoutMatchIds = getKnockoutMatchIds(allTournamentMatches);
    // Free only courts a final-pool match holds; a court now running another match stays as it is.
    getCourtIdsHeldByMatches(courts, knockoutMatchIds).forEach(clearStaleCourtAssignment);
    deleteMatchesByIds(knockoutMatchIds);
    updateTournament(tournamentId, { knockoutBracket: undefined });
    if (tournament.status === 'completed') setTournamentStatus(tournamentId, 'knockout');
    setScoringId(null);
    setScoringBaseRevision(null);
    setInitialScoringSets([]);
    addToast({ type: 'warning', message: 'Knockout round-robin reset. Generate finals again when ready.' });
  };

  const requestResetKnockoutRoundRobin = () => {
    const hasResults = hasManualKnockoutResults(allTournamentMatches);
    setConfirmAction({
      action: resetKnockoutRoundRobin,
      title: hasResults ? 'Reset Final-Pool Results?' : 'Reset Final Pool?',
      message: hasResults
        ? 'This clears every final-pool match and score. Group results and registered teams stay intact.'
        : 'This clears the generated final-pool matches so you can regenerate the knockout format.',
    });
  };

  const openScoring = (mid: string) => {
    const m = getMatch(mid);
    const safeSets = m ? ensureArray(m.score.sets) : [];
    const nextSets = m && safeSets.length > 0 ? safeSets.map(s => ({ ...s })) : [es()];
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
    setScoreErrors([]);
    setActiveSetIndex(0);
    setScoringId(mid);
  };

  // Left by navigating away or reloading with nothing saved: put the auto-started match back (see the hook).
  useUnstartAbandonedScoring(() => (
    scoringId && autoStartedMatchId.current === scoringId ? { matchId: scoringId, revision: scoringBaseRevision } : null
  ));

  const closeScoring = (force = false) => {
    if (!force && scoringId && JSON.stringify(sets) !== JSON.stringify(initialScoringSets)) {
      setShowDiscardScoreConfirm(true);
      return;
    }
    // Closed with nothing saved: the match never started, so don't leave it Live (skipped if anything was saved).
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

    // For knockout RR, use single-set scoring (no kill game)
    const finalsBaseSettings = effectiveSettings.knockoutSettings
      ? {
          ...effectiveSettings,
          ...effectiveSettings.knockoutSettings,
          deuceCap: effectiveSettings.knockoutSettings.deuceCap,
          killGamePoints: effectiveSettings.knockoutSettings.killGamePoints,
        }
      : effectiveSettings;
    // numberOfSets is forced to 1 here, so normalization is a no-op today; it guards
    // this call site if the single-set override is ever relaxed.
    const rrSettings = normalizeScoringSettings({
      ...finalsBaseSettings,
      numberOfSets: 1,
      killGamePoints: undefined,
      allowMatchDraws: false,
    });
    const validation = validateMatchSets(sets, rrSettings);
    if (!validation.valid) {
      setScoreErrors(validation.errors);
      return;
    }

    const score = calculateMatchScore(sets, m.pair1Id, m.pair2Id, rrSettings);
    if (!score.isComplete) {
      setScoreErrors([incompleteMatchMessage(rrSettings)]);
      return;
    }

    const nextMatchId = options?.openNext ? getNextScoringMatchId(scoringId) : undefined;
    const result = completeMatch(scoringId, score, { expectedRevision: scoringBaseRevision });
    if (!result.ok) {
      setScoreErrors([result.message]);
      addToast({ type: 'error', message: result.message });
      return;
    }
    autoStartedMatchId.current = null;
    addToast({ type: 'success', message: 'Match result saved!' });

    // Check if all matches are done
    const updatedMatches = getMatchesByStage(tournamentId, 'knockout_round_robin');
    const allDone = updatedMatches.every(m2 =>
      m2.id === scoringId || m2.status === 'completed' || m2.status === 'forfeit'
    );
    if (allDone) {
      setTournamentStatus(tournamentId, 'completed');
      addToast({ type: 'success', message: 'Tournament complete!' });
    }
    setScoringId(null);
    setScoringBaseRevision(null);
    setInitialScoringSets([]);
    if (nextMatchId) {
      setTimeout(() => openScoring(nextMatchId), 0);
    }
  };

  // Keyboard shortcuts for desktop scoring
  useKeyboardScoring({
    isOpen: !!scoringId,
    activeSetIndex,
    setActiveSetIndex,
    incrementScore,
    maxSets: 1,
    onSave: () => saveScore(),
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

  // Empty state: generate button
  if (rrMatches.length === 0) {
    return (
      <PageContainer className="animate-fadeIn">
        <PageHeader
          title="Knockout Stage"
          description="Generate the round-robin knockout from group winners."
        />
        <Card className="text-center py-12">
          <div className="w-16 h-16 bg-purple-100 dark:bg-purple-900/40 rounded-2xl flex items-center justify-center mx-auto mb-5">
            <Trophy size={32} className="text-purple-500 dark:text-purple-400" />
          </div>
          <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-200 mb-2">Round-Robin Knockout</h3>
          <p className="text-slate-500 dark:text-slate-400 mb-6 max-w-md mx-auto text-sm">
            Qualified teams will play each other in a round-robin. Each match is a single game to {finalsPointsPerSet} points.
            The team with the highest total points scored wins!
          </p>
          {canManageKnockout ? (
            <div className="flex flex-col items-center justify-center gap-3 sm:flex-row">
              {hasOtherKnockoutMatches ? (
                <Button variant="secondary" onClick={requestResetKnockoutRoundRobin} size="lg">
                  <RotateCcw size={18} /> Reset Old Finals
                </Button>
              ) : (
                <Button onClick={handleGenerate} size="lg" loading={generating}>
                  <Trophy size={18} /> Generate Knockout Matches
                </Button>
              )}
            </div>
          ) : (
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Waiting for an owner, admin, or editor to generate the knockout matches.
            </p>
          )}
        </Card>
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

  // Standings
  const standings = calculateKnockoutRRStandings(rrMatches, pairNames);
  const allDone = rrMatches.every(m => m.status === 'completed' || m.status === 'forfeit');
  const podium = allDone ? standings.slice(0, 3) : [];
  const champion = podium.length > 0 ? podium[0] : null;
  const completedCount = rrMatches.filter(m => m.status === 'completed' || m.status === 'forfeit').length;
  const nextMatch = rrMatches.find(m => m.status === 'in_progress')
    || rrMatches.find(m => m.status === 'scheduled');
  const finalPoolColumns = buildFinalPoolColumns(rrMatches);

  const scoringMatch = scoringId ? getMatch(scoringId) : null;
  const scoreConflictWarning = scoringMatch && scoringBaseRevision && getMatchScoreRevision(scoringMatch) !== scoringBaseRevision
    ? 'This match changed on another device. Close and reopen the score entry before saving.'
    : undefined;
  const nextScoringMatchId = scoringId ? getNextScoringMatchId(scoringId) : undefined;

  return (
    <PageContainer className="animate-fadeIn">
      <PageHeader
        title="Knockout Stage"
        description="Run the final pool from a match-flow board with live standings and direct score entry."
        meta={<HeaderChip>{completedCount}/{rrMatches.length} matches complete</HeaderChip>}
        actions={canManageKnockout ? (
          <ActionRow align="end">
            <Button variant="secondary" onClick={requestResetKnockoutRoundRobin}>
              <RotateCcw size={14} aria-hidden="true" /> Reset Finals
            </Button>
          </ActionRow>
        ) : undefined}
      />

      {/* Winners Podium */}
      {champion && (
        <Card className="border-amber-200 bg-amber-50/80 dark:border-amber-800/60 dark:bg-amber-900/18 animate-scaleIn">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex items-center gap-3">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-amber-400 text-white shadow-sm shadow-amber-900/10">
                <Crown size={24} />
              </span>
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-700 dark:text-amber-300">Tournament Complete</div>
                <h3 className="text-2xl font-black text-amber-950 dark:text-amber-100">Winners Podium</h3>
              </div>
            </div>
            <div className="grid min-w-0 flex-1 gap-3 md:grid-cols-3">
              {podium.map((standing, index) => (
                <div key={standing.pairId} className="rounded-lg border border-white/80 bg-white/75 p-3 dark:border-slate-700 dark:bg-slate-900/45">
                  <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
                    {index + 1}{index === 0 ? 'st' : index === 1 ? 'nd' : 'rd'} Place
                  </div>
                  <div className="mt-1 truncate text-base font-black text-slate-950 dark:text-slate-100">{standing.teamName}</div>
                </div>
              ))}
            </div>
          </div>
        </Card>
      )}

      <Card padding={false} className="overflow-hidden">
        <div className="border-b border-slate-200/70 bg-white/76 p-5 dark:border-slate-700/70 dark:bg-slate-900/40">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <div className="type-eyebrow">Bracket Map</div>
              <h3 className="type-section-title mt-1">Road to the final</h3>
              <p className="type-body mt-1 text-slate-500">Follow final-pool matches left to right through each playable wave.</p>
            </div>
            <HeaderChip>{completedCount}/{rrMatches.length} matches complete</HeaderChip>
          </div>
        </div>

        <HorizontalScroller label="Final pool waves, scroll sideways for later waves" innerClassName="bg-slate-50 p-4 sm:p-5" fadeFrom="from-slate-50">
          <div className="inline-flex min-w-max gap-8">
            {finalPoolColumns.map((column, columnIndex) => (
              <div key={columnIndex} className="w-[250px] snap-start">
                <div className="mb-4 rounded-2xl border border-slate-200 bg-white/86 px-3 py-2 text-center text-xs font-black uppercase tracking-[0.18em] text-slate-500 shadow-sm dark:border-slate-700 dark:bg-slate-800/78 dark:text-slate-300">
                  Wave {columnIndex + 1}
                </div>
                <div className="space-y-3">
                  {column.map((match) => (
                    <div key={match.id} className="relative">
                      {columnIndex < finalPoolColumns.length - 1 && (
                        <div className="pointer-events-none absolute left-full top-1/2 hidden h-px w-8 -translate-y-1/2 bg-slate-300 dark:bg-slate-600 sm:block" />
                      )}
                      <FinalPoolMatchCard
                        match={match}
                        pairNames={pairNames}
                        courtNames={courtNames}
                        pointsPerSet={finalsPointsPerSet}
                        isNext={nextMatch?.id === match.id}
                        onScore={openScoring}
                        canEditScores={canEditScores}
                      />
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </HorizontalScroller>
      </Card>

      <Card padding={false} className="overflow-hidden">
        <div className="border-b border-slate-200/70 bg-white/76 p-5 dark:border-slate-700/70 dark:bg-slate-900/40">
          <div className="flex items-center justify-between gap-3">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400 dark:text-slate-500">Live Table</div>
              <h4 className="mt-1 text-base font-black text-slate-950 dark:text-slate-100">Final-pool standings</h4>
            </div>
            <Badge variant="info">{finalsPointsPerSet} pts</Badge>
          </div>
        </div>

        <div className="grid gap-4 p-4 lg:grid-cols-[18rem_minmax(0,1fr)] dark:bg-slate-900/20 sm:p-5">
          <div className="grid grid-cols-3 gap-2 lg:block lg:space-y-2">
            {standings.slice(0, 3).map((standing) => (
              <div key={standing.pairId} className="rounded-lg border border-slate-200 bg-white p-2 text-center dark:border-slate-700 dark:bg-slate-900/70">
                <span className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full text-xs font-black ring-1 ${getRankBadgeClass(standing.rank)}`}>
                  {standing.rank}
                </span>
                <div className="mt-1 truncate text-[11px] font-bold text-slate-900 dark:text-slate-100" title={standing.teamName}>
                  {standing.teamName}
                </div>
                <div className="mt-1 text-sm font-black text-slate-950 dark:text-slate-100">{standing.pointsFor}</div>
                <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">PF</div>
              </div>
            ))}
          </div>

          <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
            {standings.map(s => (
              <div
                key={s.pairId}
                className={`rounded-lg border p-3 transition-colors ${
                  s.rank <= 3
                    ? 'border-primary-100 bg-white dark:border-primary-900/50 dark:bg-slate-900/65'
                    : 'border-slate-200 bg-white/80 dark:border-slate-700 dark:bg-slate-800/58'
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-2">
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black ring-1 ${getRankBadgeClass(s.rank)}`}>
                      {s.rank}
                    </span>
                    <div className="min-w-0">
                      <div className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{s.teamName}</div>
                      <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{s.wins}W - {s.losses}L - {s.played} played</div>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-lg font-black tabular-nums text-slate-950 dark:text-slate-100">{s.pointsFor}</div>
                    <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">PF</div>
                  </div>
                </div>
                <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-md bg-slate-100 px-2 py-1.5 dark:bg-slate-900/70">
                    <div className="text-xs font-black text-slate-800 dark:text-slate-200">{s.pointsAgainst}</div>
                    <div className="text-[10px] font-medium text-slate-400">PA</div>
                  </div>
                  <div className="rounded-md bg-slate-100 px-2 py-1.5 dark:bg-slate-900/70">
                    <div className="text-xs font-black text-slate-800 dark:text-slate-200">{s.pointDifference > 0 ? '+' : ''}{s.pointDifference}</div>
                    <div className="text-[10px] font-medium text-slate-400">PD</div>
                  </div>
                  <div className="rounded-md bg-slate-100 px-2 py-1.5 dark:bg-slate-900/70">
                    <div className="text-xs font-black text-slate-800 dark:text-slate-200">{s.played}</div>
                    <div className="text-[10px] font-medium text-slate-400">P</div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </Card>

      <ScoringModal
        isOpen={!!scoringId}
        onClose={() => closeScoring()}
        pair1Name={scoringMatch ? getPair(scoringMatch.pair1Id)?.teamName ?? 'Team 1' : 'Team 1'}
        pair2Name={scoringMatch ? getPair(scoringMatch.pair2Id)?.teamName ?? 'Team 2' : 'Team 2'}
        sets={sets}
        setSets={setSets}
        hasKillGame={false}
        killGamePoints={undefined}
        configuredSetCount={1}
        showKillGame={false}
        activeSetIndex={activeSetIndex}
        setActiveSetIndex={setActiveSetIndex}
        incrementScore={incrementScore}
        onSave={() => saveScore()}
        onSaveAndNext={nextScoringMatchId ? () => saveScore({ openNext: true }) : undefined}
        hasNextMatch={!!nextScoringMatchId}
        scoreErrors={scoreErrors}
        conflictWarning={scoreConflictWarning}
        saveDisabled={!!scoreConflictWarning}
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

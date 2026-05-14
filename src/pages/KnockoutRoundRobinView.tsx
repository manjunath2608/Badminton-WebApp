import { useMemo, useState, useCallback } from 'react';
import { useKeyboardScoring } from '../hooks/useKeyboardScoring';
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
import { ScoringModal } from '../components/ScoringModal';
import { Trophy, Play, CheckCircle, Crown, Eye, Swords, CalendarClock, Route, ListChecks, RotateCcw } from 'lucide-react';
import { useToastStore } from '../stores/toastStore';
import { usePermissions } from '../hooks/usePermissions';
import { generateKnockoutRoundRobin } from '../utils/algorithms/knockoutRoundRobinGenerator';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { calculateKnockoutRRStandings } from '../utils/algorithms/standingsCalculator';
import { calculateMatchScore } from '../utils/scoring/badmintonRules';
import { validateMatchSets } from '../utils/scoring/matchValidation';
import { incompleteMatchMessage } from '../utils/scoring/scoreMessages';
import { formatMatchSchedule, formatMatchScoreLine } from '../utils/formatters';
import { Match, SetScore } from '../types';
import { ensureArray } from '../utils/firebaseSanitize';
import { getKnockoutStageGate } from '../utils/tournamentStageGates';
import { getMatchScoreRevision } from '../utils/scoreRevision';
import { getKnockoutMatchIds, hasManualKnockoutResults } from '../utils/knockoutMaintenance';
import { getWithdrawnPairIds, removeWithdrawnFromStandings } from '../utils/tournamentEligibility';

interface Props {
  tournamentId: string;
}

function shortTeamName(teamName: string): string {
  const clean = teamName.trim();
  if (!clean) return '?';
  const words = clean.split(/\s+/).filter(Boolean);
  const initials = words.map((word) => word[0]).join('').slice(0, 3).toUpperCase();
  return initials || clean.slice(0, 3).toUpperCase();
}

function getMatchStatusLabel(match: Match): string {
  if (match.status === 'completed' || match.status === 'forfeit') return 'Done';
  if (match.status === 'in_progress') return 'Live';
  return 'Pending';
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

export function KnockoutRoundRobinView({ tournamentId }: Props) {
  const tournament = useTournamentStore((s) => s.tournaments[tournamentId]);
  const parentTournament = useTournamentStore((s) => tournament?.parentTournamentId ? s.tournaments[tournament.parentTournamentId] : undefined);
  const setTournamentStatus = useTournamentStore((s) => s.setTournamentStatus);
  const updateTournament = useTournamentStore((s) => s.updateTournament);
  const { getGroupsByTournament } = useGroupStore();
  const { addMatches, getMatch, startMatch, completeMatch, getMatchesByGroup, getMatchesByStage, getMatchesByTournament, deleteMatchesByIds } = useMatchStore();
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
  const [generating, setGenerating] = useState(false);
  const [scoreErrors, setScoreErrors] = useState<string[]>([]);
  const [confirmAction, setConfirmAction] = useState<{ action: () => void; title: string; message: string } | null>(null);
  const es = (): SetScore => ({ pair1Points: 0, pair2Points: 0, isComplete: false });
  const [sets, setSets] = useState<SetScore[]>([es()]);
  const [initialScoringSets, setInitialScoringSets] = useState<SetScore[]>([]);
  const [scoringBaseRevision, setScoringBaseRevision] = useState<string | null>(null);
  const [showDiscardScoreConfirm, setShowDiscardScoreConfirm] = useState(false);
  const [activeSetIndex, setActiveSetIndex] = useState(0);
  const effectiveSettings = parentTournament?.settings ?? tournament.settings;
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
        const matches = generateKnockoutRoundRobin(tournamentId, sbg, gn);
        if (matches.length === 0) {
          addToast({ type: 'error', message: 'At least 2 non-withdrawn teams must qualify before generating the final pool.' });
          return;
        }
        addMatches(matches);
        addToast({ type: 'success', message: `🎯 Knockout round-robin generated! ${matches.length} matches` });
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
    allTournamentMatches
      .filter((match) => knockoutMatchIds.includes(match.id) && match.courtId)
      .forEach((match) => clearStaleCourtAssignment(match.courtId!));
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
    if (m?.status === 'scheduled') {
      startMatch(mid);
      currentMatch = getMatch(mid) || m;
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

  const saveScore = (options?: { openNext?: boolean }) => {
    if (!scoringId || !tournament) return;
    const m = getMatch(scoringId);
    if (!m) return;
    if (scoringBaseRevision && getMatchScoreRevision(m) !== scoringBaseRevision) {
      setScoreErrors(['This match changed on another device. Close and reopen the score entry before saving.']);
      return;
    }

    // For knockout RR, use single-set scoring (no kill game)
    const rrSettings = {
      ...effectiveSettings,
      numberOfSets: 1,
      killGamePoints: undefined,
    };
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
    completeMatch(scoringId, score);
    addToast({ type: 'success', message: 'Match result saved!' });

    // Check if all matches are done
    const updatedMatches = getMatchesByStage(tournamentId, 'knockout_round_robin');
    const allDone = updatedMatches.every(m2 =>
      m2.id === scoringId || m2.status === 'completed' || m2.status === 'forfeit'
    );
    if (allDone) {
      setTournamentStatus(tournamentId, 'completed');
      addToast({ type: 'success', message: '🏆 Tournament complete!' });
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

  if (!tournament) return null;

  // Empty state: generate button
  if (rrMatches.length === 0) {
    return (
      <div className="space-y-6 animate-fadeIn">
        <PageHeader
          eyebrow="Finals"
          title="Knockout Stage"
          description="Generate the round-robin knockout from group winners."
          icon={Trophy}
        />
        <Card className="text-center py-12">
          <div className="w-16 h-16 bg-purple-100 dark:bg-purple-900/40 rounded-2xl flex items-center justify-center mx-auto mb-5">
            <Trophy size={32} className="text-purple-500 dark:text-purple-400" />
          </div>
          <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-200 mb-2">Round-Robin Knockout</h3>
          <p className="text-slate-500 dark:text-slate-400 mb-6 max-w-md mx-auto text-sm">
            Qualified teams will play each other in a round-robin. Each match is a single game to {effectiveSettings.pointsPerSet} points.
            The team with the highest total points scored wins! 🏆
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
      </div>
    );
  }

  // Standings
  const standings = calculateKnockoutRRStandings(rrMatches, pairNames);
  const allDone = rrMatches.every(m => m.status === 'completed' || m.status === 'forfeit');
  const podium = allDone ? standings.slice(0, 3) : [];
  const champion = podium.length > 0 ? podium[0] : null;
  const completedCount = rrMatches.filter(m => m.status === 'completed' || m.status === 'forfeit').length;
  const liveCount = rrMatches.filter(m => m.status === 'in_progress').length;
  const pendingCount = rrMatches.length - completedCount - liveCount;
  const nextMatch = rrMatches.find(m => m.status === 'in_progress')
    || rrMatches.find(m => m.status === 'scheduled');
  const finalPoolColumns = buildFinalPoolColumns(rrMatches);
  const progressPercent = rrMatches.length > 0 ? Math.round((completedCount / rrMatches.length) * 100) : 0;
  const nextMatchSchedule = nextMatch
    ? formatMatchSchedule(nextMatch.scheduledTime, nextMatch.courtId ? courtNames.get(nextMatch.courtId) : undefined)
    : '';

  const scoringMatch = scoringId ? getMatch(scoringId) : null;
  const scoreConflictWarning = scoringMatch && scoringBaseRevision && getMatchScoreRevision(scoringMatch) !== scoringBaseRevision
    ? 'This match changed on another device. Close and reopen the score entry before saving.'
    : undefined;
  const nextScoringMatchId = scoringId ? getNextScoringMatchId(scoringId) : undefined;

  return (
    <div className="space-y-6 animate-fadeIn">
      <PageHeader
        eyebrow="Finals"
        title="Knockout Stage"
        description="Run the final pool from a match-flow board with live standings and direct score entry."
        icon={Trophy}
        meta={<HeaderChip>{completedCount}/{rrMatches.length} matches complete</HeaderChip>}
        actions={canManageKnockout ? (
          <Button variant="secondary" size="sm" onClick={requestResetKnockoutRoundRobin}>
            <RotateCcw size={14} /> Reset Finals
          </Button>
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
        <div className="border-b border-slate-200/70 bg-white p-5 dark:border-slate-700/70 dark:bg-slate-900">
          <div className="flex flex-col gap-5 xl:flex-row xl:items-start xl:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-700 ring-1 ring-primary-100 dark:bg-primary-900/35 dark:text-primary-300 dark:ring-primary-800/60">
                <Route size={20} />
              </span>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400 dark:text-slate-500">Finals Board</div>
                <h3 className="mt-1 text-xl font-black text-slate-950 dark:text-slate-100">Match flow and live table</h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Matches are grouped into waves so the bracket reads like an event map, not a spreadsheet.
                </p>
              </div>
            </div>
            <div className="w-full max-w-md shrink-0">
              <div className="flex flex-wrap justify-start gap-2 xl:justify-end">
                <Badge variant="success" size="md">{completedCount} done</Badge>
                {liveCount > 0 && <Badge variant="live" size="md">{liveCount} live</Badge>}
                <Badge variant="default" size="md">{pendingCount} pending</Badge>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                <div
                  className="h-full rounded-full bg-primary-600 transition-all duration-300 dark:bg-primary-400"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>
              <div className="mt-1 text-right text-[11px] font-semibold text-slate-400 dark:text-slate-500">
                {progressPercent}% complete
              </div>
            </div>
          </div>
        </div>

        <div className="grid xl:grid-cols-[minmax(0,1fr)_23rem]">
          <div className="min-w-0 space-y-5 p-4 sm:p-5">
            {nextMatch ? (
              <div className="rounded-lg border border-primary-200 bg-primary-50 p-4 dark:border-primary-800/70 dark:bg-primary-900/18">
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-white text-primary-700 shadow-sm dark:bg-slate-900 dark:text-primary-300">
                      <Swords size={21} />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary-600 dark:text-primary-300">
                        {nextMatch.status === 'in_progress' ? 'Live now' : 'Up next'}
                      </div>
                      <div className="mt-2 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-center">
                        <div className="min-w-0 rounded-lg bg-white px-3 py-2 shadow-sm dark:bg-slate-900/75">
                          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Team 1</div>
                          <div className="truncate text-base font-black text-slate-950 dark:text-slate-100">
                            {getPair(nextMatch.pair1Id)?.teamName || 'Team 1'}
                          </div>
                        </div>
                        <span className="text-center text-xs font-black uppercase tracking-[0.16em] text-slate-400">vs</span>
                        <div className="min-w-0 rounded-lg bg-white px-3 py-2 shadow-sm dark:bg-slate-900/75">
                          <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Team 2</div>
                          <div className="truncate text-base font-black text-slate-950 dark:text-slate-100">
                            {getPair(nextMatch.pair2Id)?.teamName || 'Team 2'}
                          </div>
                        </div>
                      </div>
                      {nextMatchSchedule && (
                        <div className="mt-2 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
                          <CalendarClock size={13} /> {nextMatchSchedule}
                        </div>
                      )}
                    </div>
                  </div>
                  {canEditScores ? (
                    <Button size="lg" variant={nextMatch.status === 'in_progress' ? 'success' : 'primary'} onClick={() => openScoring(nextMatch.id)} className="shrink-0">
                      <Play size={16} /> {nextMatch.status === 'in_progress' ? 'Continue Scoring' : 'Score Match'}
                    </Button>
                  ) : (
                    <Badge variant={nextMatch.status === 'in_progress' ? 'live' : 'info'} size="md">
                      <Eye size={12} /> {getMatchStatusLabel(nextMatch)}
                    </Badge>
                  )}
                </div>
              </div>
            ) : (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 dark:border-emerald-800/60 dark:bg-emerald-900/18">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white text-emerald-700 shadow-sm dark:bg-slate-900 dark:text-emerald-300">
                    <CheckCircle size={20} />
                  </span>
                  <div>
                    <div className="text-sm font-black text-emerald-950 dark:text-emerald-100">All final-pool matches are complete</div>
                    <p className="mt-1 text-sm text-emerald-700 dark:text-emerald-300">The live table below now represents the final podium order.</p>
                  </div>
                </div>
              </div>
            )}

            <div>
              <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <div className="flex items-center gap-2 text-sm font-black text-slate-950 dark:text-slate-100">
                    <ListChecks size={17} className="text-primary-600 dark:text-primary-300" />
                    Match waves
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    Each column is a clean pass through the final pool. No team appears twice in the same wave.
                  </p>
                </div>
                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500">
                  {finalPoolColumns.length} wave{finalPoolColumns.length === 1 ? '' : 's'} · {rrMatches.length} matches
                </span>
              </div>

              <div className="overflow-x-auto pb-2">
                <div className="flex min-w-max gap-4">
                  {finalPoolColumns.map((column, columnIndex) => {
                    const columnDone = column.filter(match => match.status === 'completed' || match.status === 'forfeit').length;
                    const columnLive = column.some(match => match.status === 'in_progress');
                    return (
                      <section key={columnIndex} className="w-[18.5rem] shrink-0 rounded-lg border border-slate-200 bg-slate-50/75 p-3 dark:border-slate-700 dark:bg-slate-800/35">
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <div>
                            <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">Wave {columnIndex + 1}</div>
                            <div className="mt-0.5 text-sm font-black text-slate-950 dark:text-slate-100">
                              {columnDone}/{column.length} done
                            </div>
                          </div>
                          <Badge variant={columnLive ? 'live' : columnDone === column.length ? 'success' : 'default'}>
                            {columnLive ? 'Live' : columnDone === column.length ? 'Clear' : 'Queue'}
                          </Badge>
                        </div>

                        <div className="space-y-3">
                          {column.map((match) => {
                            const p1 = getPair(match.pair1Id);
                            const p2 = getPair(match.pair2Id);
                            const done = match.status === 'completed' || match.status === 'forfeit';
                            const live = match.status === 'in_progress';
                            const isNext = nextMatch?.id === match.id;
                            const scheduleLabel = formatMatchSchedule(match.scheduledTime, match.courtId ? courtNames.get(match.courtId) : undefined);
                            const p1Score = getTeamScore(match, match.pair1Id);
                            const p2Score = getTeamScore(match, match.pair2Id);

                            return (
                              <div key={match.id} className={`rounded-lg border p-3 transition-all ${getMatchCardClass(match, isNext)}`}>
                                <div className="mb-3 flex items-center justify-between gap-2">
                                  <Badge variant={done ? 'success' : live ? 'live' : isNext ? 'info' : 'default'}>
                                    {done ? 'Done' : live ? 'Live' : isNext ? 'Next' : 'Pending'}
                                  </Badge>
                                  {scheduleLabel && (
                                    <span className="min-w-0 truncate text-[11px] font-medium text-slate-500 dark:text-slate-400">
                                      {scheduleLabel}
                                    </span>
                                  )}
                                </div>

                                <div className="space-y-2">
                                  {[
                                    { pairId: match.pair1Id, name: p1?.teamName || 'Team 1', score: p1Score },
                                    { pairId: match.pair2Id, name: p2?.teamName || 'Team 2', score: p2Score },
                                  ].map(team => {
                                    const winner = match.score.winnerId === team.pairId;
                                    return (
                                      <div
                                        key={team.pairId}
                                        className={`flex items-center gap-2 rounded-lg border px-2.5 py-2 ${
                                          winner
                                            ? 'border-emerald-200 bg-white text-emerald-800 dark:border-emerald-800/70 dark:bg-slate-950/35 dark:text-emerald-200'
                                            : 'border-slate-200 bg-white/75 text-slate-900 dark:border-slate-700 dark:bg-slate-950/25 dark:text-slate-100'
                                        }`}
                                      >
                                        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-slate-100 text-[10px] font-black text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                                          {shortTeamName(team.name)}
                                        </span>
                                        <span className="min-w-0 flex-1 truncate text-sm font-bold">{team.name}</span>
                                        {team.score !== null && <span className="shrink-0 text-sm font-black tabular-nums">{team.score}</span>}
                                      </div>
                                    );
                                  })}
                                </div>

                                <div className="mt-3 flex items-center justify-between gap-3">
                                  <div className="min-w-0">
                                    {done ? (
                                      <div className="truncate text-xs font-mono font-bold text-slate-700 dark:text-slate-300">
                                        {formatMatchScoreLine(match.score.sets)}
                                      </div>
                                    ) : (
                                      <div className="text-xs font-medium text-slate-500 dark:text-slate-400">
                                        Single game to {effectiveSettings.pointsPerSet}
                                      </div>
                                    )}
                                  </div>
                                  {done && canEditScores ? (
                                    <Button size="sm" variant="ghost" onClick={() => openScoring(match.id)}>
                                      Edit
                                    </Button>
                                  ) : !done && canEditScores ? (
                                    <Button size="sm" variant={live ? 'success' : isNext ? 'primary' : 'secondary'} onClick={() => openScoring(match.id)}>
                                      <Play size={12} /> {live ? 'Continue' : 'Score'}
                                    </Button>
                                  ) : null}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          <aside className="border-t border-slate-200 bg-slate-50/75 p-4 dark:border-slate-700 dark:bg-slate-900/35 sm:p-5 xl:border-l xl:border-t-0">
            <div className="mb-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400 dark:text-slate-500">Live Table</div>
                <h4 className="mt-1 text-base font-black text-slate-950 dark:text-slate-100">Standings</h4>
              </div>
              <Badge variant="info">{effectiveSettings.pointsPerSet} pts</Badge>
            </div>

            <div className="grid grid-cols-3 gap-2">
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

            <div className="mt-4 max-h-[36rem] space-y-2 overflow-y-auto pr-1">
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
          </aside>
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
    </div>
  );
}

import { useMemo, useState, useCallback } from 'react';
import { useKeyboardScoring } from '../hooks/useKeyboardScoring';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useCourtStore } from '../stores/courtStore';
import { Card, CardHeader } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { ScoringModal } from '../components/ScoringModal';
import { Trophy, Play, CheckCircle, Crown, Eye, CircleDot, Grid3X3, Swords } from 'lucide-react';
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

interface Props {
  tournamentId: string;
}

function matchPairKey(pair1Id: string, pair2Id: string): string {
  return [pair1Id, pair2Id].sort().join('__');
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

function formatScoreFromPerspective(match: Match, perspectivePairId: string): string {
  const sets = ensureArray(match.score.sets);
  if (sets.length === 0) return '';
  return sets
    .map(set => {
      const own = match.pair1Id === perspectivePairId ? set.pair1Points : set.pair2Points;
      const other = match.pair1Id === perspectivePairId ? set.pair2Points : set.pair1Points;
      return `${own}-${other}`;
    })
    .join(', ');
}

export function KnockoutRoundRobinView({ tournamentId }: Props) {
  const tournament = useTournamentStore((s) => s.tournaments[tournamentId]);
  const parentTournament = useTournamentStore((s) => tournament?.parentTournamentId ? s.tournaments[tournament.parentTournamentId] : undefined);
  const setTournamentStatus = useTournamentStore((s) => s.setTournamentStatus);
  const { getGroupsByTournament } = useGroupStore();
  const { addMatches, getMatch, startMatch, completeMatch, getMatchesByGroup, getMatchesByStage, getMatchesByTournament } = useMatchStore();
  const { getPairsByTournament, getPair } = usePairStore();
  const getCourtsByTournament = useCourtStore((s) => s.getCourtsByTournament);
  const courts = getCourtsByTournament(tournamentId);
  const groups = getGroupsByTournament(tournamentId);
  const pairs = getPairsByTournament(tournamentId);
  const allTournamentMatches = getMatchesByTournament(tournamentId);
  const addToast = useToastStore((s) => s.addToast);
  const { canEditScores, canManageKnockout } = usePermissions();

  const [scoringId, setScoringId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [scoreErrors, setScoreErrors] = useState<string[]>([]);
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

    setGenerating(true);
    setTimeout(() => {
      try {
        const sbg = new Map<string, ReturnType<typeof calculateGroupStandings>>();
        const gn: string[] = [];
        groups.forEach(g => {
          const ms = getMatchesByGroup(g.id);
          sbg.set(g.name, calculateGroupStandings(g.pairIds, ms, pairNames, knockoutAdvancersPerGroup));
          gn.push(g.name);
        });
        gn.sort();
        const matches = generateKnockoutRoundRobin(tournamentId, sbg, gn);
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
            <Button onClick={handleGenerate} size="lg" loading={generating}>
              <Trophy size={18} /> Generate Knockout Matches
            </Button>
          ) : (
            <p className="text-sm font-medium text-slate-500 dark:text-slate-400">
              Waiting for an owner, admin, or editor to generate the knockout matches.
            </p>
          )}
        </Card>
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
  const matchByPair = new Map<string, Match>();
  rrMatches.forEach(match => {
    matchByPair.set(matchPairKey(match.pair1Id, match.pair2Id), match);
  });
  const finalistRows = standings.map(s => ({
    pairId: s.pairId,
    teamName: s.teamName,
    rank: s.rank,
  }));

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
        description="Track the final pool through a compact fixture map and score matches in place."
        icon={Trophy}
        meta={<HeaderChip>{completedCount}/{rrMatches.length} matches complete</HeaderChip>}
      />

      {/* Winners Podium */}
      {champion && (
        <Card className="relative overflow-hidden border-2 border-amber-300 dark:border-amber-600 bg-gradient-to-br from-amber-100/90 via-yellow-100/70 to-orange-100/80 dark:from-amber-900/40 dark:via-yellow-900/30 dark:to-orange-900/40 animate-scaleIn">
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute -top-10 -left-8 h-28 w-28 rounded-full bg-amber-300/40 blur-2xl" />
            <div className="absolute -bottom-10 right-0 h-32 w-32 rounded-full bg-yellow-300/30 blur-2xl" />
            <div className="absolute top-1/3 left-1/2 h-20 w-20 -translate-x-1/2 rounded-full bg-orange-300/30 blur-2xl" />
          </div>

          <div className="relative">
            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-amber-400 to-yellow-500 flex items-center justify-center shadow-lg shadow-amber-200/50 dark:shadow-amber-900/30">
                <Crown size={24} className="text-white" />
              </div>
              <div>
                <div className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-700 dark:text-amber-300">Tournament Complete</div>
                <h3 className="text-2xl font-black text-amber-900 dark:text-amber-200">Winners Podium</h3>
              </div>
            </div>

            <div className="grid gap-3 md:grid-cols-3 animate-stagger">
              <div className="rounded-xl border border-amber-300/70 dark:border-amber-700/70 bg-white/60 dark:bg-slate-900/30 p-4">
                <div className="text-xs uppercase tracking-wider text-amber-700 dark:text-amber-300 font-semibold">1st Place</div>
                <div className="mt-1 text-xl font-extrabold text-amber-900 dark:text-amber-100">{podium[0]?.teamName || 'TBD'}</div>
              </div>
              <div className="rounded-xl border border-slate-300/70 dark:border-slate-600/70 bg-white/60 dark:bg-slate-900/30 p-4">
                <div className="text-xs uppercase tracking-wider text-slate-600 dark:text-slate-300 font-semibold">2nd Place</div>
                <div className="mt-1 text-xl font-extrabold text-slate-900 dark:text-slate-100">{podium[1]?.teamName || 'TBD'}</div>
              </div>
              <div className="rounded-xl border border-orange-300/70 dark:border-orange-700/70 bg-white/60 dark:bg-slate-900/30 p-4">
                <div className="text-xs uppercase tracking-wider text-orange-700 dark:text-orange-300 font-semibold">3rd Place</div>
                <div className="mt-1 text-xl font-extrabold text-orange-900 dark:text-orange-100">{podium[2]?.teamName || 'TBD'}</div>
              </div>
            </div>
          </div>
        </Card>
      )}

      <Card padding={false} className="overflow-hidden">
        <div className="border-b border-slate-200/70 bg-white/76 p-5 dark:border-slate-700/70 dark:bg-slate-900/40">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary-100 text-primary-700 dark:bg-primary-900/35 dark:text-primary-300">
                <Grid3X3 size={20} />
              </span>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400 dark:text-slate-500">Final Pool Map</div>
                <h3 className="mt-1 text-xl font-black text-slate-950 dark:text-slate-100">Every matchup at a glance</h3>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Ranked by points scored. Each square is one final-stage match.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant="success" size="md">{completedCount} done</Badge>
              {liveCount > 0 && <Badge variant="live" size="md">{liveCount} live</Badge>}
              <Badge variant="default" size="md">{pendingCount} pending</Badge>
            </div>
          </div>
        </div>

        {nextMatch && (
          <div className="border-b border-slate-200/70 bg-primary-50/70 px-5 py-4 dark:border-slate-700/70 dark:bg-primary-900/18">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex min-w-0 items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-white text-primary-700 shadow-sm dark:bg-slate-900 dark:text-primary-300">
                  <Swords size={18} />
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold uppercase tracking-[0.18em] text-primary-600 dark:text-primary-300">
                    {nextMatch.status === 'in_progress' ? 'Live match' : 'Next match'}
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-2 text-sm font-bold text-slate-950 dark:text-slate-100">
                    <span className="min-w-0 truncate">{getPair(nextMatch.pair1Id)?.teamName || 'Team 1'}</span>
                    <span className="text-slate-400">vs</span>
                    <span className="min-w-0 truncate">{getPair(nextMatch.pair2Id)?.teamName || 'Team 2'}</span>
                  </div>
                  {formatMatchSchedule(nextMatch.scheduledTime, nextMatch.courtId ? courtNames.get(nextMatch.courtId) : undefined) && (
                    <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                      {formatMatchSchedule(nextMatch.scheduledTime, nextMatch.courtId ? courtNames.get(nextMatch.courtId) : undefined)}
                    </div>
                  )}
                </div>
              </div>
              {canEditScores ? (
                <Button size="sm" variant={nextMatch.status === 'in_progress' ? 'success' : 'primary'} onClick={() => openScoring(nextMatch.id)}>
                  <Play size={14} /> {nextMatch.status === 'in_progress' ? 'Continue' : 'Score'}
                </Button>
              ) : (
                <Badge variant={nextMatch.status === 'in_progress' ? 'live' : 'info'} size="md">
                  <Eye size={12} /> {getMatchStatusLabel(nextMatch)}
                </Badge>
              )}
            </div>
          </div>
        )}

        <div className="grid xl:grid-cols-[minmax(0,1fr)_25rem]">
          <div className="min-w-0 p-4 sm:p-5">
            <div className="overflow-x-auto pb-2">
              <div className="min-w-[46rem] rounded-2xl border border-slate-200 bg-white/72 dark:border-slate-700 dark:bg-slate-900/40">
                <div
                  className="grid border-b border-slate-200 bg-slate-50/90 text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:border-slate-700 dark:bg-slate-800/72 dark:text-slate-400"
                  style={{ gridTemplateColumns: `minmax(11rem, 1.35fr) repeat(${finalistRows.length}, minmax(5.25rem, 1fr))` }}
                >
                  <div className="sticky left-0 z-10 bg-slate-50/95 px-3 py-3 dark:bg-slate-800/95">Team</div>
                  {finalistRows.map(team => (
                    <div key={team.pairId} className="border-l border-slate-200 px-2 py-3 text-center dark:border-slate-700" title={team.teamName}>
                      <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-xl bg-white text-[11px] font-black text-slate-700 shadow-sm dark:bg-slate-900 dark:text-slate-200">
                        {shortTeamName(team.teamName)}
                      </div>
                      <div className="mt-1 text-[10px] font-semibold text-slate-400">#{team.rank}</div>
                    </div>
                  ))}
                </div>

                {finalistRows.map(row => (
                  <div
                    key={row.pairId}
                    className="grid border-b border-slate-100 last:border-b-0 dark:border-slate-800"
                    style={{ gridTemplateColumns: `minmax(11rem, 1.35fr) repeat(${finalistRows.length}, minmax(5.25rem, 1fr))` }}
                  >
                    <div className="sticky left-0 z-10 flex items-center gap-2 bg-white/95 px-3 py-3 dark:bg-slate-900/95">
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                        row.rank === 1 ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/45 dark:text-amber-300' :
                        row.rank === 2 ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200' :
                        row.rank === 3 ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300' :
                        'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                      }`}>{row.rank}</span>
                      <span className="min-w-0 truncate text-sm font-bold text-slate-900 dark:text-slate-100" title={row.teamName}>{row.teamName}</span>
                    </div>
                    {finalistRows.map(col => {
                      if (row.pairId === col.pairId) {
                        return (
                          <div key={col.pairId} className="flex min-h-[4.6rem] items-center justify-center border-l border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/35">
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-300 dark:bg-slate-600" />
                          </div>
                        );
                      }

                      const match = matchByPair.get(matchPairKey(row.pairId, col.pairId));
                      if (!match) {
                        return (
                          <div key={col.pairId} className="min-h-[4.6rem] border-l border-slate-100 dark:border-slate-800" />
                        );
                      }

                      const done = match.status === 'completed' || match.status === 'forfeit';
                      const live = match.status === 'in_progress';
                      const won = match.score.winnerId === row.pairId;
                      const cellClass = done
                        ? won
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/70 dark:bg-emerald-900/22 dark:text-emerald-200'
                          : 'border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400'
                        : live
                        ? 'border-blue-300 bg-blue-50 text-blue-700 shadow-sm shadow-blue-100/60 dark:border-blue-700/70 dark:bg-blue-900/24 dark:text-blue-200'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-primary-300 hover:bg-primary-50/60 dark:border-slate-700 dark:bg-slate-900/70 dark:text-slate-300 dark:hover:border-primary-700 dark:hover:bg-primary-900/20';
                      const content = (
                        <>
                          <span className="text-[11px] font-bold">
                            {done ? (won ? 'W' : 'L') : live ? 'Live' : 'Score'}
                          </span>
                          {done && (
                            <span className="mt-1 block text-[10px] font-mono text-current opacity-80">
                              {formatScoreFromPerspective(match, row.pairId)}
                            </span>
                          )}
                          {!done && !canEditScores && (
                            <span className="mt-1 block text-[10px] text-current opacity-70">Pending</span>
                          )}
                        </>
                      );

                      return (
                        <div key={col.pairId} className="flex min-h-[4.6rem] items-center justify-center border-l border-slate-100 p-1.5 dark:border-slate-800">
                          {!done && canEditScores ? (
                            <button
                              type="button"
                              onClick={() => openScoring(match.id)}
                              className={`h-full min-h-12 w-full rounded-xl border px-2 text-center transition-colors ${cellClass}`}
                              title={`${row.teamName} vs ${col.teamName}`}
                            >
                              {content}
                            </button>
                          ) : (
                            <div className={`flex h-full min-h-12 w-full flex-col items-center justify-center rounded-xl border px-2 text-center ${cellClass}`} title={`${row.teamName} vs ${col.teamName}`}>
                              {content}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="border-t border-slate-200 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/35 sm:p-5 xl:border-l xl:border-t-0">
            <div className="mb-3 flex items-center justify-between gap-3">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-[0.22em] text-slate-400 dark:text-slate-500">Live Table</div>
                <h4 className="mt-1 text-base font-black text-slate-950 dark:text-slate-100">Standings</h4>
              </div>
              <Badge variant="info">{effectiveSettings.pointsPerSet} pts</Badge>
            </div>
            <div className="max-h-[34rem] space-y-2 overflow-y-auto pr-1">
              {standings.map(s => (
                <div key={s.pairId} className={`rounded-2xl border p-3 ${
                  s.rank === 1 && allDone
                    ? 'border-amber-300 bg-amber-50/80 dark:border-amber-700/70 dark:bg-amber-900/20'
                    : 'border-slate-200 bg-white/80 dark:border-slate-700 dark:bg-slate-800/58'
                }`}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black ${
                        s.rank === 1 ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/45 dark:text-amber-300' :
                        s.rank === 2 ? 'bg-slate-200 text-slate-700 dark:bg-slate-700 dark:text-slate-200' :
                        s.rank === 3 ? 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300' :
                        'bg-slate-100 text-slate-500 dark:bg-slate-900 dark:text-slate-400'
                      }`}>{s.rank}</span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{s.teamName}</div>
                        <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{s.wins}W - {s.losses}L - {s.played} played</div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-sm font-black text-slate-900 dark:text-slate-100">{s.pointsFor}</div>
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">PF</div>
                    </div>
                  </div>
                  <div className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
                    <div className="rounded-xl bg-slate-100 px-2 py-1.5 dark:bg-slate-900/70">
                      <div className="font-bold text-slate-800 dark:text-slate-200">{s.pointsAgainst}</div>
                      <div className="text-[10px] text-slate-400">PA</div>
                    </div>
                    <div className="rounded-xl bg-slate-100 px-2 py-1.5 dark:bg-slate-900/70">
                      <div className="font-bold text-slate-800 dark:text-slate-200">{s.pointDifference > 0 ? '+' : ''}{s.pointDifference}</div>
                      <div className="text-[10px] text-slate-400">PD</div>
                    </div>
                    <div className="rounded-xl bg-slate-100 px-2 py-1.5 dark:bg-slate-900/70">
                      <div className="font-bold text-slate-800 dark:text-slate-200">{s.played}</div>
                      <div className="text-[10px] text-slate-400">P</div>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Card>

      <Card padding={false}>
        <div className="border-b border-slate-200/70 p-5 dark:border-slate-700/70">
          <CardHeader title="Match Schedule" subtitle={`Single game to ${effectiveSettings.pointsPerSet} points`} />
        </div>
        <div className="grid gap-3 p-4 sm:p-5 md:grid-cols-2 2xl:grid-cols-3">
          {rrMatches.map(match => {
            const p1 = getPair(match.pair1Id);
            const p2 = getPair(match.pair2Id);
            const done = match.status === 'completed';
            const live = match.status === 'in_progress';
            const scheduleLabel = formatMatchSchedule(match.scheduledTime, match.courtId ? courtNames.get(match.courtId) : undefined);
            return (
              <div key={match.id} className={`rounded-2xl border p-4 transition-all ${
                done
                  ? 'border-green-200 bg-green-50/50 dark:border-green-800/60 dark:bg-green-900/10'
                  : live
                  ? 'border-blue-300 bg-blue-50/60 shadow-sm shadow-blue-100/50 dark:border-blue-700/60 dark:bg-blue-900/20 dark:shadow-blue-900/20'
                  : 'border-slate-200 bg-white/72 hover:border-primary-200 dark:border-slate-700 dark:bg-slate-800/62 dark:hover:border-primary-600'
              }`}>
                <div className="mb-3 flex items-center justify-between gap-2">
                  <Badge variant={done ? 'success' : live ? 'live' : 'default'}>
                    {match.round ? `Round ${match.round}` : getMatchStatusLabel(match)}
                  </Badge>
                  {scheduleLabel && <span className="truncate text-xs text-slate-500 dark:text-slate-400">{scheduleLabel}</span>}
                </div>
                <div className="space-y-2">
                  <div className={`flex items-center justify-between rounded-xl px-3 py-2 ${
                    match.score.winnerId === match.pair1Id ? 'bg-green-100/80 text-green-800 dark:bg-green-900/28 dark:text-green-200' : 'bg-slate-50 text-slate-900 dark:bg-slate-900/50 dark:text-slate-100'
                  }`}>
                    <span className="min-w-0 truncate text-sm font-bold">{p1?.teamName || '?'}</span>
                    {done && <span className="ml-2 text-xs font-black">{match.score.setsWonByPair1 ?? 0}</span>}
                  </div>
                  <div className={`flex items-center justify-between rounded-xl px-3 py-2 ${
                    match.score.winnerId === match.pair2Id ? 'bg-green-100/80 text-green-800 dark:bg-green-900/28 dark:text-green-200' : 'bg-slate-50 text-slate-900 dark:bg-slate-900/50 dark:text-slate-100'
                  }`}>
                    <span className="min-w-0 truncate text-sm font-bold">{p2?.teamName || '?'}</span>
                    {done && <span className="ml-2 text-xs font-black">{match.score.setsWonByPair2 ?? 0}</span>}
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between gap-3">
                  {done ? (
                    <div>
                      <div className="text-xs font-mono font-bold text-slate-700 dark:text-slate-300">{formatMatchScoreLine(match.score.sets)}</div>
                      <Badge variant="success" size="sm"><CheckCircle size={10} /> Done</Badge>
                    </div>
                  ) : (
                    <Badge variant={live ? 'live' : 'info'} size="sm">
                      <CircleDot size={10} /> {getMatchStatusLabel(match)}
                    </Badge>
                  )}
                  {done && canEditScores ? (
                    <Button size="sm" variant="ghost" onClick={() => openScoring(match.id)}>
                      Edit Score
                    </Button>
                  ) : !done && canEditScores ? (
                    <Button size="sm" variant={live ? 'success' : 'secondary'} onClick={() => openScoring(match.id)}>
                      <Play size={12} /> {live ? 'Continue' : 'Score'}
                    </Button>
                  ) : null}
                </div>
              </div>
            );
          })}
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
    </div>
  );
}

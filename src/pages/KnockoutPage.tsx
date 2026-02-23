import { useParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Modal } from '../components/common/Modal';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Trophy, Play, Crown, Printer, Plus, Minus } from 'lucide-react';
import { useState, useMemo, useEffect, useCallback } from 'react';
import { useKeyboardScoring } from '../hooks/useKeyboardScoring';
import { generateKnockoutBracket, advanceWinner } from '../utils/algorithms/bracketGenerator';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { calculateMatchScore } from '../utils/scoring/badmintonRules';
import { validateMatchSets } from '../utils/scoring/matchValidation';
import { formatMatchScoreLine, formatStageName, formatSetLabel } from '../utils/formatters';
import { KnockoutBracket, BracketSlot, SetScore, MatchStage, Match, MatchScore, TournamentSettings } from '../types';
import { useToastStore } from '../stores/toastStore';
import { ensureArray } from '../utils/firebaseSanitize';
import { KnockoutRoundRobinView } from './KnockoutRoundRobinView';

export function KnockoutPage() {
  const { id: tid } = useParams<{ id: string }>();
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const getGroupsByTournament = useGroupStore((s) => s.getGroupsByTournament);
  const groups = getGroupsByTournament(tid || '');

  if (!tid || !tournament) return null;

  // Use round-robin knockout only when there are exactly 3 group winners (3 groups on 3 courts) and 1 team advances
  const pairsAdvancingPerGroup = tournament.settings.pairsAdvancingPerGroup || 1;
  const useRoundRobinKnockout = tournament.numberOfCourts === 3 && groups.length === 3
    && pairsAdvancingPerGroup === 1;
  if (useRoundRobinKnockout) {
    return <KnockoutRoundRobinView tournamentId={tid} />;
  }

  // Default: bracket mode
  return <BracketKnockoutView tournamentId={tid} />;
}

function normalizeBracket(raw: any, tournamentId: string): KnockoutBracket | null {
  if (!raw || typeof raw !== 'object') return null;

  const slots = Array.isArray(raw.slots)
    ? raw.slots
    : raw.slots && typeof raw.slots === 'object'
      ? Object.values(raw.slots)
      : [];

  return {
    id: raw.id || `knockout-${tournamentId}`,
    tournamentId: raw.tournamentId || tournamentId,
    slots: slots as BracketSlot[],
    createdAt: raw.createdAt || new Date().toISOString(),
  };
}

function getPointWinner(set: SetScore | undefined): 'pair1' | 'pair2' | undefined {
  if (!set) return undefined;
  if (set.pair1Points > set.pair2Points) return 'pair1';
  if (set.pair2Points > set.pair1Points) return 'pair2';
  return undefined;
}

function isThirdPlaceResultReady(score: MatchScore, settings: TournamentSettings): boolean {
  if (score.isComplete) return true;

  const configuredSetCount = Math.max(1, settings.numberOfSets || 1);
  const usesKillGame = configuredSetCount === 3 && !!settings.killGamePoints && settings.killGamePoints > 0;

  if (usesKillGame) {
    const set1 = score.sets[0];
    const set2 = score.sets[1];
    if (!set1?.isComplete || !set2?.isComplete) return false;

    const set1Winner = getPointWinner(set1);
    const set2Winner = getPointWinner(set2);
    const splitFirstTwoSets = !!set1Winner && !!set2Winner && set1Winner !== set2Winner;
    const totalsTied = score.totalPointsPair1 === score.totalPointsPair2;

    if (splitFirstTwoSets && totalsTied) {
      return !!score.sets[2]?.isComplete;
    }
    return true;
  }

  if (configuredSetCount % 2 === 0) {
    return score.sets.slice(0, configuredSetCount).every(set => !!set?.isComplete);
  }

  const setsToWin = Math.floor(configuredSetCount / 2) + 1;
  return score.setsWonByPair1 >= setsToWin || score.setsWonByPair2 >= setsToWin;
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

function BracketKnockoutView({ tournamentId }: { tournamentId: string }) {
  const tournament = useTournamentStore((s) => s.tournaments[tournamentId]);
  const setTournamentStatus = useTournamentStore((s) => s.setTournamentStatus);
  const updateTournament = useTournamentStore((s) => s.updateTournament);
  const { getGroupsByTournament } = useGroupStore();
  const { addMatches, getMatch, completeMatch, updateMatchScore, startMatch, getMatchesByGroup } = useMatchStore();
  const { getPairsByTournament, getPair } = usePairStore();
  const groups = getGroupsByTournament(tournamentId);
  const pairs = getPairsByTournament(tournamentId);
  const addToast = useToastStore((s) => s.addToast);
  const [bracket, setBracket] = useState<KnockoutBracket | null>(null);
  const [scoringId, setScoringId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [showCelebration, setShowCelebration] = useState(false);
  const [scoreErrors, setScoreErrors] = useState<string[]>([]);
  const [confirmAction, setConfirmAction] = useState<{ action: () => void; title: string; message: string } | null>(null);
  const es = (): SetScore => ({ pair1Points: 0, pair2Points: 0, isComplete: false });
  const [sets, setSets] = useState<SetScore[]>([es(), es(), es()]);
  const [activeSetIndex, setActiveSetIndex] = useState(0);
  const knockoutAdvancersPerGroup = tournament.settings.pairsAdvancingPerGroup || 1;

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
        pairsAdvancingPerGroup: 1,
        thirdPlacePlayoff: false,
      };
    }
    // Knockout tie-breaker rule: if base format is best-of-2, use a 3-point kill game as set 3.
    if (tournament.settings.numberOfSets === 2) {
      return {
        ...tournament.settings,
        numberOfSets: 3,
        killGamePoints: tournament.settings.killGamePoints || 3,
      };
    }
    return tournament.settings;
  }, [tournament]);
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
  const finalWinnerId = bracket?.slots.find((slot) => slot.stage === 'final')?.winnerId;

  useEffect(() => {
    if (finalWinnerId) {
      setShowCelebration(true);
    }
  }, [finalWinnerId]);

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
      updateTournament(tournamentId, { knockoutBracket: localBracket });
    } catch {
      setBracket(null);
    }
  }, [tournament?.knockoutBracket, tournamentId, updateTournament]);

  const handleGenerate = useCallback(() => {
    if (!tournament) return;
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
        const { bracket: nb, matches } = generateKnockoutBracket(tournamentId, sbg, gn, tournament.settings.thirdPlacePlayoff, knockoutAdvancersPerGroup);
        addMatches(matches);
        setBracket(nb);
        updateTournament(tournamentId, { knockoutBracket: nb });
        localStorage.setItem(`badminton-bracket-${tournamentId}`, JSON.stringify(nb));
        addToast({ type: 'success', message: 'Knockout bracket generated!' });
      } catch (err) {
        console.error('Bracket generation error:', err);
        addToast({ type: 'error', message: 'Failed to generate bracket. Check group results.' });
      } finally {
        setGenerating(false);
      }
    }, 50);
  }, [tournamentId, tournament, groups, pairNames, getMatchesByGroup, addMatches, addToast, updateTournament]);

  const openScoring = (mid: string) => {
    const m = getMatch(mid);
    const safeSets = m ? ensureArray(m.score.sets) : [];
    if (m && safeSets.length > 0) setSets(normalizeSets(safeSets));
    else setSets(createEmptySets());
    setScoreErrors([]);
    setActiveSetIndex(0);
    setScoringId(mid);
  };

  const saveScore = () => {
    if (!scoringId || !bracket || !tournament) return;
    const m = getMatch(scoringId);
    if (!m) return;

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

    if (canFinalizeMatch) {
      if (pair1Id !== m.pair1Id || pair2Id !== m.pair2Id) {
        addMatches([{ ...m, pair1Id, pair2Id }]);
      }
      completeMatch(scoringId, finalScore);

      if (finalScore.winnerId) {
        const loserId = finalScore.winnerId === pair1Id ? pair2Id : pair1Id;
        const allM = bracket.slots
          .map(s => {
            if (!s.matchId) return null;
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
        localStorage.setItem(`badminton-bracket-${tournamentId}`, JSON.stringify(updatedBracket));

        const matchesToSync = updatedMatches.filter(um => um.id !== scoringId);
        if (matchesToSync.length > 0) {
          addMatches(matchesToSync);
        }

        const fin = updatedBracket.slots.find(s => s.stage === 'final');
        if (fin?.winnerId) setTournamentStatus(tournamentId, 'completed');
      }
      addToast({ type: 'success', message: 'Match result saved!' });
    } else {
      if (pair1Id !== m.pair1Id || pair2Id !== m.pair2Id) {
        addMatches([{ ...m, pair1Id, pair2Id }]);
      }
      startMatch(scoringId);
      updateMatchScore(scoringId, finalScore);
      addToast({ type: 'info', message: 'Score updated' });
    }
    setScoringId(null);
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
    let s1Won = 0, s2Won = 0;
    let p1Total = 0, p2Total = 0;
    for (let i = 0; i < 2; i++) {
      if (sets[i].pair1Points > sets[i].pair2Points) s1Won++;
      else if (sets[i].pair2Points > sets[i].pair1Points) s2Won++;
      p1Total += sets[i].pair1Points || 0;
      p2Total += sets[i].pair2Points || 0;
    }
    return s1Won === 1 && s2Won === 1 && p1Total === p2Total;
  };
  const showKillGame = getShowKillGame();

  /* ─── Empty State ─── */
  if (!bracket) {
    return (
      <div className="space-y-6 animate-fadeIn">
        <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">⚔️ Knockout Stage</h2>
        <Card className="text-center py-12">
          <div className="w-16 h-16 bg-purple-100 dark:bg-purple-900/40 rounded-2xl flex items-center justify-center mx-auto mb-5">
            <Trophy size={32} className="text-purple-500 dark:text-purple-400" />
          </div>
          <h3 className="text-lg font-semibold text-slate-800 dark:text-slate-200 mb-2">Ready to Generate Bracket</h3>
          <p className="text-slate-500 dark:text-slate-400 mb-6 max-w-md mx-auto text-sm">
            Generate the knockout bracket from group stage results.
            {knockoutAdvancersPerGroup >= 2
              ? ` Top ${knockoutAdvancersPerGroup} teams from each group will advance to the quarter-finals.`
              : ' Top team from each group will advance.'}
          </p>
          <Button onClick={() => setConfirmAction({
            action: handleGenerate,
            title: 'Generate Knockout Bracket',
            message: knockoutAdvancersPerGroup >= 2
              ? `This will create a Super 8 knockout bracket. Top ${knockoutAdvancersPerGroup} teams from each group advance to quarter-finals → semi-finals → final.`
              : 'This will create the knockout bracket from group stage results. Top teams from each group will advance to the elimination rounds.',
          })} size="lg" loading={generating}>
            <Trophy size={18} /> Generate Bracket
          </Button>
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
  const finalSlot = bracket.slots.find(s => s.stage === 'final');
  const champion = finalSlot?.winnerId;
  const runnerUp = finalSlot
    ? [finalSlot.pair1Id, finalSlot.pair2Id].find(id => !!id && id !== champion)
    : undefined;
  const thirdPlaceWinner = thirdPlaceSlot?.winnerId;

  return (
    <div className="space-y-6 animate-fadeIn">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">⚔️ Knockout Stage</h2>
        <Button variant="ghost" size="sm" onClick={() => window.print()} data-print-hide>
          <Printer size={16} /> Print
        </Button>
      </div>

      {champion && showCelebration && (
        <Card className="relative overflow-hidden border-2 border-amber-300 dark:border-amber-600 bg-gradient-to-br from-amber-100/90 via-yellow-100/70 to-orange-100/80 dark:from-amber-900/40 dark:via-yellow-900/30 dark:to-orange-900/40 animate-scaleIn">
          <div className="absolute inset-0 pointer-events-none">
            <div className="absolute -top-10 -left-8 h-28 w-28 rounded-full bg-amber-300/40 blur-2xl" />
            <div className="absolute -bottom-10 right-0 h-32 w-32 rounded-full bg-yellow-300/30 blur-2xl" />
            <div className="absolute top-1/3 left-1/2 h-20 w-20 -translate-x-1/2 rounded-full bg-orange-300/30 blur-2xl" />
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

            <div className="grid gap-3 md:grid-cols-3 animate-stagger">
              <div className="rounded-xl border border-amber-300/70 dark:border-amber-700/70 bg-white/60 dark:bg-slate-900/30 p-4">
                <div className="text-xs uppercase tracking-wider text-amber-700 dark:text-amber-300 font-semibold">1st Place</div>
                <div className="mt-1 text-xl font-extrabold text-amber-900 dark:text-amber-100">{pairNames.get(champion) || 'TBD'}</div>
              </div>
              <div className="rounded-xl border border-slate-300/70 dark:border-slate-600/70 bg-white/60 dark:bg-slate-900/30 p-4">
                <div className="text-xs uppercase tracking-wider text-slate-600 dark:text-slate-300 font-semibold">2nd Place</div>
                <div className="mt-1 text-xl font-extrabold text-slate-900 dark:text-slate-100">{runnerUp ? pairNames.get(runnerUp) || 'TBD' : 'TBD'}</div>
              </div>
              <div className="rounded-xl border border-orange-300/70 dark:border-orange-700/70 bg-white/60 dark:bg-slate-900/30 p-4">
                <div className="text-xs uppercase tracking-wider text-orange-700 dark:text-orange-300 font-semibold">3rd Place</div>
                <div className="mt-1 text-xl font-extrabold text-orange-900 dark:text-orange-100">{thirdPlaceWinner ? pairNames.get(thirdPlaceWinner) || 'TBD' : 'TBD'}</div>
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* Champion Banner */}
      {champion && !showCelebration && (
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-400 to-amber-400 p-[2px]">
          <div className="bg-gradient-to-r from-amber-50 dark:from-amber-900/40 via-yellow-50 dark:via-yellow-900/30 to-amber-50 dark:to-amber-900/40 rounded-[14px] p-5">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-400 to-yellow-500 flex items-center justify-center shadow-lg shadow-amber-200/50 dark:shadow-amber-900/30">
                <Crown size={28} className="text-white" />
              </div>
              <div>
                <div className="text-sm font-semibold text-amber-600 dark:text-amber-400 uppercase tracking-wider">🏆 Champion</div>
                <div className="text-2xl font-bold text-amber-900 dark:text-amber-200">{pairNames.get(champion) || 'Unknown'}</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Bracket - Simple Column Layout */}
      <div className="overflow-x-auto pb-4 -mx-4 px-4 sm:mx-0 sm:px-0">
        <div className="inline-flex gap-6 min-w-max">
          {mainStages.map((stage, stageIdx) => {
            const stageSlots = bracket.slots
              .filter(s => s.stage === stage)
              .sort((a, b) => a.position - b.position);

            const visibleSlots = stageSlots.filter(slot => {
              const match = slot.matchId ? getMatch(slot.matchId) : null;
              return !(match?.status === 'completed' && (!slot.pair1Id || !slot.pair2Id));
            });

            const spacingFactor = Math.pow(2, stageIdx);
            const cardGap = 12;
            const topPad = (spacingFactor - 1) * (cardGap + 44);

            return (
              <div key={stage} className="w-[230px]">
                <div className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-4 text-center">
                  {formatStageName(stage)}
                </div>
                <div className="space-y-3" style={{ paddingTop: topPad > 0 ? `${topPad}px` : undefined }}>
                  {visibleSlots.map(slot => {
                    const gapStyle = { marginBottom: `${(spacingFactor - 1) * (cardGap + 44)}px` };
                    return (
                      <div key={slot.id} style={visibleSlots.length > 1 ? gapStyle : undefined}>
                        <MatchCard
                          slot={slot}
                          getMatch={getMatch}
                          pairNames={pairNames}
                          onScore={openScoring}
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

      {/* Third Place Playoff */}
      {thirdPlaceSlot && (
        <div className="pt-2 border-t border-slate-100 dark:border-slate-700">
          <div className="text-xs font-bold text-slate-400 dark:text-slate-500 uppercase tracking-widest mb-3">
            3rd Place Playoff
          </div>
          <div className="max-w-[230px]">
            <MatchCard
              slot={thirdPlaceSlot}
              getMatch={getMatch}
              pairNames={pairNames}
              onScore={openScoring}
            />
          </div>
        </div>
      )}

      {/* Scoring Modal with Kill Game support */}
      <Modal isOpen={!!scoringId} onClose={() => setScoringId(null)} title="Enter Match Score" size="lg">
        {scoringId && (() => {
          const m = getMatch(scoringId);
          if (!m) return null;
          const slot = bracket?.slots.find(s => s.matchId === scoringId);
          const p1Id = slot?.pair1Id || m.pair1Id;
          const p2Id = slot?.pair2Id || m.pair2Id;
          const p1Name = getPair(p1Id)?.teamName || 'Team 1';
          const p2Name = getPair(p2Id)?.teamName || 'Team 2';
          return (
            <div>
              <div className="flex items-center justify-between mb-6">
                <div className="flex-1 text-center">
                  <div className="font-bold text-slate-900 dark:text-slate-100 text-lg">{p1Name}</div>
                </div>
                <div className="px-4">
                  <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider bg-slate-100 dark:bg-slate-700 px-3 py-1 rounded-full">vs</span>
                </div>
                <div className="flex-1 text-center">
                  <div className="font-bold text-slate-900 dark:text-slate-100 text-lg">{p2Name}</div>
                </div>
              </div>
              <div className="space-y-3">
                {sets.map((set, i) => {
                  const isKillGame = hasKillGame && i === 2;
                  const regularSetsToShow = hasKillGame ? 2 : configuredSetCount;
                  const shouldShow = i < regularSetsToShow || (isKillGame && showKillGame);
                  if (!shouldShow) return null;

                  return (
                    <div key={i} className={`flex items-center gap-4 rounded-xl p-3 transition-shadow ${
                      isKillGame
                        ? 'bg-gradient-to-r from-red-50 dark:from-red-900/30 to-orange-50 dark:to-orange-900/20 border-2 border-orange-300 dark:border-orange-700/60'
                        : i === activeSetIndex
                          ? 'bg-slate-50 dark:bg-slate-700/50 ring-2 ring-primary-300 dark:ring-primary-700'
                          : 'bg-slate-50 dark:bg-slate-700/50'
                    }`}>
                      <span className={`text-sm font-semibold w-24 ${
                        isKillGame ? 'text-orange-600 dark:text-orange-400' : 'text-slate-400 dark:text-slate-500'
                      }`}>
                        {formatSetLabel(i, killGamePoints)}
                      </span>
                      <button type="button" onClick={() => incrementScore(i, 'pair1', -1)} className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-600 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-300 dark:hover:bg-slate-500 transition-colors shrink-0"><Minus size={14} /></button>
                      <input type="number" min="0" max={isKillGame ? killGamePoints : 30} value={set.pair1Points}
                        onFocus={() => setActiveSetIndex(i)}
                        onChange={(e) => { const n = [...sets]; n[i] = { ...n[i], pair1Points: parseInt(e.target.value) || 0 }; setSets(n); }}
                        className={`w-16 px-2 py-2.5 border rounded-xl text-center text-lg font-bold outline-none transition-shadow ${
                          isKillGame
                            ? 'border-orange-300 dark:border-orange-600 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 dark:focus:ring-orange-900/40 bg-white dark:bg-slate-800 dark:text-slate-100'
                            : 'border-slate-200 dark:border-slate-600 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 bg-white dark:bg-slate-800 dark:text-slate-100'
                        }`} />
                      <button type="button" onClick={() => incrementScore(i, 'pair1', 1)} className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400 flex items-center justify-center hover:bg-primary-200 dark:hover:bg-primary-800/40 transition-colors shrink-0"><Plus size={14} /></button>
                      <span className={`font-bold ${isKillGame ? 'text-orange-300 dark:text-orange-600' : 'text-slate-300 dark:text-slate-600'}`}>—</span>
                      <button type="button" onClick={() => incrementScore(i, 'pair2', -1)} className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-600 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-300 dark:hover:bg-slate-500 transition-colors shrink-0"><Minus size={14} /></button>
                      <input type="number" min="0" max={isKillGame ? killGamePoints : 30} value={set.pair2Points}
                        onFocus={() => setActiveSetIndex(i)}
                        onChange={(e) => { const n = [...sets]; n[i] = { ...n[i], pair2Points: parseInt(e.target.value) || 0 }; setSets(n); }}
                        className={`w-16 px-2 py-2.5 border rounded-xl text-center text-lg font-bold outline-none transition-shadow ${
                          isKillGame
                            ? 'border-orange-300 dark:border-orange-600 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 dark:focus:ring-orange-900/40 bg-white dark:bg-slate-800 dark:text-slate-100'
                            : 'border-slate-200 dark:border-slate-600 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 bg-white dark:bg-slate-800 dark:text-slate-100'
                        }`} />
                      <button type="button" onClick={() => incrementScore(i, 'pair2', 1)} className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400 flex items-center justify-center hover:bg-primary-200 dark:hover:bg-primary-800/40 transition-colors shrink-0"><Plus size={14} /></button>
                      {isKillGame && <span className="text-xs text-orange-500 dark:text-orange-400 font-medium">First to {killGamePoints}</span>}
                    </div>
                  );
                })}
                {hasKillGame && !showKillGame && sets.length >= 2 && (
                  <div className="text-center text-xs text-slate-400 dark:text-slate-500 py-2">
                    🔥 Kill game appears when sets are tied 1-1
                  </div>
                )}
              </div>
              <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center mt-3 hidden lg:block">
                ⌨️ ← Team 1 +1 · → Team 2 +1 · ↑↓ Switch set · Enter Save · Shift+Arrow −1
              </p>
              {/* Validation errors */}
              {scoreErrors.length > 0 && (
                <div className="mt-3 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800">
                  {scoreErrors.map((err, i) => (
                    <p key={i} className="text-sm text-red-700 dark:text-red-400">⚠️ {err}</p>
                  ))}
                </div>
              )}
              <div className="flex gap-3 mt-6">
                <Button onClick={saveScore} size="lg" className="flex-1">Save Score</Button>
                <Button variant="ghost" size="lg" onClick={() => { setScoreErrors([]); setScoringId(null); }}>Cancel</Button>
              </div>
            </div>
          );
        })()}
      </Modal>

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
  onScore,
}: {
  slot: BracketSlot;
  getMatch: (id: string) => Match | undefined;
  pairNames: Map<string, string>;
  onScore: (matchId: string) => void;
}) {
  const match = slot.matchId ? getMatch(slot.matchId) : undefined;
  const p1 = slot.pair1Id ? pairNames.get(slot.pair1Id) || 'TBD' : 'TBD';
  const p2 = slot.pair2Id ? pairNames.get(slot.pair2Id) || 'TBD' : 'TBD';
  const ready = !!(slot.pair1Id && slot.pair2Id);
  const done = match?.status === 'completed';
  const isLive = match?.status === 'in_progress';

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

      {/* Footer: score detail or action button */}
      {done && match?.score?.sets?.length > 0 ? (
        <div className="px-3.5 py-1.5 bg-slate-50/80 dark:bg-slate-700/50 border-t border-slate-100 dark:border-slate-700 space-y-1">
          <div>
            <span className="text-[11px] font-mono text-slate-400 dark:text-slate-500">{formatMatchScoreLine(match.score.sets)}</span>
          </div>
          <button
            onClick={() => onScore(match.id)}
            className="w-full px-2 py-1 rounded-lg bg-slate-200/60 dark:bg-slate-600/40 hover:bg-slate-200 dark:hover:bg-slate-600 text-slate-700 dark:text-slate-200 text-[11px] font-semibold transition-colors cursor-pointer"
          >
            Edit Score
          </button>
        </div>
      ) : ready && match ? (
        <button
          onClick={() => onScore(match.id)}
          className="w-full px-3 py-2 bg-primary-50 dark:bg-primary-900/30 hover:bg-primary-100 dark:hover:bg-primary-900/50 border-t border-primary-100 dark:border-primary-800/50 text-primary-700 dark:text-primary-400 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Play size={11} /> {isLive ? 'Continue Scoring' : 'Enter Score'}
        </button>
      ) : null}
    </div>
  );
}

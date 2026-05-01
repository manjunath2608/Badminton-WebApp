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
import { Modal } from '../components/common/Modal';
import { ScrollableTable } from '../components/common/ScrollableTable';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { Trophy, Play, CheckCircle, Crown, Plus, Minus, Eye } from 'lucide-react';
import { useToastStore } from '../stores/toastStore';
import { usePermissions } from '../hooks/usePermissions';
import { generateKnockoutRoundRobin } from '../utils/algorithms/knockoutRoundRobinGenerator';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { calculateKnockoutRRStandings } from '../utils/algorithms/standingsCalculator';
import { calculateMatchScore } from '../utils/scoring/badmintonRules';
import { validateMatchSets } from '../utils/scoring/matchValidation';
import { incompleteMatchMessage } from '../utils/scoring/scoreMessages';
import { formatMatchSchedule, formatMatchScoreLine } from '../utils/formatters';
import { SetScore } from '../types';
import { ensureArray } from '../utils/firebaseSanitize';
import { getKnockoutStageGate } from '../utils/tournamentStageGates';

interface Props {
  tournamentId: string;
}

export function KnockoutRoundRobinView({ tournamentId }: Props) {
  const tournament = useTournamentStore((s) => s.tournaments[tournamentId]);
  const parentTournament = useTournamentStore((s) => tournament?.parentTournamentId ? s.tournaments[tournament.parentTournamentId] : undefined);
  const setTournamentStatus = useTournamentStore((s) => s.setTournamentStatus);
  const { getGroupsByTournament } = useGroupStore();
  const { addMatches, getMatch, completeMatch, getMatchesByGroup, getMatchesByStage, getMatchesByTournament } = useMatchStore();
  const { getPairsByTournament, getPair } = usePairStore();
  const getCourtsByTournament = useCourtStore((s) => s.getCourtsByTournament);
  const courts = getCourtsByTournament(tournamentId);
  const groups = getGroupsByTournament(tournamentId);
  const pairs = getPairsByTournament(tournamentId);
  const allTournamentMatches = getMatchesByTournament(tournamentId);
  const addToast = useToastStore((s) => s.addToast);
  const { canEditScores } = usePermissions();

  const [scoringId, setScoringId] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [scoreErrors, setScoreErrors] = useState<string[]>([]);
  const es = (): SetScore => ({ pair1Points: 0, pair2Points: 0, isComplete: false });
  const [sets, setSets] = useState<SetScore[]>([es()]);
  const [activeSetIndex] = useState(0); // always 0 for single-set RR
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

  const handleGenerate = () => {
    if (!tournament) return;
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
    if (m && safeSets.length > 0) setSets(safeSets.map(s => ({ ...s })));
    else setSets([es()]);
    setScoreErrors([]);
    setScoringId(mid);
  };

  const saveScore = () => {
    if (!scoringId || !tournament) return;
    const m = getMatch(scoringId);
    if (!m) return;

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
  };

  // Keyboard shortcuts for desktop scoring
  useKeyboardScoring({
    isOpen: !!scoringId,
    activeSetIndex,
    setActiveSetIndex: () => {}, // single set, no-op
    incrementScore,
    maxSets: 1,
    onSave: saveScore,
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
          <Button onClick={handleGenerate} size="lg" loading={generating}>
            <Trophy size={18} /> Generate Knockout Matches
          </Button>
        </Card>
      </div>
    );
  }

  // Standings
  const standings = calculateKnockoutRRStandings(rrMatches, pairNames);
  const allDone = rrMatches.every(m => m.status === 'completed' || m.status === 'forfeit');
  const podium = allDone ? standings.slice(0, 3) : [];
  const champion = podium.length > 0 ? podium[0] : null;

  const scoringMatch = scoringId ? getMatch(scoringId) : null;

  return (
    <div className="space-y-6 animate-fadeIn">
      <PageHeader
        eyebrow="Finals"
        title="Knockout Stage"
        description="Track round-robin knockout standings and score final-stage matches."
        icon={Trophy}
        meta={<HeaderChip>{rrMatches.length} matches</HeaderChip>}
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

      {/* Standings Table */}
      <Card padding={false}>
        <div className="p-5 pb-3">
          <CardHeader title="🏸 Knockout Standings" subtitle="Ranked by total points scored" />
        </div>
        <ScrollableTable>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-y border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50">
                <th className="text-left py-2.5 px-3 font-medium text-slate-500 dark:text-slate-400">#</th>
                <th className="text-left py-2.5 px-3 font-medium text-slate-500 dark:text-slate-400">Team</th>
                <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">P</th>
                <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">W</th>
                <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">L</th>
                <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">PF</th>
                <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">PA</th>
                <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">PD</th>
              </tr>
            </thead>
            <tbody>
              {standings.map(s => (
                <tr key={s.pairId} className={`border-b border-slate-50 dark:border-slate-700/50 ${
                  s.rank === 1 && allDone ? 'bg-amber-50/50 dark:bg-amber-900/20' : ''
                }`}>
                  <td className="py-2.5 px-3">
                    <span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${
                      s.rank === 1 ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400' :
                      s.rank === 2 ? 'bg-slate-200 dark:bg-slate-600 text-slate-700 dark:text-slate-300' :
                      'bg-orange-100 dark:bg-orange-900/40 text-orange-700 dark:text-orange-400'
                    }`}>{s.rank}</span>
                  </td>
                  <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">{s.teamName}</td>
                  <td className="py-2.5 px-2 text-center text-slate-700 dark:text-slate-300">{s.played}</td>
                  <td className="py-2.5 px-2 text-center font-medium text-green-600 dark:text-green-400">{s.wins}</td>
                  <td className="py-2.5 px-2 text-center text-red-500 dark:text-red-400">{s.losses}</td>
                  <td className="py-2.5 px-2 text-center font-bold text-slate-900 dark:text-slate-100">{s.pointsFor}</td>
                  <td className="py-2.5 px-2 text-center text-slate-500 dark:text-slate-400">{s.pointsAgainst}</td>
                  <td className="py-2.5 px-2 text-center text-slate-700 dark:text-slate-300">
                    {s.pointDifference > 0 ? '+' : ''}{s.pointDifference}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollableTable>
      </Card>

      {/* Match Cards */}
      <Card>
        <CardHeader title="⚔️ Knockout Matches" subtitle={`Single game to ${effectiveSettings.pointsPerSet} points`} />
        <div className="space-y-3">
          {rrMatches.map(match => {
            const p1 = getPair(match.pair1Id);
            const p2 = getPair(match.pair2Id);
            const done = match.status === 'completed';
            const scheduleLabel = formatMatchSchedule(match.scheduledTime, match.courtId ? courtNames.get(match.courtId) : undefined);
            return (
              <div key={match.id} className={`flex items-center gap-3 p-4 rounded-xl border-2 transition-all ${
                done
                  ? 'border-green-200 dark:border-green-800/60 bg-green-50/30 dark:bg-green-900/10'
                  : 'border-slate-200 dark:border-slate-700 hover:border-primary-200 dark:hover:border-primary-600'
              }`}>
                <div className="flex-1 min-w-0">
                  <div className={`text-sm font-medium ${match.score.winnerId === match.pair1Id ? 'text-green-700 dark:text-green-400 font-bold' : 'text-slate-900 dark:text-slate-100'}`}>
                    {p1?.teamName || '?'}
                  </div>
                  <div className={`text-sm font-medium ${match.score.winnerId === match.pair2Id ? 'text-green-700 dark:text-green-400 font-bold' : 'text-slate-900 dark:text-slate-100'}`}>
                    {p2?.teamName || '?'}
                  </div>
                  {scheduleLabel && <div className="mt-1 text-xs text-slate-500 dark:text-slate-400">{scheduleLabel}</div>}
                </div>
                {done ? (
                  <div className="text-right">
                    <div className="text-sm font-mono font-bold text-slate-700 dark:text-slate-300">{formatMatchScoreLine(match.score.sets)}</div>
                    <Badge variant="success" size="sm"><CheckCircle size={10} /> Done</Badge>
                    {canEditScores && (
                      <div className="mt-1">
                        <Button size="sm" variant="ghost" onClick={() => openScoring(match.id)}>
                          Edit Score
                        </Button>
                      </div>
                    )}
                  </div>
                ) : canEditScores ? (
                  <Button size="sm" variant={match.status === 'in_progress' ? 'success' : 'secondary'} onClick={() => openScoring(match.id)}>
                    <Play size={12} /> {match.status === 'in_progress' ? 'Continue' : 'Score'}
                  </Button>
                ) : (
                  <Badge variant="info" size="sm"><Eye size={10} /> {match.status === 'in_progress' ? 'In Progress' : 'Pending'}</Badge>
                )}
              </div>
            );
          })}
        </div>
      </Card>

      {/* Scoring Modal — single set */}
      <Modal isOpen={!!scoringId} onClose={() => { setScoreErrors([]); setScoringId(null); }} title="Enter Score" size="lg">
        {scoringMatch && (() => {
          const p1Name = getPair(scoringMatch.pair1Id)?.teamName || 'Team 1';
          const p2Name = getPair(scoringMatch.pair2Id)?.teamName || 'Team 2';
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
                <div className="flex items-center gap-4 bg-slate-50 dark:bg-slate-700/50 ring-2 ring-primary-300 dark:ring-primary-700 rounded-xl p-3">
                  <span className="text-sm font-semibold text-slate-400 dark:text-slate-500 w-24">
                    Game (to {effectiveSettings.pointsPerSet})
                  </span>
                  <button type="button" onClick={() => incrementScore(0, 'pair1', -1)} className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-600 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-300 dark:hover:bg-slate-500 transition-colors shrink-0"><Minus size={14} /></button>
                  <input type="number" min="0" max="30" value={sets[0]?.pair1Points || 0}
                    onChange={(e) => { const n = [...sets]; n[0] = { ...n[0], pair1Points: parseInt(e.target.value) || 0 }; setSets(n); }}
                    className="w-16 px-2 py-2.5 border border-slate-200 dark:border-slate-600 rounded-xl text-center text-lg font-bold focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 outline-none bg-white dark:bg-slate-800 dark:text-slate-100 transition-shadow" />
                  <button type="button" onClick={() => incrementScore(0, 'pair1', 1)} className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400 flex items-center justify-center hover:bg-primary-200 dark:hover:bg-primary-800/40 transition-colors shrink-0"><Plus size={14} /></button>
                  <span className="text-slate-300 dark:text-slate-600 font-bold">—</span>
                  <button type="button" onClick={() => incrementScore(0, 'pair2', -1)} className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-600 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-300 dark:hover:bg-slate-500 transition-colors shrink-0"><Minus size={14} /></button>
                  <input type="number" min="0" max="30" value={sets[0]?.pair2Points || 0}
                    onChange={(e) => { const n = [...sets]; n[0] = { ...n[0], pair2Points: parseInt(e.target.value) || 0 }; setSets(n); }}
                    className="w-16 px-2 py-2.5 border border-slate-200 dark:border-slate-600 rounded-xl text-center text-lg font-bold focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 outline-none bg-white dark:bg-slate-800 dark:text-slate-100 transition-shadow" />
                  <button type="button" onClick={() => incrementScore(0, 'pair2', 1)} className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400 flex items-center justify-center hover:bg-primary-200 dark:hover:bg-primary-800/40 transition-colors shrink-0"><Plus size={14} /></button>
                </div>
              </div>
              <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center mt-3 hidden lg:block">
                ⌨️ ← Team 1 +1 · → Team 2 +1 · Enter Save · Shift+Arrow −1
              </p>
              {scoreErrors.length > 0 && (
                <div className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3 dark:border-red-800 dark:bg-red-900/20">
                  {scoreErrors.map((error, idx) => (
                    <p key={idx} className="text-sm text-red-700 dark:text-red-400">{error}</p>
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
    </div>
  );
}

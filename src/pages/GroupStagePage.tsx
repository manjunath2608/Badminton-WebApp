import { useParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { Card, CardHeader } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { Modal } from '../components/common/Modal';
import { EmptyState } from '../components/common/EmptyState';
import { ScrollableTable } from '../components/common/ScrollableTable';
import { Grid3X3, Play, CheckCircle } from 'lucide-react';
import { useState, useMemo } from 'react';
import { useToastStore } from '../stores/toastStore';
import { distributeIntoGroups, generateRoundRobinMatches } from '../utils/algorithms/roundRobinGenerator';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { calculateMatchScore } from '../utils/scoring/badmintonRules';
import { formatMatchScoreLine } from '../utils/formatters';
import { SetScore } from '../types';
import { ensureArray } from '../utils/firebaseSanitize';

export function GroupStagePage() {
  const { id: tid } = useParams<{ id: string }>();
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const setStatus = useTournamentStore((s) => s.setTournamentStatus);
  const { getGroupsByTournament, createGroups } = useGroupStore();
  const addGroups = useGroupStore((s) => s.addGroups);
  const { addMatches, getMatchesByGroup, completeMatch, updateMatchScore, getMatch, startMatch } = useMatchStore();
  const { getPairsByTournament, getPair } = usePairStore();
  const groups = getGroupsByTournament(tid || '');
  const pairs = getPairsByTournament(tid || '');
  const [activeTab, setActiveTab] = useState<string>('overview');
  const addToast = useToastStore((s) => s.addToast);
  const [scoringId, setScoringId] = useState<string | null>(null);
  const emptySet = (): SetScore => ({ pair1Points: 0, pair2Points: 0, isComplete: false });
  const [sets, setSets] = useState<SetScore[]>([emptySet(), emptySet(), emptySet()]);

  if (!tid || !tournament) return null;

  const pairNames = useMemo(() => {
    const m = new Map<string, string>();
    pairs.forEach(p => m.set(p.id, p.teamName));
    return m;
  }, [pairs]);

  const handleGenerate = () => {
    const ids = pairs.map(p => p.id);
    const configuredGroups = tournament.settings.numberOfGroups || 0;
    const maxGroups = Math.floor(ids.length / 2);
    let ng: number;
    if (configuredGroups > 0 && configuredGroups <= maxGroups) {
      ng = configuredGroups;
    } else {
      ng = ids.length >= 12 ? 4 : ids.length >= 8 ? 4 : ids.length >= 6 ? 3 : 2;
    }
    const dist = distributeIntoGroups(ids, ng);
    const newGroups = createGroups(tid, dist);
    const allM = newGroups.flatMap(g => generateRoundRobinMatches(tid, g.id, g.pairIds));
    addMatches(allM);
    const updated = newGroups.map(g => ({...g, matchIds: allM.filter(m => m.groupId === g.id).map(m => m.id)}));
    addGroups(updated);
    addToast({ type: 'success', message: `${ng} groups generated with ${allM.length} matches` });
  };

  const openScoring = (mid: string) => {
    const m = getMatch(mid);
    const safeSets = m ? ensureArray(m.score.sets) : [];
    if (m && safeSets.length > 0) setSets(safeSets.map(s => ({...s})));
    else setSets([emptySet(), emptySet(), emptySet()]);
    setScoringId(mid);
  };

  const saveScore = () => {
    if (!scoringId || !tournament) return;
    const m = getMatch(scoringId);
    if (!m) return;
    const score = calculateMatchScore(sets, m.pair1Id, m.pair2Id, tournament.settings);
    if (score.isComplete) {
      completeMatch(scoringId, score);
      addToast({ type: 'success', message: 'Match completed' });
    } else {
      startMatch(scoringId);
      updateMatchScore(scoringId, score);
      addToast({ type: 'info', message: 'Score saved' });
    }
    setScoringId(null);
  };

  const allDone = groups.length > 0 && groups.every(g => {
    const ms = getMatchesByGroup(g.id);
    return ms.length > 0 && ms.every(m => m.status === 'completed' || m.status === 'forfeit');
  });

  if (groups.length === 0) {
    return (
      <div className="space-y-6">
        <div><h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Group Stage</h2></div>
        {pairs.length < 4 ? (
          <EmptyState icon={Grid3X3} title="Not enough pairs" description="You need at least 4 pairs to generate groups." />
        ) : (
          <Card className="text-center py-10">
            <p className="text-slate-600 dark:text-slate-400 mb-4">{pairs.length} pairs ready to be divided into groups</p>
            <Button onClick={handleGenerate} size="lg"><Grid3X3 size={18} /> Generate Groups</Button>
          </Card>
        )}
      </div>
    );
  }

  const scoringMatch = scoringId ? getMatch(scoringId) : null;

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Group Stage</h2>
        {allDone && <Button variant="success" onClick={() => { setStatus(tid, 'knockout'); }}>Advance to Knockout →</Button>}
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2">
        <button onClick={() => setActiveTab('overview')} className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${activeTab === 'overview' ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'}`}>Overview</button>
        {groups.map(g => (
          <button key={g.id} onClick={() => setActiveTab(g.id)} className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${activeTab === g.id ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'}`}>Group {g.name}</button>
        ))}
      </div>

      {activeTab === 'overview' ? (
        <div className="grid gap-6 lg:grid-cols-2">
          {groups.map(group => {
            const ms = getMatchesByGroup(group.id);
            const st = calculateGroupStandings(group.pairIds, ms, pairNames, tournament.settings.pairsAdvancingPerGroup);
            return (
              <Card key={group.id}>
                <CardHeader title={`Group ${group.name}`} subtitle={`${ms.filter(m=>m.status==='completed').length}/${ms.length} matches`} />
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-slate-100 dark:border-slate-700">
                    <th className="text-left py-2 px-2 font-medium text-slate-500 dark:text-slate-400">#</th>
                    <th className="text-left py-2 px-2 font-medium text-slate-500 dark:text-slate-400">Team</th>
                    <th className="text-center py-2 px-1 font-medium text-slate-500 dark:text-slate-400">W</th>
                    <th className="text-center py-2 px-1 font-medium text-slate-500 dark:text-slate-400">L</th>
                    <th className="text-center py-2 px-1 font-medium text-slate-500 dark:text-slate-400">PD</th>
                  </tr></thead>
                  <tbody>{st.map(s => (
                    <tr key={s.pairId} className={`border-b border-slate-50 dark:border-slate-700/50 ${s.qualified ? 'bg-green-50/50 dark:bg-green-900/20' : ''}`}>
                      <td className="py-2 px-2 text-slate-700 dark:text-slate-300">{s.rank}</td>
                      <td className="py-2 px-2 font-medium text-slate-900 dark:text-slate-100 truncate max-w-[120px]">{s.teamName}</td>
                      <td className="py-2 px-1 text-center text-green-600 dark:text-green-400 font-medium">{s.wins}</td>
                      <td className="py-2 px-1 text-center text-red-500 dark:text-red-400">{s.losses}</td>
                      <td className="py-2 px-1 text-center text-slate-700 dark:text-slate-300">{s.pointDifference > 0 ? '+' : ''}{s.pointDifference}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </Card>
            );
          })}
        </div>
      ) : (() => {
        const group = groups.find(g => g.id === activeTab);
        if (!group) return null;
        const ms = getMatchesByGroup(group.id);
        const st = calculateGroupStandings(group.pairIds, ms, pairNames, tournament.settings.pairsAdvancingPerGroup);
        const rounds = [...new Set(ms.map(m => m.round || 1))].sort((a, b) => a - b);
        return (
          <div className="space-y-6">
            <Card padding={false}>
              <div className="p-5 pb-3">
                <CardHeader title={`Group ${group.name} Standings`} />
              </div>
              <ScrollableTable>
                <table className="w-full text-sm">
                  <thead><tr className="border-y border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50">
                    <th className="text-left py-2.5 px-3 font-medium text-slate-500 dark:text-slate-400">#</th>
                    <th className="text-left py-2.5 px-3 font-medium text-slate-500 dark:text-slate-400">Team</th>
                    <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">P</th>
                    <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">W</th>
                    <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">L</th>
                    <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">Sets</th>
                    <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">PD</th>
                  </tr></thead>
                  <tbody>{st.map(s => (
                    <tr key={s.pairId} className={`border-b border-slate-50 dark:border-slate-700/50 ${s.qualified ? 'bg-green-50/50 dark:bg-green-900/20' : ''}`}>
                      <td className="py-2.5 px-3"><span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${s.qualified ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400'}`}>{s.rank}</span></td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">{s.teamName}</td>
                      <td className="py-2.5 px-2 text-center text-slate-700 dark:text-slate-300">{s.played}</td>
                      <td className="py-2.5 px-2 text-center font-medium text-green-600 dark:text-green-400">{s.wins}</td>
                      <td className="py-2.5 px-2 text-center text-red-500 dark:text-red-400">{s.losses}</td>
                      <td className="py-2.5 px-2 text-center text-slate-700 dark:text-slate-300">{s.setsWon}-{s.setsLost}</td>
                      <td className="py-2.5 px-2 text-center text-slate-700 dark:text-slate-300">{s.pointDifference > 0 ? '+' : ''}{s.pointDifference}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </ScrollableTable>
            </Card>
            <Card>
              <CardHeader title="Matches" />
              {rounds.map(round => (
                <div key={round} className="mb-4">
                  <h4 className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">Round {round}</h4>
                  <div className="space-y-2">
                    {ms.filter(m => (m.round || 1) === round).map(match => {
                      const a = getPair(match.pair1Id); const b = getPair(match.pair2Id);
                      return (
                        <div key={match.id} className="flex items-center gap-3 p-3 rounded-lg border border-slate-100 dark:border-slate-700 hover:border-slate-200 dark:hover:border-slate-600">
                          <div className="flex-1 min-w-0">
                            <div className={`text-sm font-medium ${match.score.winnerId === match.pair1Id ? 'text-green-700 dark:text-green-400' : 'text-slate-900 dark:text-slate-100'}`}>{a?.teamName || '?'}</div>
                            <div className={`text-sm font-medium ${match.score.winnerId === match.pair2Id ? 'text-green-700 dark:text-green-400' : 'text-slate-900 dark:text-slate-100'}`}>{b?.teamName || '?'}</div>
                          </div>
                          {match.status === 'completed' ? (
                            <div className="text-right">
                              <div className="text-sm font-mono text-slate-700 dark:text-slate-300">{formatMatchScoreLine(match.score.sets)}</div>
                              <Badge variant="success" size="sm"><CheckCircle size={10} /> Done</Badge>
                            </div>
                          ) : (
                            <Button size="sm" variant={match.status === 'in_progress' ? 'success' : 'secondary'} onClick={() => openScoring(match.id)}>
                              <Play size={12} /> {match.status === 'in_progress' ? 'Continue' : 'Score'}
                            </Button>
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

      <Modal isOpen={!!scoringId} onClose={() => setScoringId(null)} title="Enter Match Score" size="lg">
        {scoringMatch && (
          <div>
            <div className="flex items-center justify-between mb-6">
              <div className="flex-1 text-center">
                <div className="font-bold text-slate-900 dark:text-slate-100 text-lg">{getPair(scoringMatch.pair1Id)?.teamName}</div>
              </div>
              <div className="px-4">
                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider bg-slate-100 dark:bg-slate-700 px-3 py-1 rounded-full">vs</span>
              </div>
              <div className="flex-1 text-center">
                <div className="font-bold text-slate-900 dark:text-slate-100 text-lg">{getPair(scoringMatch.pair2Id)?.teamName}</div>
              </div>
            </div>
            <div className="space-y-3">
              {sets.map((set, i) => (
                <div key={i} className="flex items-center gap-4 bg-slate-50 dark:bg-slate-700/50 rounded-xl p-3">
                  <span className="text-sm font-semibold text-slate-400 dark:text-slate-500 w-14">Set {i + 1}</span>
                  <input type="number" min="0" max="30" value={set.pair1Points}
                    onChange={(e) => { const n = [...sets]; n[i] = {...n[i], pair1Points: parseInt(e.target.value) || 0}; setSets(n); }}
                    className="w-20 px-3 py-2.5 border border-slate-200 dark:border-slate-600 rounded-xl text-center text-lg font-bold focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 outline-none bg-white dark:bg-slate-800 dark:text-slate-100 transition-shadow" />
                  <span className="text-slate-300 dark:text-slate-600 font-bold">—</span>
                  <input type="number" min="0" max="30" value={set.pair2Points}
                    onChange={(e) => { const n = [...sets]; n[i] = {...n[i], pair2Points: parseInt(e.target.value) || 0}; setSets(n); }}
                    className="w-20 px-3 py-2.5 border border-slate-200 dark:border-slate-600 rounded-xl text-center text-lg font-bold focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 outline-none bg-white dark:bg-slate-800 dark:text-slate-100 transition-shadow" />
                </div>
              ))}
            </div>
            <div className="flex gap-3 mt-6">
              <Button onClick={saveScore} size="lg" className="flex-1">Save Score</Button>
              <Button variant="ghost" size="lg" onClick={() => setScoringId(null)}>Cancel</Button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

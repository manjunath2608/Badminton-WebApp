import { useNavigate } from 'react-router-dom';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { Card, CardHeader } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { EmptyState } from '../components/common/EmptyState';
import { ScrollableTable } from '../components/common/ScrollableTable';
import { FloatingThemeToggle } from '../components/common/FloatingThemeToggle';
import { ToastContainer } from '../components/common/Toast';
import { Trophy, ChevronLeft, Download, BarChart3 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useToastStore } from '../stores/toastStore';

interface GlobalStats {
  teamName: string;
  player1: string;
  player2: string;
  tournamentsPlayed: number;
  totalMatches: number;
  wins: number;
  losses: number;
  winRate: number;
  totalPointsFor: number;
  totalPointsAgainst: number;
  setsWon: number;
  setsLost: number;
  avgPointsPerMatch: number;
  bestFinish: number | null;
}

export function LeaderboardPage() {
  const navigate = useNavigate();
  const { matches } = useMatchStore();
  const { pairs } = usePairStore();
  const { tournaments } = useTournamentStore();
  const addToast = useToastStore((s) => s.addToast);
  const [sortBy, setSortBy] = useState<'winRate' | 'wins' | 'ptsFor' | 'tournaments'>('winRate');

  const stats = useMemo((): GlobalStats[] => {
    // Group pairs by normalized team name
    const teamMap = new Map<string, { pairIds: Set<string>; player1: string; player2: string; teamName: string; tournamentIds: Set<string> }>();

    Object.values(pairs).forEach(p => {
      if (!p.isActive && !p.tournamentId) return;
      const key = p.teamName.trim().toLowerCase();
      const existing = teamMap.get(key);
      if (existing) {
        existing.pairIds.add(p.id);
        existing.tournamentIds.add(p.tournamentId);
      } else {
        teamMap.set(key, {
          pairIds: new Set([p.id]),
          player1: p.player1?.name || '',
          player2: p.player2?.name || '',
          teamName: p.teamName,
          tournamentIds: new Set([p.tournamentId]),
        });
      }
    });

    const allMatches = Object.values(matches).filter(m => m.status === 'completed' || m.status === 'forfeit');

    // Compute best finish per pair from knockout matches
    const bestFinishMap = new Map<string, number>();
    allMatches.forEach(m => {
      if (m.stage === 'final' && m.score.winnerId) {
        const winnerId = m.score.winnerId;
        const loserId = m.pair1Id === winnerId ? m.pair2Id : m.pair1Id;
        const wCurrent = bestFinishMap.get(winnerId);
        if (!wCurrent || 1 < wCurrent) bestFinishMap.set(winnerId, 1);
        const lCurrent = bestFinishMap.get(loserId);
        if (!lCurrent || 2 < lCurrent) bestFinishMap.set(loserId, 2);
      }
      if (m.stage === 'third_place' && m.score.winnerId) {
        const winnerId = m.score.winnerId;
        const wCurrent = bestFinishMap.get(winnerId);
        if (!wCurrent || 3 < wCurrent) bestFinishMap.set(winnerId, 3);
      }
    });

    const result: GlobalStats[] = [];

    teamMap.forEach((team) => {
      const s: GlobalStats = {
        teamName: team.teamName,
        player1: team.player1,
        player2: team.player2,
        tournamentsPlayed: team.tournamentIds.size,
        totalMatches: 0,
        wins: 0,
        losses: 0,
        winRate: 0,
        totalPointsFor: 0,
        totalPointsAgainst: 0,
        setsWon: 0,
        setsLost: 0,
        avgPointsPerMatch: 0,
        bestFinish: null,
      };

      // Find best finish across all pair IDs for this team
      team.pairIds.forEach(pid => {
        const finish = bestFinishMap.get(pid);
        if (finish && (!s.bestFinish || finish < s.bestFinish)) {
          s.bestFinish = finish;
        }
      });

      allMatches.forEach(m => {
        const isPair1 = team.pairIds.has(m.pair1Id);
        const isPair2 = team.pairIds.has(m.pair2Id);
        if (!isPair1 && !isPair2) return;

        s.totalMatches++;
        if (isPair1) {
          s.totalPointsFor += m.score.totalPointsPair1;
          s.totalPointsAgainst += m.score.totalPointsPair2;
          s.setsWon += m.score.setsWonByPair1;
          s.setsLost += m.score.setsWonByPair2;
          if (m.score.winnerId === m.pair1Id) s.wins++; else s.losses++;
        } else {
          s.totalPointsFor += m.score.totalPointsPair2;
          s.totalPointsAgainst += m.score.totalPointsPair1;
          s.setsWon += m.score.setsWonByPair2;
          s.setsLost += m.score.setsWonByPair1;
          if (m.score.winnerId === m.pair2Id) s.wins++; else s.losses++;
        }
      });

      s.winRate = s.totalMatches > 0 ? s.wins / s.totalMatches : 0;
      s.avgPointsPerMatch = s.totalMatches > 0 ? Math.round(s.totalPointsFor / s.totalMatches) : 0;

      if (s.totalMatches > 0) result.push(s);
    });

    return result.sort((a, b) => {
      if (sortBy === 'winRate') return b.winRate - a.winRate || b.wins - a.wins;
      if (sortBy === 'wins') return b.wins - a.wins;
      if (sortBy === 'ptsFor') return b.totalPointsFor - a.totalPointsFor;
      if (sortBy === 'tournaments') return b.tournamentsPlayed - a.tournamentsPlayed || b.winRate - a.winRate;
      return 0;
    });
  }, [pairs, matches, sortBy]);

  const handleExportCSV = () => {
    const header = 'Rank,Team,Player 1,Player 2,Tournaments,Played,Won,Lost,Win%,Sets W,Sets L,Points For,Points Against,Avg/Match,Best Finish';
    const rows = stats.map((s, i) =>
      `${i + 1},"${s.teamName}","${s.player1}","${s.player2}",${s.tournamentsPlayed},${s.totalMatches},${s.wins},${s.losses},${Math.round(s.winRate * 100)}%,${s.setsWon},${s.setsLost},${s.totalPointsFor},${s.totalPointsAgainst},${s.avgPointsPerMatch},${s.bestFinish ? `#${s.bestFinish}` : '-'}`
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'global-leaderboard.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    addToast({ type: 'success', message: 'Leaderboard exported to CSV' });
  };

  const totalTournaments = Object.keys(tournaments).length;
  const finishEmoji = (f: number | null) => f === 1 ? '🥇' : f === 2 ? '🥈' : f === 3 ? '🥉' : '-';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 safe-area-pt">
      <div className="p-4 sm:p-6 lg:p-8">
        <div className="max-w-5xl mx-auto space-y-6">
          <button
            onClick={() => navigate('/')}
            className="flex items-center gap-1.5 text-sm text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200 transition-colors mb-2"
          >
            <ChevronLeft size={16} /> Back to Home
          </button>

          {stats.length === 0 ? (
            <EmptyState
              icon={BarChart3}
              title="No leaderboard data yet"
              description="Play some tournament matches and the global leaderboard will appear here."
            />
          ) : (
            <>
              <div className="flex items-start justify-between">
                <div>
                  <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">🏆 Global Leaderboard</h1>
                  <p className="text-slate-500 dark:text-slate-400 mt-1">
                    {stats.length} teams across {totalTournaments} tournament{totalTournaments === 1 ? '' : 's'}
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={handleExportCSV}>
                  <Download size={16} /> Export CSV
                </Button>
              </div>

              {/* Podium */}
              {stats.length > 0 && stats[0].totalMatches > 0 && (
                <div className="grid gap-4 sm:grid-cols-3">
                  {stats.slice(0, 3).map((s, i) => (
                    <Card key={s.teamName} className={i === 0 ? 'border-amber-200 dark:border-amber-700 bg-gradient-to-br from-amber-50 dark:from-amber-900/30 to-white dark:to-slate-800' : ''}>
                      <div className="flex items-center gap-3 mb-2">
                        {i === 0 && <Trophy size={20} className="text-amber-500" />}
                        <Badge variant={i === 0 ? 'warning' : 'default'}>{i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'} #{i + 1}</Badge>
                      </div>
                      <div className="font-semibold text-slate-900 dark:text-slate-100">{s.teamName}</div>
                      <div className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{s.player1} & {s.player2}</div>
                      <div className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                        {s.wins}W - {s.losses}L &middot; {Math.round(s.winRate * 100)}% win rate &middot; {s.tournamentsPlayed} tournament{s.tournamentsPlayed === 1 ? '' : 's'}
                      </div>
                    </Card>
                  ))}
                </div>
              )}

              {/* Sort Controls */}
              <Card padding={false}>
                <div className="p-5 pb-3">
                  <CardHeader title="All Teams" action={
                    <div className="flex gap-1">
                      {([['winRate', 'Win Rate'], ['wins', 'Wins'], ['ptsFor', 'Points'], ['tournaments', 'Tournaments']] as const).map(([k, label]) => (
                        <button key={k} onClick={() => setSortBy(k)} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${sortBy === k ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400' : 'text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'}`}>
                          {label}
                        </button>
                      ))}
                    </div>
                  } />
                </div>
                <ScrollableTable>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-y border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50">
                        <th className="text-left py-3 px-5 font-medium text-slate-500 dark:text-slate-400">#</th>
                        <th className="text-left py-3 px-3 font-medium text-slate-500 dark:text-slate-400">Team</th>
                        <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">T</th>
                        <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">P</th>
                        <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">W</th>
                        <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">L</th>
                        <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">Win%</th>
                        <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">Sets</th>
                        <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">Pts</th>
                        <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">Avg</th>
                        <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">Best</th>
                      </tr>
                    </thead>
                    <tbody>
                      {stats.map((s, i) => (
                        <tr key={s.teamName} className="border-b border-slate-50 dark:border-slate-700/50 hover:bg-slate-50/50 dark:hover:bg-slate-700/30">
                          <td className="py-3 px-5 text-slate-500 dark:text-slate-400">{i + 1}</td>
                          <td className="py-3 px-3">
                            <div className="font-medium text-slate-900 dark:text-slate-100">{s.teamName}</div>
                            <div className="text-xs text-slate-400 dark:text-slate-500">{s.player1} & {s.player2}</div>
                          </td>
                          <td className="py-3 px-2 text-center text-slate-700 dark:text-slate-300">{s.tournamentsPlayed}</td>
                          <td className="py-3 px-2 text-center text-slate-700 dark:text-slate-300">{s.totalMatches}</td>
                          <td className="py-3 px-2 text-center font-medium text-green-600 dark:text-green-400">{s.wins}</td>
                          <td className="py-3 px-2 text-center text-red-500 dark:text-red-400">{s.losses}</td>
                          <td className="py-3 px-2 text-center font-medium text-slate-700 dark:text-slate-300">{Math.round(s.winRate * 100)}%</td>
                          <td className="py-3 px-2 text-center text-slate-700 dark:text-slate-300">{s.setsWon}-{s.setsLost}</td>
                          <td className="py-3 px-2 text-center text-slate-700 dark:text-slate-300">{s.totalPointsFor}</td>
                          <td className="py-3 px-2 text-center text-slate-700 dark:text-slate-300">{s.avgPointsPerMatch}</td>
                          <td className="py-3 px-2 text-center">{finishEmoji(s.bestFinish)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollableTable>
              </Card>
            </>
          )}
        </div>
      </div>
      <FloatingThemeToggle />
      <ToastContainer />
    </div>
  );
}

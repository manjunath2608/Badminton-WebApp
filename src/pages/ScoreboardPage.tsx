import { useParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useGroupStore } from '../stores/groupStore';
import { formatMatchScoreLine, formatStageName, formatTournamentStatus } from '../utils/formatters';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { useEffect, useState, useMemo } from 'react';

export function ScoreboardPage() {
  const { id: tid } = useParams<{ id: string }>();
  const tournament = useTournamentStore((s) => (tid ? s.tournaments[tid] : undefined));
  const { getMatchesByTournament, getMatchesByGroup } = useMatchStore();
  const { getPair } = usePairStore();
  const { getGroupsByTournament } = useGroupStore();
  const [clock, setClock] = useState(new Date());

  // Auto-refresh every 5 seconds
  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 5000);
    return () => clearInterval(timer);
  }, []);

  const groups = getGroupsByTournament(tid || '');
  const allMatches = getMatchesByTournament(tid || '');

  const pairNames = useMemo(() => {
    const m = new Map<string, string>();
    allMatches.forEach((match) => {
      const p1 = getPair(match.pair1Id);
      const p2 = getPair(match.pair2Id);
      if (p1) m.set(p1.id, p1.teamName);
      if (p2) m.set(p2.id, p2.teamName);
    });
    return m;
  }, [allMatches, getPair]);

  if (!tid || !tournament) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <p className="text-slate-400 text-2xl">Tournament not found</p>
      </div>
    );
  }

  const liveMatches = allMatches.filter((m) => m.status === 'in_progress');
  const recentCompleted = allMatches
    .filter((m) => m.status === 'completed' || m.status === 'forfeit')
    .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''))
    .slice(0, 6);
  const upcoming = allMatches
    .filter((m) => m.status === 'scheduled')
    .sort((a, b) => (a.round || 0) - (b.round || 0))
    .slice(0, 4);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-slate-950 text-white p-6 lg:p-10">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl lg:text-5xl font-black tracking-tight">
            🏸 {tournament.name}
          </h1>
          <p className="text-slate-400 mt-1 text-lg">
            {tournament.venue} &middot; {formatTournamentStatus(tournament.status)}
          </p>
        </div>
        <div className="text-right">
          <div className="text-4xl font-mono font-bold text-primary-400">
            {clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </div>
          <div className="text-sm text-slate-500">Live Scoreboard</div>
        </div>
      </div>

      {/* Live Matches - Hero Section */}
      {liveMatches.length > 0 && (
        <div className="mb-8">
          <h2 className="text-xl font-bold text-red-400 mb-4 flex items-center gap-2">
            <span className="w-3 h-3 bg-red-500 rounded-full animate-pulse" />
            LIVE NOW
          </h2>
          <div className="grid gap-4 lg:grid-cols-2">
            {liveMatches.map((m) => (
              <div
                key={m.id}
                className="bg-gradient-to-br from-slate-800 to-slate-800/80 rounded-2xl p-6 border border-red-500/30 shadow-lg shadow-red-500/10"
              >
                <div className="text-xs text-slate-500 mb-3 uppercase tracking-wider font-semibold">
                  {formatStageName(m.stage)} {m.round ? `\u00b7 Round ${m.round}` : ''}
                </div>
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <div className="text-xl lg:text-2xl font-bold">
                      {getPair(m.pair1Id)?.teamName || '?'}
                    </div>
                  </div>
                  <div className="px-6">
                    <div className="text-2xl lg:text-3xl font-mono font-black text-primary-300">
                      {formatMatchScoreLine(m.score.sets)}
                    </div>
                  </div>
                  <div className="flex-1 text-right">
                    <div className="text-xl lg:text-2xl font-bold">
                      {getPair(m.pair2Id)?.teamName || '?'}
                    </div>
                  </div>
                </div>
                <div className="flex justify-between mt-2 text-sm text-slate-500">
                  <span>Sets: {m.score.setsWonByPair1}</span>
                  <span>Sets: {m.score.setsWonByPair2}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Group Standings */}
      {groups.length > 0 && (tournament.status === 'group_stage' || tournament.status === 'knockout') && (
        <div className="mb-8">
          <h2 className="text-xl font-bold text-slate-300 mb-4">Group Standings</h2>
          <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
            {groups.map((group) => {
              const ms = getMatchesByGroup(group.id);
              const st = calculateGroupStandings(group.pairIds, ms, pairNames, 1);
              return (
                <div key={group.id} className="bg-slate-800/60 rounded-xl p-4 border border-slate-700/50">
                  <h3 className="font-bold text-lg mb-3 text-slate-200">Group {group.name}</h3>
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-slate-500 border-b border-slate-700/50">
                        <th className="text-left py-1.5 px-1">#</th>
                        <th className="text-left py-1.5 px-1">Team</th>
                        <th className="text-center py-1.5 px-1">W</th>
                        <th className="text-center py-1.5 px-1">L</th>
                        <th className="text-center py-1.5 px-1">PD</th>
                      </tr>
                    </thead>
                    <tbody>
                      {st.map((s) => (
                        <tr
                          key={s.pairId}
                          className={`border-b border-slate-700/30 ${
                            s.qualified ? 'text-green-400' : 'text-slate-300'
                          }`}
                        >
                          <td className="py-1.5 px-1">{s.rank}</td>
                          <td className="py-1.5 px-1 font-medium truncate max-w-[120px]">{s.teamName}</td>
                          <td className="py-1.5 px-1 text-center">{s.wins}</td>
                          <td className="py-1.5 px-1 text-center">{s.losses}</td>
                          <td className="py-1.5 px-1 text-center">
                            {s.pointDifference > 0 ? '+' : ''}
                            {s.pointDifference}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Recent Results */}
        {recentCompleted.length > 0 && (
          <div>
            <h2 className="text-xl font-bold text-slate-300 mb-4">Recent Results</h2>
            <div className="space-y-2">
              {recentCompleted.map((m) => (
                <div key={m.id} className="bg-slate-800/40 rounded-xl p-4 border border-slate-700/40 flex items-center justify-between">
                  <div>
                    <span className={`font-semibold ${m.score.winnerId === m.pair1Id ? 'text-green-400' : 'text-slate-400'}`}>
                      {getPair(m.pair1Id)?.teamName || '?'}
                    </span>
                    <span className="text-slate-600 mx-2">vs</span>
                    <span className={`font-semibold ${m.score.winnerId === m.pair2Id ? 'text-green-400' : 'text-slate-400'}`}>
                      {getPair(m.pair2Id)?.teamName || '?'}
                    </span>
                  </div>
                  <span className="font-mono text-sm text-slate-400">{formatMatchScoreLine(m.score.sets)}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Upcoming */}
        {upcoming.length > 0 && (
          <div>
            <h2 className="text-xl font-bold text-slate-300 mb-4">Coming Up Next</h2>
            <div className="space-y-2">
              {upcoming.map((m) => (
                <div key={m.id} className="bg-slate-800/40 rounded-xl p-4 border border-slate-700/40 flex items-center justify-between">
                  <div>
                    <span className="font-semibold text-slate-300">{getPair(m.pair1Id)?.teamName || '?'}</span>
                    <span className="text-slate-600 mx-2">vs</span>
                    <span className="font-semibold text-slate-300">{getPair(m.pair2Id)?.teamName || '?'}</span>
                  </div>
                  <span className="text-xs text-slate-500 bg-slate-700/50 px-2 py-1 rounded-full">
                    {formatStageName(m.stage)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="mt-10 text-center text-slate-600 text-sm">
        Auto-refreshes every 5 seconds &middot; 🏸 Shuttle Smashers Tournament v2.0
      </div>
    </div>
  );
}

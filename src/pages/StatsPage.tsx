import { useParams } from 'react-router-dom';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { Card, CardHeader } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { EmptyState } from '../components/common/EmptyState';
import { ScrollableTable } from '../components/common/ScrollableTable';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { ActionRow } from '../components/common/ActionRow';
import { BarChart3, Trophy, Download, Share2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatMatchScoreLine } from '../utils/formatters';
import { getMatchStageLabel } from '../utils/matchStageLabel';
import { ensureArray } from '../utils/firebaseSanitize';
import { exportSimpleStatsCSV, exportTournamentSummaryText, shareText } from '../utils/printExport';
import { useToastStore } from '../stores/toastStore';
import { useTournamentStore } from '../stores/tournamentStore';

interface PS { pairId: string; teamName: string; played: number; won: number; lost: number; winRate: number; ptsFor: number; ptsAgn: number; avg: number; sw: number; sl: number; }

export function StatsPage() {
  const { id: tid } = useParams<{ id: string }>();
  const { getMatchesByTournament } = useMatchStore();
  const { getPairsByTournament } = usePairStore();
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const allM = getMatchesByTournament(tid || '');
  const pairs = getPairsByTournament(tid || '');
  const [sortBy, setSortBy] = useState<'winRate'|'won'|'ptsFor'>('winRate');
  const [h2hTeam1, setH2hTeam1] = useState('');
  const [h2hTeam2, setH2hTeam2] = useState('');
  const addToast = useToastStore((s) => s.addToast);

  const stats = useMemo((): PS[] => {
    const m = new Map<string, PS>();
    pairs.forEach(p => m.set(p.id, { pairId:p.id, teamName:p.teamName, played:0, won:0, lost:0, winRate:0, ptsFor:0, ptsAgn:0, avg:0, sw:0, sl:0 }));
    // Exclude bracket byes (isBye, or one-sided legacy matches) — they're not real matches
    allM.filter(x => (x.status==='completed'||x.status==='forfeit') && !x.isBye && x.pair1Id && x.pair2Id).forEach(x => {
      const a=m.get(x.pair1Id), b=m.get(x.pair2Id);
      if(a){a.played++;a.ptsFor+=x.score.totalPointsPair1;a.ptsAgn+=x.score.totalPointsPair2;a.sw+=x.score.setsWonByPair1;a.sl+=x.score.setsWonByPair2;if(x.score.winnerId===x.pair1Id)a.won++;else if(x.score.winnerId)a.lost++;}
      if(b){b.played++;b.ptsFor+=x.score.totalPointsPair2;b.ptsAgn+=x.score.totalPointsPair1;b.sw+=x.score.setsWonByPair2;b.sl+=x.score.setsWonByPair1;if(x.score.winnerId===x.pair2Id)b.won++;else if(x.score.winnerId)b.lost++;}
    });
    const r = Array.from(m.values());
    r.forEach(s => { s.winRate=s.played>0?s.won/s.played:0; s.avg=s.played>0?Math.round(s.ptsFor/s.played):0; });
    return r.sort((a,b) => sortBy==='winRate'?b.winRate-a.winRate||b.won-a.won:sortBy==='won'?b.won-a.won:b.ptsFor-a.ptsFor);
  }, [pairs, allM, sortBy]);

  if (!tid) return null;
  const done = allM.filter(m => m.status==='completed'||m.status==='forfeit');
  if (done.length === 0) return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Insights"
        title="Statistics"
        description="Performance tables and head-to-head comparisons will appear once matches are completed."
        icon={BarChart3}
      />
      <EmptyState icon={BarChart3} title="No stats yet" description="Statistics will appear once matches have been completed." /></div>
  );

  const handleExportCSV = () => {
    exportSimpleStatsCSV(stats, 'team-stats.csv');
    addToast({ type: 'success', message: 'Stats exported to CSV' });
  };

  const handleShareResults = async () => {
    const text = exportTournamentSummaryText(
      tournament?.name || 'Tournament',
      stats,
      allM.length,
      done.length
    );
    const result = await shareText(text, tournament?.name || 'Tournament Results');
    if (result === 'shared') addToast({ type: 'success', message: 'Results shared!' });
    else if (result === 'copied') addToast({ type: 'success', message: 'Results copied to clipboard!' });
    else addToast({ type: 'error', message: 'Failed to share results' });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Insights"
        title="Statistics"
        description="Compare form, points, sets, and head-to-head results across the tournament."
        icon={BarChart3}
        meta={<HeaderChip>{done.length} matches completed across {pairs.length} pairs</HeaderChip>}
        actions={
          <ActionRow align="end">
            <Button variant="secondary" size="sm" onClick={handleShareResults}>
              <Share2 size={16} /> Share
            </Button>
            <Button variant="secondary" size="sm" onClick={handleExportCSV}>
              <Download size={16} /> CSV
            </Button>
          </ActionRow>
        }
      />

      {stats.length > 0 && stats[0].played > 0 && (
        <div className="grid gap-4 sm:grid-cols-3">
          {stats.slice(0, 3).map((s, i) => (
            <Card key={s.pairId} className={i===0?'border-amber-200 dark:border-amber-700 bg-gradient-to-br from-amber-50 dark:from-amber-900/30 to-white dark:to-slate-800':''}>
              <div className="flex items-center gap-3 mb-2">{i===0&&<Trophy size={20} className="text-amber-500"/>}<Badge variant={i===0?'warning':'default'}>{i===0?'🥇':i===1?'🥈':'🥉'} #{i+1}</Badge></div>
              <div className="font-semibold text-slate-900 dark:text-slate-100">{s.teamName}</div>
              <div className="text-sm text-slate-500 dark:text-slate-400 mt-1">{s.won}W - {s.lost}L &middot; {Math.round(s.winRate*100)}% win rate</div>
            </Card>
          ))}
        </div>
      )}

      {/* Head-to-Head Comparison */}
      {pairs.length >= 2 && (
        <Card>
          <CardHeader title="⚔️ Head-to-Head" />
          <div className="grid gap-3 sm:grid-cols-2 mb-4">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Team A</label>
              <select
                value={h2hTeam1}
                onChange={(e) => { setH2hTeam1(e.target.value); if (e.target.value === h2hTeam2) setH2hTeam2(''); }}
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm border-slate-200 dark:border-slate-600 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 outline-none bg-white dark:bg-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-500 transition-all duration-200 cursor-pointer"
              >
                <option value="">Select a team...</option>
                {pairs.map(p => <option key={p.id} value={p.id}>{p.teamName}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300">Team B</label>
              <select
                value={h2hTeam2}
                onChange={(e) => setH2hTeam2(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-xl border text-sm border-slate-200 dark:border-slate-600 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 outline-none bg-white dark:bg-slate-900 dark:text-slate-100 hover:border-slate-300 dark:hover:border-slate-500 transition-all duration-200 cursor-pointer"
              >
                <option value="">Select a team...</option>
                {pairs.filter(p => p.id !== h2hTeam1).map(p => <option key={p.id} value={p.id}>{p.teamName}</option>)}
              </select>
            </div>
          </div>
          {h2hTeam1 && h2hTeam2 && (() => {
            const h2hMatches = done.filter(m =>
              (m.pair1Id === h2hTeam1 && m.pair2Id === h2hTeam2) ||
              (m.pair1Id === h2hTeam2 && m.pair2Id === h2hTeam1)
            );
            const t1Name = pairs.find(p => p.id === h2hTeam1)?.teamName || '?';
            const t2Name = pairs.find(p => p.id === h2hTeam2)?.teamName || '?';
            let t1Wins = 0, t2Wins = 0, t1Sets = 0, t2Sets = 0, t1Pts = 0, t2Pts = 0;
            h2hMatches.forEach(m => {
              const isT1Pair1 = m.pair1Id === h2hTeam1;
              if (m.score.winnerId === h2hTeam1) t1Wins++;
              else if (m.score.winnerId === h2hTeam2) t2Wins++;
              t1Sets += isT1Pair1 ? m.score.setsWonByPair1 : m.score.setsWonByPair2;
              t2Sets += isT1Pair1 ? m.score.setsWonByPair2 : m.score.setsWonByPair1;
              t1Pts += isT1Pair1 ? m.score.totalPointsPair1 : m.score.totalPointsPair2;
              t2Pts += isT1Pair1 ? m.score.totalPointsPair2 : m.score.totalPointsPair1;
            });

            if (h2hMatches.length === 0) {
              return <div className="text-center py-6 text-slate-400 dark:text-slate-500 text-sm">These teams haven't played each other yet</div>;
            }

            return (
              <div className="space-y-4">
                {/* Summary banner */}
                <div className="rounded-xl bg-slate-50 dark:bg-slate-700/50 p-4">
                  <div className="text-center mb-2">
                    <span className="text-lg font-bold text-slate-900 dark:text-slate-100">
                      {t1Wins > t2Wins ? t1Name : t2Wins > t1Wins ? t2Name : 'Tied'}{' '}
                      {t1Wins !== t2Wins ? 'leads' : ''} {t1Wins}-{t2Wins}
                    </span>
                  </div>
                  <div className="flex justify-center gap-6 text-sm text-slate-600 dark:text-slate-300">
                    <span>Sets: {t1Sets}-{t2Sets}</span>
                    <span>Points: {t1Pts}-{t2Pts}</span>
                    <span>{h2hMatches.length} match{h2hMatches.length !== 1 ? 'es' : ''}</span>
                  </div>
                </div>

                {/* Match list */}
                <div className="space-y-2">
                  {h2hMatches.map(m => {
                    const isT1Pair1 = m.pair1Id === h2hTeam1;
                    const winnerId = m.score.winnerId;
                    return (
                      <div key={m.id} className="flex items-center gap-3 p-3 rounded-lg border border-slate-100 dark:border-slate-700">
                        <Badge variant="info" size="sm">{getMatchStageLabel(m, tournament)}</Badge>
                        <div className="flex-1 min-w-0 text-sm">
                          <span className={`font-medium ${winnerId === h2hTeam1 ? 'text-green-700 dark:text-green-400' : 'text-slate-700 dark:text-slate-300'}`}>
                            {isT1Pair1 ? t1Name : t2Name}
                          </span>
                          <span className="text-slate-400 dark:text-slate-500 mx-1">vs</span>
                          <span className={`font-medium ${winnerId === h2hTeam2 ? 'text-green-700 dark:text-green-400' : 'text-slate-700 dark:text-slate-300'}`}>
                            {isT1Pair1 ? t2Name : t1Name}
                          </span>
                        </div>
                        <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0">
                          {formatMatchScoreLine(ensureArray(m.score.sets))}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </Card>
      )}

      <Card padding={false}>
        <div className="p-5 pb-3">
          <CardHeader title="All Teams" action={
            <div className="flex w-full gap-1 rounded-lg bg-slate-100 p-1 sm:w-auto" role="group" aria-label="Sort teams by">
              {(['winRate','won','ptsFor'] as const).map(k => (
                <button key={k} type="button" aria-pressed={sortBy===k} onClick={() => setSortBy(k)} className={`min-h-10 flex-1 rounded-md px-3 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:flex-none ${sortBy===k?'bg-white text-primary-800 shadow-sm dark:bg-primary-900/40 dark:text-primary-300':'text-slate-600 hover:bg-white/60 dark:text-slate-400 dark:hover:bg-slate-700'}`}>
                  {k==='winRate'?'Win Rate':k==='won'?'Wins':'Points'}
                </button>
              ))}
            </div>
          } />
        </div>
        <ScrollableTable>
          <table className="w-full text-sm">
            <thead><tr className="border-y border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50">
              <th className="px-3 py-3 text-left font-medium text-slate-500 sm:px-5 dark:text-slate-400">#</th>
              <th className="text-left py-3 px-3 font-medium text-slate-500 dark:text-slate-400">Team</th>
              <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">P</th>
              <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">W</th>
              <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">L</th>
              <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">Win%</th>
              <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">Sets</th>
              <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">Pts</th>
              <th className="text-center py-3 px-2 font-medium text-slate-500 dark:text-slate-400">Avg/M</th>
            </tr></thead>
            <tbody>{stats.map((s, i) => (
              <tr key={s.pairId} className="border-b border-slate-50 dark:border-slate-700/50 hover:bg-slate-50/50 dark:hover:bg-slate-700/30">
                <td className="px-3 py-3 text-slate-500 sm:px-5 dark:text-slate-400">{i+1}</td>
                <td className="min-w-[8rem] px-2 py-3 font-medium text-slate-900 sm:px-3 dark:text-slate-100"><span title={s.teamName} className="line-clamp-2 break-words">{s.teamName}</span></td>
                <td className="py-3 px-2 text-center text-slate-700 dark:text-slate-300">{s.played}</td>
                <td className="py-3 px-2 text-center font-medium text-green-600 dark:text-green-400">{s.won}</td>
                <td className="py-3 px-2 text-center text-red-500 dark:text-red-400">{s.lost}</td>
                <td className="py-3 px-2 text-center font-medium text-slate-700 dark:text-slate-300">{s.played>0?Math.round(s.winRate*100):0}%</td>
                <td className="py-3 px-2 text-center text-slate-700 dark:text-slate-300">{s.sw}-{s.sl}</td>
                <td className="py-3 px-2 text-center text-slate-700 dark:text-slate-300">{s.ptsFor}</td>
                <td className="py-3 px-2 text-center text-slate-700 dark:text-slate-300">{s.avg}</td>
              </tr>
            ))}</tbody>
          </table>
        </ScrollableTable>
      </Card>
    </div>
  );
}

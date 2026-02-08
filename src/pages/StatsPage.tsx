import { useParams } from 'react-router-dom';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { Card, CardHeader } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { EmptyState } from '../components/common/EmptyState';
import { ScrollableTable } from '../components/common/ScrollableTable';
import { BarChart3, Trophy, Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { exportSimpleStatsCSV } from '../utils/printExport';
import { useToastStore } from '../stores/toastStore';

interface PS { pairId: string; teamName: string; played: number; won: number; lost: number; winRate: number; ptsFor: number; ptsAgn: number; avg: number; sw: number; sl: number; }

export function StatsPage() {
  const { id: tid } = useParams<{ id: string }>();
  const { getMatchesByTournament } = useMatchStore();
  const { getPairsByTournament } = usePairStore();
  const allM = getMatchesByTournament(tid || '');
  const pairs = getPairsByTournament(tid || '');
  const [sortBy, setSortBy] = useState<'winRate'|'won'|'ptsFor'>('winRate');
  const addToast = useToastStore((s) => s.addToast);

  const stats = useMemo((): PS[] => {
    const m = new Map<string, PS>();
    pairs.forEach(p => m.set(p.id, { pairId:p.id, teamName:p.teamName, played:0, won:0, lost:0, winRate:0, ptsFor:0, ptsAgn:0, avg:0, sw:0, sl:0 }));
    allM.filter(x => x.status==='completed'||x.status==='forfeit').forEach(x => {
      const a=m.get(x.pair1Id), b=m.get(x.pair2Id);
      if(a){a.played++;a.ptsFor+=x.score.totalPointsPair1;a.ptsAgn+=x.score.totalPointsPair2;a.sw+=x.score.setsWonByPair1;a.sl+=x.score.setsWonByPair2;if(x.score.winnerId===x.pair1Id)a.won++;else a.lost++;}
      if(b){b.played++;b.ptsFor+=x.score.totalPointsPair2;b.ptsAgn+=x.score.totalPointsPair1;b.sw+=x.score.setsWonByPair2;b.sl+=x.score.setsWonByPair1;if(x.score.winnerId===x.pair2Id)b.won++;else b.lost++;}
    });
    const r = Array.from(m.values());
    r.forEach(s => { s.winRate=s.played>0?s.won/s.played:0; s.avg=s.played>0?Math.round(s.ptsFor/s.played):0; });
    return r.sort((a,b) => sortBy==='winRate'?b.winRate-a.winRate||b.won-a.won:sortBy==='won'?b.won-a.won:b.ptsFor-a.ptsFor);
  }, [pairs, allM, sortBy]);

  if (!tid) return null;
  const done = allM.filter(m => m.status==='completed'||m.status==='forfeit');
  if (done.length === 0) return (
    <div className="space-y-6"><h2 className="text-2xl font-bold text-slate-900">Statistics</h2>
      <EmptyState icon={BarChart3} title="No stats yet" description="Statistics will appear once matches have been completed." /></div>
  );

  const handleExportCSV = () => {
    exportSimpleStatsCSV(stats, 'team-stats.csv');
    addToast({ type: 'success', message: 'Stats exported to CSV' });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Statistics</h2>
          <p className="text-slate-500 mt-1">{done.length} matches completed across {pairs.length} pairs</p>
        </div>
        <Button variant="ghost" size="sm" onClick={handleExportCSV}>
          <Download size={16} /> Export CSV
        </Button>
      </div>

      {stats.length > 0 && stats[0].played > 0 && (
        <div className="grid gap-4 sm:grid-cols-3">
          {stats.slice(0, 3).map((s, i) => (
            <Card key={s.pairId} className={i===0?'border-amber-200 bg-gradient-to-br from-amber-50 to-white':''}>
              <div className="flex items-center gap-3 mb-2">{i===0&&<Trophy size={20} className="text-amber-500"/>}<Badge variant={i===0?'warning':'default'}>#{i+1}</Badge></div>
              <div className="font-semibold text-slate-900">{s.teamName}</div>
              <div className="text-sm text-slate-500 mt-1">{s.won}W - {s.lost}L &middot; {Math.round(s.winRate*100)}% win rate</div>
            </Card>
          ))}
        </div>
      )}

      <Card padding={false}>
        <div className="p-5 pb-3">
          <CardHeader title="All Teams" action={
            <div className="flex gap-1">
              {(['winRate','won','ptsFor'] as const).map(k => (
                <button key={k} onClick={() => setSortBy(k)} className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${sortBy===k?'bg-primary-100 text-primary-700':'text-slate-500 hover:bg-slate-100'}`}>
                  {k==='winRate'?'Win Rate':k==='won'?'Wins':'Points'}
                </button>
              ))}
            </div>
          } />
        </div>
        <ScrollableTable>
          <table className="w-full text-sm">
            <thead><tr className="border-y border-slate-100 bg-slate-50/50">
              <th className="text-left py-3 px-5 font-medium text-slate-500">#</th>
              <th className="text-left py-3 px-3 font-medium text-slate-500">Team</th>
              <th className="text-center py-3 px-2 font-medium text-slate-500">P</th>
              <th className="text-center py-3 px-2 font-medium text-slate-500">W</th>
              <th className="text-center py-3 px-2 font-medium text-slate-500">L</th>
              <th className="text-center py-3 px-2 font-medium text-slate-500">Win%</th>
              <th className="text-center py-3 px-2 font-medium text-slate-500">Sets</th>
              <th className="text-center py-3 px-2 font-medium text-slate-500">Pts</th>
              <th className="text-center py-3 px-2 font-medium text-slate-500">Avg/M</th>
            </tr></thead>
            <tbody>{stats.map((s, i) => (
              <tr key={s.pairId} className="border-b border-slate-50 hover:bg-slate-50/50">
                <td className="py-3 px-5 text-slate-500">{i+1}</td>
                <td className="py-3 px-3 font-medium text-slate-900">{s.teamName}</td>
                <td className="py-3 px-2 text-center">{s.played}</td>
                <td className="py-3 px-2 text-center font-medium text-green-600">{s.won}</td>
                <td className="py-3 px-2 text-center text-red-500">{s.lost}</td>
                <td className="py-3 px-2 text-center font-medium">{s.played>0?Math.round(s.winRate*100):0}%</td>
                <td className="py-3 px-2 text-center">{s.sw}-{s.sl}</td>
                <td className="py-3 px-2 text-center">{s.ptsFor}</td>
                <td className="py-3 px-2 text-center">{s.avg}</td>
              </tr>
            ))}</tbody>
          </table>
        </ScrollableTable>
      </Card>
    </div>
  );
}

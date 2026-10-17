import { useParams } from 'react-router-dom';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { Card } from '../components/common/Card';
import { PageContainer, ResponsiveTable, SectionCard, SegmentedTabs, type ResponsiveColumn } from '../components/layout/index';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { EmptyState } from '../components/common/EmptyState';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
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
    <PageContainer>
      <PageHeader
        title="Statistics"
        description="Performance tables and head-to-head comparisons will appear once matches are completed."
      />
      <EmptyState icon={BarChart3} title="No stats yet" description="Statistics will appear once matches have been completed." />
    </PageContainer>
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

  const rankOf = new Map(stats.map((s, i) => [s.pairId, i + 1]));
  const winPct = (s: PS) => (s.played > 0 ? Math.round(s.winRate * 100) : 0);
  const columns: ResponsiveColumn<PS>[] = [
    { key: 'rank', header: '#', cell: (s) => <span className="text-slate-500">{rankOf.get(s.pairId)}</span> },
    { key: 'team', header: 'Team', className: 'min-w-[8rem]', cell: (s) => <span title={s.teamName} className="line-clamp-2 break-words font-medium text-slate-900">{s.teamName}</span> },
    { key: 'played', header: 'P', className: 'text-center', cell: (s) => <span className="text-slate-700">{s.played}</span> },
    { key: 'won', header: 'W', className: 'text-center', cell: (s) => <span className="font-medium text-emerald-700">{s.won}</span> },
    { key: 'lost', header: 'L', className: 'text-center', cell: (s) => <span className="text-red-600">{s.lost}</span> },
    { key: 'winRate', header: 'Win%', className: 'text-center', cell: (s) => <span className="font-medium text-slate-700">{winPct(s)}%</span> },
    { key: 'sets', header: 'Sets', className: 'text-center', cell: (s) => <span className="text-slate-700">{s.sw}-{s.sl}</span> },
    { key: 'pts', header: 'Pts', className: 'text-center', cell: (s) => <span className="text-slate-700">{s.ptsFor}</span> },
    { key: 'avg', header: 'Avg/M', className: 'text-center', cell: (s) => <span className="text-slate-700">{s.avg}</span> },
  ];

  const selectClass = 'min-h-11 w-full cursor-pointer rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-base text-slate-900 outline-none transition-colors hover:border-slate-300 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 sm:text-sm';

  return (
    <PageContainer>
      <PageHeader
        title="Statistics"
        description="Compare form, points, sets, and head-to-head results across the tournament."
        meta={<HeaderChip>{done.length} matches completed across {pairs.length} pairs</HeaderChip>}
        actions={
          <>
            <Button variant="secondary" onClick={handleShareResults}>
              <Share2 size={16} aria-hidden="true" /> Share
            </Button>
            <Button variant="secondary" onClick={handleExportCSV}>
              <Download size={16} aria-hidden="true" /> CSV
            </Button>
          </>
        }
      />

      {stats.length > 0 && stats[0].played > 0 && (
        <div className="grid gap-3 sm:grid-cols-3 sm:gap-4">
          {stats.slice(0, 3).map((s, i) => (
            <Card key={s.pairId} padding={false} className={`p-4 ${i===0?'border-amber-200 bg-amber-50/50':''}`}>
              <div className="mb-2 flex items-center gap-2">{i===0&&<Trophy size={18} className="text-amber-600" aria-hidden="true"/>}<Badge variant={i===0?'warning':'default'}>#{i+1}</Badge></div>
              <div className="break-words font-semibold text-slate-900">{s.teamName}</div>
              <div className="type-body mt-1 text-slate-600">{s.won}W - {s.lost}L &middot; {Math.round(s.winRate*100)}% win rate</div>
            </Card>
          ))}
        </div>
      )}

      {/* Head-to-Head Comparison */}
      {pairs.length >= 2 && (
        <SectionCard title="Head-to-Head" description="Pick two teams to compare their results.">
          <div className="mb-4 grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor="h2h-team-a" className="block text-sm font-semibold text-slate-700">Team A</label>
              <select
                id="h2h-team-a"
                value={h2hTeam1}
                onChange={(e) => { setH2hTeam1(e.target.value); if (e.target.value === h2hTeam2) setH2hTeam2(''); }}
                className={selectClass}
              >
                <option value="">Select a team...</option>
                {pairs.map(p => <option key={p.id} value={p.id}>{p.teamName}</option>)}
              </select>
            </div>
            <div className="space-y-1.5">
              <label htmlFor="h2h-team-b" className="block text-sm font-semibold text-slate-700">Team B</label>
              <select
                id="h2h-team-b"
                value={h2hTeam2}
                onChange={(e) => setH2hTeam2(e.target.value)}
                className={selectClass}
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
              return <div className="py-6 text-center text-sm text-slate-500">These teams haven't played each other yet</div>;
            }

            return (
              <div className="space-y-4">
                {/* Summary banner */}
                <div className="rounded-xl bg-slate-50 p-4">
                  <div className="mb-2 text-center">
                    <span className="break-words text-lg font-bold text-slate-900">
                      {t1Wins > t2Wins ? t1Name : t2Wins > t1Wins ? t2Name : 'Tied'}{' '}
                      {t1Wins !== t2Wins ? 'leads' : ''} {t1Wins}-{t2Wins}
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-center gap-x-6 gap-y-1 text-sm text-slate-600">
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
                      <div key={m.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-slate-200 p-3">
                        <Badge variant="info" size="sm">{getMatchStageLabel(m, tournament)}</Badge>
                        <div className="min-w-0 flex-1 basis-40 text-sm">
                          <span className={`font-medium ${winnerId === h2hTeam1 ? 'text-emerald-700' : 'text-slate-700'}`}>
                            {isT1Pair1 ? t1Name : t2Name}
                          </span>
                          <span className="mx-1 text-slate-500">vs</span>
                          <span className={`font-medium ${winnerId === h2hTeam2 ? 'text-emerald-700' : 'text-slate-700'}`}>
                            {isT1Pair1 ? t2Name : t1Name}
                          </span>
                        </div>
                        <span className="shrink-0 font-mono text-xs text-slate-600">
                          {formatMatchScoreLine(ensureArray(m.score.sets))}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })()}
        </SectionCard>
      )}

      <SectionCard
        title="All Teams"
        actions={
          <SegmentedTabs
            label="Sort teams by"
            value={sortBy}
            onChange={setSortBy}
            items={[
              { key: 'winRate', label: 'Win Rate' },
              { key: 'won', label: 'Wins' },
              { key: 'ptsFor', label: 'Points' },
            ]}
          />
        }
      >
        <ResponsiveTable
          rows={stats}
          columns={columns}
          rowKey={(s) => s.pairId}
          caption="All teams"
          renderCard={(s) => (
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <div className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-bold text-slate-600">{rankOf.get(s.pairId)}</span>
                <div className="min-w-0 flex-1">
                  <p title={s.teamName} className="break-words text-sm font-semibold text-slate-900">{s.teamName}</p>
                  <p className="type-caption mt-0.5">{s.played} played &middot; {winPct(s)}% win rate</p>
                </div>
                <p className="shrink-0 text-sm font-bold tabular-nums text-slate-900">
                  <span className="text-emerald-700">{s.won}</span>-<span className="text-red-600">{s.lost}</span>
                </p>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-2 border-t border-slate-100 pt-3 text-center">
                <div><dt className="type-caption">Sets</dt><dd className="text-sm font-semibold tabular-nums text-slate-800">{s.sw}-{s.sl}</dd></div>
                <div><dt className="type-caption">Points</dt><dd className="text-sm font-semibold tabular-nums text-slate-800">{s.ptsFor}</dd></div>
                <div><dt className="type-caption">Avg/M</dt><dd className="text-sm font-semibold tabular-nums text-slate-800">{s.avg}</dd></div>
              </dl>
            </div>
          )}
        />
      </SectionCard>
    </PageContainer>
  );
}

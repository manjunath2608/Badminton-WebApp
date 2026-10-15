import { useNavigate } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { ActionRow } from '../components/common/ActionRow';
import { formatDate, formatMatchScoreLine } from '../utils/formatters';
import { useMemo, useState } from 'react';
import { Trophy, Users, BarChart3, ArrowRight, ChevronDown, ChevronUp, Copy } from 'lucide-react';
import { useToastStore } from '../stores/toastStore';
import { ToastContainer } from '../components/common/Toast';
import { AppBackground } from '../components/AppBackground';
import { usePermissions } from '../hooks/usePermissions';

export function ArchivesPage() {
  const navigate = useNavigate();
  const { tournaments, duplicateTournament } = useTournamentStore();
  const { getMatchesByTournament } = useMatchStore();
  const { getPairsByTournament, getPair } = usePairStore();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const addToast = useToastStore((s) => s.addToast);
  const { canManageUsers } = usePermissions();

  const handleRunAgain = (tournamentId: string) => {
    const source = tournaments[tournamentId];
    if (!source) return;
    const newId = duplicateTournament(tournamentId, `${source.name} (Rematch)`);
    if (newId) {
      addToast({ type: 'success', message: `Tournament duplicated! Redirecting to teams...` });
      navigate(`/tournament/${newId}/registration`);
    }
  };

  const completedTournaments = useMemo(() => {
    return Object.values(tournaments)
      .filter((t) => t.status === 'completed')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [tournaments]);

  const activeTournaments = useMemo(() => {
    return Object.values(tournaments)
      .filter((t) => t.status !== 'completed')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [tournaments]);

  const getWinner = (tournamentId: string) => {
    const matches = getMatchesByTournament(tournamentId);
    // Check final match first
    const finalMatch = matches.find((m) => m.stage === 'final' && m.status === 'completed');
    if (finalMatch?.score.winnerId) {
      return getPair(finalMatch.score.winnerId)?.teamName;
    }
    // Check knockout round robin winner (first place by total points)
    const rrMatches = matches.filter((m) => m.stage === 'knockout_round_robin' && m.status === 'completed');
    if (rrMatches.length > 0) {
      const pointMap = new Map<string, number>();
      rrMatches.forEach((m) => {
        pointMap.set(m.pair1Id, (pointMap.get(m.pair1Id) || 0) + m.score.totalPointsPair1);
        pointMap.set(m.pair2Id, (pointMap.get(m.pair2Id) || 0) + m.score.totalPointsPair2);
      });
      const sorted = [...pointMap.entries()].sort((a, b) => b[1] - a[1]);
      if (sorted[0]) return getPair(sorted[0][0])?.teamName;
    }
    return null;
  };

  if (!canManageUsers) {
    return (
      <div className="min-h-screen relative safe-area-pt">
        <AppBackground />
        <div className="mx-auto max-w-xl px-4 py-10">
          <Card>
            <div className="text-center">
              <Trophy size={42} className="mx-auto mb-3 text-slate-300 dark:text-slate-600" />
              <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Owner access required</h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                Tournament history is restricted to owner accounts so archived event operations stay private.
              </p>
              <div className="mt-5">
                <Button variant="secondary" onClick={() => navigate('/')}>
                  Back to home
                </Button>
              </div>
            </div>
          </Card>
        </div>
        <ToastContainer />
      </div>
    );
  }

  return (
    <div className="min-h-screen relative safe-area-pt">
      <AppBackground />
      <div className="max-w-4xl mx-auto px-4 py-10">
        <div className="mb-8">
          <PageHeader
            eyebrow="Archive"
            title="Tournament History"
            description="Review active tournaments, completed results, and quickly run a past format again."
            icon={Trophy}
            meta={
              <>
                <HeaderChip>{completedTournaments.length} completed</HeaderChip>
                <HeaderChip>{activeTournaments.length} active</HeaderChip>
              </>
            }
            actions={
              <ActionRow align="end">
                <Button variant="secondary" onClick={() => navigate('/')}>
                  &larr; Home
                </Button>
              </ActionRow>
            }
          />
        </div>

        {/* Active Tournaments */}
        {activeTournaments.length > 0 && (
          <div className="mb-8">
            <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-200 mb-4 flex items-center gap-2">
              <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
              Active Tournaments
            </h2>
            <div className="space-y-3">
              {activeTournaments.map((t) => {
                const matches = getMatchesByTournament(t.id);
                const completed = matches.filter((m) => m.status === 'completed' || m.status === 'forfeit').length;
                const pairs = getPairsByTournament(t.id);
                return (
                  <Card key={t.id} className="cursor-pointer hover:border-primary-200 dark:hover:border-primary-700 transition-colors" padding={false}>
                    <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" onClick={() => navigate(`/tournament/${t.id}`)}>
                      <div className="min-w-0">
                        <h3 className="font-semibold text-slate-900 dark:text-slate-100">{t.name}</h3>
                        <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                          {t.venue ? `${t.venue} \u00b7 ` : ''}
                          {formatDate(t.date)} &middot; {pairs.length} teams &middot; {completed}/{matches.length} matches
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        <Badge variant="info">{t.status.replace('_', ' ')}</Badge>
                        <ArrowRight size={16} className="text-slate-400" />
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>
        )}

        {/* Completed Tournaments */}
        <div>
          <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-200 mb-4">
            Completed Tournaments
          </h2>
          {completedTournaments.length === 0 ? (
            <Card>
              <div className="text-center py-10 text-slate-500 dark:text-slate-400">
                <Trophy size={48} className="mx-auto mb-3 text-slate-300 dark:text-slate-600" />
                <p className="text-lg mb-1">No completed tournaments yet</p>
                <p className="text-sm">Completed tournaments will appear here with their results</p>
              </div>
            </Card>
          ) : (
            <div className="space-y-3">
              {completedTournaments.map((t) => {
                const matches = getMatchesByTournament(t.id);
                const pairs = getPairsByTournament(t.id);
                const winner = getWinner(t.id);
                const isExpanded = expandedId === t.id;
                const recentResults = matches
                  .filter((m) => m.status === 'completed')
                  .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''))
                  .slice(0, 5);

                return (
                  <Card key={t.id} padding={false}>
                    <div
                      className="p-4 cursor-pointer"
                      onClick={() => setExpandedId(isExpanded ? null : t.id)}
                    >
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                        <div className="min-w-0">
                          <h3 className="font-semibold text-slate-900 dark:text-slate-100">{t.name}</h3>
                          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                            {t.venue ? `${t.venue} \u00b7 ` : ''}
                            {formatDate(t.date)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-3">
                          {winner && (
                            <Badge variant="success">
                              <Trophy size={12} /> {winner}
                            </Badge>
                          )}
                          {isExpanded ? <ChevronUp size={16} className="text-slate-400" /> : <ChevronDown size={16} className="text-slate-400" />}
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500 dark:text-slate-400">
                        <span className="flex items-center gap-1"><Users size={12} /> {pairs.length} teams</span>
                        <span className="flex items-center gap-1"><Trophy size={12} /> {matches.length} matches</span>
                        <span className="flex items-center gap-1"><BarChart3 size={12} /> {matches.filter(m => m.status === 'completed').length} completed</span>
                      </div>
                    </div>

                    {isExpanded && (
                      <div className="border-t border-slate-100 dark:border-slate-700 p-4 animate-fadeIn">
                        <div className="flex flex-wrap gap-3 mb-4">
                          <Button size="sm" onClick={() => navigate(`/tournament/${t.id}`)}>
                            View Tournament
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => navigate(`/tournament/${t.id}/stats`)}>
                            <BarChart3 size={14} /> Stats
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => navigate(`/tournament/${t.id}/print`)}>
                            Print Results
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => handleRunAgain(t.id)}>
                            <Copy size={14} /> Run Again
                          </Button>
                        </div>

                        {recentResults.length > 0 && (
                          <div>
                            <h4 className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase mb-2">
                              Final Results
                            </h4>
                            <div className="space-y-1.5">
                              {recentResults.map((m) => (
                                <div key={m.id} className="flex flex-col gap-1 py-1.5 text-sm sm:flex-row sm:items-center sm:justify-between border-b border-slate-50 dark:border-slate-700/50">
                                  <div className="min-w-0">
                                    <span className={m.score.winnerId === m.pair1Id ? 'font-semibold text-green-700 dark:text-green-400' : 'text-slate-600 dark:text-slate-400'}>
                                      {getPair(m.pair1Id)?.teamName || '?'}
                                    </span>
                                    <span className="text-slate-400 mx-1.5">vs</span>
                                    <span className={m.score.winnerId === m.pair2Id ? 'font-semibold text-green-700 dark:text-green-400' : 'text-slate-600 dark:text-slate-400'}>
                                      {getPair(m.pair2Id)?.teamName || '?'}
                                    </span>
                                  </div>
                                  <span className="font-mono text-xs text-slate-500">{formatMatchScoreLine(m.score.sets)}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>
      <ToastContainer />
    </div>
  );
}

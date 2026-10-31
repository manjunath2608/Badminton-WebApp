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
import { AccountPageFrame } from '../components/AccountPageFrame';
import { usePermissions } from '../hooks/usePermissions';
import { useDisplayStatusOf } from '../navigation/phase';
import type { Match, Pair, Tournament } from '../types';

export function ArchivesPage() {
  const navigate = useNavigate();
  const { tournaments, duplicateTournament } = useTournamentStore();
  const { getMatchesByTournament } = useMatchStore();
  const { getPairsByTournament, getPair } = usePairStore();
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const addToast = useToastStore((s) => s.addToast);
  const { canManageUsers } = usePermissions();
  // A finished multi-category event keeps a stored 'registration' status: read it through its categories.
  const statusOf = useDisplayStatusOf();
  const categoriesOf = (t: Tournament) => Object.values(tournaments).filter((c) => c.parentTournamentId === t.id);
  const matchesOf = (t: Tournament): Match[] => [t, ...categoriesOf(t)].flatMap((c) => getMatchesByTournament(c.id));
  const pairsOf = (t: Tournament): Pair[] => [t, ...categoriesOf(t)].flatMap((c) => getPairsByTournament(c.id));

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
    // Categories are part of their event: listed through it, not on their own.
    return Object.values(tournaments)
      .filter((t) => !t.parentTournamentId && statusOf(t) === 'completed')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [tournaments, statusOf]);

  const activeTournaments = useMemo(() => {
    return Object.values(tournaments)
      .filter((t) => !t.parentTournamentId && statusOf(t) !== 'completed')
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }, [tournaments, statusOf]);

  const getWinner = (tournamentId: string): string | null | undefined => {
    const own = tournaments[tournamentId];
    const categories = own ? categoriesOf(own) : [];
    if (categories.length > 0) {
      const winners = categories
        .map((category) => ({ label: category.categoryLabel || category.name, winner: getWinner(category.id) }))
        .filter((entry): entry is { label: string; winner: string } => !!entry.winner);
      return winners.length > 0 ? winners.map((entry) => `${entry.label}: ${entry.winner}`).join(' · ') : null;
    }
    const matches = getMatchesByTournament(tournamentId);
    // Check the main final first (a Plate bracket has a final of its own).
    const finalMatch = matches.find((m) => m.stage === 'final' && m.status === 'completed' && m.bracket !== 'plate');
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
      <AccountPageFrame width="medium">
        <Card>
          <div className="text-center">
            <Trophy size={42} className="mx-auto mb-3 text-slate-300" />
            <h2 className="type-page-title">Owner access required</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Tournament history is restricted to owner accounts so archived event operations stay private.
            </p>
          </div>
        </Card>
      </AccountPageFrame>
    );
  }

  return (
    <AccountPageFrame width="medium">
      <PageHeader
        title="Tournament history"
        description="Review active tournaments, completed results, and quickly run a past format again."
        meta={
          <>
            <HeaderChip>{completedTournaments.length} completed</HeaderChip>
            <HeaderChip>{activeTournaments.length} active</HeaderChip>
          </>
        }
      />

      {/* Active Tournaments */}
      {activeTournaments.length > 0 && (
        <div>
          <h3 className="type-section-title mb-4 flex items-center gap-2">
            <span className="w-2 h-2 bg-green-500 rounded-full animate-pulse" />
            Active Tournaments
          </h3>
          <div className="space-y-3">
            {activeTournaments.map((t) => {
              const matches = matchesOf(t);
              const completed = matches.filter((m) => m.status === 'completed' || m.status === 'forfeit').length;
              const pairs = pairsOf(t);
              return (
                <Card key={t.id} className="cursor-pointer hover:border-primary-200 transition-colors" padding={false}>
                  <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" onClick={() => navigate(`/tournament/${t.id}`)}>
                    <div className="min-w-0">
                      <h4 className="font-semibold text-slate-900">{t.name}</h4>
                      <p className="text-sm text-slate-500 mt-0.5">
                        {t.venue ? `${t.venue} \u00b7 ` : ''}
                        {formatDate(t.date)} &middot; {pairs.length} teams &middot; {completed}/{matches.length} matches
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <Badge variant="info">{statusOf(t).replace('_', ' ')}</Badge>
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
        <h3 className="type-section-title mb-4">
          Completed Tournaments
        </h3>
        {completedTournaments.length === 0 ? (
          <Card>
            <div className="text-center py-10 text-slate-500">
              <Trophy size={48} className="mx-auto mb-3 text-slate-300" />
              <p className="text-lg mb-1">No completed tournaments yet</p>
              <p className="text-sm">Completed tournaments will appear here with their results</p>
            </div>
          </Card>
        ) : (
          <div className="space-y-3">
            {completedTournaments.map((t) => {
              const matches = matchesOf(t);
              const pairs = pairsOf(t);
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
                        <h4 className="font-semibold text-slate-900">{t.name}</h4>
                        <p className="text-sm text-slate-500 mt-0.5">
                          {t.venue ? `${t.venue} \u00b7 ` : ''}
                          {formatDate(t.date)}
                        </p>
                      </div>
                      <div className="flex min-w-0 items-start gap-3 sm:items-center">
                        {winner && (
                          <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 sm:flex-none sm:items-end">
                            {winner.split(' · ').map((entry) => (
                              <Badge key={entry} variant="success" className="max-w-full !whitespace-normal !rounded-xl !leading-snug break-words text-left">
                                <Trophy size={12} className="shrink-0" /> {entry}
                              </Badge>
                            ))}
                          </div>
                        )}
                        {isExpanded ? <ChevronUp size={16} className="shrink-0 text-slate-400" /> : <ChevronDown size={16} className="shrink-0 text-slate-400" />}
                      </div>
                    </div>

                    <div className="mt-3 flex flex-wrap gap-4 text-xs text-slate-500">
                      <span className="flex items-center gap-1"><Users size={12} /> {pairs.length} teams</span>
                      <span className="flex items-center gap-1"><Trophy size={12} /> {matches.length} matches</span>
                      <span className="flex items-center gap-1"><BarChart3 size={12} /> {matches.filter(m => m.status === 'completed').length} completed</span>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="border-t border-slate-100 p-4 animate-fadeIn">
                      <ActionRow className="mb-4">
                        <Button onClick={() => navigate(`/tournament/${t.id}`)}>
                          View Tournament
                        </Button>
                        <Button variant="secondary" onClick={() => navigate(`/tournament/${t.id}/stats`)}>
                          <BarChart3 size={16} /> Stats
                        </Button>
                        <Button variant="secondary" onClick={() => navigate(`/tournament/${t.id}/print`)}>
                          Print Results
                        </Button>
                        <Button variant="secondary" onClick={() => handleRunAgain(t.id)}>
                          <Copy size={16} /> Run Again
                        </Button>
                      </ActionRow>

                      {recentResults.length > 0 && (
                        <div>
                          <h5 className="type-eyebrow mb-2">
                            Final Results
                          </h5>
                          <div className="space-y-1.5">
                            {recentResults.map((m) => (
                              <div key={m.id} className="flex flex-col gap-1 py-1.5 text-sm sm:flex-row sm:items-center sm:justify-between border-b border-slate-50">
                                <div className="min-w-0">
                                  <span className={m.score.winnerId === m.pair1Id ? 'font-semibold text-green-700' : 'text-slate-600'}>
                                    {getPair(m.pair1Id)?.teamName || '?'}
                                  </span>
                                  <span className="text-slate-400 mx-1.5">vs</span>
                                  <span className={m.score.winnerId === m.pair2Id ? 'font-semibold text-green-700' : 'text-slate-600'}>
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
    </AccountPageFrame>
  );
}

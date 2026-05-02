import { useParams } from 'react-router-dom';
import { useScoreHistoryStore } from '../stores/scoreHistoryStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { formatMatchScoreLine } from '../utils/formatters';
import { useState, useMemo } from 'react';
import { useToastStore } from '../stores/toastStore';
import { History } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';
import { usePermissions } from '../hooks/usePermissions';

export function ScoreHistoryPage() {
  const { id: tid } = useParams<{ id: string }>();
  const { getEventsByTournament } = useScoreHistoryStore();
  const addHistoryEvent = useScoreHistoryStore((s) => s.addEvent);
  const { getMatch, updateMatchScore, setMatchStatus } = useMatchStore();
  const { getPair } = usePairStore();
  const addToast = useToastStore((s) => s.addToast);
  const { canEditScores } = usePermissions();
  const [filterMatch, setFilterMatch] = useState<string>('all');

  const events = getEventsByTournament(tid || '');

  const matchIds = useMemo(() => {
    const ids = new Set(events.map((e) => e.matchId));
    return Array.from(ids);
  }, [events]);

  const filteredEvents = filterMatch === 'all' ? events : events.filter((e) => e.matchId === filterMatch);

  const handleUndo = (eventId: string) => {
    const event = events.find((e) => e.id === eventId);
    if (!event) return;
    const match = getMatch(event.matchId);
    if (!match) return;

    // Revert to previous score
    updateMatchScore(event.matchId, event.previousScore);
    setMatchStatus(event.matchId, event.previousStatus);
    addHistoryEvent({
      id: uuidv4(),
      matchId: event.matchId,
      tournamentId: event.tournamentId,
      timestamp: new Date().toISOString(),
      type: 'score_undo',
      previousScore: match.score,
      newScore: event.previousScore,
      previousStatus: match.status,
      newStatus: event.previousStatus,
      description: `Undid ${typeLabels[event.type] || event.type}`,
    });
    addToast({ type: 'success', message: 'Score reverted to previous state' });
  };

  const getMatchLabel = (matchId: string) => {
    const m = getMatch(matchId);
    if (!m) return matchId.slice(0, 8);
    const p1 = getPair(m.pair1Id)?.teamName || '?';
    const p2 = getPair(m.pair2Id)?.teamName || '?';
    return `${p1} vs ${p2}`;
  };

  const typeColors: Record<string, string> = {
    score_update: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400',
    match_complete: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400',
    match_start: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400',
    match_forfeit: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-400',
    score_undo: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-400',
  };

  const typeLabels: Record<string, string> = {
    score_update: 'Score Update',
    match_complete: 'Match Completed',
    match_start: 'Match Started',
    match_forfeit: 'Forfeit',
    score_undo: 'Score Undone',
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Audit Trail"
        title="Score History"
        description="Review score updates, completed matches, forfeits, and safe undo points."
        icon={History}
        meta={<HeaderChip>{events.length} changes recorded</HeaderChip>}
      />

      {/* Filter */}
      {matchIds.length > 1 && (
        <div className="flex gap-2 overflow-x-auto pb-2">
          <button
            onClick={() => setFilterMatch('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
              filterMatch === 'all'
                ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400'
                : 'bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-400'
            }`}
          >
            All Matches
          </button>
          {matchIds.slice(0, 10).map((mid) => (
            <button
              key={mid}
              onClick={() => setFilterMatch(mid)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                filterMatch === mid
                  ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400'
                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-400'
              }`}
            >
              {getMatchLabel(mid)}
            </button>
          ))}
        </div>
      )}

      {/* Events Timeline */}
      {filteredEvents.length === 0 ? (
        <Card>
          <div className="text-center py-10 text-slate-500 dark:text-slate-400">
            <p className="text-lg mb-2">No score changes recorded yet</p>
            <p className="text-sm">Score changes will appear here as matches are played</p>
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          {filteredEvents.map((event) => (
            <Card key={event.id} className="hover:border-slate-300 dark:hover:border-slate-600 transition-colors">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${typeColors[event.type] || ''}`}>
                      {typeLabels[event.type] || event.type}
                    </span>
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                      {new Date(event.timestamp).toLocaleString([], {
                        month: 'short',
                        day: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                  <div className="text-sm font-medium text-slate-900 dark:text-slate-100 mb-1">
                    {getMatchLabel(event.matchId)}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {event.description}
                  </div>
                  <div className="flex items-center gap-2 mt-2 text-xs text-slate-400 dark:text-slate-500">
                    <span>Before: {formatMatchScoreLine(event.previousScore.sets)}</span>
                    <span>&rarr;</span>
                    <span>After: {formatMatchScoreLine(event.newScore.sets)}</span>
                  </div>
                </div>
                {canEditScores && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleUndo(event.id)}
                    className="shrink-0"
                  >
                    Undo
                  </Button>
                )}
              </div>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

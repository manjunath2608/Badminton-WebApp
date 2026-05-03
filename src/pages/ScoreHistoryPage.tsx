import { useParams } from 'react-router-dom';
import { useScoreHistoryStore } from '../stores/scoreHistoryStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { ActionToolbar } from '../components/common/ActionToolbar';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { formatMatchScoreLine } from '../utils/formatters';
import { useState, useMemo } from 'react';
import { useToastStore } from '../stores/toastStore';
import { History, RotateCcw } from 'lucide-react';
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

  const typeVariants: Record<string, string> = {
    score_update: 'info',
    match_complete: 'success',
    match_start: 'warning',
    match_forfeit: 'danger',
    score_undo: 'purple',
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

      {matchIds.length > 1 && (
        <ActionToolbar
          title="Filter audit trail"
          description={`${filteredEvents.length} event${filteredEvents.length === 1 ? '' : 's'} shown`}
          filters={
            <div className="flex gap-2 overflow-x-auto pb-1 sm:pb-0">
              <button
                onClick={() => setFilterMatch('all')}
                className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                  filterMatch === 'all'
                    ? 'bg-primary-600 text-white shadow-sm'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                }`}
              >
                All Matches
              </button>
              {matchIds.slice(0, 10).map((mid) => (
                <button
                  key={mid}
                  onClick={() => setFilterMatch(mid)}
                  className={`max-w-[14rem] truncate whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                    filterMatch === mid
                      ? 'bg-primary-600 text-white shadow-sm'
                      : 'bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
                  }`}
                >
                  {getMatchLabel(mid)}
                </button>
              ))}
            </div>
          }
        />
      )}

      {matchIds.length <= 1 && events.length > 0 && (
        <ActionToolbar
          title="Audit trail"
          description={`${filteredEvents.length} event${filteredEvents.length === 1 ? '' : 's'} shown`}
        />
      )}

      {/* Events Timeline */}
      {filteredEvents.length === 0 ? (
        <Card>
          <div className="py-12 text-center text-slate-500 dark:text-slate-400">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              <History size={24} />
            </div>
            <p className="mb-1 text-lg font-bold text-slate-900 dark:text-slate-100">No score changes recorded yet</p>
            <p className="text-sm">Score changes will appear here as matches are played.</p>
          </div>
        </Card>
      ) : (
        <div className="space-y-2">
          {filteredEvents.map((event) => (
            <Card key={event.id} className="transition-colors hover:border-primary-200 hover:bg-primary-50/25 dark:hover:border-primary-800/70 dark:hover:bg-primary-950/10">
              <div className="flex items-start justify-between gap-4">
                <div className="flex min-w-0 flex-1 gap-3">
                  <div className="mt-1 hidden h-full min-h-14 w-px bg-slate-200 dark:bg-slate-800 sm:block" />
                  <div className="min-w-0 flex-1">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <Badge variant={typeVariants[event.type] || 'default'}>
                        {typeLabels[event.type] || event.type}
                      </Badge>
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
                    <div className="mb-1 truncate text-sm font-bold text-slate-950 dark:text-slate-100">
                      {getMatchLabel(event.matchId)}
                    </div>
                    <div className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                      {event.description}
                    </div>
                    <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="rounded-md bg-slate-100 px-2 py-1 font-mono dark:bg-slate-800">Before: {formatMatchScoreLine(event.previousScore.sets) || 'No score'}</span>
                      <span>&rarr;</span>
                      <span className="rounded-md bg-slate-100 px-2 py-1 font-mono dark:bg-slate-800">After: {formatMatchScoreLine(event.newScore.sets) || 'No score'}</span>
                    </div>
                  </div>
                </div>
                {canEditScores && (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleUndo(event.id)}
                    className="shrink-0"
                  >
                    <RotateCcw size={13} /> Undo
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

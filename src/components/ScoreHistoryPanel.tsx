import { useState } from 'react';
import { ChevronDown, ChevronUp, History, Undo2 } from 'lucide-react';
import { useScoreHistoryStore } from '../stores/scoreHistoryStore';
import { Badge } from './common/Badge';

interface ScoreHistoryPanelProps {
  tournamentId: string;
  onUndo?: (matchId: string) => void;
  canUndo?: (matchId: string) => boolean;
}

export function ScoreHistoryPanel({ tournamentId, onUndo, canUndo }: ScoreHistoryPanelProps) {
  const [isOpen, setIsOpen] = useState(false);
  const { getEventsByTournament } = useScoreHistoryStore();
  const events = getEventsByTournament(tournamentId);

  if (events.length === 0) return null;

  const recentEvents = events.slice(0, 20);

  const typeLabels: Record<string, { label: string; variant: string }> = {
    match_complete: { label: '✅ Completed', variant: 'success' },
    score_update: { label: '📝 Updated', variant: 'info' },
    match_start: { label: '▶️ Started', variant: 'info' },
    match_forfeit: { label: '🚫 Forfeit', variant: 'warning' },
    score_undo: { label: '↩️ Undone', variant: 'purple' },
  };

  return (
    <div className="mt-6">
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center gap-2 text-sm font-medium text-slate-600 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition-colors"
      >
        <History size={16} />
        <span>Score History ({events.length})</span>
        {isOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
      </button>

      {isOpen && (
        <div className="mt-3 space-y-2 animate-fadeIn">
          {recentEvents.map((event) => {
            const typeInfo = typeLabels[event.type] || { label: event.type, variant: 'default' };
            const showUndo = onUndo && canUndo && event.type !== 'score_undo' && canUndo(event.matchId);

            return (
              <div
                key={event.id}
                className="flex items-center gap-3 p-3 rounded-lg border border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50"
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <Badge variant={typeInfo.variant as 'success' | 'info' | 'warning' | 'purple'} size="sm">
                      {typeInfo.label}
                    </Badge>
                    <span className="text-xs text-slate-400 dark:text-slate-500">
                      {new Date(event.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </div>
                  <p className="text-sm text-slate-700 dark:text-slate-300 truncate">{event.description}</p>
                </div>
                {showUndo && (
                  <button
                    onClick={() => onUndo(event.matchId)}
                    className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-amber-600 dark:hover:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-900/20 rounded-lg transition-colors shrink-0"
                    title="Undo this score"
                  >
                    <Undo2 size={16} />
                  </button>
                )}
              </div>
            );
          })}
          {events.length > 20 && (
            <p className="text-xs text-slate-400 dark:text-slate-500 text-center py-2">
              Showing 20 of {events.length} events
            </p>
          )}
        </div>
      )}
    </div>
  );
}

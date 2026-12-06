import { groupResultFeedsKnockout } from '../utils/knockoutMaintenance';
import { useParams } from 'react-router-dom';
import { useScoreHistoryStore } from '../stores/scoreHistoryStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { Card } from '../components/common/Card';
import { PageContainer, ResponsiveTable, SegmentedTabs, type ResponsiveColumn } from '../components/layout/index';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { formatMatchScoreLine } from '../utils/formatters';
import { useState, useMemo } from 'react';
import { useToastStore } from '../stores/toastStore';
import { History, RotateCcw } from 'lucide-react';
import type { ScoreChangeEvent as ScoreEvent } from '../types/scoreHistory';
import { usePermissions } from '../hooks/usePermissions';
import { useTournamentStore } from '../stores/tournamentStore';
import { findBracketForMatch, getLockedDependentForMatch } from '../utils/plateBracket';
import { getMatchStageLabel } from '../utils/matchStageLabel';
import { ensureArray } from '../utils/firebaseSanitize';

/** Order-independent score identity (the sync can reorder keys and drops empty arrays). */
function scoreKey(score: ScoreEvent['newScore'] | undefined) {
  return JSON.stringify([
    !!score?.isComplete,
    score?.winnerId || null,
    ensureArray(score?.sets).map((set) => [set.pair1Points ?? 0, set.pair2Points ?? 0]),
  ]);
}

export function ScoreHistoryPage() {
  const { id: tid } = useParams<{ id: string }>();
  const { getEventsByTournament } = useScoreHistoryStore();
  const { getMatch, restoreMatch, unstartMatch, getMatchesByTournament } = useMatchStore();
  const tournament = useTournamentStore((s) => (tid ? s.tournaments[tid] : undefined));
  const { getPair } = usePairStore();
  const addToast = useToastStore((s) => s.addToast);
  const { canEditScores } = usePermissions();
  const [filterMatch, setFilterMatch] = useState<string>('all');
  const [pendingUndo, setPendingUndo] = useState<ScoreEvent | null>(null);

  const events = getEventsByTournament(tid || '');

  const matchIds = useMemo(() => {
    const ids = new Set(events.map((e) => e.matchId));
    return Array.from(ids);
  }, [events]);

  const filteredEvents = filterMatch === 'all' ? events : events.filter((e) => e.matchId === filterMatch);

  /** Why this entry cannot be undone (undefined = it can). */
  const getUndoBlocker = (event: ScoreEvent): string | undefined => {
    const match = getMatch(event.matchId);
    if (!match) return 'This match no longer exists.';
    // Only the match's latest state can be undone; anything older would overwrite newer changes.
    if (match.status !== event.newStatus || scoreKey(match.score) !== scoreKey(event.newScore)) {
      return 'This match changed after this entry. Undo the most recent change first.';
    }
    if (event.type === 'score_undo' && event.previousStatus === 'in_progress' && event.newStatus === 'scheduled') {
      return 'This match was put back to not started. Tap Score on the match to start it again.';
    }
    const isResult = event.newStatus === 'completed' || event.newStatus === 'forfeit';
    if (isResult && match.stage === 'group' && (tournament?.knockoutBracket?.slots?.length
      || tournament?.finalPoolMatchIds?.length || groupResultFeedsKnockout(match, getMatchesByTournament(match.tournamentId)))) {
      return 'A knockout fixture uses this group result. Reset the dependent draw before correcting it.';
    }
    if (isResult && tournament && findBracketForMatch(tournament, match.id)) {
      const locked = getLockedDependentForMatch(tournament, match.id, getMatchesByTournament(match.tournamentId));
      if (locked) {
        return `The winner already plays in the ${getMatchStageLabel({ stage: locked.stage, bracket: match.bracket }, tournament)}, which has started or has a result. Reopen that match first (Correct Path on the Knockout page).`;
      }
      // Undo cannot pull the winner back out of the next round; the Knockout page keeps the bracket in step.
      return 'Knockout results are corrected on the Knockout page (Edit Score, or Correct Path) so the bracket stays in step.';
    }
    return undefined;
  };

  const requestUndo = (event: ScoreEvent) => {
    const blocker = getUndoBlocker(event);
    if (blocker) {
      addToast({ type: 'error', message: blocker });
      return;
    }
    setPendingUndo(event);
  };

  const handleUndo = (eventId: string) => {
    const event = events.find((e) => e.id === eventId);
    if (!event) return;
    const match = getMatch(event.matchId);
    if (!match) return;
    // Re-check: the match may have changed while the confirmation was open.
    const blocker = getUndoBlocker(event);
    if (blocker) {
      addToast({ type: 'error', message: blocker });
      return;
    }

    if (event.type === 'match_start') {
      // Undoing a start goes through the command: back to scheduled, startedAt cleared, court freed.
      const result = unstartMatch(event.matchId);
      addToast(result.ok
        ? { type: 'success', message: 'Match put back to not started' }
        : { type: 'error', message: result.message });
      return;
    }

    // Revert through the command so the court, completedAt and the history log stay in step.
    const result = restoreMatch(event.matchId, event.previousStatus, event.previousScore, {
      description: `Undid ${typeLabels[event.type] || event.type}`,
    });
    if (!result.ok) {
      addToast({ type: 'error', message: result.message });
      return;
    }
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

  const formatTime = (iso: string, withSeconds = false) => new Date(iso).toLocaleString([], {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' as const } : {}),
  });

  const undoButton = (event: ScoreEvent, className = '') => (canEditScores ? (
    <Button variant="ghost" onClick={() => requestUndo(event)} className={className}>
      <RotateCcw size={14} aria-hidden="true" /> Undo
    </Button>
  ) : null);

  const scoreChange = (event: ScoreEvent) => (
    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
      <span className="rounded-md bg-slate-100 px-2 py-1 font-mono">Before: {scoreText(event.previousScore)}</span>
      <span aria-hidden="true">&rarr;</span>
      <span className="rounded-md bg-slate-100 px-2 py-1 font-mono">After: {scoreText(event.newScore)}</span>
    </div>
  );

  const columns: ResponsiveColumn<ScoreEvent>[] = [
    { key: 'time', header: 'Time', className: 'whitespace-nowrap', cell: (e) => <span className="text-xs text-slate-600">{formatTime(e.timestamp, true)}</span> },
    { key: 'type', header: 'Change', cell: (e) => <Badge variant={typeVariants[e.type] || 'default'}>{typeLabels[e.type] || e.type}</Badge> },
    { key: 'match', header: 'Match', className: 'min-w-[12rem]', cell: (e) => (
      <div className="min-w-0">
        <div className="truncate text-sm font-bold text-slate-950">{getMatchLabel(e.matchId)}</div>
        <div className="type-caption">{e.description}</div>
      </div>
    ) },
    { key: 'score', header: 'Score', cell: scoreChange },
    { key: 'undo', header: '', className: 'text-right', cell: (e) => undoButton(e) },
  ];

  const shortLabel = (label: string) => (label.length > 26 ? `${label.slice(0, 25)}…` : label);
  const scoreText = (score: ScoreEvent['previousScore']) => {
    const line = formatMatchScoreLine(score.sets);
    return !line || line === 'vs' ? 'No score' : line;
  };

  const filterItems = [
    { key: 'all', label: 'All Matches' },
    ...matchIds.slice(0, 10).map((mid) => ({ key: mid, label: shortLabel(getMatchLabel(mid)) })),
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Score History"
        description="Review score updates, completed matches, forfeits, and safe undo points."
        meta={<HeaderChip>{events.length} changes recorded</HeaderChip>}
      />

      {matchIds.length > 1 && (
        <div className="space-y-2">
          <SegmentedTabs items={filterItems} value={filterMatch} onChange={setFilterMatch} label="Filter audit trail by match" />
          <p className="type-caption">{filteredEvents.length} event{filteredEvents.length === 1 ? '' : 's'} shown</p>
        </div>
      )}

      {/* Events timeline */}
      {filteredEvents.length === 0 ? (
        <Card>
          <div className="py-12 text-center text-slate-500">
            <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
              <History size={24} aria-hidden="true" />
            </div>
            <p className="mb-1 text-lg font-bold text-slate-900">No score changes recorded yet</p>
            <p className="text-sm">Score changes will appear here as matches are played.</p>
          </div>
        </Card>
      ) : (
        <Card padding={false} className="overflow-hidden p-3 sm:p-4">
          <ResponsiveTable
            rows={filteredEvents}
            columns={columns}
            rowKey={(e) => e.id}
            caption="Score change history"
            renderCard={(event) => (
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant={typeVariants[event.type] || 'default'}>{typeLabels[event.type] || event.type}</Badge>
                  <span className="type-caption">{formatTime(event.timestamp, true)}</span>
                </div>
                <div className="mt-2 truncate text-sm font-bold text-slate-950">{getMatchLabel(event.matchId)}</div>
                <div className="type-caption mt-1">{event.description}</div>
                <div className="mt-3">{scoreChange(event)}</div>
                {canEditScores && <div className="mt-3">{undoButton(event, 'w-full')}</div>}
              </div>
            )}
          />
        </Card>
      )}

      <ConfirmDialog
        isOpen={!!pendingUndo}
        title="Undo this change?"
        message={pendingUndo
          ? `${getMatchLabel(pendingUndo.matchId)}: ${pendingUndo.type === 'match_start'
            ? 'the match goes back to not started and its court is freed.'
            : `the score goes back to ${scoreText(pendingUndo.previousScore)} (${pendingUndo.previousStatus.replace('_', ' ')}).`}`
          : ''}
        confirmLabel="Undo"
        variant="warning"
        onConfirm={() => {
          if (pendingUndo) handleUndo(pendingUndo.id);
          setPendingUndo(null);
        }}
        onCancel={() => setPendingUndo(null)}
      />
    </PageContainer>
  );
}

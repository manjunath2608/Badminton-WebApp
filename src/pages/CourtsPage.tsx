import { useParams } from 'react-router-dom';
import { useState } from 'react';
import { useCourtStore } from '../stores/courtStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { Input } from '../components/common/Input';
import { EmptyState } from '../components/common/EmptyState';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { Timer, Play, Pause, Wrench, RefreshCw, CalendarClock } from 'lucide-react';
import { useToastStore } from '../stores/toastStore';
import { formatCourtStatus, formatMatchSchedule, formatMatchScoreLine } from '../utils/formatters';
import { ensureArray } from '../utils/firebaseSanitize';
import { usePermissions } from '../hooks/usePermissions';
import { autoScheduleMatches } from '../utils/algorithms/matchScheduler';

export function CourtsPage() {
  const { id: tid } = useParams<{ id: string }>();
  const { getCourtsByTournament, updateCourtStatus, releaseCourtFromMatch } = useCourtStore();
  const { getMatch, getMatchesByTournament, scheduleMatches } = useMatchStore();
  const { getPair } = usePairStore();
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const { canManageCourts } = usePermissions();
  const addToast = useToastStore((s) => s.addToast);
  const [confirmAction, setConfirmAction] = useState<{ action: () => void; title: string; message: string; variant?: 'danger' | 'warning' } | null>(null);
  const [scheduleStart, setScheduleStart] = useState('');
  const [matchMinutes, setMatchMinutes] = useState('25');
  const [breakMinutes, setBreakMinutes] = useState('5');

  if (!tid) return null;
  const courts = getCourtsByTournament(tid);
  const allMatches = getMatchesByTournament(tid);
  const schedulableMatches = allMatches.filter((match) => match.status === 'scheduled');
  const scheduledWithTimes = schedulableMatches.filter((match) => match.scheduledTime).length;
  const defaultScheduleStart = (tournament?.startsAt || `${tournament?.date || new Date().toISOString().split('T')[0]}T09:00:00`).slice(0, 16);
  const scheduleStartValue = scheduleStart || defaultScheduleStart;

  const handleAutoSchedule = () => {
    const plan = autoScheduleMatches(schedulableMatches, courts, {
      startTime: `${scheduleStartValue}:00`,
      matchMinutes: parseInt(matchMinutes, 10) || 25,
      breakMinutes: parseInt(breakMinutes, 10) || 0,
    });

    if (plan.length === 0) {
      addToast({ type: 'error', message: 'No schedulable matches or active courts available' });
      return;
    }

    scheduleMatches(plan);
    addToast({ type: 'success', message: `${plan.length} matches scheduled across ${new Set(plan.map(item => item.courtId)).size} court${new Set(plan.map(item => item.courtId)).size === 1 ? '' : 's'}` });
  };

  if (courts.length === 0) return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Court Management"
        description="Track court availability, release live assignments, and keep match flow moving."
        icon={Timer}
      />
      <EmptyState icon={Timer} title="No courts configured" description="Set up courts in Tournament Settings first." />
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Court Management"
        description="Track court availability, release live assignments, and keep match flow moving."
        icon={Timer}
        meta={<HeaderChip>{courts.filter(c=>c.status==='available').length} of {courts.length} available</HeaderChip>}
        actions={canManageCourts && courts.some(c => c.status !== 'available') ? (
          <Button
            variant="secondary"
            size="sm"
            onClick={() => setConfirmAction({
              title: 'Reset all courts?',
              message: 'Mark every court as available. This will clear maintenance flags but will NOT release courts that have a live match in progress.',
              variant: 'warning',
              action: () => {
                let resetCount = 0;
                courts.forEach(c => {
                  // Only reset courts that aren't currently hosting a live match
                  if (c.status !== 'in_use' && c.status !== 'available') {
                    updateCourtStatus(c.id, 'available');
                    resetCount++;
                  }
                });
                addToast({ type: 'success', message: resetCount > 0 ? `${resetCount} court${resetCount === 1 ? '' : 's'} reset to available` : 'No courts needed resetting' });
              },
            })}
          >
            <RefreshCw size={14} /> Mark all available
          </Button>
        ) : undefined}
      />
      {canManageCourts && (
        <Card className="border-primary-100 dark:border-primary-900/40">
          <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <CalendarClock size={18} className="text-primary-600 dark:text-primary-400" />
                Schedule Builder
              </div>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Assign court and start times while avoiding same-team overlaps in each time slot.
              </p>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {scheduledWithTimes}/{schedulableMatches.length} upcoming matches have times
              </p>
            </div>
            <div className="grid gap-3 sm:grid-cols-3 lg:min-w-[34rem]">
              <Input label="First Match" type="datetime-local" value={scheduleStartValue} onChange={(e) => setScheduleStart(e.target.value)} />
              <Input label="Match Min" type="number" min="5" value={matchMinutes} onChange={(e) => setMatchMinutes(e.target.value)} />
              <Input label="Break Min" type="number" min="0" value={breakMinutes} onChange={(e) => setBreakMinutes(e.target.value)} />
            </div>
            <Button onClick={handleAutoSchedule} disabled={schedulableMatches.length === 0 || courts.every(court => court.status === 'maintenance')}>
              <CalendarClock size={16} /> Auto Schedule
            </Button>
          </div>
        </Card>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {courts.map(court => {
          const cm = court.currentMatchId ? getMatch(court.currentMatchId) : null;
          const p1 = cm ? getPair(cm.pair1Id) : null;
          const p2 = cm ? getPair(cm.pair2Id) : null;
          const nextMatch = allMatches
            .filter(match => match.courtId === court.id && match.status === 'scheduled')
            .sort((a, b) => (a.scheduledTime || '').localeCompare(b.scheduledTime || '') || (a.round || 0) - (b.round || 0))[0];
          const borderColor = court.status === 'in_use'
            ? 'border-red-200 dark:border-red-800/60 bg-red-50/30 dark:bg-red-900/20'
            : court.status === 'maintenance'
            ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50/30 dark:bg-amber-900/20'
            : 'border-green-200 dark:border-green-800/60 bg-green-50/30 dark:bg-green-900/20';
          return (
            <Card key={court.id} className={borderColor}>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">{court.name}</h3>
                <Badge variant={court.status==='available'?'success':court.status==='in_use'?'live':'warning'}>{formatCourtStatus(court.status)}</Badge>
              </div>
              {cm && p1 && p2 ? (
                <div className="text-sm space-y-1 mb-3">
                  <div className="font-medium text-slate-900 dark:text-slate-100">{p1.teamName} vs {p2.teamName}</div>
                  {ensureArray(cm.score.sets).length > 0 && <div className="text-slate-500 dark:text-slate-400 font-mono">{formatMatchScoreLine(cm.score.sets)}</div>}
                </div>
              ) : <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">{court.matchesPlayed} matches played</p>}
              {nextMatch && (
                <div className="mb-3 rounded-xl border border-slate-100 bg-white/70 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/40">
                  <div className="font-semibold uppercase tracking-[0.16em] text-slate-400 dark:text-slate-500">Up Next</div>
                  <div className="mt-1 font-medium text-slate-800 dark:text-slate-200">
                    {getPair(nextMatch.pair1Id)?.teamName || '?'} vs {getPair(nextMatch.pair2Id)?.teamName || '?'}
                  </div>
                  <div className="mt-1 text-slate-500 dark:text-slate-400">
                    {formatMatchSchedule(nextMatch.scheduledTime, court.name) || 'Time TBD'}
                  </div>
                </div>
              )}
              {canManageCourts && (
                <div className="flex gap-2">
                  {court.status === 'in_use' && (
                    <Button size="sm" variant="secondary" onClick={() => setConfirmAction({
                      action: () => releaseCourtFromMatch(court.id),
                      title: `Release ${court.name}`,
                      message: 'This will release the court from its current match. The match will continue but no longer be assigned to this court.',
                      variant: 'warning',
                    })}><Pause size={12} /> Release</Button>
                  )}
                  {court.status === 'available' && (
                    <Button size="sm" variant="ghost" onClick={() => setConfirmAction({
                      action: () => updateCourtStatus(court.id, 'maintenance'),
                      title: `${court.name} — Maintenance`,
                      message: 'Mark this court as under maintenance? It will not be available for matches until reactivated.',
                      variant: 'warning',
                    })}><Wrench size={12} /> Maintenance</Button>
                  )}
                  {court.status === 'maintenance' && (
                    <Button size="sm" variant="success" onClick={() => updateCourtStatus(court.id, 'available')}><Play size={12} /> Activate</Button>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <ConfirmDialog
        isOpen={!!confirmAction}
        title={confirmAction?.title || ''}
        message={confirmAction?.message || ''}
        confirmLabel="Confirm"
        variant={confirmAction?.variant || 'warning'}
        onConfirm={() => { confirmAction?.action(); setConfirmAction(null); }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}

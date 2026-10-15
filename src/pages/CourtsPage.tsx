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
import { ActionRow } from '../components/common/ActionRow';
import { Timer, Play, Wrench, RefreshCw, CalendarClock, Activity, AlertTriangle } from 'lucide-react';
import { useToastStore } from '../stores/toastStore';
import { formatCourtStatus, formatMatchSchedule, formatMatchScoreLine } from '../utils/formatters';
import { ensureArray } from '../utils/firebaseSanitize';
import { usePermissions } from '../hooks/usePermissions';
import { autoScheduleMatches, type MatchSchedulePlan } from '../utils/algorithms/matchScheduler';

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
  const [schedulePreview, setSchedulePreview] = useState<MatchSchedulePlan[] | null>(null);

  if (!tid) return null;
  const courts = getCourtsByTournament(tid);
  const allMatches = getMatchesByTournament(tid);
  const availableCourts = courts.filter((court) => court.status === 'available').length;
  const inUseCourts = courts.filter((court) => court.status === 'in_use').length;
  const maintenanceCourts = courts.filter((court) => court.status === 'maintenance').length;
  const schedulableMatches = allMatches.filter((match) => match.status === 'scheduled');
  const scheduledWithTimes = schedulableMatches.filter((match) => match.scheduledTime).length;
  const defaultScheduleStart = (tournament?.startsAt || `${tournament?.date || new Date().toISOString().split('T')[0]}T09:00:00`).slice(0, 16);
  const scheduleStartValue = scheduleStart || defaultScheduleStart;

  const handlePreviewSchedule = () => {
    const plan = autoScheduleMatches(schedulableMatches, courts, {
      startTime: `${scheduleStartValue}:00`,
      matchMinutes: parseInt(matchMinutes, 10) || 25,
      breakMinutes: parseInt(breakMinutes, 10) || 0,
    });

    if (plan.length === 0) {
      addToast({ type: 'error', message: 'No schedulable matches or active courts available' });
      return;
    }

    setSchedulePreview(plan);
    const courtCount = new Set(plan.map(item => item.courtId)).size;
    addToast({ type: 'success', message: `Preview ready: ${plan.length} matches across ${courtCount} court${courtCount === 1 ? '' : 's'}` });
  };

  const handleApplySchedule = () => {
    if (!schedulePreview) return;
    const courtCount = new Set(schedulePreview.map(item => item.courtId)).size;
    scheduleMatches(schedulePreview);
    setSchedulePreview(null);
    addToast({ type: 'success', message: `${schedulePreview.length} matches scheduled across ${courtCount} court${courtCount === 1 ? '' : 's'}` });
  };

  const schedulePreviewRows = schedulePreview?.map((item) => {
    const match = allMatches.find((candidate) => candidate.id === item.matchId);
    return {
      ...item,
      match,
      courtName: courts.find((court) => court.id === item.courtId)?.name || 'Court',
    };
  }) || [];
  const schedulePreviewCourtCount = schedulePreview ? new Set(schedulePreview.map(item => item.courtId)).size : 0;
  const overwrittenScheduleCount = schedulePreviewRows.filter(({ match }) => !!match?.scheduledTime || !!match?.courtId).length;

  const clearSchedulePreview = () => setSchedulePreview(null);

  const updateScheduleStart = (value: string) => {
    clearSchedulePreview();
    setScheduleStart(value);
  };

  const updateMatchMinutes = (value: string) => {
    clearSchedulePreview();
    setMatchMinutes(value);
  };

  const updateBreakMinutes = (value: string) => {
    clearSchedulePreview();
    setBreakMinutes(value);
  };

  const handleAutoSchedule = handlePreviewSchedule;

  if (courts.length === 0) return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Court Management"
        description="Track court availability, release live assignments, and keep match flow moving."
        icon={Timer}
      />
      <Card>
        <EmptyState icon={Timer} title="No courts configured" description="Set up courts in Tournament Settings first." />
      </Card>
    </div>
  );

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Court Management"
        description="Track court availability, release live assignments, and keep match flow moving."
        icon={Timer}
        meta={
          <>
            <HeaderChip>{availableCourts} available</HeaderChip>
            <HeaderChip>{inUseCourts} in use</HeaderChip>
            <HeaderChip>{maintenanceCourts} maintenance</HeaderChip>
          </>
        }
        actions={canManageCourts && courts.some(c => c.status !== 'available') ? (
          <ActionRow align="end">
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
            <RefreshCw size={16} /> Mark all available
          </Button>
          </ActionRow>
        ) : undefined}
      />
      {canManageCourts && (
        <Card className="border-primary-100 dark:border-primary-900/40">
          <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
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
            <div className="flex flex-col gap-3 xl:min-w-[38rem]">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="col-span-2 sm:col-span-1">
                  <Input label="First Match" type="datetime-local" value={scheduleStartValue} onChange={(e) => updateScheduleStart(e.target.value)} />
                </div>
                <Input label="Match Min" type="number" inputMode="numeric" min="5" value={matchMinutes} onChange={(e) => updateMatchMinutes(e.target.value)} />
                <Input label="Break Min" type="number" inputMode="numeric" min="0" value={breakMinutes} onChange={(e) => updateBreakMinutes(e.target.value)} />
              </div>
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {schedulableMatches.length} match{schedulableMatches.length === 1 ? '' : 'es'} eligible · {courts.length - maintenanceCourts} active court{courts.length - maintenanceCourts === 1 ? '' : 's'}
                </p>
                <Button onClick={handleAutoSchedule} disabled={schedulableMatches.length === 0 || courts.every(court => court.status === 'maintenance')} className="w-full sm:w-auto sm:self-end">
                  <CalendarClock size={16} /> Preview Schedule
                </Button>
              </div>
            </div>
          </div>
          {schedulePreview && (
            <div className="mt-5 rounded-lg border border-primary-100 bg-primary-50/50 p-4 dark:border-primary-900/50 dark:bg-primary-900/15">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                    Schedule preview ready
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {schedulePreview.length} matches will be assigned across {schedulePreviewCourtCount} court{schedulePreviewCourtCount === 1 ? '' : 's'}
                    {overwrittenScheduleCount > 0 ? `, including ${overwrittenScheduleCount} existing assignment${overwrittenScheduleCount === 1 ? '' : 's'}` : ''}.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                  <Button className="col-span-2 sm:col-span-1" onClick={handleApplySchedule}>
                    <CalendarClock size={16} /> Apply Schedule
                  </Button>
                  <Button variant="secondary" onClick={handlePreviewSchedule}>
                    <RefreshCw size={16} /> Rebuild
                  </Button>
                  <Button variant="ghost" onClick={clearSchedulePreview}>
                    Cancel
                  </Button>
                </div>
              </div>
              <div className="mt-4 grid gap-2 lg:grid-cols-2">
                {schedulePreviewRows.slice(0, 8).map(({ match, courtName, scheduledTime, matchId }) => (
                  <div key={matchId} className="rounded-lg border border-white/70 bg-white/80 p-3 text-xs shadow-sm transition-colors hover:border-primary-200 dark:border-slate-700/70 dark:bg-slate-900/40 dark:hover:border-primary-800">
                    <div className="font-semibold text-slate-800 dark:text-slate-200">
                      {match ? `${getPair(match.pair1Id)?.teamName || '?'} vs ${getPair(match.pair2Id)?.teamName || '?'}` : 'Unknown match'}
                    </div>
                    <div className="mt-1 text-slate-500 dark:text-slate-400">
                      {formatMatchSchedule(scheduledTime, courtName) || courtName}
                    </div>
                  </div>
                ))}
              </div>
              {schedulePreviewRows.length > 8 && (
                <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
                  +{schedulePreviewRows.length - 8} more matches in this preview
                </p>
              )}
            </div>
          )}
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
            <Card key={court.id} className={`${borderColor} transition-all duration-150 hover:-translate-y-0.5 hover:shadow-md`}>
              <div className="mb-4 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 title={court.name} className="truncate text-base font-semibold text-slate-900 dark:text-slate-100">{court.name}</h3>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{court.matchesPlayed} match{court.matchesPlayed === 1 ? '' : 'es'} played</p>
                </div>
                <Badge variant={court.status==='available'?'success':court.status==='in_use'?'live':'warning'}>{formatCourtStatus(court.status)}</Badge>
              </div>
              {cm && p1 && p2 ? (
                <div className="mb-3 rounded-lg border border-red-100 bg-white/75 p-3 text-sm dark:border-red-900/50 dark:bg-slate-950/30">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.16em] text-red-500 dark:text-red-300">
                    <Activity size={14} /> Live Match
                  </div>
                  <div className="mt-1.5 break-words font-medium text-slate-900 dark:text-slate-100">{p1.teamName} vs {p2.teamName}</div>
                  {ensureArray(cm.score.sets).length > 0 && <div className="mt-1 font-mono text-slate-500 dark:text-slate-400">{formatMatchScoreLine(cm.score.sets)}</div>}
                </div>
              ) : (
                <div className="mb-3 rounded-lg border border-dashed border-slate-200 bg-white/60 p-3 text-sm dark:border-slate-700 dark:bg-slate-950/20">
                  <div className="flex items-center gap-1.5 font-medium text-slate-800 dark:text-slate-200">
                    {court.status === 'maintenance' ? <AlertTriangle size={14} className="text-amber-500" /> : <Play size={14} className="text-green-500" />}
                    {court.status === 'maintenance' ? 'Paused for maintenance' : 'Ready for assignment'}
                  </div>
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {court.status === 'maintenance' ? 'Excluded from automatic scheduling.' : 'No live match on this court.'}
                  </p>
                </div>
              )}
              {nextMatch && (
                <div className="mb-3 rounded-lg border border-slate-100 bg-white/70 p-3 text-xs dark:border-slate-700 dark:bg-slate-900/40">
                  <div className="font-semibold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">Up Next</div>
                  <div className="mt-1 font-medium text-slate-800 dark:text-slate-200">
                    {getPair(nextMatch.pair1Id)?.teamName || '?'} vs {getPair(nextMatch.pair2Id)?.teamName || '?'}
                  </div>
                  <div className="mt-1 text-slate-500 dark:text-slate-400">
                    {formatMatchSchedule(nextMatch.scheduledTime, court.name) || 'Time TBD'}
                  </div>
                </div>
              )}
              {canManageCourts && (
                <div className="mt-4 grid gap-2 border-t border-slate-200/70 pt-3 sm:flex sm:flex-wrap sm:items-center sm:justify-end dark:border-slate-700/70">
                  {court.status === 'in_use' && (
                    <Button size="sm" variant="secondary" onClick={() => setConfirmAction({
                      action: () => releaseCourtFromMatch(court.id),
                      title: `Release ${court.name}`,
                      message: 'This will release the court from its current match. The match will continue but no longer be assigned to this court.',
                      variant: 'warning',
                    })}><RefreshCw size={16} /> Release</Button>
                  )}
                  {court.status === 'available' && (
                    <Button size="sm" variant="ghost" onClick={() => setConfirmAction({
                      action: () => updateCourtStatus(court.id, 'maintenance'),
                      title: `${court.name} — Maintenance`,
                      message: 'Mark this court as under maintenance? It will not be available for matches until reactivated.',
                      variant: 'warning',
                    })}><Wrench size={16} /> Maintenance</Button>
                  )}
                  {court.status === 'maintenance' && (
                    <Button size="sm" variant="success" onClick={() => updateCourtStatus(court.id, 'available')}><Play size={16} /> Activate</Button>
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

import { useParams } from 'react-router-dom';
import { useState } from 'react';
import { useCourtStore } from '../stores/courtStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useGroupStore } from '../stores/groupStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { Input } from '../components/common/Input';
import { EmptyState } from '../components/common/EmptyState';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { PageContainer, SectionCard } from '../components/layout/index';
import { Timer, Play, Wrench, RefreshCw, CalendarClock, Activity, AlertTriangle } from 'lucide-react';
import { useToastStore } from '../stores/toastStore';
import { formatCourtStatus, formatMatchSchedule, formatMatchScoreLine } from '../utils/formatters';
import { ensureArray } from '../utils/firebaseSanitize';
import { usePermissions } from '../hooks/usePermissions';
import { autoScheduleMatches, type MatchSchedulePlan } from '../utils/algorithms/matchScheduler';
import { getBusyPairIds, resolveMatchCourtId } from '../utils/tournamentActions';

export function CourtsPage() {
  const { id: tid } = useParams<{ id: string }>();
  const { getCourtsByTournament, updateCourtStatus, releaseCourtFromMatch } = useCourtStore();
  const { getMatch, getMatchesByTournament, scheduleMatches } = useMatchStore();
  const { getPair } = usePairStore();
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const groupsById = useGroupStore((s) => s.groups);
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
  const courtById = new Map(courts.map((court) => [court.id, court]));
  const busyPairIds = getBusyPairIds(allMatches);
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
  const overwrittenScheduleCount = schedulePreviewRows.filter(({ match }) => !!match?.scheduledTime || (!!match?.courtId && courtById.has(match.courtId))).length;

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
    <PageContainer>
      <PageHeader
        title="Courts & schedule"
        description="Court availability and the match schedule."
      />
      <Card>
        <EmptyState icon={Timer} title="No courts configured" description="Set up courts in Settings first." />
      </Card>
    </PageContainer>
  );

  return (
    <PageContainer>
      <PageHeader
        title="Courts & schedule"
        description="Build the match schedule and keep every court available. Court controls during play are on Live."
        meta={
          <>
            <HeaderChip>{availableCourts} available</HeaderChip>
            <HeaderChip>{inUseCourts} in use</HeaderChip>
            <HeaderChip>{maintenanceCourts} maintenance</HeaderChip>
          </>
        }
        actions={canManageCourts && courts.some(c => c.status !== 'available') ? (
          <Button
            variant="secondary"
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
            <RefreshCw size={16} aria-hidden="true" /> Mark all available
          </Button>
        ) : undefined}
      />
      {canManageCourts && (
        <SectionCard
          title="Schedule builder"
          description="Assign court and start times while avoiding same-team overlaps in each time slot."
          className="border-primary-100"
        >
          <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="col-span-2 sm:col-span-1">
                <Input label="First Match" type="datetime-local" className="text-base sm:text-sm" value={scheduleStartValue} onChange={(e) => updateScheduleStart(e.target.value)} />
              </div>
              <Input label="Match Min" type="number" inputMode="numeric" min="5" className="text-base sm:text-sm" value={matchMinutes} onChange={(e) => updateMatchMinutes(e.target.value)} />
              <Input label="Break Min" type="number" inputMode="numeric" min="0" className="text-base sm:text-sm" value={breakMinutes} onChange={(e) => updateBreakMinutes(e.target.value)} />
            </div>
            <div className="flex flex-col gap-3">
              <p className="type-caption">
                {scheduledWithTimes}/{schedulableMatches.length} upcoming matches have times · {schedulableMatches.length} match{schedulableMatches.length === 1 ? '' : 'es'} eligible · {courts.length - maintenanceCourts} active court{courts.length - maintenanceCourts === 1 ? '' : 's'}
              </p>
              <Button size="lg" onClick={handleAutoSchedule} disabled={schedulableMatches.length === 0 || courts.every(court => court.status === 'maintenance')} className="w-full sm:w-auto sm:self-start">
                <CalendarClock size={16} aria-hidden="true" /> Preview Schedule
              </Button>
            </div>
          </div>
          {schedulePreview && (
            <div className="mt-5 rounded-lg border border-primary-100 bg-primary-50/50 p-4">
              <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    Schedule preview ready
                  </div>
                  <p className="type-caption mt-1">
                    {schedulePreview.length} matches will be assigned across {schedulePreviewCourtCount} court{schedulePreviewCourtCount === 1 ? '' : 's'}
                    {overwrittenScheduleCount > 0 ? `, including ${overwrittenScheduleCount} existing assignment${overwrittenScheduleCount === 1 ? '' : 's'}` : ''}.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                  <Button size="lg" className="col-span-2 sm:col-span-1" onClick={handleApplySchedule}>
                    <CalendarClock size={16} aria-hidden="true" /> Apply Schedule
                  </Button>
                  <Button size="lg" variant="secondary" onClick={handlePreviewSchedule}>
                    <RefreshCw size={16} aria-hidden="true" /> Rebuild
                  </Button>
                  <Button size="lg" variant="ghost" onClick={clearSchedulePreview}>
                    Cancel
                  </Button>
                </div>
              </div>
              <div className="mt-4 grid gap-2 lg:grid-cols-2">
                {schedulePreviewRows.slice(0, 8).map(({ match, courtName, scheduledTime, matchId }) => (
                  <div key={matchId} className="rounded-lg border border-white/70 bg-white/80 p-3 text-xs shadow-sm">
                    <div className="font-semibold text-slate-800">
                      {match ? `${getPair(match.pair1Id)?.teamName || '?'} vs ${getPair(match.pair2Id)?.teamName || '?'}` : 'Unknown match'}
                    </div>
                    <div className="mt-1 text-slate-500">
                      {formatMatchSchedule(scheduledTime, courtName) || courtName}
                    </div>
                  </div>
                ))}
              </div>
              {schedulePreviewRows.length > 8 && (
                <p className="type-caption mt-3">
                  +{schedulePreviewRows.length - 8} more matches in this preview
                </p>
              )}
            </div>
          )}
        </SectionCard>
      )}
      <SectionCard title="Courts" description={canManageCourts ? 'Availability and the maintenance list. Starting and releasing matches is on Live.' : undefined}>
      <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-3">
        {courts.map(court => {
          const cm = court.currentMatchId ? getMatch(court.currentMatchId) : null;
          const p1 = cm ? getPair(cm.pair1Id) : null;
          const p2 = cm ? getPair(cm.pair2Id) : null;
          // Its group's court counts when the match's own court id is gone; a team still on court is not up next.
          const nextMatch = allMatches
            .filter(match => match.status === 'scheduled' && resolveMatchCourtId(match, courtById, groupsById) === court.id)
            .filter(match => !busyPairIds.has(match.pair1Id) && !busyPairIds.has(match.pair2Id))
            .sort((a, b) => (a.scheduledTime || '').localeCompare(b.scheduledTime || '') || (a.round || 0) - (b.round || 0))[0];
          const borderColor = court.status === 'in_use'
            ? 'border-red-200 bg-red-50/30'
            : court.status === 'maintenance'
            ? 'border-amber-200 bg-amber-50/40'
            : 'border-emerald-200 bg-emerald-50/30';
          return (
            <div key={court.id} className={`flex flex-col rounded-xl border p-4 ${borderColor}`}>
              <div className="mb-3 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h4 title={court.name} className="truncate text-base font-semibold text-slate-900">{court.name}</h4>
                  <p className="type-caption mt-0.5">{court.matchesPlayed} match{court.matchesPlayed === 1 ? '' : 'es'} played</p>
                </div>
                <Badge variant={court.status==='available'?'success':court.status==='in_use'?'live':'warning'}>{formatCourtStatus(court.status)}</Badge>
              </div>
              {cm && p1 && p2 ? (
                <div className="mb-3 rounded-lg border border-red-100 bg-white/75 p-3 text-sm">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-red-700">
                    <Activity size={14} aria-hidden="true" /> Live Match
                  </div>
                  <div className="mt-1.5 break-words font-medium text-slate-900">{p1.teamName} vs {p2.teamName}</div>
                  {ensureArray(cm.score.sets).length > 0 && <div className="mt-1 font-mono text-slate-500">{formatMatchScoreLine(cm.score.sets)}</div>}
                </div>
              ) : (
                <div className="mb-3 rounded-lg border border-dashed border-slate-200 bg-white/60 p-3 text-sm">
                  <div className="flex items-center gap-1.5 font-medium text-slate-800">
                    {court.status === 'maintenance' ? <AlertTriangle size={14} className="text-amber-600" aria-hidden="true" /> : <Play size={14} className="text-emerald-600" aria-hidden="true" />}
                    {court.status === 'maintenance' ? 'Paused for maintenance' : 'Ready for assignment'}
                  </div>
                  <p className="type-caption mt-1">
                    {court.status === 'maintenance' ? 'Excluded from automatic scheduling.' : 'No live match on this court.'}
                  </p>
                </div>
              )}
              {nextMatch && (
                <div className="mb-3 rounded-lg border border-slate-200 bg-white/70 p-3 text-xs">
                  <div className="type-eyebrow">Up Next</div>
                  <div className="mt-1 font-medium text-slate-800">
                    {getPair(nextMatch.pair1Id)?.teamName || '?'} vs {getPair(nextMatch.pair2Id)?.teamName || '?'}
                  </div>
                  <div className="mt-1 text-slate-500">
                    {formatMatchSchedule(nextMatch.scheduledTime, court.name) || 'Time TBD'}
                  </div>
                </div>
              )}
              {canManageCourts && (
                <div className="mt-auto grid gap-2 border-t border-slate-200/70 pt-3 sm:flex sm:flex-wrap sm:items-center sm:justify-end">
                  {court.status === 'in_use' && (
                    <Button variant="secondary" onClick={() => setConfirmAction({
                      action: () => releaseCourtFromMatch(court.id),
                      title: `Release ${court.name}`,
                      message: 'This will release the court from its current match. The match will continue but no longer be assigned to this court.',
                      variant: 'warning',
                    })}><RefreshCw size={16} aria-hidden="true" /> Release</Button>
                  )}
                  {court.status === 'available' && (
                    <Button variant="ghost" onClick={() => setConfirmAction({
                      action: () => updateCourtStatus(court.id, 'maintenance'),
                      title: `${court.name} — Maintenance`,
                      message: 'Mark this court as under maintenance? It will not be available for matches until reactivated.',
                      variant: 'warning',
                    })}><Wrench size={16} aria-hidden="true" /> Maintenance</Button>
                  )}
                  {court.status === 'maintenance' && (
                    <Button variant="success" onClick={() => updateCourtStatus(court.id, 'available')}><Play size={16} aria-hidden="true" /> Activate</Button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
      </SectionCard>

      <ConfirmDialog
        isOpen={!!confirmAction}
        title={confirmAction?.title || ''}
        message={confirmAction?.message || ''}
        confirmLabel="Confirm"
        variant={confirmAction?.variant || 'warning'}
        onConfirm={() => { confirmAction?.action(); setConfirmAction(null); }}
        onCancel={() => setConfirmAction(null)}
      />
    </PageContainer>
  );
}

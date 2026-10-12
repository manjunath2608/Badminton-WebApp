import { useParams, useNavigate } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import { Card, CardHeader } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { Users, Trophy, Grid3X3, Timer, ArrowRight, Monitor, Printer, Share2, History, Download, Link as LinkIcon, Megaphone, LayoutDashboard, CalendarClock, CheckCircle2, AlertTriangle, Wrench, ClipboardCheck } from 'lucide-react';
import { useShareLinks } from '../hooks/useShareLinks';
import { formatMatchSchedule, formatMatchScoreLine, formatTournamentStatus, formatCourtStatus, formatMatchStatus } from '../utils/formatters';
import { useConflictDetection } from '../hooks/useConflictDetection';
import { ConflictBanner } from '../components/ConflictBanner';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { exportTournamentSummaryText, exportResultsCSV, exportScheduleCSV, shareText } from '../utils/printExport';
import { useToastStore } from '../stores/toastStore';
import { ParentDashboardView } from '../components/ParentDashboardView';
import { VenueMap } from '../components/VenueMap';
import { PaymentsSummary } from '../components/PaymentsSummary';
import { WinnerPodium } from '../components/WinnerPodium';
import { getDisplayableTournamentMatches, getTournamentPlacementSummary } from '../utils/tournamentPlacements';
import { getMatchStageLabel } from '../utils/matchStageLabel';
import { getKnockoutProgress } from '../utils/knockoutProgress';
import { deriveTournamentStatus } from '../utils/tournamentProgress';
import { ensureArray } from '../utils/firebaseSanitize';
import { usePermissions } from '../hooks/usePermissions';
import { buildTournamentHealthReport, getTournamentHealthRepairPlan } from '../utils/tournamentHealth';

export function DashboardPage() {
  const { id: tid } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const { getMatchesByTournament, getMatch } = useMatchStore();
  const { getPairsByTournament, getPair } = usePairStore();
  const { getGroupsByTournament } = useGroupStore();
  const { getCourtsByTournament } = useCourtStore();
  const clearStaleCourtAssignment = useCourtStore((s) => s.clearStaleCourtAssignment);

  const { conflicts, resolveConflict, dismissConflict } = useConflictDetection(tid || '');
  const addToast = useToastStore((s) => s.addToast);
  const { links: publicLinks, copySpectatorLink, copyRegistrationLink, share: shareSpectatorLink } = useShareLinks(tid);
  const { canManageTeams, canManageGroups, canManageKnockout, canManageCourts, canEditScores, canShareTournament, canCreateTournament } = usePermissions();

  if (!tid || !tournament) return null;

  // ── Tourny Style: show parent dashboard overview ──
  if (tournament.tournyStyleEnabled && tournament.childTournamentIds?.length) {
    return <ParentDashboardView tournament={tournament} />;
  }

  const groups = getGroupsByTournament(tid);
  const courts = getCourtsByTournament(tid);
  const pairs = getPairsByTournament(tid);
  const allTournamentMatches = getMatchesByTournament(tid);
  const pairNames = new Map(pairs.map((pair) => [pair.id, pair.teamName]));
  const healthReport = buildTournamentHealthReport({
    tournament,
    pairs,
    matches: allTournamentMatches,
    groups,
    courts,
  });
  const healthRepairPlan = getTournamentHealthRepairPlan(healthReport);
  const topHealthIssues = healthReport.issues.slice(0, 5);

  const handleRepairHealth = () => {
    if (healthRepairPlan.courtIdsToClear.length === 0) return;
    healthRepairPlan.courtIdsToClear.forEach((courtId) => clearStaleCourtAssignment(courtId));
    addToast({
      type: 'success',
      message: `${healthRepairPlan.courtIdsToClear.length} stale court assignment${healthRepairPlan.courtIdsToClear.length === 1 ? '' : 's'} repaired`,
    });
  };

  const groupIdSet = new Set(groups.map((g) => g.id));
  const groupMatchIdSet = new Set<string>();
  groups.forEach((g) => {
    g.matchIds.forEach((mid) => groupMatchIdSet.add(mid));
  });
  allTournamentMatches.forEach((m) => {
    if (m.groupId && groupIdSet.has(m.groupId)) groupMatchIdSet.add(m.id);
  });

  const bracketMatchIdSet = new Set(
    // Main AND plate bracket matches belong to the active knockout stage.
    [...(tournament.knockoutBracket?.slots || []), ...(tournament.plateBracket?.slots || [])]
      .map((slot) => slot.matchId)
      .filter((mid): mid is string => !!mid)
  );
  const knockoutRoundRobinMatchIdSet = new Set(
    allTournamentMatches
      .filter((m) => m.stage === 'knockout_round_robin')
      .map((m) => m.id)
  );
  const knockoutFallbackMatchIdSet = new Set(
    allTournamentMatches
      .filter((m) => m.stage !== 'group')
      .map((m) => m.id)
  );

  const activeKnockoutMatchIdSet =
    bracketMatchIdSet.size > 0
      ? bracketMatchIdSet
      : knockoutRoundRobinMatchIdSet.size > 0
      ? knockoutRoundRobinMatchIdSet
      : knockoutFallbackMatchIdSet;

  const activeMatchIdSet = new Set<string>([
    ...Array.from(groupMatchIdSet),
    ...Array.from(activeKnockoutMatchIdSet),
  ]);

  const allM = getDisplayableTournamentMatches(
    tournament,
    allTournamentMatches.filter((m) => activeMatchIdSet.has(m.id))
  );
  const placementSummary = getTournamentPlacementSummary(tournament, allTournamentMatches, pairNames);
  const knockoutProgress = getKnockoutProgress(tournament, allTournamentMatches);
  const displayStatus = deriveTournamentStatus(tournament, groups, allTournamentMatches, pairs);
  const totalMatches = allM.length;
  const completedMatches = allM.filter((m) => m.status === 'completed' || m.status === 'forfeit').length;
  const checkedInCount = pairs.filter((pair) => pair.checkedIn).length;
  const unscheduledMatches = allM.filter((m) => m.status === 'scheduled' && (!m.scheduledTime || !m.courtId)).length;
  const scheduledUpcomingCount = allM.filter((m) => m.status === 'scheduled' && m.scheduledTime && m.courtId).length;
  const shownCompletedMatches = displayStatus === 'completed' ? totalMatches : completedMatches;
  const pct = displayStatus === 'completed'
    ? 100
    : totalMatches > 0 ? Math.round((completedMatches / totalMatches) * 100) : 0;

  const liveMatches = displayStatus === 'completed'
    ? []
    : allM.filter((m) => m.status === 'in_progress');
  const upcoming = displayStatus === 'completed'
    ? []
    : allM
        .filter((m) => m.status === 'scheduled' || m.status === 'in_progress')
        .sort((a, b) => (a.scheduledTime || '').localeCompare(b.scheduledTime || '') || (a.round || 0) - (b.round || 0))
        .slice(0, 10);
  const showWinnerSummary = upcoming.length === 0
    && placementSummary.complete
    && placementSummary.placements.length > 0;
  const recent = allM
    .filter((m) => m.status === 'completed' || m.status === 'forfeit')
    .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''))
    .slice(0, 5);
  const commandMatch = liveMatches[0] || upcoming.find((m) => m.status === 'scheduled');
  const commandMatchCourt = commandMatch?.courtId ? courts.find((court) => court.id === commandMatch.courtId)?.name : undefined;
  const commandMatchSchedule = commandMatch ? formatMatchSchedule(commandMatch.scheduledTime, commandMatchCourt) : undefined;
  const commandRoute = commandMatch
    ? commandMatch.stage === 'group'
      ? `/tournament/${tid}/groups`
      : `/tournament/${tid}/knockout`
    : displayStatus === 'setup' || displayStatus === 'registration'
    ? `/tournament/${tid}/registration`
    : displayStatus === 'group_stage'
    ? `/tournament/${tid}/groups`
    : displayStatus === 'knockout'
    ? `/tournament/${tid}/knockout`
    : `/tournament/${tid}/share`;
  const commandActionLabel = commandMatch
    ? commandMatch.status === 'in_progress'
      ? 'Continue scoring'
      : 'Open next match'
    : displayStatus === 'completed'
    ? canShareTournament ? 'Share results' : 'View results'
    : displayStatus === 'setup' || displayStatus === 'registration'
    ? canManageTeams ? 'Register teams' : 'View teams'
    : displayStatus === 'group_stage'
    ? canManageGroups ? 'Manage groups' : canEditScores ? 'Enter scores' : 'View groups'
    : canManageKnockout ? 'Open knockout' : canEditScores ? 'Enter scores' : 'View knockout';
  const activeCourts = courts.filter((court) => court.status !== 'maintenance').length;
  const minimumTeams = tournament.format === 'single_elimination' ? 2 : 4;
  const groupStageMatches = allM.filter((m) => m.stage === 'group');
  const groupStageCompleted = groupStageMatches.filter((m) => m.status === 'completed' || m.status === 'forfeit').length;
  const stageChecklist = [
    {
      label: 'Teams',
      ready: pairs.length >= minimumTeams,
      detail: pairs.length >= minimumTeams
        ? `${pairs.length} teams registered`
        : `${Math.max(0, minimumTeams - pairs.length)} more team${minimumTeams - pairs.length === 1 ? '' : 's'} recommended`,
    },
    {
      label: 'Courts',
      ready: activeCourts > 0,
      detail: courts.length === 0
        ? 'No courts configured'
        : `${activeCourts}/${courts.length} courts usable`,
    },
    {
      label: 'Schedule',
      ready: allM.length === 0 || unscheduledMatches === 0,
      detail: allM.length === 0
        ? 'No matches generated yet'
        : unscheduledMatches === 0
        ? 'Upcoming matches have court and time'
        : `${unscheduledMatches} upcoming match${unscheduledMatches === 1 ? '' : 'es'} need court or time`,
    },
    {
      label: displayStatus === 'group_stage' ? 'Group Stage' : displayStatus === 'knockout' ? 'Knockout' : 'Stage',
      ready: displayStatus === 'completed'
        || (displayStatus === 'registration' && pairs.length >= minimumTeams)
        || (displayStatus === 'group_stage' && groupStageMatches.length > 0)
        || (displayStatus === 'knockout' && allM.some((m) => m.stage !== 'group')),
      detail: displayStatus === 'group_stage'
        ? `${groupStageCompleted}/${groupStageMatches.length} group matches complete`
        : displayStatus === 'knockout'
        ? 'Final stage is open'
        : displayStatus === 'completed'
        ? 'Tournament complete'
        : 'Ready when registration is closed',
    },
  ];

  const stats = [
    { label: 'Teams', value: pairs.length, icon: Users, color: 'text-primary-600 bg-primary-50 dark:bg-primary-900/30 dark:text-primary-400' },
    { label: 'Groups', value: groups.length, icon: Grid3X3, color: 'text-slate-600 bg-slate-100 dark:bg-slate-700/50 dark:text-slate-300' },
    { label: 'Matches', value: `${shownCompletedMatches}/${totalMatches}`, icon: Trophy, color: 'text-primary-600 bg-primary-50 dark:bg-primary-900/30 dark:text-primary-400' },
    { label: 'Courts', value: courts.length, icon: Timer, color: 'text-slate-600 bg-slate-100 dark:bg-slate-700/50 dark:text-slate-300' },
  ];

  const handleShareSummary = async () => {
    const statsMap = new Map<string, { teamName: string; won: number; lost: number; winRate: number; ptsFor: number }>();
    pairs.forEach(p => statsMap.set(p.id, { teamName: p.teamName, won: 0, lost: 0, winRate: 0, ptsFor: 0 }));
    allM.filter(m => m.status === 'completed' || m.status === 'forfeit').forEach(m => {
      const a = statsMap.get(m.pair1Id), b = statsMap.get(m.pair2Id);
      if (a) { a.ptsFor += m.score.totalPointsPair1; if (m.score.winnerId === m.pair1Id) a.won++; else if (m.score.winnerId) a.lost++; }
      if (b) { b.ptsFor += m.score.totalPointsPair2; if (m.score.winnerId === m.pair2Id) b.won++; else if (m.score.winnerId) b.lost++; }
    });
    const sorted = Array.from(statsMap.values());
    sorted.forEach(s => { const t = s.won + s.lost; s.winRate = t > 0 ? s.won / t : 0; });
    sorted.sort((a, b) => b.winRate - a.winRate || b.won - a.won);
    const text = exportTournamentSummaryText(tournament.name, sorted, totalMatches, completedMatches);
    const result = await shareText(text, tournament.name);
    if (result === 'shared') addToast({ type: 'success', message: 'Results shared!' });
    else if (result === 'copied') addToast({ type: 'success', message: 'Results copied to clipboard!' });
    else addToast({ type: 'error', message: 'Failed to share' });
  };

  const handleCopyLink = () => { void copySpectatorLink(); };

  const handleExportCSV = () => {
    const completed = allM.filter(m => m.status === 'completed' || m.status === 'forfeit');
    const rows = completed.map(m => ({
      pair1Name: getPair(m.pair1Id)?.teamName || '?',
      pair2Name: getPair(m.pair2Id)?.teamName || '?',
      winnerName: m.score.winnerId ? (getPair(m.score.winnerId)?.teamName || '?') : 'Draw',
      stage: getMatchStageLabel(m, tournament),
      scoreLine: formatMatchScoreLine(m.score.sets),
    }));
    exportResultsCSV(rows, `${tournament.name.replace(/\s+/g, '-')}-results.csv`);
    addToast({ type: 'success', message: 'Match results exported to CSV' });
  };

  const handleExportSchedule = () => {
    const rows = allM
      .filter(m => m.status === 'scheduled' || m.status === 'in_progress')
      .sort((a, b) => (a.scheduledTime || '').localeCompare(b.scheduledTime || '') || (a.round || 0) - (b.round || 0))
      .map(m => ({
        scheduledTime: formatMatchSchedule(m.scheduledTime),
        courtName: m.courtId ? courts.find(c => c.id === m.courtId)?.name || '' : '',
        pair1Name: getPair(m.pair1Id)?.teamName || '?',
        pair2Name: getPair(m.pair2Id)?.teamName || '?',
        stage: getMatchStageLabel(m, tournament),
        status: formatMatchStatus(m.status),
      }));
    exportScheduleCSV(rows, `${tournament.name.replace(/\s+/g, '-')}-schedule.csv`);
    addToast({ type: 'success', message: 'Match schedule exported to CSV' });
  };

  return (
    <div className="space-y-6">
      {/* Conflict Banner */}
      <ConflictBanner conflicts={conflicts} onResolve={resolveConflict} onDismiss={dismissConflict} />

      {/* Announcement Banner */}
      <AnnouncementBanner tournamentId={tid} />

      <PageHeader
        eyebrow="Tournament Dashboard"
        title={tournament.name}
        description="Monitor registrations, courts, matches, and next actions from one place."
        icon={LayoutDashboard}
        meta={
          <>
            {tournament.venue && <HeaderChip>{tournament.venue}</HeaderChip>}
            <HeaderChip>{formatTournamentStatus(displayStatus)}</HeaderChip>
          </>
        }
        actions={
          <div className="grid w-full grid-cols-2 gap-2 sm:flex sm:w-auto sm:flex-wrap" data-testid="dashboard-share-actions">
            <a
              href={publicLinks?.follow ?? `#/tournament/${tid}/follow`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-primary-600 bg-primary-600 px-3 py-2 text-sm font-semibold text-white transition-colors hover:bg-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:min-h-10"
            >
              <Monitor size={16} className="shrink-0" /> <span className="min-w-0 text-center leading-tight">Open spectator view</span>
            </a>
            {canShareTournament && (
              <>
                <Button variant="secondary" className="!whitespace-normal" onClick={() => void copySpectatorLink()}>
                  <LinkIcon size={16} className="shrink-0" /> <span className="min-w-0 text-center leading-tight">Copy spectator link</span>
                </Button>
                <Button variant="secondary" className="!whitespace-normal" onClick={() => void copyRegistrationLink()}>
                  <ClipboardCheck size={16} className="shrink-0" /> <span className="min-w-0 text-center leading-tight">Copy registration link</span>
                </Button>
                <Button variant="secondary" onClick={() => void shareSpectatorLink()}>
                  <Share2 size={16} className="shrink-0" /> Share
                </Button>
              </>
            )}
          </div>
        }
      />

      {tournament.venueLat !== undefined && tournament.venueLon !== undefined && (
        <VenueMap lat={tournament.venueLat} lon={tournament.venueLon} name={tournament.venue} />
      )}

      {/* Registration progress banner */}
      {(displayStatus === 'setup' || displayStatus === 'registration') && (
        <Card className="border-primary-200 bg-primary-50/40 dark:border-primary-800/50 dark:bg-primary-900/15">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-primary-100 dark:bg-primary-900/40 text-primary-600 dark:text-primary-400 flex items-center justify-center shrink-0">
              <Users size={20} />
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-primary-700 dark:text-primary-300">
                {pairs.length} team{pairs.length === 1 ? '' : 's'} registered
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {pairs.length < 4 ? `${4 - pairs.length} more recommended before starting groups.` : 'Ready to start the group stage when you are.'}
              </p>
            </div>
            <Button size="sm" onClick={() => navigate(`/tournament/${tid}/registration`)}>
              Manage <ArrowRight size={14} />
            </Button>
          </div>
        </Card>
      )}

      <PaymentsSummary tournamentIds={[tid]} canManageTeams={canManageTeams} subscribe />

      {allM.length > 0 && (
        <Card>
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Tournament Progress</span>
            <span className="text-sm text-slate-500 dark:text-slate-400">{pct}%</span>
          </div>
          <div className="h-2.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-primary-500 to-primary-400 rounded-full transition-all duration-700 ease-out" style={{ width: `${pct}%` }} />
          </div>
          {knockoutProgress.plate && (
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm" data-testid="knockout-progress">
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">Main bracket</dt>
                <dd className="font-bold text-slate-900">{knockoutProgress.main.done}/{knockoutProgress.main.total} matches</dd>
              </div>
              <div>
                <dt className="text-xs font-semibold uppercase tracking-wide text-slate-500">{knockoutProgress.plate.label}</dt>
                <dd className="font-bold text-slate-900">{knockoutProgress.plate.done}/{knockoutProgress.plate.total} matches</dd>
              </div>
            </dl>
          )}
        </Card>
      )}

      <Card className="border-primary-100 dark:border-primary-900/40">
        <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/30">
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-primary-600 dark:text-primary-400">
              <LayoutDashboard size={14} />
              Command Center
            </div>
            <h3 className="mt-3 text-xl font-bold text-slate-900 dark:text-slate-100">
              {commandMatch ? (commandMatch.status === 'in_progress' ? 'Now playing' : 'Up next') : 'Next action'}
            </h3>
            {commandMatch ? (
              <div className="mt-3">
                <div className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {getPair(commandMatch.pair1Id)?.teamName || '?'} <span className="text-slate-400 dark:text-slate-500">vs</span> {getPair(commandMatch.pair2Id)?.teamName || '?'}
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge variant={commandMatch.status === 'in_progress' ? 'live' : 'info'}>
                    {commandMatch.status === 'in_progress' ? 'Live' : getMatchStageLabel(commandMatch, tournament)}
                  </Badge>
                  {commandMatchSchedule && <HeaderChip>{commandMatchSchedule}</HeaderChip>}
                  {ensureArray(commandMatch.score.sets).length > 0 && <HeaderChip>{formatMatchScoreLine(commandMatch.score.sets)}</HeaderChip>}
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-slate-500 dark:text-slate-400">
                {displayStatus === 'completed'
                  ? 'The tournament is complete. Publish the results and QR links.'
                  : displayStatus === 'setup' || displayStatus === 'registration'
                  ? 'Registration is the next useful place to continue.'
                  : 'Open the current stage to continue tournament operations.'}
              </p>
            )}
            <Button className="mt-4" onClick={() => navigate(commandRoute)}>
              {commandActionLabel} <ArrowRight size={14} />
            </Button>
          </div>

          <div>
            <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">Blocker Checklist</div>
            <div className="mt-3 space-y-2">
              {stageChecklist.map((item) => (
                <div key={item.label} className="flex items-start gap-3 rounded-xl border border-slate-100 bg-white/70 p-3 dark:border-slate-700 dark:bg-slate-900/30">
                  {item.ready ? (
                    <CheckCircle2 size={17} className="mt-0.5 shrink-0 text-green-600 dark:text-green-400" />
                  ) : (
                    <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-500 dark:text-amber-400" />
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">{item.label}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">{item.detail}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Card>

      {(pairs.length > 0 || allM.length > 0 || courts.length > 0) && (
        <Card>
          <CardHeader title="Tournament Readiness" subtitle="Quick checks that prevent avoidable delays once matches start." />
          <div className="grid gap-3 md:grid-cols-3">
            <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/30">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Users size={16} className="text-primary-600 dark:text-primary-400" />
                Check-ins
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">{checkedInCount}/{pairs.length}</div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {pairs.length === 0 ? 'No teams registered yet' : checkedInCount === pairs.length ? 'All registered teams confirmed' : `${pairs.length - checkedInCount} team${pairs.length - checkedInCount === 1 ? '' : 's'} not confirmed`}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/30">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <CalendarClock size={16} className="text-primary-600 dark:text-primary-400" />
                Schedule
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">{scheduledUpcomingCount}</div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {unscheduledMatches === 0 ? 'No unscheduled upcoming matches' : `${unscheduledMatches} upcoming match${unscheduledMatches === 1 ? '' : 'es'} need time or court`}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-100 bg-slate-50/70 p-4 dark:border-slate-700 dark:bg-slate-900/30">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
                <Timer size={16} className="text-primary-600 dark:text-primary-400" />
                Courts
              </div>
              <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">{courts.filter(c => c.status !== 'maintenance').length}/{courts.length}</div>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {courts.some(c => c.status === 'maintenance') ? 'Maintenance courts are skipped by auto schedule' : 'All configured courts available for scheduling'}
              </p>
            </div>
          </div>
        </Card>
      )}

      <Card className={healthReport.isHealthy ? 'border-green-100 dark:border-green-900/50' : 'border-amber-200 dark:border-amber-800/60'}>
        <CardHeader
          title="Tournament Health"
          subtitle={healthReport.isHealthy
            ? 'No broken references or stale court locks detected.'
            : 'Integrity checks for teams, matches, groups, courts, and bracket references.'}
          action={healthRepairPlan.courtIdsToClear.length > 0 && canManageCourts ? (
            <Button size="sm" variant="secondary" onClick={handleRepairHealth}>
              <Wrench size={13} /> Repair safe issues
            </Button>
          ) : undefined}
        />

        <div className="grid gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/30">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Status</div>
            <div className={`mt-1 text-sm font-bold ${healthReport.isHealthy ? 'text-green-700 dark:text-green-400' : 'text-amber-700 dark:text-amber-300'}`}>
              {healthReport.isHealthy ? 'Healthy' : 'Needs attention'}
            </div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/30">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Critical</div>
            <div className="mt-1 text-sm font-bold text-red-600 dark:text-red-400">{healthReport.criticalCount}</div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/30">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Warnings</div>
            <div className="mt-1 text-sm font-bold text-amber-600 dark:text-amber-300">{healthReport.warningCount}</div>
          </div>
          <div className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-700 dark:bg-slate-900/30">
            <div className="text-xs font-semibold text-slate-500 dark:text-slate-400">Safe Repairs</div>
            <div className="mt-1 text-sm font-bold text-primary-600 dark:text-primary-400">{healthReport.repairableCount}</div>
          </div>
        </div>

        {topHealthIssues.length > 0 && (
          <div className="mt-4 space-y-2">
            {topHealthIssues.map((item) => (
              <div key={item.id} className="flex items-start gap-3 rounded-xl border border-slate-100 bg-white/70 p-3 dark:border-slate-700 dark:bg-slate-900/30">
                {item.severity === 'critical' ? (
                  <AlertTriangle size={17} className="mt-0.5 shrink-0 text-red-500 dark:text-red-400" />
                ) : (
                  <AlertTriangle size={17} className="mt-0.5 shrink-0 text-amber-500 dark:text-amber-300" />
                )}
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">{item.title}</span>
                    {item.repairAction && <Badge variant="info" size="sm">Repairable</Badge>}
                  </div>
                  <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{item.detail}</p>
                </div>
              </div>
            ))}
            {healthReport.issues.length > topHealthIssues.length && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                +{healthReport.issues.length - topHealthIssues.length} more issue{healthReport.issues.length - topHealthIssues.length === 1 ? '' : 's'} detected.
              </p>
            )}
          </div>
        )}
      </Card>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 animate-stagger">
        {stats.map(s => (
          <Card key={s.label}>
            <div className="flex items-center gap-3">
              <div className={`w-11 h-11 rounded-xl flex items-center justify-center ${s.color}`}><s.icon size={20} /></div>
              <div><div className="text-2xl font-bold text-slate-900 dark:text-slate-100">{s.value}</div><div className="text-xs text-slate-500 dark:text-slate-400 font-medium">{s.label}</div></div>
            </div>
          </Card>
        ))}
      </div>

      {/* Court Status Control Center */}
      {courts.length > 0 && (displayStatus === 'group_stage' || displayStatus === 'knockout') && (
        <Card>
          <CardHeader title="Court Status" />
          <div className={`grid gap-4 ${courts.length >= 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : courts.length === 3 ? 'sm:grid-cols-3' : courts.length === 2 ? 'sm:grid-cols-2' : ''}`}>
            {courts.map(court => {
              const currentMatch = court.currentMatchId ? getMatch(court.currentMatchId) : undefined;
              const isPlaying = currentMatch && currentMatch.status === 'in_progress';
              const courtMatches = allM.filter(m => m.courtId === court.id);
              const nextMatch = courtMatches
                .filter(m => m.status === 'scheduled')
                .sort((a, b) => (a.round || 0) - (b.round || 0))[0];
              const queueCount = courtMatches.filter(m => m.status === 'scheduled').length;

              return (
                <div key={court.id} className={`rounded-xl border-2 p-4 transition-all ${
                  isPlaying
                    ? 'border-green-300 dark:border-green-700 bg-green-50/50 dark:bg-green-900/20'
                    : court.status === 'maintenance'
                      ? 'border-amber-300 dark:border-amber-700 bg-amber-50/50 dark:bg-amber-900/20'
                      : 'border-slate-200 dark:border-slate-700 bg-slate-50/30 dark:bg-slate-800/30'
                }`}>
                  <div className="flex items-center justify-between mb-3">
                    <span className="font-semibold text-sm text-slate-900 dark:text-slate-100">{court.name}</span>
                    <Badge variant={isPlaying ? 'success' : court.status === 'maintenance' ? 'warning' : 'default'} size="sm">
                      {isPlaying ? 'In Use' : formatCourtStatus(court.status)}
                    </Badge>
                  </div>

                  {isPlaying && currentMatch ? (
                    <div className="space-y-1.5 mb-3">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-green-600 dark:text-green-400">Now Playing</div>
                      <div className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {getPair(currentMatch.pair1Id)?.teamName || '?'} <span className="text-slate-400 dark:text-slate-500">vs</span> {getPair(currentMatch.pair2Id)?.teamName || '?'}
                      </div>
                      <div className="text-xs font-mono text-slate-500 dark:text-slate-400">{formatMatchScoreLine(currentMatch.score.sets)}</div>
                    </div>
                  ) : (
                    <div className="text-xs text-slate-400 dark:text-slate-500 mb-3">No active match</div>
                  )}

                  {nextMatch && (
                    <div className="pt-2 border-t border-slate-100 dark:border-slate-700">
                      <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">Up Next</div>
                      <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-1">
                        {getPair(nextMatch.pair1Id)?.teamName || '?'} vs {getPair(nextMatch.pair2Id)?.teamName || '?'}
                      </div>
                      {queueCount > 1 && (
                        <div className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">+{queueCount - 1} more in queue</div>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* Live Matches Scoreboard */}
      {liveMatches.length > 0 && (
        <Card className="border-red-200 bg-red-50/20 dark:border-red-800/50 dark:bg-red-900/10">
          <div className="flex items-center gap-2 mb-3">
            <h3 className="font-semibold text-slate-900 dark:text-slate-100">Live Matches</h3>
            <Badge variant="live">Live</Badge>
          </div>
          <div className="space-y-2">
            {liveMatches.map(m => (
              <div key={m.id} className="flex items-center justify-between p-3 rounded-lg bg-white dark:bg-slate-800 border border-red-100 dark:border-red-800/30">
                <div className="text-sm min-w-0 flex-1">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{getPair(m.pair1Id)?.teamName || '?'}</span>
                  <span className="text-slate-400 dark:text-slate-500 mx-2">vs</span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{getPair(m.pair2Id)?.teamName || '?'}</span>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <span className="font-mono text-sm font-bold text-slate-700 dark:text-slate-300">{formatMatchScoreLine(m.score.sets)}</span>
                  <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse-live" />
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={showWinnerSummary ? 'Winners' : 'Upcoming Matches'}
            subtitle={showWinnerSummary ? `${tournament.categoryLabel || tournament.name} is complete` : undefined}
            action={!showWinnerSummary && <Button variant="ghost" size="sm" onClick={() => navigate(`/tournament/${tid}/groups`)}>View All <ArrowRight size={14} /></Button>}
          />
          {showWinnerSummary ? (
            <WinnerPodium
              placements={placementSummary.placements}
              compact
              subtitle="Final podium"
            />
          ) : upcoming.length === 0 ? <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">No upcoming matches</p> : (
            <div className="space-y-2">{upcoming.map(m => (
              <div key={m.id} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-700/30">
                <div className="text-sm"><span className="font-medium dark:text-slate-200">{getPair(m.pair1Id)?.teamName || '?'}</span><span className="text-slate-400 dark:text-slate-500 mx-2">vs</span><span className="font-medium dark:text-slate-200">{getPair(m.pair2Id)?.teamName || '?'}</span></div>
                <div className="flex items-center gap-2 shrink-0">
                  {formatMatchSchedule(m.scheduledTime, m.courtId ? courts.find(c => c.id === m.courtId)?.name : undefined) && (
                    <span className="text-[10px] text-slate-400 dark:text-slate-500">
                      {formatMatchSchedule(m.scheduledTime, m.courtId ? courts.find(c => c.id === m.courtId)?.name : undefined)}
                    </span>
                  )}
                  <Badge variant={m.status === 'in_progress' ? 'live' : 'default'}>{m.status === 'in_progress' ? 'Live' : getMatchStageLabel(m, tournament)}</Badge>
                </div>
              </div>
            ))}</div>
          )}
        </Card>
        <Card>
          <CardHeader title="Recent Results" />
          {recent.length === 0 ? <p className="text-sm text-slate-500 dark:text-slate-400 py-4 text-center">No results yet</p> : (
            <div className="space-y-2">{recent.map(m => (
              <div key={m.id} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-50 dark:bg-slate-700/30">
                <div className="text-sm min-w-0">
                  <span className={`font-medium ${m.score.winnerId===m.pair1Id?'text-green-700 dark:text-green-400':'text-slate-600 dark:text-slate-400'}`}>{getPair(m.pair1Id)?.teamName||'?'}</span>
                  <span className="text-slate-400 dark:text-slate-500 mx-1">vs</span>
                  <span className={`font-medium ${m.score.winnerId===m.pair2Id?'text-green-700 dark:text-green-400':'text-slate-600 dark:text-slate-400'}`}>{getPair(m.pair2Id)?.teamName||'?'}</span>
                </div>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 shrink-0 ml-2">{formatMatchScoreLine(m.score.sets)}</span>
              </div>
            ))}</div>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="Quick Actions" />

        {/* Primary: stage-specific next action */}
        <div className="mb-4">
          {(displayStatus === 'setup' || displayStatus === 'registration') && (
            <Button size="lg" className="w-full sm:w-auto" onClick={() => navigate(`/tournament/${tid}/registration`)}>
              <Users size={16} /> {canManageTeams ? 'Register Teams' : 'View Teams'}
            </Button>
          )}
          {displayStatus === 'group_stage' && (
            <Button size="lg" className="w-full sm:w-auto" onClick={() => navigate(`/tournament/${tid}/groups`)}>
              <Grid3X3 size={16} /> {canManageGroups ? 'Manage Group Stage' : canEditScores ? 'Enter Scores' : 'View Group Stage'}
            </Button>
          )}
          {displayStatus === 'knockout' && (
            <Button size="lg" className="w-full sm:w-auto" onClick={() => navigate(`/tournament/${tid}/knockout`)}>
              <Trophy size={16} /> {canManageKnockout ? 'Knockout Bracket' : canEditScores ? 'Enter Scores' : 'View Knockout'}
            </Button>
          )}
          {displayStatus === 'completed' && canShareTournament && (
            <Button size="lg" variant="secondary" className="w-full sm:w-auto" onClick={handleShareSummary}>
              <Share2 size={16} /> Share Results
            </Button>
          )}
        </div>

        {/* Secondary: frequently used tools */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
          <Button variant="secondary" onClick={() => navigate(`/tournament/${tid}/courts`)}>
            <Timer size={14} /> Courts
          </Button>
          <Button variant="secondary" onClick={() => navigate(`/tournament/${tid}/stats`)}>
            <Trophy size={14} /> Stats
          </Button>
          <a
            href={publicLinks?.follow ?? `#/tournament/${tid}/follow`}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl text-sm font-medium border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors"
          >
            <Monitor size={14} /> Follow
          </a>
          {canCreateTournament && (
            <Button variant="secondary" onClick={() => navigate(`/tournament/${tid}/announcements`)}>
              <Megaphone size={14} /> Announce
            </Button>
          )}
        </div>

        {/* Tertiary: utility actions (compact) */}
        <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 dark:border-slate-700">
          {canShareTournament && (
            <>
              <Button variant="ghost" size="sm" onClick={handleCopyLink}>
                <LinkIcon size={13} /> Copy Spectator Link
              </Button>
              <Button variant="ghost" size="sm" onClick={handleShareSummary}>
                <Share2 size={13} /> Share Results
              </Button>
              <Button variant="ghost" size="sm" onClick={() => navigate(`/tournament/${tid}/share`)}>
                <Share2 size={13} /> Share & QR
              </Button>
            </>
          )}
          <Button variant="ghost" size="sm" onClick={() => navigate(`/tournament/${tid}/print`)}>
            <Printer size={13} /> Print Bracket
          </Button>
          {canShareTournament && (
            <>
              <Button variant="ghost" size="sm" onClick={handleExportSchedule}>
                <CalendarClock size={13} /> Export Schedule
              </Button>
              <Button variant="ghost" size="sm" onClick={handleExportCSV}>
                <Download size={13} /> Export CSV
              </Button>
            </>
          )}
          <Button variant="ghost" size="sm" onClick={() => navigate(`/tournament/${tid}/history`)}>
            <History size={13} /> Score History
          </Button>
        </div>
      </Card>
    </div>
  );
}

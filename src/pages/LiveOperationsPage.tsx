import { useMemo } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CircleDot,
  ClipboardCheck,
  Gauge,
  HeartPulse,
  ListChecks,
  Play,
  RefreshCw,
  ShieldAlert,
  Timer,
  Trophy,
  Users,
  Wrench,
} from 'lucide-react';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { Card, CardHeader } from '../components/common/Card';
import { EmptyState } from '../components/common/EmptyState';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { usePermissions } from '../hooks/usePermissions';
import { useCourtStore } from '../stores/courtStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useToastStore } from '../stores/toastStore';
import { useTournamentStore } from '../stores/tournamentStore';
import type { Court, Match, Pair } from '../types';
import { formatCourtStatus, formatMatchSchedule, formatMatchScoreLine, formatTournamentStatus } from '../utils/formatters';
import { ensureArray } from '../utils/firebaseSanitize';
import { deriveTournamentStatus } from '../utils/tournamentProgress';
import { getMatchStageLabel } from '../utils/matchStageLabel';
import { buildTournamentHealthReport, getTournamentHealthRepairPlan, type TournamentHealthIssue } from '../utils/tournamentHealth';

function matchRoute(tournamentId: string, match: Match) {
  return `/tournament/${tournamentId}/${match.stage === 'group' ? 'groups' : 'knockout'}?match=${match.id}`;
}

function comparePlayableMatches(a: Match, b: Match) {
  return (a.scheduledTime || '').localeCompare(b.scheduledTime || '')
    || (a.round || 0) - (b.round || 0)
    || a.createdAt.localeCompare(b.createdAt);
}

function matchLabel(match: Match, pairById: Map<string, Pair>) {
  return `${pairById.get(match.pair1Id)?.teamName || 'Team 1'} vs ${pairById.get(match.pair2Id)?.teamName || 'Team 2'}`;
}

function scoreLine(match: Match) {
  const line = formatMatchScoreLine(ensureArray(match.score.sets));
  return line === 'vs' ? '' : line;
}

function issueVariant(issue: TournamentHealthIssue) {
  if (issue.severity === 'critical') return 'danger';
  if (issue.severity === 'warning') return 'warning';
  return 'info';
}

function StatTile({ label, value, detail, tone }: { label: string; value: string | number; detail: string; tone: string }) {
  return (
    <div className="min-w-0 rounded-lg border border-white/70 bg-white/62 p-3 shadow-sm shadow-slate-950/5 backdrop-blur sm:p-4 dark:border-slate-800/70 dark:bg-slate-900/62">
      <div className={`mb-2 h-1.5 w-10 rounded-full sm:mb-3 sm:w-12 ${tone}`} />
      <div className="text-2xl font-black leading-none text-slate-950 tabular-nums dark:text-slate-100">{value}</div>
      <div className="mt-2 text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500 sm:text-xs dark:text-slate-400">{label}</div>
      <p className="mt-1 text-xs leading-snug text-slate-600 sm:text-sm dark:text-slate-300">{detail}</p>
    </div>
  );
}

function ReadinessRow({ ready, label, detail }: { ready: boolean; label: string; detail: string }) {
  return (
    <div className="flex items-start gap-3 rounded-lg border border-white/70 bg-white/56 p-3 shadow-sm shadow-slate-950/5 backdrop-blur dark:border-slate-800/70 dark:bg-slate-950/30">
      <span className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg ${ready ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/35 dark:text-emerald-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-900/35 dark:text-amber-300'}`}>
        {ready ? <CheckCircle2 size={15} /> : <AlertTriangle size={15} />}
      </span>
      <div className="min-w-0">
        <p className="text-sm font-bold text-slate-950 dark:text-slate-100">{label}</p>
        <p className="mt-0.5 text-xs leading-5 text-slate-600 dark:text-slate-300">{detail}</p>
      </div>
    </div>
  );
}

export function LiveOperationsPage() {
  const { id: tid } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const matchesById = useMatchStore((s) => s.matches);
  const assignCourt = useMatchStore((s) => s.assignCourt);
  const startMatch = useMatchStore((s) => s.startMatch);
  const pairsById = usePairStore((s) => s.pairs);
  const groupsById = useGroupStore((s) => s.groups);
  const courtsById = useCourtStore((s) => s.courts);
  const updateCourtStatus = useCourtStore((s) => s.updateCourtStatus);
  const releaseCourtFromMatch = useCourtStore((s) => s.releaseCourtFromMatch);
  const clearStaleCourtAssignment = useCourtStore((s) => s.clearStaleCourtAssignment);
  const addToast = useToastStore((s) => s.addToast);
  const { canEditScores, canManageCourts } = usePermissions();

  const operationalState = useMemo(() => {
    if (!tid || !tournament) return null;

    const matches = Object.values(matchesById).filter((match) => match.tournamentId === tid);
    const pairs = Object.values(pairsById).filter((pair) => pair.tournamentId === tid && pair.isActive !== false);
    const groups = Object.values(groupsById).filter((group) => group.tournamentId === tid);
    const courts = Object.values(courtsById)
      .filter((court) => court.tournamentId === tid)
      .sort((a, b) => a.name.localeCompare(b.name));
    const pairById = new Map(pairs.map((pair) => [pair.id, pair]));
    const courtById = new Map(courts.map((court) => [court.id, court]));
    const displayStatus = deriveTournamentStatus(tournament, groups, matches, pairs);
    const completedMatches = matches.filter((match) => match.status === 'completed' || match.status === 'forfeit').length;
    const openMatches = matches.filter((match) => match.status === 'scheduled' || match.status === 'in_progress').length;
    const liveMatches = matches
      .filter((match) => match.status === 'in_progress')
      .sort(comparePlayableMatches);
    const nextPlayableMatches = matches
      .filter((match) => match.status === 'scheduled')
      .filter((match) => pairById.has(match.pair1Id) && pairById.has(match.pair2Id))
      .sort(comparePlayableMatches)
      .slice(0, 8);
    const availableCourts = courts.filter((court) => court.status === 'available');
    const maintenanceCourts = courts.filter((court) => court.status === 'maintenance');
    const healthReport = buildTournamentHealthReport({ tournament, pairs, matches, groups, courts });
    const repairPlan = getTournamentHealthRepairPlan(healthReport);
    const blockedIssues = healthReport.issues
      .filter((issue) => issue.severity === 'critical' || issue.severity === 'warning')
      .slice(0, 6);
    const recommendedMatchByCourt = new Map<string, Match>();
    const usedMatchIds = new Set<string>();

    availableCourts.forEach((court) => {
      const assignedMatch = nextPlayableMatches.find((match) => (
        match.courtId === court.id && !usedMatchIds.has(match.id)
      ));
      if (assignedMatch) {
        recommendedMatchByCourt.set(court.id, assignedMatch);
        usedMatchIds.add(assignedMatch.id);
      }
    });

    availableCourts.forEach((court) => {
      if (recommendedMatchByCourt.has(court.id)) return;
      const unassignedMatch = nextPlayableMatches.find((match) => (
        !match.courtId && !usedMatchIds.has(match.id)
      ));
      if (unassignedMatch) {
        recommendedMatchByCourt.set(court.id, unassignedMatch);
        usedMatchIds.add(unassignedMatch.id);
      }
    });

    return {
      matches,
      pairs,
      groups,
      courts,
      pairById,
      courtById,
      displayStatus,
      completedMatches,
      openMatches,
      liveMatches,
      nextPlayableMatches,
      availableCourts,
      maintenanceCourts,
      recommendedMatchByCourt,
      healthReport,
      repairPlan,
      blockedIssues,
    };
  }, [courtsById, groupsById, matchesById, pairsById, tid, tournament]);

  if (!tid || !tournament || !operationalState) return null;

  const {
    matches,
    pairs,
    groups,
    courts,
    pairById,
    courtById,
    displayStatus,
    completedMatches,
    openMatches,
    liveMatches,
    nextPlayableMatches,
    availableCourts,
    maintenanceCourts,
    recommendedMatchByCourt,
    healthReport,
    repairPlan,
    blockedIssues,
  } = operationalState;

  const progress = matches.length > 0 ? Math.round((completedMatches / matches.length) * 100) : 0;
  const checkedInPairs = pairs.filter((pair) => pair.checkedIn).length;
  const uncheckedPairs = pairs.length - checkedInPairs;
  const repairableCourtCount = repairPlan.courtIdsToClear.length;
  const nextRecommendedMatch = nextPlayableMatches[0];
  const assignedRecommendedCourt = nextRecommendedMatch?.courtId ? courtById.get(nextRecommendedMatch.courtId) : undefined;
  const nextRecommendedCourt = nextRecommendedMatch
    ? (assignedRecommendedCourt?.status === 'available' ? assignedRecommendedCourt : undefined) || availableCourts[0]
    : undefined;
  const readiness = [
    {
      ready: pairs.length > 0 && uncheckedPairs === 0,
      label: 'Teams checked in',
      detail: pairs.length === 0 ? 'No teams are registered yet.' : `${checkedInPairs}/${pairs.length} teams are checked in.`,
    },
    {
      ready: courts.length > 0 && availableCourts.length > 0,
      label: 'Courts ready',
      detail: courts.length === 0 ? 'No courts have been configured.' : `${availableCourts.length}/${courts.length} courts are available now.`,
    },
    {
      ready: healthReport.criticalCount === 0,
      label: 'No critical blockers',
      detail: healthReport.criticalCount === 0 ? `${healthReport.warningCount} warning${healthReport.warningCount === 1 ? '' : 's'} to monitor.` : `${healthReport.criticalCount} critical issue${healthReport.criticalCount === 1 ? '' : 's'} need attention.`,
    },
    {
      ready: liveMatches.length > 0 || nextPlayableMatches.length > 0 || (matches.length > 0 && matches.length === completedMatches),
      label: 'Match flow prepared',
      detail: liveMatches.length > 0
        ? `${liveMatches.length} match${liveMatches.length === 1 ? '' : 'es'} live now.`
        : matches.length > 0 && matches.length === completedMatches
          ? 'All scheduled matches are complete.'
          : `${nextPlayableMatches.length} queued match${nextPlayableMatches.length === 1 ? '' : 'es'} ready to start.`,
    },
  ];

  const handleRepairStaleCourts = () => {
    repairPlan.courtIdsToClear.forEach((courtId) => clearStaleCourtAssignment(courtId));
    addToast({
      type: 'success',
      message: `${repairPlan.courtIdsToClear.length} court assignment${repairPlan.courtIdsToClear.length === 1 ? '' : 's'} repaired`,
    });
  };

  const openScoringEntry = (match: Match) => {
    if (match.status === 'scheduled') {
      const assignedCourt = match.courtId ? courtById.get(match.courtId) : undefined;
      const fallbackCourt = !assignedCourt ? availableCourts[0] : undefined;

      if (assignedCourt?.status === 'maintenance') {
        addToast({ type: 'error', message: `${assignedCourt.name} is in maintenance. Move the match before starting.` });
        return;
      }

      if (!assignedCourt && fallbackCourt) {
        assignCourt(match.id, fallbackCourt.id);
      }

      const result = startMatch(match.id);
      if (!result.ok) {
        addToast({ type: 'error', message: result.message });
        return;
      }
      addToast({
        type: 'success',
        message: fallbackCourt ? `Match started on ${fallbackCourt.name}` : 'Match started',
      });
    }

    navigate(matchRoute(tid, match));
  };

  const startMatchOnCourt = (match: Match, court: Court) => {
    if (!canEditScores) return;
    if (court.status !== 'available' && court.currentMatchId !== match.id) {
      addToast({ type: 'error', message: `${court.name} is not available` });
      return;
    }
    if (court.status === 'maintenance') {
      addToast({ type: 'error', message: `${court.name} is in maintenance` });
      return;
    }

    assignCourt(match.id, court.id);
    const result = startMatch(match.id);
    if (!result.ok) {
      addToast({ type: 'error', message: result.message });
      return;
    }

    addToast({ type: 'success', message: `Match started on ${court.name}` });
    navigate(matchRoute(tid, match));
  };

  const releaseCourt = (court: Court, matchId?: string) => {
    const result = releaseCourtFromMatch(court.id, matchId);
    if (!result.ok) {
      addToast({ type: 'error', message: result.message });
      return;
    }
    addToast({ type: 'success', message: `${court.name} released` });
  };

  const setCourtMaintenance = (court: Court) => {
    updateCourtStatus(court.id, 'maintenance');
    addToast({ type: 'success', message: `${court.name} marked for maintenance` });
  };

  const activateCourt = (court: Court) => {
    updateCourtStatus(court.id, 'available');
    addToast({ type: 'success', message: `${court.name} is available` });
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Operations"
        title="Live Event Operations"
        description="Monitor live courts, queued matches, scoring entry points, court readiness, and tournament health from one working console."
        icon={Gauge}
        meta={
          <>
            <HeaderChip>{formatTournamentStatus(displayStatus)}</HeaderChip>
            <HeaderChip>{liveMatches.length} live</HeaderChip>
            <HeaderChip>{availableCourts.length} court{availableCourts.length === 1 ? '' : 's'} ready</HeaderChip>
            <HeaderChip>{healthReport.criticalCount + healthReport.warningCount} health flag{healthReport.criticalCount + healthReport.warningCount === 1 ? '' : 's'}</HeaderChip>
          </>
        }
      />

      <Card>
        <div className="grid gap-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div className="rounded-lg border border-white/70 bg-white/62 p-4 shadow-sm shadow-slate-950/5 backdrop-blur dark:border-slate-800/70 dark:bg-slate-950/30">
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-primary-700 dark:text-primary-300">
              <Gauge size={16} /> Command Center
            </div>
            {repairableCourtCount > 0 ? (
              <>
                <h2 className="mt-2 text-xl font-black text-slate-950 sm:mt-3 sm:text-2xl dark:text-slate-100">Repair stale courts first</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                  {repairableCourtCount} court assignment{repairableCourtCount === 1 ? '' : 's'} can be safely cleared before the next match starts.
                </p>
                {canManageCourts && (
                  <Button className="mt-4 w-full sm:w-auto" variant="secondary" onClick={handleRepairStaleCourts}>
                    <RefreshCw size={15} /> Repair court locks
                  </Button>
                )}
              </>
            ) : liveMatches.length > 0 ? (
              <>
                <h2 className="mt-2 text-xl font-black text-slate-950 sm:mt-3 sm:text-2xl dark:text-slate-100">Keep live scoring moving</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                  {liveMatches.length} match{liveMatches.length === 1 ? '' : 'es'} are live. Continue scoring before starting more courts.
                </p>
                <Button className="mt-4 w-full sm:w-auto" variant="success" onClick={() => navigate(matchRoute(tid, liveMatches[0]))}>
                  <Trophy size={15} /> Continue next live match
                </Button>
              </>
            ) : nextRecommendedMatch && nextRecommendedCourt ? (
              <>
                <h2 className="mt-2 text-xl font-black text-slate-950 sm:mt-3 sm:text-2xl dark:text-slate-100">Start the next match</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                  {matchLabel(nextRecommendedMatch, pairById)} is the top queued match. {nextRecommendedCourt.name} is ready.
                </p>
                {canEditScores && (
                  <Button className="mt-4 w-full sm:w-auto" onClick={() => startMatchOnCourt(nextRecommendedMatch, nextRecommendedCourt)}>
                    <Play size={15} /> Start recommended on {nextRecommendedCourt.name}
                  </Button>
                )}
              </>
            ) : (
              <>
                <h2 className="mt-2 text-xl font-black text-slate-950 sm:mt-3 sm:text-2xl dark:text-slate-100">No immediate action</h2>
                <p className="mt-2 text-sm leading-6 text-slate-600 dark:text-slate-300">
                  The console is waiting for matches to be generated, scheduled, or completed.
                </p>
                <Button className="mt-4 w-full sm:w-auto" variant="secondary" onClick={() => navigate(`/tournament/${tid}/groups`)}>
                  <CalendarClock size={15} /> Review match flow
                </Button>
              </>
            )}
          </div>

          <div>
            <div className="mb-3 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
              <ListChecks size={16} /> Event Readiness
            </div>
            <div className="grid gap-3 md:grid-cols-2">
              {readiness.map((item) => (
                <ReadinessRow key={item.label} ready={item.ready} label={item.label} detail={item.detail} />
              ))}
            </div>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <StatTile
          label="Tournament"
          value={`${progress}%`}
          detail={`${completedMatches}/${matches.length} matches complete`}
          tone="bg-primary-500"
        />
        <StatTile
          label="Open Flow"
          value={openMatches}
          detail={`${nextPlayableMatches.length} next playable in queue`}
          tone="bg-sky-500"
        />
        <StatTile
          label="Teams"
          value={`${checkedInPairs}/${pairs.length}`}
          detail={`${groups.length} group${groups.length === 1 ? '' : 's'} configured`}
          tone="bg-emerald-500"
        />
        <StatTile
          label="Courts"
          value={`${availableCourts.length}/${courts.length}`}
          detail={`${maintenanceCourts.length} in maintenance`}
          tone="bg-amber-500"
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.35fr)_minmax(22rem,0.65fr)]">
        <Card>
          <CardHeader
            title="Live Courts"
            subtitle="Court release and maintenance controls stay close to the current match state."
          />
          {courts.length === 0 ? (
            <EmptyState icon={Timer} title="No courts configured" description="Add courts from tournament setup before event-day operations." />
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">
              {courts.map((court) => {
                const liveMatch = court.currentMatchId
                  ? matchesById[court.currentMatchId]
                  : matches.find((match) => match.courtId === court.id && match.status === 'in_progress');
                const statusVariant = court.status === 'available' ? 'success' : court.status === 'in_use' ? 'live' : 'warning';
                const liveScoreLine = liveMatch ? scoreLine(liveMatch) : '';
                const recommendedMatch = recommendedMatchByCourt.get(court.id);

                return (
                  <div key={court.id} className="rounded-lg border border-slate-200/80 bg-white/62 p-4 dark:border-slate-800 dark:bg-slate-950/30">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 title={court.name} className="truncate text-base font-bold text-slate-950 dark:text-slate-100">{court.name}</h3>
                        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{court.matchesPlayed} match{court.matchesPlayed === 1 ? '' : 'es'} completed here</p>
                      </div>
                      <Badge variant={statusVariant}>{formatCourtStatus(court.status)}</Badge>
                    </div>

                    {liveMatch ? (
                      <div className="mt-4 rounded-lg border border-red-100 bg-red-50/60 p-3 dark:border-red-900/50 dark:bg-red-950/20">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-red-600 dark:text-red-300">
                          <Activity size={14} /> Live Match
                        </div>
                        <div className="mt-1.5 text-sm font-semibold text-slate-950 dark:text-slate-100">
                          {matchLabel(liveMatch, pairById)}
                        </div>
                        {liveScoreLine && <div className="mt-1 font-mono text-xs text-slate-600 dark:text-slate-300">{liveScoreLine}</div>}
                      </div>
                    ) : recommendedMatch && court.status === 'available' ? (
                      <div className="mt-4 rounded-lg border border-sky-100 bg-sky-50/60 p-3 dark:border-sky-900/50 dark:bg-sky-950/20">
                        <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-sky-700 dark:text-sky-300">
                          <CalendarClock size={14} /> Next on this court
                        </div>
                        <div className="mt-1.5 text-sm font-semibold text-slate-950 dark:text-slate-100">
                          {matchLabel(recommendedMatch, pairById)}
                        </div>
                        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
                          <Button variant="secondary" onClick={() => navigate(matchRoute(tid, recommendedMatch))}>
                            Open
                          </Button>
                          {canEditScores && (
                            <Button onClick={() => startMatchOnCourt(recommendedMatch, court)}>
                              <Play size={16} /> Start here
                            </Button>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="mt-4 rounded-lg border border-dashed border-slate-200 bg-white/50 p-3 dark:border-slate-700 dark:bg-slate-900/30">
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-700 dark:text-slate-200">
                          {court.status === 'maintenance' ? <Wrench size={15} className="text-amber-500" /> : <CircleDot size={15} className="text-emerald-500" />}
                          {court.status === 'maintenance' ? 'Maintenance hold' : 'Ready for assignment'}
                        </div>
                      </div>
                    )}

                    {canManageCourts && (
                      <div className="mt-4 grid gap-2 border-t border-slate-200/70 pt-3 sm:flex sm:flex-wrap sm:justify-end dark:border-slate-800">
                        {court.status === 'in_use' && (
                          <Button size="sm" variant="secondary" onClick={() => releaseCourt(court, liveMatch?.id)}>
                            <RefreshCw size={16} /> Release
                          </Button>
                        )}
                        {court.status === 'available' && (
                          <Button size="sm" variant="ghost" onClick={() => setCourtMaintenance(court)}>
                            <Wrench size={16} /> Maintenance
                          </Button>
                        )}
                        {court.status === 'maintenance' && (
                          <Button size="sm" variant="success" onClick={() => activateCourt(court)}>
                            <Play size={16} /> Activate
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Health Blockers"
            subtitle="Critical and warning issues that can slow live operations."
            action={repairPlan.courtIdsToClear.length > 0 && canManageCourts ? (
              <Button size="sm" variant="secondary" onClick={handleRepairStaleCourts}>
                <RefreshCw size={16} /> Repair stale courts
              </Button>
            ) : undefined}
          />
          {blockedIssues.length === 0 ? (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 size={16} /> No blocking health issues
              </div>
              <p className="mt-1 text-sm text-emerald-700/80 dark:text-emerald-200/80">Schedule, courts, teams, and bracket references look operational.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {blockedIssues.map((issue) => (
                <div key={issue.id} className="rounded-lg border border-slate-200 bg-white/62 p-3 dark:border-slate-800 dark:bg-slate-950/30">
                  <div className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-300">
                      {issue.severity === 'critical' ? <ShieldAlert size={16} /> : <AlertTriangle size={16} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-950 dark:text-slate-100">{issue.title}</p>
                        <Badge variant={issueVariant(issue)}>{issue.severity}</Badge>
                      </div>
                      <p className="mt-1 text-sm leading-5 text-slate-600 dark:text-slate-300">{issue.detail}</p>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Card>
          <CardHeader
            title="Next Playable Matches"
            subtitle="Scheduled matches with registered active teams, sorted by time and round."
          />
          {nextPlayableMatches.length === 0 ? (
            <EmptyState icon={ClipboardCheck} title="No playable matches queued" description="Generate or schedule matches to populate the live operations queue." />
          ) : (
            <div className="space-y-3">
              {nextPlayableMatches.map((match) => {
                const court = match.courtId ? courtById.get(match.courtId) : undefined;
                const fallbackCourt = !court ? availableCourts[0] : undefined;
                const scheduleLabel = formatMatchSchedule(match.scheduledTime, court?.name);
                const canStart = canEditScores && (!!court || !!fallbackCourt);
                const startLabel = court ? 'Start scoring' : fallbackCourt ? `Start on ${fallbackCourt.name}` : 'No court ready';

                return (
                  <div key={match.id} className="flex flex-col gap-3 rounded-lg border border-slate-200/80 bg-white/62 p-4 dark:border-slate-800 dark:bg-slate-950/30 md:flex-row md:items-center md:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="info">{getMatchStageLabel(match, tournament)}</Badge>
                        {scheduleLabel && <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">{scheduleLabel}</span>}
                      </div>
                      <p className="mt-2 break-words text-sm font-bold text-slate-950 dark:text-slate-100">{matchLabel(match, pairById)}</p>
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        Round {match.round || 1} · {court ? formatCourtStatus(court.status) : fallbackCourt ? 'Auto-assign available court' : 'Needs court'}
                      </p>
                    </div>
                    <div className="grid shrink-0 grid-cols-2 gap-2 md:flex">
                      <Button variant="secondary" onClick={() => navigate(matchRoute(tid, match))}>
                        <CalendarClock size={16} /> Open
                      </Button>
                      {canEditScores && (
                        <Button onClick={() => openScoringEntry(match)} disabled={!canStart}>
                          <Play size={16} /> {startLabel}
                        </Button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>

        <Card>
          <CardHeader
            title="Quick Scoring"
            subtitle="Jump back into live matches without searching through the bracket or group view."
          />
          {liveMatches.length === 0 ? (
            <EmptyState icon={HeartPulse} title="No matches live" description="Start a queued match to create live scoring entry points." />
          ) : (
            <div className="space-y-3">
              {liveMatches.map((match) => {
                const court = match.courtId ? courtById.get(match.courtId) : undefined;
                const liveScoreLine = scoreLine(match);

                return (
                  <div key={match.id} className="rounded-lg border border-red-100 bg-red-50/50 p-4 dark:border-red-900/50 dark:bg-red-950/20">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge variant="live">Live</Badge>
                          <span className="text-xs font-semibold text-red-600 dark:text-red-300">{formatMatchSchedule(match.scheduledTime, court?.name) || court?.name || 'Court TBD'}</span>
                        </div>
                        <p className="mt-2 break-words text-sm font-bold text-slate-950 dark:text-slate-100">{matchLabel(match, pairById)}</p>
                        {liveScoreLine && <p className="mt-1 font-mono text-xs text-slate-600 dark:text-slate-300">{liveScoreLine}</p>}
                      </div>
                      <Button variant="success" className="w-full sm:w-auto" onClick={() => navigate(matchRoute(tid, match))}>
                        <Trophy size={16} /> Continue scoring
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Card>
      </div>

      <Card>
        <CardHeader title="Tournament Status Summary" subtitle="Event-day counters for organizers making schedule and staffing decisions." />
        <div className="grid gap-4 md:grid-cols-3">
          <div className="rounded-lg border border-slate-200 bg-white/60 p-4 dark:border-slate-800 dark:bg-slate-950/30">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-950 dark:text-slate-100">
              <Users size={16} className="text-primary-600 dark:text-primary-300" /> Teams and groups
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{pairs.length} active teams, {checkedInPairs} checked in, {groups.length} groups.</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white/60 p-4 dark:border-slate-800 dark:bg-slate-950/30">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-950 dark:text-slate-100">
              <Timer size={16} className="text-sky-600 dark:text-sky-300" /> Match flow
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{liveMatches.length} live, {nextPlayableMatches.length} queued, {completedMatches} completed.</p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white/60 p-4 dark:border-slate-800 dark:bg-slate-950/30">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-950 dark:text-slate-100">
              <Activity size={16} className="text-amber-600 dark:text-amber-300" /> Operations health
            </div>
            <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">{healthReport.criticalCount} critical, {healthReport.warningCount} warnings, {healthReport.repairableCount} repairable.</p>
          </div>
        </div>
      </Card>
    </div>
  );
}

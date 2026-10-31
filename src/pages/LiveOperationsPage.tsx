import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  CircleDot,
  ClipboardCheck,
  Play,
  RefreshCw,
  ShieldAlert,
  Timer,
  Trophy,
  UserMinus,
  Wrench,
} from 'lucide-react';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { buttonClasses } from '../components/common/buttonStyles';
import { EmptyState } from '../components/common/EmptyState';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { AccordionSection, OverflowMenu, PageContainer, SectionCard, type OverflowItem } from '../components/layout/index';
import { AssignCourtSheet } from '../components/game-day/AssignCourtSheet';
import { WithdrawTeamSheet } from '../components/game-day/WithdrawTeamSheet';
import { useNow } from '../hooks/useNow';
import { usePermissions } from '../hooks/usePermissions';
import { useCourtStore } from '../stores/courtStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useToastStore } from '../stores/toastStore';
import { useTournamentStore } from '../stores/tournamentStore';
import type { Court, Match, Pair } from '../types';
import { formatCourtStatus, formatMatchSchedule, formatMatchScoreLine } from '../utils/formatters';
import { ensureArray } from '../utils/firebaseSanitize';
import { getMatchStageLabel } from '../utils/matchStageLabel';
import { buildTournamentHealthReport, getTournamentHealthRepairPlan, hasNoScoreEntered, type TournamentHealthIssue } from '../utils/tournamentHealth';
import { getBusyPairIds, getClaimedGroupCourtIds, resolveMatchCourtId } from '../utils/tournamentActions';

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

const COURT_TONE: Record<Court['status'], string> = {
  available: 'border-slate-200 bg-white',
  in_use: 'border-red-200 bg-red-50/40',
  maintenance: 'border-amber-200 bg-amber-50/50',
};

export function LiveOperationsPage() {
  const { id: tid } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const matchesById = useMatchStore((s) => s.matches);
  const assignCourt = useMatchStore((s) => s.assignCourt);
  const startMatch = useMatchStore((s) => s.startMatch);
  const unstartMatch = useMatchStore((s) => s.unstartMatch);
  const pairsById = usePairStore((s) => s.pairs);
  const groupsById = useGroupStore((s) => s.groups);
  const courtsById = useCourtStore((s) => s.courts);
  const updateCourtStatus = useCourtStore((s) => s.updateCourtStatus);
  const releaseCourtFromMatch = useCourtStore((s) => s.releaseCourtFromMatch);
  const clearStaleCourtAssignment = useCourtStore((s) => s.clearStaleCourtAssignment);
  const addToast = useToastStore((s) => s.addToast);
  const { canEditScores, canManageCourts, canManageTeams } = usePermissions();
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [assignMatchId, setAssignMatchId] = useState<string | null>(null);
  // Refreshes the health check so a live match nobody scored turns up after 45 min without any data change.
  const now = useNow(60_000);

  const withdrawFromUrl = searchParams.get('action') === 'withdraw';
  const withdrawSheetOpen = canManageTeams && (withdrawOpen || withdrawFromUrl);

  const closeWithdraw = () => {
    setWithdrawOpen(false);
    if (withdrawFromUrl) {
      const next = new URLSearchParams(searchParams);
      next.delete('action');
      setSearchParams(next, { replace: true });
    }
  };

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
    const liveMatches = matches
      .filter((match) => match.status === 'in_progress')
      .sort(comparePlayableMatches);
    // Recommendations read the whole queue; only the "Next up" list is cut to 8.
    const playableMatches = matches
      .filter((match) => match.status === 'scheduled')
      .filter((match) => pairById.has(match.pair1Id) && pairById.has(match.pair2Id))
      .sort(comparePlayableMatches);
    const nextPlayableMatches = playableMatches.slice(0, 8);
    const busyPairIds = getBusyPairIds(liveMatches);
    // A court id without a court record (deleted in Settings) counts as unassigned.
    const courtIdOf = (match: Match) => resolveMatchCourtId(match, courtById, groupsById);
    const availableCourts = courts.filter((court) => court.status === 'available');
    const healthReport = buildTournamentHealthReport({ tournament, pairs, matches, groups, courts, now });
    const repairPlan = getTournamentHealthRepairPlan(healthReport);
    const blockedIssues = healthReport.issues
      .filter((issue) => issue.severity === 'critical' || issue.severity === 'warning')
      .slice(0, 6);
    const recommendedMatchByCourt = new Map<string, Match>();
    // Teams already recommended count as busy too, so two free courts never get the same team.
    const takenPairIds = new Set(busyPairIds);
    const isFree = (match: Match) => !takenPairIds.has(match.pair1Id) && !takenPairIds.has(match.pair2Id);
    const recommend = (court: Court, match: Match) => {
      recommendedMatchByCourt.set(court.id, match);
      takenPairIds.add(match.pair1Id);
      takenPairIds.add(match.pair2Id);
    };

    availableCourts.forEach((court) => {
      const assignedMatch = playableMatches.find((match) => courtIdOf(match) === court.id && isFree(match));
      if (assignedMatch) recommend(court, assignedMatch);
    });

    // Unassigned matches fill the remaining free courts, but not a court a group still playing owns.
    const claimedCourtIds = getClaimedGroupCourtIds(matches, groupsById);
    availableCourts.forEach((court) => {
      if (recommendedMatchByCourt.has(court.id) || claimedCourtIds.has(court.id)) return;
      const unassignedMatch = playableMatches.find((match) => !courtIdOf(match) && isFree(match));
      if (unassignedMatch) recommend(court, unassignedMatch);
    });

    return {
      matches,
      courts,
      pairById,
      courtById,
      liveMatches,
      playableMatches,
      nextPlayableMatches,
      busyPairIds,
      availableCourts,
      recommendedMatchByCourt,
      healthReport,
      repairPlan,
      blockedIssues,
    };
  }, [courtsById, groupsById, matchesById, pairsById, tid, tournament, now]);

  if (!tid || !tournament || !operationalState) return null;

  const {
    matches,
    courts,
    pairById,
    courtById,
    liveMatches,
    playableMatches,
    nextPlayableMatches,
    busyPairIds,
    availableCourts,
    recommendedMatchByCourt,
    healthReport,
    repairPlan,
    blockedIssues,
  } = operationalState;

  const repairableCourtCount = repairPlan.courtIdsToClear.length;
  const issueCount = healthReport.criticalCount + healthReport.warningCount;
  const attentionStatus = healthReport.criticalCount > 0 ? 'problem' : issueCount > 0 || repairableCourtCount > 0 ? 'attention' : 'ok';
  const attentionSummary = blockedIssues.length === 0 && repairableCourtCount === 0
    ? 'All checks pass'
    : `${issueCount} issue${issueCount === 1 ? '' : 's'}${repairableCourtCount > 0 ? ` · ${repairableCourtCount} repairable` : ''}`;

  const courtLiveMatch = (court: Court) => {
    const candidate = court.currentMatchId
      ? matchesById[court.currentMatchId]
      : matches.find((match) => match.courtId === court.id && match.status === 'in_progress');
    return candidate?.status === 'in_progress' ? candidate : undefined;
  };
  const shownLiveIds = new Set(courts.map((court) => courtLiveMatch(court)?.id).filter(Boolean));
  const liveWithoutCourt = liveMatches.filter((match) => !shownLiveIds.has(match.id));
  const assignMatch = assignMatchId ? matchesById[assignMatchId] : undefined;

  const handleRepairStaleCourts = () => {
    repairPlan.courtIdsToClear.forEach((courtId) => clearStaleCourtAssignment(courtId));
    addToast({
      type: 'success',
      message: `${repairPlan.courtIdsToClear.length} court assignment${repairPlan.courtIdsToClear.length === 1 ? '' : 's'} repaired`,
    });
  };

  // Where Start puts a queued match: its own court; else its group's court while that is free; else a free
  // court no other group still playing owns. Anything else goes through the court picker, never silently.
  const planStart = (match: Match): { court: Court; assign: boolean } | 'pick' | null => {
    const ownCourt = match.courtId ? courtById.get(match.courtId) : undefined;
    if (ownCourt) return { court: ownCourt, assign: false };
    const groupCourtId = resolveMatchCourtId(match, courtById, groupsById);
    const groupCourt = groupCourtId ? courtById.get(groupCourtId) : undefined;
    if (groupCourt) return groupCourt.status === 'available' ? { court: groupCourt, assign: true } : 'pick';
    const claimedCourtIds = getClaimedGroupCourtIds(matches, groupsById, match.groupId);
    const freeCourt = availableCourts.find((court) => !claimedCourtIds.has(court.id));
    if (freeCourt) return { court: freeCourt, assign: true };
    return availableCourts.length > 0 ? 'pick' : null;
  };
  const isTeamBusy = (match: Match) => busyPairIds.has(match.pair1Id) || busyPairIds.has(match.pair2Id);

  const openScoringEntry = (match: Match) => {
    if (match.status === 'scheduled') {
      if (isTeamBusy(match)) {
        addToast({ type: 'error', message: 'A team in this match is still on court.' });
        return;
      }
      const plan = planStart(match);
      if (plan === 'pick') {
        setAssignMatchId(match.id);
        return;
      }
      // A court problem never blocks score entry: with no free court, or a court in maintenance, the match still
      // starts (the court record is left alone) and the organiser can move it to another court afterwards.
      if (plan && plan.assign && plan.court.status !== 'maintenance') assignCourt(match.id, plan.court.id);

      const result = startMatch(match.id);
      if (!result.ok) {
        addToast({ type: 'error', message: result.message });
        return;
      }
      addToast({
        type: 'success',
        message: plan && plan.assign && plan.court.status !== 'maintenance' ? `Match started on ${plan.court.name}` : 'Match started',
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
    assignCourt(match.id, court.id);
    const result = startMatch(match.id);
    if (!result.ok) {
      addToast({ type: 'error', message: result.message });
      return;
    }

    addToast({ type: 'success', message: `Match started on ${court.name}` });
    navigate(matchRoute(tid, match));
  };

  // The score entry was opened (or Start tapped) and nothing was played: back to not started, court and teams free.
  const putBackLiveMatch = (match: Match) => {
    if (!canEditScores) return;
    const result = unstartMatch(match.id);
    addToast(result.ok
      ? { type: 'info', message: 'Match put back to not started. Its court is free again.' }
      : { type: 'error', message: result.message });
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

  const assignMatchToCourt = (court: Court) => {
    if (!assignMatch) return;
    assignCourt(assignMatch.id, court.id);
    addToast({ type: 'success', message: `${matchLabel(assignMatch, pairById)} assigned to ${court.name}` });
    setAssignMatchId(null);
  };

  const courtMenuItems = (court: Court, liveMatch?: Match): OverflowItem[] => [
    { key: 'release', label: 'Release court', icon: RefreshCw, onSelect: () => releaseCourt(court, liveMatch?.id), hidden: court.status !== 'in_use' },
    { key: 'maintenance', label: 'Mark for maintenance', icon: Wrench, onSelect: () => setCourtMaintenance(court), hidden: court.status !== 'available' },
    { key: 'activate', label: 'Activate court', icon: Play, onSelect: () => activateCourt(court), hidden: court.status !== 'maintenance' },
  ];

  return (
    <PageContainer>
      <PageHeader
        title="Live"
        description="Courts, the match queue and anything blocking play, in one place."
        meta={
          <>
            <HeaderChip>{liveMatches.length} live</HeaderChip>
            <HeaderChip>{availableCourts.length} court{availableCourts.length === 1 ? '' : 's'} ready</HeaderChip>
            <HeaderChip>{playableMatches.length} queued</HeaderChip>
          </>
        }
        actions={(canManageTeams || canManageCourts) ? (
          <>
            {canManageTeams && (
              <Button variant="secondary" onClick={() => setWithdrawOpen(true)}>
                <UserMinus size={16} aria-hidden="true" /> Walkover / withdraw
              </Button>
            )}
            {canManageCourts && (
              <Link to={`/tournament/${tid}/courts`} className={buttonClasses('secondary', 'md')}>
                <CalendarClock size={16} aria-hidden="true" /> Schedule
              </Link>
            )}
          </>
        ) : undefined}
      />

      <div className="grid gap-4 sm:gap-6 lg:grid-cols-12 lg:items-start">
        <div className="space-y-4 sm:space-y-6 lg:col-span-8">
          <SectionCard title="Courts" description="Start, continue and release matches from the court they are on.">
            {courts.length === 0 && liveWithoutCourt.length === 0 ? (
              <EmptyState icon={Timer} title="No courts configured" description="Add courts in Settings before event-day operations." />
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {liveWithoutCourt.map((match) => {
                  const line = scoreLine(match);
                  return (
                    <div key={match.id} className="flex flex-col rounded-xl border border-red-200 bg-red-50/40 p-4">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h4 className="truncate text-base font-bold text-slate-950">No court assigned</h4>
                          <p className="type-caption mt-0.5">Live match without a court</p>
                        </div>
                        <Badge variant="live">Live</Badge>
                      </div>
                      <div className="mt-3 flex-1">
                        <p className="break-words text-sm font-semibold text-slate-950">{matchLabel(match, pairById)}</p>
                        {line && <p className="mt-1 font-mono text-xs text-slate-600">{line}</p>}
                      </div>
                      <Button size="lg" variant={canEditScores ? 'success' : 'secondary'} className="mt-3 w-full" onClick={() => navigate(matchRoute(tid, match))}>
                        <Trophy size={16} aria-hidden="true" /> {canEditScores ? 'Continue scoring' : 'View match'}
                      </Button>
                      {canEditScores && hasNoScoreEntered(match) && (
                        <Button variant="secondary" className="mt-2 w-full" onClick={() => putBackLiveMatch(match)}>
                          <RefreshCw size={16} aria-hidden="true" /> Put back to not started
                        </Button>
                      )}
                    </div>
                  );
                })}
                {courts.map((court) => {
                  const liveMatch = courtLiveMatch(court);
                  const statusVariant = court.status === 'available' ? 'success' : court.status === 'in_use' ? 'live' : 'warning';
                  const liveScoreLine = liveMatch ? scoreLine(liveMatch) : '';
                  const recommendedMatch = recommendedMatchByCourt.get(court.id);
                  const menuItems = canManageCourts ? courtMenuItems(court, liveMatch) : [];

                  return (
                    <div key={court.id} className={`flex flex-col rounded-xl border p-4 ${COURT_TONE[court.status]}`}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <h4 title={court.name} className="truncate text-base font-bold text-slate-950">{court.name}</h4>
                          <p className="type-caption mt-0.5">{court.matchesPlayed} match{court.matchesPlayed === 1 ? '' : 'es'} completed here</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <Badge variant={statusVariant}>{formatCourtStatus(court.status)}</Badge>
                          <OverflowMenu items={menuItems} label={`${court.name} actions`} />
                        </div>
                      </div>

                      <div className="mt-3 flex flex-1 flex-col">
                        {liveMatch ? (
                          <>
                            <div className="flex-1">
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-red-700">
                                <Activity size={14} aria-hidden="true" /> Live match
                              </div>
                              <p className="mt-1.5 break-words text-sm font-semibold text-slate-950">{matchLabel(liveMatch, pairById)}</p>
                              {liveScoreLine && <p className="mt-1 font-mono text-xs text-slate-600">{liveScoreLine}</p>}
                            </div>
                            <Button size="lg" variant={canEditScores ? 'success' : 'secondary'} className="mt-3 w-full" onClick={() => navigate(matchRoute(tid, liveMatch))}>
                              <Trophy size={16} aria-hidden="true" /> {canEditScores ? 'Continue scoring' : 'View match'}
                            </Button>
                      {canEditScores && hasNoScoreEntered(liveMatch) && (
                        <Button variant="secondary" className="mt-2 w-full" onClick={() => putBackLiveMatch(liveMatch)}>
                          <RefreshCw size={16} aria-hidden="true" /> Put back to not started
                        </Button>
                      )}
                          </>
                        ) : recommendedMatch && court.status === 'available' ? (
                          <>
                            <div className="flex-1">
                              <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-sky-700">
                                <CalendarClock size={14} aria-hidden="true" /> Next on this court
                              </div>
                              <p className="mt-1.5 break-words text-sm font-semibold text-slate-950">{matchLabel(recommendedMatch, pairById)}</p>
                            </div>
                            <div className="mt-3 grid grid-cols-2 gap-2">
                              {canEditScores ? (
                                <Button size="lg" className="col-span-2" onClick={() => startMatchOnCourt(recommendedMatch, court)}>
                                  <Play size={16} aria-hidden="true" /> Start here
                                </Button>
                              ) : null}
                              <Button variant="secondary" className="col-span-2" onClick={() => navigate(matchRoute(tid, recommendedMatch))}>
                                Open
                              </Button>
                            </div>
                          </>
                        ) : (
                          <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 bg-white/70 px-3 py-3 text-sm font-semibold text-slate-700">
                            {court.status === 'maintenance'
                              ? <Wrench size={16} className="text-amber-600" aria-hidden="true" />
                              : <CircleDot size={16} className={court.status === 'in_use' ? 'text-red-600' : 'text-emerald-600'} aria-hidden="true" />}
                            {court.status === 'maintenance' ? 'Maintenance hold' : court.status === 'in_use' ? 'In use, no live match' : 'Ready for assignment'}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </SectionCard>
        </div>

        <div className="space-y-4 sm:space-y-6 lg:col-span-4">
          <SectionCard title="Next up" description="Scheduled matches with registered teams, by time and round.">
            {nextPlayableMatches.length === 0 ? (
              <EmptyState icon={ClipboardCheck} title="No playable matches queued" description="Generate or schedule matches to fill the queue." />
            ) : (
              <ul className="space-y-3">
                {nextPlayableMatches.map((match) => {
                  const resolvedCourtId = resolveMatchCourtId(match, courtById, groupsById);
                  const court = resolvedCourtId ? courtById.get(resolvedCourtId) : undefined;
                  const teamBusy = isTeamBusy(match);
                  const plan = planStart(match);
                  const scheduleLabel = formatMatchSchedule(match.scheduledTime, court?.name);
                  const canStart = canEditScores && !teamBusy;
                  const startLabel = teamBusy
                    ? 'Team still on court'
                    : plan === 'pick' ? 'Choose court'
                    : !plan ? 'Start without a court'
                    : plan.assign ? `Start on ${plan.court.name}` : 'Start scoring';
                  // Only a court record the match itself points at counts: a deleted court's id is unassigned.
                  const canAssign = canManageCourts && !(match.courtId && courtById.has(match.courtId));

                  return (
                    <li key={match.id} className="rounded-lg border border-slate-200 bg-white p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="info">{getMatchStageLabel(match, tournament)}</Badge>
                        {scheduleLabel && <span className="type-caption font-semibold">{scheduleLabel}</span>}
                      </div>
                      <p className="mt-2 break-words text-sm font-bold text-slate-950">{matchLabel(match, pairById)}</p>
                      <p className="type-caption mt-1">
                        Round {match.round || 1} · {court ? formatCourtStatus(court.status) : plan && plan !== 'pick' ? 'Auto-assign available court' : 'Needs court'}
                      </p>
                      <div className="mt-3 grid grid-cols-2 gap-2">
                        {canEditScores && (
                          <Button size="lg" className="col-span-2" onClick={() => openScoringEntry(match)} disabled={!canStart}>
                            <Play size={16} aria-hidden="true" /> {startLabel}
                          </Button>
                        )}
                        <Button variant="secondary" className={canAssign ? '' : 'col-span-2'} onClick={() => navigate(matchRoute(tid, match))}>
                          <CalendarClock size={16} aria-hidden="true" /> Open
                        </Button>
                        {canAssign && (
                          <Button variant="secondary" onClick={() => setAssignMatchId(match.id)}>
                            Assign court
                          </Button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </SectionCard>

          <AccordionSection
            id="live-attention"
            title="Needs attention"
            summary={attentionSummary}
            status={attentionStatus}
            defaultOpen={blockedIssues.length > 0 || repairableCourtCount > 0}
          >
            {blockedIssues.length === 0 ? (
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-700">
                <CheckCircle2 size={16} aria-hidden="true" /> No blocking issues. Schedule, courts and teams look good.
              </div>
            ) : (
              <ul className="space-y-3">
                {blockedIssues.map((issue) => (
                  <li key={issue.id} className="flex items-start gap-3">
                    <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                      {issue.severity === 'critical' ? <ShieldAlert size={16} aria-hidden="true" /> : <AlertTriangle size={16} aria-hidden="true" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-bold text-slate-950">{issue.title}</p>
                        <Badge variant={issueVariant(issue)}>{issue.severity}</Badge>
                      </div>
                      <p className="type-body mt-1">{issue.detail}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {repairableCourtCount > 0 && canManageCourts && (
              <Button variant="secondary" className="w-full sm:w-auto" onClick={handleRepairStaleCourts}>
                <RefreshCw size={16} aria-hidden="true" /> Repair stale courts
              </Button>
            )}
          </AccordionSection>
        </div>
      </div>

      <WithdrawTeamSheet tournamentId={tid} isOpen={withdrawSheetOpen} onClose={closeWithdraw} />
      <AssignCourtSheet
        isOpen={!!assignMatch}
        onClose={() => setAssignMatchId(null)}
        matchLabel={assignMatch ? matchLabel(assignMatch, pairById) : ''}
        courts={availableCourts}
        onAssign={assignMatchToCourt}
      />
    </PageContainer>
  );
}

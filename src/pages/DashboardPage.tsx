import { Link, useNavigate, useParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import { useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { Badge } from '../components/common/Badge';
import { Button } from '../components/common/Button';
import { buttonClasses } from '../components/common/buttonStyles';
import { PageHeader } from '../components/common/PageHeader';
import { ActionRow } from '../components/common/ActionRow';
import { PageContainer, SectionCard, StatTile } from '../components/layout/index';
import { PaymentsStrip, RegistrationStatusStrip } from '../components/summary';
import {
  CourtsStrip,
  NeedsAttention,
  NextUpList,
  NowCard,
  QuickActions,
  RecentResultsList,
  getActiveTournamentMatches,
  matchRoute,
  stagePathFor,
  statusBadgeVariant,
  type AttentionItem,
  type QuickAction,
  type TodayCourt,
  type TodayMatch,
} from '../components/today';
import { countPendingRequests } from '../components/teams/requestCounts';
import { Monitor, Share2, Megaphone, UserMinus, Timer, Trophy, ArrowRight } from 'lucide-react';
import { useShareLinks } from '../hooks/useShareLinks';
import { formatMatchSchedule, formatMatchScoreLine, formatTournamentStatus } from '../utils/formatters';
import { useConflictDetection } from '../hooks/useConflictDetection';
import { ConflictBanner } from '../components/ConflictBanner';
import { AnnouncementBanner } from '../components/AnnouncementBanner';
import { exportTournamentSummaryText, shareText } from '../utils/printExport';
import { useToastStore } from '../stores/toastStore';
import { ParentDashboardView } from '../components/ParentDashboardView';
import { VenueMap } from '../components/VenueMap';
import { WinnerPodium } from '../components/WinnerPodium';
import { getTournamentPlacementSummary } from '../utils/tournamentPlacements';
import { getMatchStageLabel } from '../utils/matchStageLabel';
import { getKnockoutProgress } from '../utils/knockoutProgress';
import { deriveTournamentStatus } from '../utils/tournamentProgress';
import { progressPercent } from '../components/spectator/progress';
import { ensureArray } from '../utils/firebaseSanitize';
import { usePermissions } from '../hooks/usePermissions';
import { buildTournamentHealthReport, getTournamentHealthRepairPlan } from '../utils/tournamentHealth';
import { phaseOf } from '../navigation/phase';
import { getBusyPairIds, getClaimedGroupCourtIds, resolveMatchCourtId } from '../utils/tournamentActions';
import type { Match } from '../types';

const COURT_RELATED_HEALTH = /^(court_|match_missing_court)/;

export function DashboardPage() {
  const { id: tid } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const { getMatchesByTournament, getMatch, assignCourt, startMatch } = useMatchStore();
  const { getPairsByTournament, getPair } = usePairStore();
  const { getGroupsByTournament } = useGroupStore();
  const { getCourtsByTournament } = useCourtStore();
  const clearStaleCourtAssignment = useCourtStore((s) => s.clearStaleCourtAssignment);
  // Reads only: Layout's registration subscription already keeps this store current. A number, so the page
  // re-renders only when the count changes.
  const pendingRequests = useRegistrationRequestStore((s) => countPendingRequests(s.requests, new Set([tid ?? ''])));

  const { conflicts, resolveConflict, dismissConflict } = useConflictDetection(tid || '');
  const addToast = useToastStore((s) => s.addToast);
  const { links: publicLinks } = useShareLinks(tid);
  const {
    canManageTeams, canManageGroups, canManageKnockout, canManageCourts, canEditScores,
    canShareTournament, canPostAnnouncements,
  } = usePermissions();

  if (!tid || !tournament) return null;

  // ── Tourny Style: show parent dashboard overview ──
  if (tournament.tournyStyleEnabled && tournament.childTournamentIds?.length) {
    return <ParentDashboardView tournament={tournament} />;
  }

  const groups = getGroupsByTournament(tid);
  const courts = [...getCourtsByTournament(tid)].sort((a, b) => a.name.localeCompare(b.name));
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

  const handleRepairHealth = () => {
    if (healthRepairPlan.courtIdsToClear.length === 0) return;
    healthRepairPlan.courtIdsToClear.forEach((courtId) => clearStaleCourtAssignment(courtId));
    addToast({
      type: 'success',
      message: `${healthRepairPlan.courtIdsToClear.length} stale court assignment${healthRepairPlan.courtIdsToClear.length === 1 ? '' : 's'} repaired`,
    });
  };

  const allM = getActiveTournamentMatches(tournament, groups, allTournamentMatches);
  const placementSummary = getTournamentPlacementSummary(tournament, allTournamentMatches, pairNames);
  const knockoutProgress = getKnockoutProgress(tournament, allTournamentMatches);
  const displayStatus = deriveTournamentStatus(tournament, groups, allTournamentMatches, pairs);
  const phase = phaseOf(displayStatus);
  const totalMatches = allM.length;
  const completedMatches = allM.filter((m) => m.status === 'completed' || m.status === 'forfeit').length;
  const checkedInCount = pairs.filter((pair) => pair.checkedIn).length;
  const groupsById = Object.fromEntries(groups.map((group) => [group.id, group]));
  const courtById = new Map(courts.map((court) => [court.id, court]));
  // A court id with no court record (deleted in Settings) still needs a court.
  const unscheduledMatches = allM.filter((m) => m.status === 'scheduled' && (!m.scheduledTime || !resolveMatchCourtId(m, courtById, groupsById))).length;
  const shownCompletedMatches = displayStatus === 'completed' ? totalMatches : completedMatches;
  const pct = displayStatus === 'completed'
    ? 100
    : progressPercent(completedMatches, totalMatches);

  const liveMatches = displayStatus === 'completed'
    ? []
    : allM.filter((m) => m.status === 'in_progress');
  const queued = displayStatus === 'completed'
    ? []
    : allM
        .filter((m) => m.status === 'scheduled')
        .sort((a, b) => (a.scheduledTime || '').localeCompare(b.scheduledTime || '') || (a.round || 0) - (b.round || 0));
  const recent = allM
    .filter((m) => m.status === 'completed' || m.status === 'forfeit')
    .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''))
    .slice(0, 5);
  const activeCourts = courts.filter((court) => court.status !== 'maintenance').length;
  const minimumTeams = tournament.format === 'single_elimination' ? 2 : 4;

  const name1 = (m: Match) => getPair(m.pair1Id)?.teamName || '?';
  const name2 = (m: Match) => getPair(m.pair2Id)?.teamName || '?';
  const courtName = (courtId?: string) => (courtId ? courts.find((court) => court.id === courtId)?.name : undefined);
  const toTodayMatch = (m: Match): TodayMatch => {
    const line = formatMatchScoreLine(ensureArray(m.score.sets));
    return {
      id: m.id,
      team1: name1(m),
      team2: name2(m),
      courtName: courtName(m.courtId),
      scoreLine: line === 'vs' ? undefined : line,
      meta: [getMatchStageLabel(m, tournament), formatMatchSchedule(m.scheduledTime, courtName(m.courtId))].filter(Boolean).join(' · '),
      to: m.status === 'in_progress' ? matchRoute(tid, m) : stagePathFor(tid, m),
    };
  };

  const stageKey = displayStatus === 'knockout' || tournament.format === 'single_elimination' ? 'knockout' : 'groups';
  const stageTo = `/tournament/${tid}/${stageKey}`;
  const stageLabel = stageKey === 'knockout' ? 'Knockout' : 'Groups';
  const liveTo = `/tournament/${tid}/operations`;
  const registrationTo = `/tournament/${tid}/registration`;

  // "Start on Court n" (same commands Live uses; only for roles that may score): the first queued match whose
  // teams are both off court and whose own court (or group's court) is free; an unassigned match takes a free
  // court no other group still playing owns. A match is never moved off the court it belongs to.
  const startPick = (() => {
    const busyPairIds = getBusyPairIds(liveMatches);
    const claimedCourtIds = getClaimedGroupCourtIds(allM, groupsById);
    for (const match of queued) {
      if (!match.pair1Id || !match.pair2Id || busyPairIds.has(match.pair1Id) || busyPairIds.has(match.pair2Id)) continue;
      const courtId = resolveMatchCourtId(match, courtById, groupsById);
      const court = courtId
        ? courtById.get(courtId)
        : courts.find((candidate) => candidate.status === 'available' && !claimedCourtIds.has(candidate.id));
      if (court?.status === 'available') return { match, court };
    }
    return undefined;
  })();
  const nextPlayable = startPick?.match ?? queued.find((m) => m.pair1Id && m.pair2Id);
  const startCourt = startPick?.court;
  const handleStartNext = () => {
    if (!nextPlayable || !startCourt || !canEditScores) return;
    if (nextPlayable.courtId !== startCourt.id) assignCourt(nextPlayable.id, startCourt.id);
    const result = startMatch(nextPlayable.id);
    if (!result.ok) {
      addToast({ type: 'error', message: result.message });
      return;
    }
    addToast({ type: 'success', message: `Match started on ${startCourt.name}` });
    navigate(matchRoute(tid, nextPlayable));
  };

  const courtRows: TodayCourt[] = courts.map((court) => {
    const current = court.currentMatchId ? getMatch(court.currentMatchId) : allM.find((m) => m.courtId === court.id && m.status === 'in_progress');
    const playing = !!current && current.status === 'in_progress';
    return {
      id: court.id,
      name: court.name,
      state: court.status === 'maintenance' ? 'maintenance' : playing || court.status === 'in_use' ? 'in_use' : 'free',
      matchLine: playing && current ? `${name1(current)} vs ${name2(current)}` : undefined,
    };
  });

  // ── Needs attention: only what is failing (blocker checklist + readiness + health), critical first ──
  const attention: AttentionItem[] = [];
  healthReport.issues
    .filter((issue) => issue.severity !== 'info')
    .slice(0, 5)
    .forEach((issue) => attention.push({
      id: `health-${issue.id}`,
      severity: issue.severity === 'critical' ? 'critical' : 'warning',
      title: issue.title,
      detail: issue.detail,
      repairable: !!issue.repairAction,
      to: canManageCourts && COURT_RELATED_HEALTH.test(issue.type) ? liveTo : undefined,
    }));
  if (phase === 'prep' && pairs.length < minimumTeams) {
    const missing = minimumTeams - pairs.length;
    attention.push({
      id: 'teams',
      severity: 'warning',
      title: `${missing} more team${missing === 1 ? '' : 's'} recommended`,
      detail: `${pairs.length} registered, ${minimumTeams} needed to start`,
      to: registrationTo,
    });
  }
  if (phase !== 'done' && courts.length > 0 && activeCourts === 0) {
    attention.push({ id: 'courts', severity: 'critical', title: 'No usable courts', detail: 'Every court is in maintenance', to: `/tournament/${tid}/courts` });
  } else if (phase !== 'done' && courts.length === 0) {
    attention.push({ id: 'courts', severity: 'warning', title: 'No courts configured', to: `/tournament/${tid}/courts` });
  }
  if (phase !== 'done' && unscheduledMatches > 0) {
    attention.push({
      id: 'schedule',
      severity: 'warning',
      title: `${unscheduledMatches} match${unscheduledMatches === 1 ? '' : 'es'} need a court or time`,
      to: `/tournament/${tid}/courts`,
    });
  }
  if (phase !== 'done' && pairs.length > 0 && checkedInCount < pairs.length) {
    const missing = pairs.length - checkedInCount;
    attention.push({
      id: 'check-in',
      severity: 'warning',
      title: `${missing} unconfirmed check-in${missing === 1 ? '' : 's'}`,
      to: registrationTo,
    });
  }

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

  const quickActions: QuickAction[] = [
    ...(canPostAnnouncements ? [{ key: 'announce', label: 'Announce', icon: Megaphone, to: `/tournament/${tid}/announcements` }] : []),
    ...(canManageTeams ? [{ key: 'withdraw', label: 'Walkover / withdraw', icon: UserMinus, to: `${liveTo}?action=withdraw` }] : []),
    { key: 'courts', label: 'Courts', icon: Timer, to: `/tournament/${tid}/courts` },
    { key: 'stats', label: 'Stats', icon: Trophy, to: `/tournament/${tid}/stats` },
  ];

  const canProceed = tournament.format === 'single_elimination' ? canManageKnockout : canManageGroups;
  const readyToProceed = phase === 'prep' && pairs.length >= minimumTeams && canProceed;
  const showPodium = placementSummary.complete && placementSummary.placements.length > 0;

  const header = (
    <PageHeader
      title={tournament.name}
      status={
        <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
          <Badge variant={statusBadgeVariant(displayStatus)}>{formatTournamentStatus(displayStatus)}</Badge>
          {tournament.venue && <span className="type-body">{tournament.venue}</span>}
        </span>
      }
      actions={
        <ActionRow align="end" data-testid="dashboard-share-actions">
          <a
            href={publicLinks?.follow ?? `#/tournament/${tid}/follow`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClasses('primary', 'md')}
          >
            <Monitor size={16} aria-hidden="true" /> Spectator view
          </a>
          {canShareTournament && (
            <Link to={`/tournament/${tid}/share`} className={buttonClasses('secondary', 'md')}>
              <Share2 size={16} aria-hidden="true" /> Share
            </Link>
          )}
        </ActionRow>
      }
    />
  );

  const statTiles = (
    <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
      <StatTile label="Teams" value={pairs.length} to={registrationTo} data-testid="today-stat-teams" />
      <StatTile label="Groups" value={groups.length} to={`/tournament/${tid}/groups`} data-testid="today-stat-groups" />
      <StatTile label="Matches" value={`${shownCompletedMatches}/${totalMatches}`} to={stageTo} data-testid="today-stat-matches" />
      <StatTile label="Courts" value={courts.length} to={`/tournament/${tid}/courts`} data-testid="today-stat-courts" />
    </div>
  );

  const progress = allM.length > 0 && (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <span className="type-caption shrink-0 font-semibold">Progress</span>
        <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-label="Tournament progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct}>
          <div className="h-full rounded-full bg-gradient-to-r from-primary-500 to-primary-400 transition-all duration-700 ease-out motion-reduce:transition-none" style={{ width: `${pct}%` }} />
        </div>
        <span className="type-caption w-9 shrink-0 text-right tabular-nums">{pct}%</span>
      </div>
      {knockoutProgress.plate && (
        <dl className="grid grid-cols-2 gap-3 pt-1 text-sm" data-testid="knockout-progress">
          <div>
            <dt className="type-eyebrow">Main bracket</dt>
            <dd className="font-bold text-slate-900">{knockoutProgress.main.done}/{knockoutProgress.main.total} matches</dd>
          </div>
          <div>
            <dt className="type-eyebrow">{knockoutProgress.plate.label}</dt>
            <dd className="font-bold text-slate-900">{knockoutProgress.plate.done}/{knockoutProgress.plate.total} matches</dd>
          </div>
        </dl>
      )}
    </div>
  );

  const banners = (
    <>
      <ConflictBanner conflicts={conflicts} onResolve={resolveConflict} onDismiss={dismissConflict} />
      <AnnouncementBanner tournamentId={tid} />
    </>
  );

  const attentionList = (hideWhenClean = false) => (
    <NeedsAttention
      items={attention}
      hideWhenClean={hideWhenClean}
      onRepair={healthRepairPlan.courtIdsToClear.length > 0 && canManageCourts ? handleRepairHealth : undefined}
    />
  );

  // ── Phase: prep (setup / registration) ──
  if (phase === 'prep') {
    const requestCount = canManageTeams ? pendingRequests : 0;
    return (
      <PageContainer>
        {header}
        {banners}

        <div className="grid gap-4 sm:gap-6 lg:grid-cols-12">
          <div className="space-y-4 sm:space-y-6 lg:col-span-8">
            <RegistrationStatusStrip tournamentId={tid} />
            <SectionCard id="today-registration" title="Teams">
              <p className="type-body font-semibold text-slate-900">
                {pairs.length} team{pairs.length === 1 ? '' : 's'}
                {requestCount > 0 && <> · {requestCount} request{requestCount === 1 ? '' : 's'} need{requestCount === 1 ? 's' : ''} review</>}
              </p>
              <p className="type-caption mt-1">
                {pairs.length < minimumTeams
                  ? `${minimumTeams - pairs.length} more recommended before starting ${tournament.format === 'single_elimination' ? 'the knockout' : 'groups'}.`
                  : `Ready to start ${tournament.format === 'single_elimination' ? 'the knockout' : 'the group stage'} when you are.`}
              </p>
              <div className="mt-4">
                {canManageTeams ? (
                  requestCount > 0
                    ? <Link to={`${registrationTo}?view=requests`} className={buttonClasses('primary', 'md', 'w-full sm:w-auto')}>Review requests ({requestCount})</Link>
                    : <Link to={registrationTo} className={buttonClasses('primary', 'md', 'w-full sm:w-auto')}>Add team</Link>
                ) : (
                  <Link to={registrationTo} className={buttonClasses('secondary', 'md', 'w-full sm:w-auto')}>View teams</Link>
                )}
              </div>
            </SectionCard>
            <PaymentsStrip tournamentIds={[tid]} to={`${registrationTo}?view=teams&filter=unpaid`} subscribe />
          </div>
          <div className="lg:col-span-4">{attentionList()}</div>
        </div>

        {statTiles}

        {readyToProceed && (
          <Link to={registrationTo} className={buttonClasses('primary', 'lg', 'w-full sm:w-auto')}>
            {tournament.format === 'single_elimination' ? 'Proceed to Knockout' : 'Proceed to Groups'} <ArrowRight size={16} aria-hidden="true" />
          </Link>
        )}

        {tournament.venueLat !== undefined && tournament.venueLon !== undefined && (
          <VenueMap lat={tournament.venueLat} lon={tournament.venueLon} name={tournament.venue} />
        )}
      </PageContainer>
    );
  }

  // ── Phase: done ──
  if (phase === 'done') {
    return (
      <PageContainer>
        {header}
        {banners}

        <div className="grid gap-4 sm:gap-6 lg:grid-cols-12">
          <div className="lg:col-span-7">
            {showPodium ? (
              <WinnerPodium placements={placementSummary.placements} compact subtitle="Final podium" />
            ) : (
              <SectionCard title="Tournament complete" tone="success">
                <p className="type-body">All matches are finished.</p>
              </SectionCard>
            )}
          </div>
          <div className="lg:col-span-5">
            <RecentResultsList
              rows={recent.map((m) => ({ id: m.id, team1: name1(m), team2: name2(m), winner: m.score.winnerId === m.pair1Id ? 1 : m.score.winnerId === m.pair2Id ? 2 : null, scoreLine: formatMatchScoreLine(ensureArray(m.score.sets)), to: stagePathFor(tid, m) }))}
              viewAllTo={stageTo}
              title="Results"
            />
          </div>
        </div>

        {attention.length > 0 && attentionList(true)}
        {progress}
        {statTiles}

        <ActionRow>
          {canShareTournament && <Button size="lg" onClick={handleShareSummary}><Share2 size={16} aria-hidden="true" /> Share results</Button>}
          <Link to={`/tournament/${tid}/stats`} className={buttonClasses('secondary', 'lg')}><Trophy size={16} aria-hidden="true" /> Stats</Link>
        </ActionRow>
      </PageContainer>
    );
  }

  // ── Phase: play (group stage / knockout) ──
  return (
    <PageContainer>
      {header}
      {banners}

      {/* Phone: one column in reading order. lg: 12-column grid, Now + lists left, courts + attention right. */}
      <div className="flex flex-col gap-4 sm:gap-6 lg:grid lg:grid-cols-12">
        <div className="lg:col-span-8 lg:col-start-1 lg:row-start-1">
          <NowCard
            live={liveMatches.slice(0, 2).map(toTodayMatch)}
            moreLive={Math.max(0, liveMatches.length - 2)}
            next={nextPlayable ? toTodayMatch(nextPlayable) : undefined}
            startCourtName={startCourt?.name}
            canScore={canEditScores}
            onStartNext={handleStartNext}
            liveTo={liveTo}
            stageTo={stageTo}
            stageLabel={stageLabel}
          />
        </div>

        <div className="contents lg:col-span-4 lg:col-start-9 lg:row-span-2 lg:row-start-1 lg:flex lg:flex-col lg:gap-6">
          {courtRows.length > 0 && <CourtsStrip courts={courtRows} to={liveTo} />}
          {attentionList()}
        </div>

        <div className="space-y-4 sm:space-y-6 lg:col-span-12 lg:row-start-3">
          {progress}
          {statTiles}
        </div>

        <div className="grid gap-4 sm:gap-6 md:grid-cols-2 lg:col-span-8 lg:col-start-1 lg:row-start-2">
          <NextUpList
            rows={queued.slice(0, 3).map((m) => ({
              id: m.id,
              team1: name1(m),
              team2: name2(m),
              stage: getMatchStageLabel(m, tournament),
              when: formatMatchSchedule(m.scheduledTime, courtName(m.courtId)) || undefined,
              to: stagePathFor(tid, m),
            }))}
            viewAllTo={stageTo}
          />
          <RecentResultsList
            rows={recent.slice(0, 3).map((m) => ({
              id: m.id,
              team1: name1(m),
              team2: name2(m),
              winner: m.score.winnerId === m.pair1Id ? 1 : m.score.winnerId === m.pair2Id ? 2 : null,
              scoreLine: formatMatchScoreLine(ensureArray(m.score.sets)),
              to: stagePathFor(tid, m),
            }))}
            viewAllTo={`/tournament/${tid}/history`}
          />
        </div>

        <div className="lg:col-span-12 lg:row-start-4">
          <QuickActions actions={quickActions} />
        </div>
      </div>
    </PageContainer>
  );
}

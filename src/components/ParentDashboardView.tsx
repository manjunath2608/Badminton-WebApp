import { Link, useNavigate } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { usePairStore } from '../stores/pairStore';
import { useMatchStore } from '../stores/matchStore';
import { useGroupStore } from '../stores/groupStore';
import { useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { Card } from './common/Card';
import { Badge } from './common/Badge';
import { Button } from './common/Button';
import { buttonClasses } from './common/buttonStyles';
import { ActionRow } from './common/ActionRow';
import { EmptyState } from './common/EmptyState';
import { HeaderChip, PageHeader } from './common/PageHeader';
import { PageContainer, SectionCard, StatTile } from './layout/index';
import { PaymentsStrip, RegistrationStatusStrip } from './summary';
import { AnnouncementBanner } from './AnnouncementBanner';
import { statusBadgeVariant } from './today/shared';
import { countPendingRequests } from './teams/requestCounts';
import { Tournament } from '../types';
import { formatTournamentStatus } from '../utils/formatters';
import { LayoutDashboard, Megaphone, Monitor, Settings, Share2, Trophy, Users } from 'lucide-react';
import { WinnerPodium } from './WinnerPodium';
import { getDisplayableTournamentMatches, getTournamentPlacementSummary } from '../utils/tournamentPlacements';
import { deriveTournamentStatus } from '../utils/tournamentProgress';
import { getKnockoutProgress } from '../utils/knockoutProgress';
import { usePermissions } from '../hooks/usePermissions';
import { useShareLinks } from '../hooks/useShareLinks';
import { usePhase } from '../navigation/phase';
import { progressPercent } from './spectator/progress';

interface Props {
  tournament: Tournament; // Parent tournament
}

export function ParentDashboardView({ tournament }: Props) {
  const navigate = useNavigate();
  const getChildTournaments = useTournamentStore((s) => s.getChildTournaments);
  const { getPairsByTournament } = usePairStore();
  const { getMatchesByTournament } = useMatchStore();
  const { getGroupsByTournament } = useGroupStore();
  const { canEditSettings, canManageTeams, canShareTournament, canPostAnnouncements } = usePermissions();
  const { links: publicLinks } = useShareLinks(tournament.id);
  // The parent has no groups or matches of its own: its phase is the most advanced of its categories.
  const phase = usePhase(tournament.id);

  const children = getChildTournaments(tournament.id);
  const childIds = children.map((child) => child.id);
  const pendingRequests = useRegistrationRequestStore((s) => countPendingRequests(s.requests, new Set(childIds)));
  const categorySummaries = children.map((child) => {
    const childPairs = getPairsByTournament(child.id);
    const childMatches = getMatchesByTournament(child.id);
    const childGroups = getGroupsByTournament(child.id);
    const displayableMatches = getDisplayableTournamentMatches(child, childMatches);
    const pairNames = new Map(childPairs.map((pair) => [pair.id, pair.teamName]));
    const placementSummary = getTournamentPlacementSummary(child, childMatches, pairNames);
    const completedMatches = displayableMatches.filter(m => m.status === 'completed' || m.status === 'forfeit').length;
    const totalMatches = displayableMatches.length;
    const displayStatus = deriveTournamentStatus(child, childGroups, childMatches, childPairs);
    const knockoutProgress = getKnockoutProgress(child, childMatches);

    return {
      child,
      pairs: childPairs,
      totalMatches,
      completedMatches,
      groups: childGroups,
      placementSummary,
      displayStatus,
      knockoutProgress,
      progress: progressPercent(completedMatches, totalMatches),
    };
  });
  const completedCategorySummaries = categorySummaries.filter(
    (summary) => summary.placementSummary.complete && summary.placementSummary.placements.length > 0
  );
  const totalPairs = categorySummaries.reduce((sum, summary) => sum + summary.pairs.length, 0);
  const totalMatches = categorySummaries.reduce((sum, summary) => sum + summary.totalMatches, 0);
  const completedMatches = categorySummaries.reduce((sum, summary) => sum + summary.completedMatches, 0);
  const totalGroups = categorySummaries.reduce((sum, summary) => sum + summary.groups.length, 0);
  const pct = progressPercent(completedMatches, totalMatches);

  const header = (
    <PageHeader
      title={tournament.name}
      meta={
        <>
          {tournament.venue && <HeaderChip>{tournament.venue}</HeaderChip>}
          <HeaderChip>{children.length} categor{children.length === 1 ? 'y' : 'ies'}</HeaderChip>
          {children.length > 0 && <HeaderChip>{totalPairs} teams</HeaderChip>}
        </>
      }
      actions={
        <ActionRow align="end">
          <a
            href={publicLinks?.follow ?? `#/tournament/${tournament.id}/follow`}
            target="_blank"
            rel="noopener noreferrer"
            className={buttonClasses('primary', 'md')}
          >
            <Monitor size={16} aria-hidden="true" /> Spectator view
          </a>
          {canShareTournament && (
            <Link to={`/tournament/${tournament.id}/share`} className={buttonClasses('secondary', 'md')}>
              <Share2 size={16} aria-hidden="true" /> Share
            </Link>
          )}
        </ActionRow>
      }
    />
  );

  if (children.length === 0) {
    return (
      <PageContainer>
        {header}
        <EmptyState
          icon={LayoutDashboard}
          title="No categories configured"
          description="Go to Settings and enable categories, then save to create category tournaments."
          action={<Button onClick={() => navigate(`/tournament/${tournament.id}/setup`)}>Go to Settings</Button>}
        />
      </PageContainer>
    );
  }

  const registrationTo = `/tournament/${tournament.id}/registration`;
  const requestCount = canManageTeams ? pendingRequests : 0;
  const done = phase === 'done';
  const quickActions: { key: string; label: string; icon: typeof Users; to?: string; onClick?: () => void; primary?: boolean }[] = done
    ? [
        // A completed event leads with its results, not registration.
        { key: 'results', label: 'Final results', icon: Trophy, primary: true,
          onClick: () => document.getElementById('parent-winners-title')?.scrollIntoView({ behavior: 'smooth', block: 'start' }) },
        { key: 'teams', label: 'View Teams', icon: Users, to: registrationTo },
        ...(canPostAnnouncements ? [{ key: 'announce', label: 'Announce', icon: Megaphone, to: `/tournament/${tournament.id}/announcements` }] : []),
        ...(canEditSettings ? [{ key: 'settings', label: 'Settings', icon: Settings, to: `/tournament/${tournament.id}/setup` }] : []),
      ]
    : [
        canManageTeams
          ? { key: 'teams', label: 'Register Teams', icon: Users, to: registrationTo, primary: true }
          : { key: 'teams', label: 'View Teams', icon: Users, to: registrationTo, primary: true },
        ...(canPostAnnouncements ? [{ key: 'announce', label: 'Announce', icon: Megaphone, to: `/tournament/${tournament.id}/announcements` }] : []),
        ...(canEditSettings ? [{ key: 'settings', label: 'Settings', icon: Settings, to: `/tournament/${tournament.id}/setup` }] : []),
      ];

  return (
    <PageContainer>
      {header}
      <AnnouncementBanner tournamentId={tournament.id} />

      {phase === 'prep' && (
        <div className="space-y-4 sm:space-y-6">
          <RegistrationStatusStrip tournamentId={tournament.id} />
          <SectionCard id="today-registration" title="Teams">
            <p className="type-body font-semibold text-slate-900">
              {totalPairs} team{totalPairs === 1 ? '' : 's'} across {children.length} categor{children.length === 1 ? 'y' : 'ies'}
              {requestCount > 0 && <> · {requestCount} request{requestCount === 1 ? '' : 's'} need{requestCount === 1 ? 's' : ''} review</>}
            </p>
            <div className="mt-4">
              {canManageTeams ? (
                <Link
                  to={requestCount > 0 ? `${registrationTo}?view=requests` : registrationTo}
                  className={buttonClasses('primary', 'md', 'w-full sm:w-auto')}
                >
                  {requestCount > 0 ? `Review requests (${requestCount})` : 'Add team'}
                </Link>
              ) : (
                <Link to={registrationTo} className={buttonClasses('secondary', 'md', 'w-full sm:w-auto')}>View teams</Link>
              )}
            </div>
          </SectionCard>
          <PaymentsStrip tournamentIds={childIds} to={`${registrationTo}?view=teams&filter=unpaid`} subscribe />
        </div>
      )}

      {/* Aggregate progress */}
      {totalMatches > 0 && (
        <Card>
          <div className="mb-2 flex items-center justify-between">
            <span className="type-body font-medium">Overall Progress</span>
            <span className="type-caption">{pct}%</span>
          </div>
          <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
            <div className="h-full rounded-full bg-gradient-to-r from-primary-500 to-primary-400 transition-all duration-700 motion-reduce:transition-none" style={{ width: `${pct}%` }} />
          </div>
        </Card>
      )}

      {/* Aggregate stats */}
      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
        <StatTile label="Total Teams" value={totalPairs} to={registrationTo} />
        <StatTile label="Total Groups" value={totalGroups} />
        <StatTile label="Matches" value={`${completedMatches}/${totalMatches}`} />
        <StatTile label="Categories" value={children.length} />
      </div>

      {completedCategorySummaries.length > 0 && (
        <section aria-labelledby="parent-winners-title" className="space-y-3">
          <div className="flex items-end justify-between gap-3">
            <div className="min-w-0">
              <h3 id="parent-winners-title" className="type-section-title">Category Winners</h3>
              <p className="type-body text-slate-500">Completed categories are shown with their final podium.</p>
            </div>
            <span className="type-eyebrow shrink-0 text-amber-800">
              {completedCategorySummaries.length}/{children.length} complete
            </span>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {completedCategorySummaries.map(({ child, placementSummary }) => (
              <Link key={child.id} to={`/tournament/${child.id}/dashboard`} className="block w-full rounded-xl text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500">
                <WinnerPodium
                  placements={placementSummary.placements}
                  title={child.categoryLabel || child.name}
                  subtitle={child.categoryLabel || child.name}
                  compact
                  className="cursor-pointer transition-transform hover:-translate-y-0.5 motion-reduce:transition-none"
                />
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* Per-category rows */}
      <section aria-labelledby="parent-categories-title" className="space-y-3">
        <h3 id="parent-categories-title" className="type-section-title">Category Overview</h3>
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {categorySummaries.map(({ child, pairs, totalMatches: childTotal, completedMatches: childCompleted, groups, progress, placementSummary, displayStatus, knockoutProgress }) => {
            const champion = (placementSummary.mainPlacements ?? placementSummary.placements).find((entry) => entry.place === 1);
            const plateInfo = placementSummary.plate;

            return (
              <li key={child.id}>
                <Link
                  to={`/tournament/${child.id}/dashboard`}
                  className="block min-h-[72px] rounded-lg border border-slate-200 bg-white p-3 transition-colors hover:border-primary-200 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="type-body min-w-0 truncate font-semibold text-slate-900">{child.categoryLabel}</span>
                    <Badge variant={statusBadgeVariant(displayStatus)}>{formatTournamentStatus(displayStatus)}</Badge>
                  </span>

                  <span className="type-caption mt-1 block">
                    {pairs.length} team{pairs.length === 1 ? '' : 's'} · {groups.length} group{groups.length === 1 ? '' : 's'} · {childCompleted}/{childTotal} matches
                  </span>

                  {childTotal > 0 && (
                    <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-100">
                      <span className="block h-full rounded-full bg-gradient-to-r from-primary-500 to-primary-400" style={{ width: `${progress}%` }} />
                    </span>
                  )}

                  {knockoutProgress.plate && (
                    <span className="type-caption mt-2 flex justify-between gap-2" data-testid="child-knockout-progress">
                      <span>Main bracket {knockoutProgress.main.done}/{knockoutProgress.main.total}</span>
                      <span>{knockoutProgress.plate.label} {knockoutProgress.plate.done}/{knockoutProgress.plate.total}</span>
                    </span>
                  )}

                  {plateInfo?.winner && (
                    <span className="mt-2 block rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-2">
                      <span className="type-eyebrow block">{plateInfo.label} winner</span>
                      <span className="block truncate text-sm font-extrabold text-slate-900">{plateInfo.winner.teamName}</span>
                    </span>
                  )}

                  {champion && (
                    <span className="mt-2 block rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-2">
                      <span className="type-eyebrow block text-amber-800">Champion</span>
                      <span className="block truncate text-sm font-extrabold text-amber-950">{champion.teamName}</span>
                    </span>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </section>

      <nav aria-label="Quick actions">
        <ActionRow>
          {quickActions.map(({ key, label, icon: Icon, to, onClick, primary }) => to ? (
            <Link key={key} to={to} className={buttonClasses(primary ? 'primary' : 'secondary', 'lg')}>
              <Icon size={16} aria-hidden="true" /> {label}
            </Link>
          ) : (
            <button key={key} type="button" onClick={onClick} className={buttonClasses(primary ? 'primary' : 'secondary', 'lg')}>
              <Icon size={16} aria-hidden="true" /> {label}
            </button>
          ))}
        </ActionRow>
      </nav>
    </PageContainer>
  );
}

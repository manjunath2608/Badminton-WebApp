import { useNavigate } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { usePairStore } from '../stores/pairStore';
import { useMatchStore } from '../stores/matchStore';
import { useGroupStore } from '../stores/groupStore';
import { Card, CardHeader } from './common/Card';
import { Button } from './common/Button';
import { EmptyState } from './common/EmptyState';
import { HeaderChip, PageHeader } from './common/PageHeader';
import { Tournament } from '../types';
import { formatTournamentStatus } from '../utils/formatters';
import { Users, Grid3X3, Trophy, ArrowRight, LayoutDashboard } from 'lucide-react';
import { WinnerPodium } from './WinnerPodium';
import { PaymentsSummary } from './PaymentsSummary';
import { usePermissions } from '../hooks/usePermissions';
import { getDisplayableTournamentMatches, getTournamentPlacementSummary } from '../utils/tournamentPlacements';
import { deriveTournamentStatus } from '../utils/tournamentProgress';
import { getKnockoutProgress } from '../utils/knockoutProgress';

interface Props {
  tournament: Tournament; // Parent tournament
}

export function ParentDashboardView({ tournament }: Props) {
  const navigate = useNavigate();
  const getChildTournaments = useTournamentStore((s) => s.getChildTournaments);
  const { getPairsByTournament } = usePairStore();
  const { getMatchesByTournament } = useMatchStore();
  const { getGroupsByTournament } = useGroupStore();
  const { canManageTeams } = usePermissions();

  const children = getChildTournaments(tournament.id);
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
      progress: totalMatches > 0 ? Math.round((completedMatches / totalMatches) * 100) : 0,
    };
  });
  const completedCategorySummaries = categorySummaries.filter(
    (summary) => summary.placementSummary.complete && summary.placementSummary.placements.length > 0
  );
  const totalPairs = categorySummaries.reduce((sum, summary) => sum + summary.pairs.length, 0);
  const totalMatches = categorySummaries.reduce((sum, summary) => sum + summary.totalMatches, 0);
  const completedMatches = categorySummaries.reduce((sum, summary) => sum + summary.completedMatches, 0);
  const totalGroups = categorySummaries.reduce((sum, summary) => sum + summary.groups.length, 0);
  const pct = totalMatches > 0 ? Math.round((completedMatches / totalMatches) * 100) : 0;

  if (children.length === 0) {
    return (
      <div className="space-y-6">
        <PageHeader
          eyebrow="Tourny Style"
          title={tournament.name}
          description="Create categories in Settings to unlock category-specific registration, groups, and knockout management."
          icon={LayoutDashboard}
          meta={tournament.venue ? <HeaderChip>{tournament.venue}</HeaderChip> : undefined}
        />
        <EmptyState
          icon={LayoutDashboard}
          title="No categories configured"
          description="Go to Settings and enable categories, then save to create category tournaments."
          action={<Button onClick={() => navigate(`/tournament/${tournament.id}/setup`)}>Go to Settings</Button>}
        />
      </div>
    );
  }

  const statusColorMap: Record<string, string> = {
    setup: 'bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300',
    registration: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-400',
    group_stage: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400',
    knockout: 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-400',
    completed: 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-400',
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Tourny Style"
        title={tournament.name}
        description="A command center for all category lanes in this multi-category event."
        icon={LayoutDashboard}
        meta={
          <>
            {tournament.venue && <HeaderChip>{tournament.venue}</HeaderChip>}
            <HeaderChip>{children.length} categor{children.length === 1 ? 'y' : 'ies'}</HeaderChip>
            <HeaderChip>{totalPairs} teams</HeaderChip>
          </>
        }
      />

      <PaymentsSummary tournamentIds={children.map((child) => child.id)} canManageTeams={canManageTeams} subscribe />

      {/* Aggregate progress */}
      {totalMatches > 0 && (
        <Card>
          <div className="flex items-center justify-between mb-2">
            <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Overall Progress</span>
            <span className="text-sm text-slate-500 dark:text-slate-400">{pct}%</span>
          </div>
          <div className="h-2.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
            <div className="h-full bg-gradient-to-r from-primary-500 to-primary-400 rounded-full transition-all duration-700 ease-out" style={{ width: `${pct}%` }} />
          </div>
        </Card>
      )}

      {/* Aggregate stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl flex items-center justify-center text-blue-600 bg-blue-100 dark:bg-blue-900/40 dark:text-blue-400"><Users size={20} /></div>
            <div><div className="text-2xl font-bold text-slate-900 dark:text-slate-100">{totalPairs}</div><div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Teams</div></div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl flex items-center justify-center text-amber-600 bg-amber-100 dark:bg-amber-900/40 dark:text-amber-400"><Grid3X3 size={20} /></div>
            <div><div className="text-2xl font-bold text-slate-900 dark:text-slate-100">{totalGroups}</div><div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total Groups</div></div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl flex items-center justify-center text-purple-600 bg-purple-100 dark:bg-purple-900/40 dark:text-purple-400"><Trophy size={20} /></div>
            <div><div className="text-2xl font-bold text-slate-900 dark:text-slate-100">{completedMatches}/{totalMatches}</div><div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Matches</div></div>
          </div>
        </Card>
        <Card>
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl flex items-center justify-center text-green-600 bg-green-100 dark:bg-green-900/40 dark:text-green-400"><LayoutDashboard size={20} /></div>
            <div><div className="text-2xl font-bold text-slate-900 dark:text-slate-100">{children.length}</div><div className="text-xs text-slate-500 dark:text-slate-400 font-medium">Categories</div></div>
          </div>
        </Card>
      </div>

      {completedCategorySummaries.length > 0 && (
        <div>
          <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Category Winners</h3>
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Completed categories are shown with their final podium.
              </p>
            </div>
            <span className="text-xs font-semibold uppercase tracking-[0.16em] text-amber-700 dark:text-amber-300">
              {completedCategorySummaries.length}/{children.length} complete
            </span>
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            {completedCategorySummaries.map(({ child, placementSummary }) => (
              <button key={child.id} type="button" className="w-full text-left" onClick={() => navigate(`/tournament/${child.id}/dashboard`)}>
                <WinnerPodium
                  placements={placementSummary.placements}
                  title={child.categoryLabel || child.name}
                  subtitle={child.categoryLabel || child.name}
                  compact
                  className="cursor-pointer transition-transform hover:-translate-y-0.5"
                />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Category cards */}
      <div>
        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-3">Category Overview</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {categorySummaries.map(({ child, pairs, totalMatches: childTotal, completedMatches: childCompleted, groups, progress, placementSummary, displayStatus, knockoutProgress }) => {
            const champion = (placementSummary.mainPlacements ?? placementSummary.placements).find((entry) => entry.place === 1);
            const plateInfo = placementSummary.plate;

            return (
              <div key={child.id} className="cursor-pointer group" onClick={() => navigate(`/tournament/${child.id}/dashboard`)}>
              <Card className="transition-all hover:-translate-y-0.5 hover:border-primary-200">
                <div className="flex items-center justify-between mb-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600 dark:bg-primary-900/25 dark:text-primary-300">
                      <LayoutDashboard size={16} />
                    </span>
                    <span className="font-semibold text-sm text-slate-900 dark:text-slate-100 truncate">{child.categoryLabel}</span>
                  </div>
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${statusColorMap[displayStatus] || ''}`}>
                    {formatTournamentStatus(displayStatus)}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center mb-3">
                  <div>
                    <div className="text-lg font-bold text-slate-900 dark:text-slate-100">{pairs.length}</div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500">Teams</div>
                  </div>
                  <div>
                    <div className="text-lg font-bold text-slate-900 dark:text-slate-100">{groups.length}</div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500">Groups</div>
                  </div>
                  <div>
                    <div className="text-lg font-bold text-slate-900 dark:text-slate-100">{childCompleted}/{childTotal}</div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500">Matches</div>
                  </div>
                </div>

                {childTotal > 0 && (
                  <div className="h-1.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-primary-500 to-primary-400 rounded-full transition-all duration-700" style={{ width: `${progress}%` }} />
                  </div>
                )}

                {knockoutProgress.plate && (
                  <div className="mt-3 flex justify-between gap-2 text-xs text-slate-600 dark:text-slate-300" data-testid="child-knockout-progress">
                    <span>Main bracket {knockoutProgress.main.done}/{knockoutProgress.main.total}</span>
                    <span>{knockoutProgress.plate.label} {knockoutProgress.plate.done}/{knockoutProgress.plate.total}</span>
                  </div>
                )}

                {plateInfo?.winner && (
                  <div className="mt-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-700 dark:bg-slate-900/30">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-600 dark:text-slate-300">{plateInfo.label} winner</div>
                    <div className="truncate text-sm font-extrabold text-slate-900 dark:text-slate-100">{plateInfo.winner.teamName}</div>
                  </div>
                )}

                {champion && (
                  <div className="mt-3 rounded-xl border border-amber-200/80 bg-amber-50/70 p-2.5 dark:border-amber-700/60 dark:bg-amber-900/20">
                    <div className="text-[10px] font-bold uppercase tracking-[0.14em] text-amber-700 dark:text-amber-300">Champion</div>
                    <div className="truncate text-sm font-extrabold text-amber-950 dark:text-amber-100">{champion.teamName}</div>
                  </div>
                )}

                <div className="flex items-center justify-end mt-3 text-xs text-primary-600 dark:text-primary-400 font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                  Open <ArrowRight size={12} className="ml-1" />
                </div>
              </Card>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick Actions */}
      <Card>
        <CardHeader title="Quick Actions" />
        <div className="flex flex-wrap gap-3">
          <Button onClick={() => navigate(`/tournament/${tournament.id}/registration`)}><Users size={16} /> Register Teams</Button>
          <Button variant="secondary" onClick={() => navigate(`/tournament/${tournament.id}/setup`)}>Settings</Button>
        </div>
      </Card>
    </div>
  );
}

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

interface Props {
  tournament: Tournament; // Parent tournament
}

export function ParentDashboardView({ tournament }: Props) {
  const navigate = useNavigate();
  const getChildTournaments = useTournamentStore((s) => s.getChildTournaments);
  const { getPairsByTournament } = usePairStore();
  const { getMatchesByTournament } = useMatchStore();
  const { getGroupsByTournament } = useGroupStore();

  const children = getChildTournaments(tournament.id);
  // Aggregate stats
  const totalPairs = children.reduce((sum, c) => sum + getPairsByTournament(c.id).length, 0);
  const totalMatches = children.reduce((sum, c) => sum + getMatchesByTournament(c.id).length, 0);
  const completedMatches = children.reduce((sum, c) =>
    sum + getMatchesByTournament(c.id).filter(m => m.status === 'completed' || m.status === 'forfeit').length, 0);
  const totalGroups = children.reduce((sum, c) => sum + getGroupsByTournament(c.id).length, 0);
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

      {/* Category cards */}
      <div>
        <h3 className="text-lg font-semibold text-slate-900 dark:text-slate-100 mb-3">Category Overview</h3>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {children.map(child => {
            const childPairs = getPairsByTournament(child.id).length;
            const childMatches = getMatchesByTournament(child.id);
            const childTotal = childMatches.length;
            const childCompleted = childMatches.filter(m => m.status === 'completed' || m.status === 'forfeit').length;
            const childGroups = getGroupsByTournament(child.id).length;
            const childPct = childTotal > 0 ? Math.round((childCompleted / childTotal) * 100) : 0;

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
                  <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${statusColorMap[child.status] || ''}`}>
                    {formatTournamentStatus(child.status)}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 text-center mb-3">
                  <div>
                    <div className="text-lg font-bold text-slate-900 dark:text-slate-100">{childPairs}</div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500">Teams</div>
                  </div>
                  <div>
                    <div className="text-lg font-bold text-slate-900 dark:text-slate-100">{childGroups}</div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500">Groups</div>
                  </div>
                  <div>
                    <div className="text-lg font-bold text-slate-900 dark:text-slate-100">{childCompleted}/{childTotal}</div>
                    <div className="text-[10px] text-slate-400 dark:text-slate-500">Matches</div>
                  </div>
                </div>

                {childTotal > 0 && (
                  <div className="h-1.5 bg-slate-100 dark:bg-slate-700 rounded-full overflow-hidden">
                    <div className="h-full bg-gradient-to-r from-primary-500 to-primary-400 rounded-full transition-all duration-700" style={{ width: `${childPct}%` }} />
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

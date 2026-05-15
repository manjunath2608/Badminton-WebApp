import { useParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useGroupStore } from '../stores/groupStore';
import { useCourtStore } from '../stores/courtStore';
import { formatMatchSchedule, formatMatchScoreLine, formatStageName, formatTournamentStatus, formatSkillLevel, skillLevelEmoji } from '../utils/formatters';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { useEffect, useState, useMemo } from 'react';
import { useNotificationStore } from '../stores/notificationStore';
import { useMatchNotifications } from '../hooks/useMatchNotifications';
import { Pair, SkillLevel, Tournament } from '../types';
import { useSyncStatus } from '../components/FirebaseSyncProvider';

type Tab = 'live' | 'teams' | 'standings' | 'schedule' | 'results';

function tournamentDisplayLabel(tournament?: Tournament) {
  return tournament?.categoryLabel || tournament?.name || 'Tournament';
}

function sortByTournamentThenName<T extends { tournamentId: string }>(
  items: T[],
  tournamentOrder: Map<string, number>,
  getName: (item: T) => string
) {
  return [...items].sort((a, b) => {
    const tournamentDelta = (tournamentOrder.get(a.tournamentId) ?? Number.MAX_SAFE_INTEGER)
      - (tournamentOrder.get(b.tournamentId) ?? Number.MAX_SAFE_INTEGER);
    if (tournamentDelta !== 0) return tournamentDelta;
    return getName(a).localeCompare(getName(b));
  });
}

export function ScoreboardPage() {
  const { id: tid } = useParams<{ id: string }>();
  const tournamentsById = useTournamentStore((s) => s.tournaments);
  const tournament = tid ? tournamentsById[tid] : undefined;
  const matchesById = useMatchStore((s) => s.matches);
  const pairsById = usePairStore((s) => s.pairs);
  const groupsById = useGroupStore((s) => s.groups);
  const getCourt = useCourtStore((s) => s.getCourt);
  const [clock, setClock] = useState(new Date());
  const [activeTab, setActiveTab] = useState<Tab>('live');
  const [refreshing, setRefreshing] = useState(false);
  const [showNotifSettings, setShowNotifSettings] = useState(false);
  const syncStatus = useSyncStatus();
  const { enabled: notifEnabled, soundEnabled, vibrationEnabled, toggleEnabled: toggleNotif, toggleSound, toggleVibration, followTeam, unfollowTeam, isFollowing, getFollowedTeams } = useNotificationStore();

  // Auto-trigger notifications when match states change
  useMatchNotifications(tid || '');

  // Auto-refresh every 4 seconds
  useEffect(() => {
    const timer = setInterval(() => setClock(new Date()), 4000);
    return () => clearInterval(timer);
  }, []);

  const scopedTournaments = useMemo(() => {
    if (!tid || !tournament) return [];
    const children = Object.values(tournamentsById)
      .filter((candidate) => candidate.parentTournamentId === tid)
      .sort((a, b) => tournamentDisplayLabel(a).localeCompare(tournamentDisplayLabel(b)));
    return [tournament, ...children];
  }, [tid, tournament, tournamentsById]);

  const scopedTournamentIds = useMemo(
    () => new Set(scopedTournaments.map((scopedTournament) => scopedTournament.id)),
    [scopedTournaments]
  );

  const tournamentOrder = useMemo(
    () => new Map(scopedTournaments.map((scopedTournament, index) => [scopedTournament.id, index])),
    [scopedTournaments]
  );

  const isMultiCategoryView = scopedTournaments.length > 1;

  const allPairs = useMemo(() => {
    const pairs = Object.values(pairsById)
      .filter((pair) => scopedTournamentIds.has(pair.tournamentId) && pair.isActive !== false);

    return [...pairs].sort((a, b) => {
      const tournamentDelta = (tournamentOrder.get(a.tournamentId) ?? Number.MAX_SAFE_INTEGER)
        - (tournamentOrder.get(b.tournamentId) ?? Number.MAX_SAFE_INTEGER);
      if (tournamentDelta !== 0) return tournamentDelta;
      const seedDelta = (a.seeding ?? Number.MAX_SAFE_INTEGER) - (b.seeding ?? Number.MAX_SAFE_INTEGER);
      if (seedDelta !== 0) return seedDelta;
      return a.teamName.localeCompare(b.teamName);
    });
  }, [pairsById, scopedTournamentIds, tournamentOrder]);

  const groups = useMemo(() => (
    sortByTournamentThenName(
      Object.values(groupsById).filter((group) => scopedTournamentIds.has(group.tournamentId)),
      tournamentOrder,
      (group) => group.name
    )
  ), [groupsById, scopedTournamentIds, tournamentOrder]);

  const allMatches = useMemo(() => (
    Object.values(matchesById).filter((match) => scopedTournamentIds.has(match.tournamentId))
  ), [matchesById, scopedTournamentIds]);

  const teamsByTournament = useMemo(() => (
    scopedTournaments
      .filter((scopedTournament) => (
        !isMultiCategoryView
        || scopedTournament.id !== tid
        || allPairs.some((pair) => pair.tournamentId === scopedTournament.id)
      ))
      .map((scopedTournament) => ({
        tournament: scopedTournament,
        pairs: allPairs.filter((pair) => pair.tournamentId === scopedTournament.id),
      }))
  ), [allPairs, isMultiCategoryView, scopedTournaments, tid]);

  const pairNames = useMemo(() => {
    const m = new Map<string, string>();
    allPairs.forEach((pair) => m.set(pair.id, pair.teamName));
    allMatches.forEach((match) => {
      const p1 = pairsById[match.pair1Id];
      const p2 = pairsById[match.pair2Id];
      if (p1) m.set(p1.id, p1.teamName);
      if (p2) m.set(p2.id, p2.teamName);
    });
    return m;
  }, [allMatches, allPairs, pairsById]);

  const pairSkills = useMemo(() => {
    const m = new Map<string, SkillLevel | undefined>();
    allPairs.forEach((pair) => m.set(pair.id, pair.skillLevel));
    return m;
  }, [allPairs]);

  if (!tid || !tournament) {
    if (tid && (syncStatus === 'syncing' || syncStatus === 'disconnected')) {
      return (
        <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6 safe-area-pt">
          <div className="text-center">
            <div className="w-10 h-10 border-4 border-primary-200 dark:border-primary-800 border-t-primary-600 dark:border-t-primary-400 rounded-full animate-spin mx-auto mb-4" />
            <p className="text-slate-700 dark:text-slate-200 font-semibold">Loading live tournament...</p>
          </div>
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center p-6 safe-area-pt">
        <div className="text-center max-w-sm">
          <p className="text-slate-700 dark:text-slate-200 text-2xl font-bold mb-2">Tournament not found</p>
          <p className="text-slate-500 dark:text-slate-400 text-sm mb-6">It may have been deleted, or the link is incorrect.</p>
          <a href="#/" className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white font-medium text-sm transition-colors">
            ← Back to Home
          </a>
        </div>
      </div>
    );
  }

  const liveMatches = allMatches.filter((m) => m.status === 'in_progress');
  const completedMatches = allMatches
    .filter((m) => m.status === 'completed' || m.status === 'forfeit')
    .sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || ''));
  const scheduledMatches = allMatches
    .filter((m) => m.status === 'scheduled')
    .sort((a, b) => (a.scheduledTime || '').localeCompare(b.scheduledTime || '') || (a.round || 0) - (b.round || 0));

  const getTournamentLabel = (tournamentId: string) => tournamentDisplayLabel(tournamentsById[tournamentId]);
  const getGroupForPair = (pair: Pair) => groups.find((group) => (
    group.tournamentId === pair.tournamentId && group.pairIds.includes(pair.id)
  ));
  const completedMatchCount = completedMatches.length;
  const showDrawColumn = scopedTournaments.some((scopedTournament) => scopedTournament.settings.allowMatchDraws);

  const handleRefresh = () => {
    setRefreshing(true);
    setClock(new Date());
    setTimeout(() => setRefreshing(false), 600);
  };

  const tabs: { key: Tab; label: string; count?: number }[] = [
    { key: 'live', label: '🔴 Live', count: liveMatches.length },
    { key: 'teams', label: '👥 Teams', count: allPairs.length },
    { key: 'standings', label: '📊 Standings' },
    { key: 'schedule', label: '📅 Schedule', count: scheduledMatches.length },
    { key: 'results', label: '✅ Results', count: completedMatches.length },
  ];

  const SkillBadge = ({ pairId }: { pairId: string }) => {
    const level = pairSkills.get(pairId);
    if (!level) return null;
    const colors: Record<SkillLevel, string> = {
      beginner: 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400',
      intermediate: 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-400',
      advanced: 'bg-red-100 dark:bg-red-900/40 text-red-700 dark:text-red-400',
    };
    return (
      <span className={`inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${colors[level]}`}>
        {skillLevelEmoji(level)} {formatSkillLevel(level)}
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Sticky Header + Tabs */}
      <div className="sticky top-0 z-20 bg-white/90 dark:bg-slate-900/90 backdrop-blur-lg border-b border-slate-200 dark:border-slate-800 safe-area-pt">
        <div className="max-w-2xl mx-auto px-4 py-3">
          <div className="flex items-center justify-between">
            <div className="min-w-0">
              <h1 className="text-lg font-black truncate">🏸 {tournament.name}</h1>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                {tournament.venue && `${tournament.venue} · `}{formatTournamentStatus(tournament.status)}
              </p>
              <p className="mt-0.5 text-[11px] font-medium text-slate-400 dark:text-slate-500 truncate">
                {isMultiCategoryView && `${scopedTournaments.length - 1} categories · `}
                {allPairs.length} teams · {completedMatchCount}/{allMatches.length} matches played
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => setShowNotifSettings(!showNotifSettings)}
                className={`p-2 rounded-xl transition-all ${showNotifSettings ? 'text-primary-600 dark:text-primary-400 bg-primary-50 dark:bg-primary-900/30' : 'text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'}`}
                title="Notification settings"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" /><path d="M13.73 21a2 2 0 0 1-3.46 0" />
                </svg>
              </button>
              <button
                onClick={handleRefresh}
                className={`p-2 rounded-xl text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-all ${refreshing ? 'animate-spin' : ''}`}
                title="Refresh"
              >
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21.5 2v6h-6M2.5 22v-6h6M2 11.5a10 10 0 0 1 18.8-4.3M22 12.5a10 10 0 0 1-18.8 4.2" />
                </svg>
              </button>
              <div className="min-w-[3.5rem] text-right font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                {clock.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
              </div>
            </div>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="max-w-2xl mx-auto px-4">
          <div className="flex gap-1 overflow-x-auto pb-0 -mb-px">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                onClick={() => setActiveTab(tab.key)}
                className={`flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold whitespace-nowrap border-b-2 transition-colors ${
                  activeTab === tab.key
                    ? 'border-primary-500 text-primary-600 dark:text-primary-400'
                    : 'border-transparent text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-300'
                }`}
              >
                {tab.label}
                {tab.count !== undefined && tab.count > 0 && (
                  <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full ${
                    activeTab === tab.key && tab.key === 'live'
                      ? 'bg-red-500 text-white'
                      : activeTab === tab.key
                      ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Notification Settings Panel */}
      {showNotifSettings && (
        <div className="max-w-2xl mx-auto px-4 pt-3 animate-fadeIn">
          <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 shadow-md">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mb-3">🔔 Notification Settings</h3>
            <div className="space-y-2">
              <label className="flex items-center justify-between">
                <span className="text-sm text-slate-700 dark:text-slate-300">Push Notifications</span>
                <button type="button" role="switch" aria-checked={notifEnabled} aria-label="Toggle push notifications" onClick={toggleNotif} className={`w-10 h-6 rounded-full transition-colors ${notifEnabled ? 'bg-primary-500' : 'bg-slate-300 dark:bg-slate-600'}`}>
                  <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform mx-1 ${notifEnabled ? 'translate-x-4' : ''}`} />
                </button>
              </label>
              <label className="flex items-center justify-between">
                <span className="text-sm text-slate-700 dark:text-slate-300">Sound</span>
                <button type="button" role="switch" aria-checked={soundEnabled} aria-label="Toggle sound alerts" onClick={toggleSound} className={`w-10 h-6 rounded-full transition-colors ${soundEnabled ? 'bg-primary-500' : 'bg-slate-300 dark:bg-slate-600'}`}>
                  <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform mx-1 ${soundEnabled ? 'translate-x-4' : ''}`} />
                </button>
              </label>
              <label className="flex items-center justify-between">
                <span className="text-sm text-slate-700 dark:text-slate-300">Vibration</span>
                <button type="button" role="switch" aria-checked={vibrationEnabled} aria-label="Toggle vibration alerts" onClick={toggleVibration} className={`w-10 h-6 rounded-full transition-colors ${vibrationEnabled ? 'bg-primary-500' : 'bg-slate-300 dark:bg-slate-600'}`}>
                  <div className={`w-4 h-4 rounded-full bg-white shadow-sm transition-transform mx-1 ${vibrationEnabled ? 'translate-x-4' : ''}`} />
                </button>
              </label>
            </div>
            {/* Followed Teams */}
            {tid && (
              <div className="mt-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                  Following {getFollowedTeams(tid).length} team{getFollowedTeams(tid).length !== 1 ? 's' : ''} — tap a team name below to follow/unfollow
                </p>
                {getFollowedTeams(tid).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {getFollowedTeams(tid).map((pairId) => (
                      <button
                        key={pairId}
                        onClick={() => unfollowTeam(tid, pairId)}
                        className="inline-flex items-center gap-1 text-xs font-medium bg-primary-50 dark:bg-primary-900/30 text-primary-700 dark:text-primary-400 px-2 py-1 rounded-full hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-600 dark:hover:text-red-400 transition-colors"
                      >
                        ⭐ {pairNames.get(pairId) || pairId} ×
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab Content */}
      <div className="max-w-2xl mx-auto px-4 py-4 pb-20">

        {/* ═══ LIVE TAB ═══ */}
        {activeTab === 'live' && (
          <div className="space-y-4 animate-fadeIn">
            {liveMatches.length === 0 ? (
              <div className="text-center py-16">
                <div className="text-4xl mb-3">🏸</div>
                <p className="text-slate-500 dark:text-slate-400 font-medium">No matches in progress</p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">Live scores will appear here</p>
              </div>
            ) : (
              liveMatches.map((m) => {
                const courtName = m.courtId ? getCourt(m.courtId)?.name : undefined;
                const categoryLabel = isMultiCategoryView ? getTournamentLabel(m.tournamentId) : undefined;
                return (
                  <div
                    key={m.id}
                    className="bg-white dark:bg-slate-900 rounded-2xl border-2 border-red-200 dark:border-red-800/50 shadow-lg shadow-red-100/30 dark:shadow-red-900/10 overflow-hidden"
                  >
                    {/* Match header bar */}
                    <div className="flex items-center justify-between px-4 py-2 bg-red-50 dark:bg-red-900/20 border-b border-red-100 dark:border-red-800/40">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 bg-red-500 rounded-full animate-pulse" />
                        <span className="text-xs font-bold text-red-600 dark:text-red-400 uppercase tracking-wider">Live</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {courtName && (
                          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                            {courtName}
                          </span>
                        )}
                        {categoryLabel && (
                          <span className="text-[10px] font-semibold text-primary-700 dark:text-primary-300 bg-primary-50 dark:bg-primary-900/30 px-2 py-0.5 rounded-full">
                            {categoryLabel}
                          </span>
                        )}
                        <span className="text-[10px] text-slate-400 dark:text-slate-500">
                          {formatStageName(m.stage)}
                        </span>
                      </div>
                    </div>

                    {/* Teams & Score */}
                    <div className="px-4 py-5">
                      <div className="flex items-center justify-between mb-3">
                        <button
                          onClick={() => tid && (isFollowing(tid, m.pair1Id) ? unfollowTeam(tid, m.pair1Id) : followTeam(tid, m.pair1Id))}
                          className="flex-1 min-w-0 text-left group"
                        >
                          <div className="font-bold text-base truncate flex items-center gap-1">
                            {tid && isFollowing(tid, m.pair1Id) && <span className="text-amber-500 text-sm">⭐</span>}
                            {pairNames.get(m.pair1Id) || '?'}
                          </div>
                          <SkillBadge pairId={m.pair1Id} />
                        </button>
                        <div className="px-4 text-right">
                          <div className="text-2xl font-black tabular-nums text-primary-600 dark:text-primary-400">{m.score.setsWonByPair1}</div>
                        </div>
                      </div>
                      <div className="flex items-center justify-between">
                        <button
                          onClick={() => tid && (isFollowing(tid, m.pair2Id) ? unfollowTeam(tid, m.pair2Id) : followTeam(tid, m.pair2Id))}
                          className="flex-1 min-w-0 text-left group"
                        >
                          <div className="font-bold text-base truncate flex items-center gap-1">
                            {tid && isFollowing(tid, m.pair2Id) && <span className="text-amber-500 text-sm">⭐</span>}
                            {pairNames.get(m.pair2Id) || '?'}
                          </div>
                          <SkillBadge pairId={m.pair2Id} />
                        </button>
                        <div className="px-4 text-right">
                          <div className="text-2xl font-black tabular-nums text-primary-600 dark:text-primary-400">{m.score.setsWonByPair2}</div>
                        </div>
                      </div>
                    </div>

                    {/* Set-by-set score line */}
                    <div className="px-4 pb-3">
                      <div className="text-center text-sm font-mono font-semibold text-slate-500 dark:text-slate-400">
                        {formatMatchScoreLine(m.score.sets)}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ═══ TEAMS TAB ═══ */}
        {activeTab === 'teams' && (
          <div className="space-y-4 animate-fadeIn">
            {allPairs.length === 0 ? (
              <div className="text-center py-16">
                <div className="text-4xl mb-3">👥</div>
                <p className="text-slate-500 dark:text-slate-400 font-medium">No teams registered yet</p>
                <p className="text-xs text-slate-400 dark:text-slate-500 mt-1">Registered teams will appear here once the organizer adds them</p>
              </div>
            ) : (
              teamsByTournament.map(({ tournament: sectionTournament, pairs }) => (
                <div key={sectionTournament.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
                  <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800">
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="font-bold text-sm text-slate-700 dark:text-slate-300 truncate">
                        {isMultiCategoryView ? tournamentDisplayLabel(sectionTournament) : 'Teams'}
                      </h3>
                      <span className="shrink-0 text-[10px] font-semibold text-slate-500 dark:text-slate-400 bg-white dark:bg-slate-900 px-2 py-0.5 rounded-full">
                        {pairs.length} team{pairs.length === 1 ? '' : 's'}
                      </span>
                    </div>
                  </div>

                  {pairs.length === 0 ? (
                    <div className="px-4 py-6 text-center text-sm text-slate-400 dark:text-slate-500">
                      No teams in this category yet
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-slate-800">
                      {pairs.map((pair) => {
                        const group = getGroupForPair(pair);
                        const following = !!tid && isFollowing(tid, pair.id);
                        return (
                          <div key={pair.id} className="flex items-center gap-3 px-4 py-3">
                            <button
                              onClick={() => tid && (following ? unfollowTeam(tid, pair.id) : followTeam(tid, pair.id))}
                              className="min-w-0 flex-1 text-left"
                            >
                              <div className="flex items-center gap-1.5">
                                {following && <span className="text-amber-500 text-sm">⭐</span>}
                                <span className="truncate text-sm font-bold text-slate-900 dark:text-slate-100">{pair.teamName}</span>
                              </div>
                              <div className="mt-1 flex flex-wrap items-center gap-1.5">
                                <SkillBadge pairId={pair.id} />
                                {group && (
                                  <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-semibold text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                                    Group {group.name}
                                  </span>
                                )}
                                {pair.checkedIn && (
                                  <span className="inline-flex items-center rounded-full bg-green-50 px-2 py-0.5 text-[10px] font-semibold text-green-700 dark:bg-green-900/25 dark:text-green-300">
                                    Checked in
                                  </span>
                                )}
                              </div>
                            </button>
                            <button
                              type="button"
                              onClick={() => tid && (following ? unfollowTeam(tid, pair.id) : followTeam(tid, pair.id))}
                              className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-bold transition-colors ${
                                following
                                  ? 'bg-amber-50 text-amber-700 hover:bg-amber-100 dark:bg-amber-900/25 dark:text-amber-300 dark:hover:bg-amber-900/40'
                                  : 'bg-primary-50 text-primary-700 hover:bg-primary-100 dark:bg-primary-900/25 dark:text-primary-300 dark:hover:bg-primary-900/40'
                              }`}
                            >
                              {following ? 'Following' : 'Follow'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        )}

        {/* ═══ STANDINGS TAB ═══ */}
        {activeTab === 'standings' && (
          <div className="space-y-4 animate-fadeIn">
            {groups.length === 0 ? (
              <div className="text-center py-16">
                <div className="text-4xl mb-3">📊</div>
                <p className="text-slate-500 dark:text-slate-400 font-medium">No group standings yet</p>
              </div>
            ) : (
              groups.map((group) => {
                const ms = allMatches.filter((match) => match.groupId === group.id);
                const groupTournament = tournamentsById[group.tournamentId] || tournament;
                const st = calculateGroupStandings(group.pairIds, ms, pairNames, groupTournament.settings.pairsAdvancingPerGroup || 1);
                const categoryLabel = isMultiCategoryView ? getTournamentLabel(group.tournamentId) : undefined;
                return (
                  <div key={group.id} className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
                    <div className="px-4 py-3 bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800">
                      <h3 className="font-bold text-sm text-slate-700 dark:text-slate-300">
                        {categoryLabel ? `${categoryLabel} · ` : ''}Group {group.name}
                      </h3>
                    </div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="text-[11px] text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                            <th className="text-left py-2 px-3 font-semibold">#</th>
                            <th className="text-left py-2 px-3 font-semibold">Team</th>
                            <th className="text-center py-2 px-2 font-semibold">W</th>
                            {showDrawColumn && <th className="text-center py-2 px-2 font-semibold">D</th>}
                            <th className="text-center py-2 px-2 font-semibold">L</th>
                            <th className="text-center py-2 px-2 font-semibold">PD</th>
                          </tr>
                        </thead>
                        <tbody>
                          {st.map((s) => (
                            <tr
                              key={s.pairId}
                              className={`border-t border-slate-50 dark:border-slate-800 ${
                                s.qualified ? 'bg-green-50/60 dark:bg-green-900/10' : ''
                              }`}
                            >
                              <td className="py-2.5 px-3">
                                <span className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-[10px] font-bold ${
                                  s.qualified
                                    ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                                }`}>{s.rank}</span>
                              </td>
                              <td className="py-2.5 px-3">
                                <div className="font-medium text-slate-900 dark:text-slate-100 truncate max-w-[140px]">{s.teamName}</div>
                                <SkillBadge pairId={s.pairId} />
                              </td>
                              <td className="py-2.5 px-2 text-center font-semibold text-green-600 dark:text-green-400">{s.wins}</td>
                              {showDrawColumn && <td className="py-2.5 px-2 text-center text-amber-600 dark:text-amber-400">{s.draws || 0}</td>}
                              <td className="py-2.5 px-2 text-center text-red-500 dark:text-red-400">{s.losses}</td>
                              <td className="py-2.5 px-2 text-center text-slate-600 dark:text-slate-400 font-medium">
                                {s.pointDifference > 0 ? '+' : ''}{s.pointDifference}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ═══ SCHEDULE TAB ═══ */}
        {activeTab === 'schedule' && (
          <div className="space-y-3 animate-fadeIn">
            {scheduledMatches.length === 0 ? (
              <div className="text-center py-16">
                <div className="text-4xl mb-3">📅</div>
                <p className="text-slate-500 dark:text-slate-400 font-medium">No upcoming matches</p>
              </div>
            ) : (
              scheduledMatches.map((m) => {
                const courtName = m.courtId ? getCourt(m.courtId)?.name : undefined;
                const scheduleLabel = formatMatchSchedule(m.scheduledTime, courtName);
                const categoryLabel = isMultiCategoryView ? getTournamentLabel(m.tournamentId) : undefined;
                return (
                  <div
                    key={m.id}
                    className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                        {categoryLabel ? `${categoryLabel} · ` : ''}{formatStageName(m.stage)} {m.round ? `· R${m.round}` : ''}
                      </span>
                      {scheduleLabel && (
                        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 rounded-full">
                          {scheduleLabel}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-sm text-slate-800 dark:text-slate-200 truncate">
                          {pairNames.get(m.pair1Id) || '?'}
                        </div>
                      </div>
                      <span className="text-xs font-semibold text-slate-300 dark:text-slate-600 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 rounded-full">vs</span>
                      <div className="flex-1 min-w-0 text-right">
                        <div className="font-semibold text-sm text-slate-800 dark:text-slate-200 truncate">
                          {pairNames.get(m.pair2Id) || '?'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {/* ═══ RESULTS TAB ═══ */}
        {activeTab === 'results' && (
          <div className="space-y-3 animate-fadeIn">
            {completedMatches.length === 0 ? (
              <div className="text-center py-16">
                <div className="text-4xl mb-3">✅</div>
                <p className="text-slate-500 dark:text-slate-400 font-medium">No completed matches yet</p>
              </div>
            ) : (
              completedMatches.map((m) => {
                const winner = m.score.winnerId;
                const categoryLabel = isMultiCategoryView ? getTournamentLabel(m.tournamentId) : undefined;
                return (
                  <div
                    key={m.id}
                    className="bg-white dark:bg-slate-900 rounded-xl border border-slate-200 dark:border-slate-800 p-4 shadow-sm"
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="text-[10px] font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider">
                        {categoryLabel ? `${categoryLabel} · ` : ''}{formatStageName(m.stage)}
                      </span>
                      {m.status === 'forfeit' && (
                        <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 px-2 py-0.5 rounded-full">
                          Forfeit
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="flex-1 min-w-0">
                        <div className={`font-semibold text-sm truncate ${
                          winner === m.pair1Id
                            ? 'text-green-700 dark:text-green-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}>
                          {winner === m.pair1Id && '🏆 '}
                          {pairNames.get(m.pair1Id) || '?'}
                        </div>
                      </div>
                      <div className="text-center shrink-0">
                        <div className="text-xs font-mono font-bold text-slate-600 dark:text-slate-400 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 rounded-lg">
                          {formatMatchScoreLine(m.score.sets)}
                        </div>
                      </div>
                      <div className="flex-1 min-w-0 text-right">
                        <div className={`font-semibold text-sm truncate ${
                          winner === m.pair2Id
                            ? 'text-green-700 dark:text-green-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}>
                          {pairNames.get(m.pair2Id) || '?'}
                          {winner === m.pair2Id && ' 🏆'}
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>

      {/* Fixed bottom bar */}
      <div className="fixed bottom-0 left-0 right-0 bg-white/90 dark:bg-slate-900/90 backdrop-blur-lg border-t border-slate-200 dark:border-slate-800 py-2 px-4 text-center z-10">
        <p className="text-[10px] text-slate-400 dark:text-slate-500">
          Auto-refreshes every 4s · Public participant view · No login required
        </p>
      </div>

    </div>
  );
}

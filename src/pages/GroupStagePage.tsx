import { useNavigate, useParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useCourtStore } from '../stores/courtStore';
import { Card, CardHeader } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { Modal } from '../components/common/Modal';
import { EmptyState } from '../components/common/EmptyState';
import { ScrollableTable } from '../components/common/ScrollableTable';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Grid3X3, Play, CheckCircle, Users, Plus, Minus, Eye } from 'lucide-react';
import { useState, useMemo, useCallback, useRef } from 'react';
import { useKeyboardScoring } from '../hooks/useKeyboardScoring';
import { useSwipeGesture } from '../hooks/useSwipeGesture';
import { useNotificationStore } from '../stores/notificationStore';
import { useConflictDetection } from '../hooks/useConflictDetection';
import { ConflictBanner } from '../components/ConflictBanner';
import { useToastStore } from '../stores/toastStore';
import { usePermissions } from '../hooks/usePermissions';
import { distributeIntoGroups, generateRoundRobinMatches } from '../utils/algorithms/roundRobinGenerator';
import { calculateGroupStandings } from '../utils/algorithms/standingsCalculator';
import { calculateMatchScore } from '../utils/scoring/badmintonRules';
import { validateMatchSets } from '../utils/scoring/matchValidation';
import { formatMatchScoreLine, formatSetLabel } from '../utils/formatters';
import { SetScore } from '../types';
import { ensureArray } from '../utils/firebaseSanitize';
import { v4 as uuidv4 } from 'uuid';

export function GroupStagePage() {
  const { id: tid } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const setStatus = useTournamentStore((s) => s.setTournamentStatus);
  const { getGroupsByTournament, createGroups, updateGroupCourt } = useGroupStore();
  const addGroups = useGroupStore((s) => s.addGroups);
  const { addMatches, getMatchesByGroup, completeMatch, updateMatchScore, getMatch, startMatch, assignCourt } = useMatchStore();
  const { getPairsByTournament, getPair } = usePairStore();
  const getCourtsByTournament = useCourtStore((s) => s.getCourtsByTournament);
  const groups = getGroupsByTournament(tid || '');
  const pairs = getPairsByTournament(tid || '');
  const courts = getCourtsByTournament(tid || '');
  const [activeTab, setActiveTab] = useState<string>('overview');
  const addToast = useToastStore((s) => s.addToast);
  const { canEditScores, canManageCourts } = usePermissions();
  const [scoringId, setScoringId] = useState<string | null>(null);
  const emptySet = (): SetScore => ({ pair1Points: 0, pair2Points: 0, isComplete: false });
  const [sets, setSets] = useState<SetScore[]>([emptySet(), emptySet(), emptySet()]);

  // Validation & confirm dialog state
  const [scoreErrors, setScoreErrors] = useState<string[]>([]);
  const [confirmAction, setConfirmAction] = useState<{ action: () => void; title: string; message: string } | null>(null);

  // Manual assignment state
  const [assignMode, setAssignMode] = useState<'auto' | 'manual'>('auto');
  const [manualGroups, setManualGroups] = useState<{ id: string; name: string; pairIds: string[]; courtId?: string }[]>([]);
  const [assignments, setAssignments] = useState<Record<string, string>>({}); // pairId -> groupId

  const addNotification = useNotificationStore((s) => s.addNotification);
  const saveScoreRef = useRef<() => void>(() => {});
  const { conflicts, resolveConflict, dismissConflict, markEditing, clearEditing } = useConflictDetection(tid || '');

  // Active set index for swipe scoring (0-based)
  const [activeSetIndex, setActiveSetIndex] = useState(0);

  const incrementScore = useCallback((setIdx: number, pairSide: 'pair1' | 'pair2', delta: number) => {
    setSets((prev) => {
      const n = [...prev];
      const key = pairSide === 'pair1' ? 'pair1Points' : 'pair2Points';
      n[setIdx] = { ...n[setIdx], [key]: Math.max(0, (n[setIdx][key] || 0) + delta) };
      return n;
    });
  }, []);

  // Swipe left = +1 for pair2, swipe right = +1 for pair1 on active set
  const swipeHandlers = useSwipeGesture({
    onSwipeLeft: () => incrementScore(activeSetIndex, 'pair2', 1),
    onSwipeRight: () => incrementScore(activeSetIndex, 'pair1', 1),
  });

  // Compute maxSets safely for the keyboard hook (tournament may be undefined)
  const _kbRawSets = tournament?.settings?.numberOfSets || 1;
  const _kbSetCount = Math.max(1, _kbRawSets === 2 ? 3 : _kbRawSets);
  const _kbKillGamePts = _kbRawSets === 2 ? (tournament?.settings?.killGamePoints || 3) : (tournament?.settings?.killGamePoints ?? 0);
  const _kbHasKillGame = _kbSetCount === 3 && _kbKillGamePts > 0;

  // Keyboard shortcuts for desktop scoring (must be called before any early returns)
  useKeyboardScoring({
    isOpen: !!scoringId,
    activeSetIndex,
    setActiveSetIndex,
    incrementScore,
    maxSets: _kbHasKillGame ? 3 : _kbSetCount,
    onSave: () => saveScoreRef.current(),
  });

  if (!tid || !tournament) return null;

  const getDesiredGroupCount = (pairCount: number) => {
    const configuredGroups = tournament.settings.numberOfGroups || 0;
    const targetBySize = Math.max(2, Math.ceil(pairCount / 3)); // target ~3 pairs per group
    if (configuredGroups > 0) return Math.min(configuredGroups, targetBySize);
    return targetBySize;
  };

  const getDefaultCourtId = (groupIndex: number) => {
    if (courts.length === 0) return undefined;
    return courts[groupIndex % courts.length].id;
  };

  // If best-of-2, auto-upgrade to best-of-3 with a kill game tiebreaker (same as knockout)
  const groupScoringSettings = useMemo(() => {
    if (tournament.settings.numberOfSets === 2) {
      return {
        ...tournament.settings,
        numberOfSets: 3,
        killGamePoints: tournament.settings.killGamePoints || 3,
      };
    }
    return tournament.settings;
  }, [tournament]);
  const configuredSetCount = Math.max(1, groupScoringSettings.numberOfSets || 1);
  const killGamePoints = groupScoringSettings.killGamePoints;
  const hasKillGame = configuredSetCount === 3 && !!killGamePoints && killGamePoints > 0;
  const knockoutAdvancersPerGroup = tournament.settings.pairsAdvancingPerGroup || 1;

  const getScoringSlotCount = () => (hasKillGame ? 3 : configuredSetCount);
  const createEmptySets = () => Array.from({ length: getScoringSlotCount() }, () => emptySet());
  const normalizeSets = (incomingSets: SetScore[]) =>
    Array.from({ length: getScoringSlotCount() }, (_, idx) => {
      const set = incomingSets[idx];
      return set
        ? {
            pair1Points: set.pair1Points ?? 0,
            pair2Points: set.pair2Points ?? 0,
            isComplete: set.isComplete ?? false,
            ...(set.winnerId ? { winnerId: set.winnerId } : {}),
            ...(set.isKillGame ? { isKillGame: set.isKillGame } : {}),
          }
        : emptySet();
    });

  const pairNames = useMemo(() => {
    const m = new Map<string, string>();
    pairs.forEach(p => m.set(p.id, p.teamName));
    return m;
  }, [pairs]);

  const handleAutoGenerate = () => {
    const ids = pairs.map(p => p.id);
    const ng = getDesiredGroupCount(ids.length);
    const dist = distributeIntoGroups(ids, ng);
    const newGroups = createGroups(tid, dist);
    const groupCourtMap = new Map<string, string | undefined>();
    newGroups.forEach((g, idx) => {
      groupCourtMap.set(g.id, getDefaultCourtId(idx));
    });
    const allM = newGroups.flatMap(g =>
      generateRoundRobinMatches(tid, g.id, g.pairIds).map(m => ({
        ...m,
        courtId: groupCourtMap.get(g.id),
      }))
    );
    addMatches(allM);
    const updated = newGroups.map(g => ({
      ...g,
      courtId: groupCourtMap.get(g.id),
      matchIds: allM.filter(m => m.groupId === g.id).map(m => m.id),
    }));
    addGroups(updated);
    addToast({ type: 'success', message: `${ng} groups generated with ${allM.length} matches` });
  };

  const handleStartManual = () => {
    const count = getDesiredGroupCount(pairs.length);
    const newGroups = Array.from({ length: count }, (_, i) => ({
      id: uuidv4(),
      name: String.fromCharCode(65 + i),
      pairIds: [] as string[],
      courtId: getDefaultCourtId(i),
    }));
    setManualGroups(newGroups);
    setAssignments({});
    setAssignMode('manual');
  };

  const handleAssign = (pairId: string, groupId: string) => {
    setAssignments(prev => {
      if (groupId === '') {
        const copy = { ...prev };
        delete copy[pairId];
        return copy;
      }
      return { ...prev, [pairId]: groupId };
    });
  };

  const handleConfirmManual = () => {
    // Build group distributions from assignments
    const groupPairMap = new Map<string, string[]>();
    manualGroups.forEach(g => groupPairMap.set(g.id, []));
    Object.entries(assignments).forEach(([pairId, groupId]) => {
      groupPairMap.get(groupId)?.push(pairId);
    });

    const groupDistribution = manualGroups.map(g => groupPairMap.get(g.id) || []);
    const groupNames = manualGroups.map(g => g.name);
    const createdGroups = createGroups(tid, groupDistribution, groupNames);

    // Generate matches for groups with >= 2 pairs
    const allM: ReturnType<typeof generateRoundRobinMatches> = [];
    const updatedGroups = createdGroups.map((g, idx) => {
      const pairIds = g.pairIds;
      const courtId = manualGroups[idx]?.courtId;
      if (pairIds.length >= 2) {
        const matches = generateRoundRobinMatches(tid, g.id, pairIds).map(m => ({ ...m, courtId }));
        allM.push(...matches);
        return { ...g, pairIds, courtId, matchIds: matches.map(m => m.id) };
      }
      return { ...g, pairIds, courtId, matchIds: [] };
    });
    addMatches(allM);
    addGroups(updatedGroups);
    setAssignMode('auto');
    setManualGroups([]);
    addToast({ type: 'success', message: `Groups assigned with ${allM.length} matches generated` });
  };

  const handleManualGroupCourtChange = (groupId: string, courtId: string) => {
    setManualGroups((prev) => prev.map((g) => (g.id === groupId ? { ...g, courtId } : g)));
  };

  const handleGroupCourtChange = (groupId: string, courtId: string) => {
    updateGroupCourt(groupId, courtId);
    const ms = getMatchesByGroup(groupId);
    ms.forEach((m) => assignCourt(m.id, courtId));
    addToast({ type: 'info', message: 'Group court updated' });
  };

  const renderCourtSelector = (groupId: string, selectedCourtId?: string) => {
    if (courts.length === 0) return null;
    return (
      <select
        value={selectedCourtId || ''}
        onChange={(e) => handleGroupCourtChange(groupId, e.target.value)}
        className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs bg-white dark:bg-slate-800 dark:text-slate-100 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 outline-none"
      >
        <option value="" disabled>Select court</option>
        {courts.map((court) => (
          <option key={court.id} value={court.id}>{court.name}</option>
        ))}
      </select>
    );
  };

  const allAssigned = pairs.every(p => assignments[p.id]);

  const openScoring = (mid: string) => {
    const m = getMatch(mid);
    const safeSets = m ? ensureArray(m.score.sets) : [];
    if (m && safeSets.length > 0) setSets(normalizeSets(safeSets));
    else setSets(createEmptySets());
    markEditing(mid);
    setActiveSetIndex(0);
    setScoreErrors([]);
    setScoringId(mid);
  };

  const saveScore = () => {
    if (!scoringId || !tournament) return;
    const m = getMatch(scoringId);
    if (!m) return;

    // Validate before saving (use groupScoringSettings which includes kill game auto-upgrade)
    const validation = validateMatchSets(sets, groupScoringSettings);
    if (!validation.valid) {
      setScoreErrors(validation.errors);
      return;
    }
    setScoreErrors([]);

    const score = calculateMatchScore(sets, m.pair1Id, m.pair2Id, groupScoringSettings);
    // Clear editing BEFORE store update so the subscription doesn't false-flag our own save
    clearEditing(scoringId);
    if (score.isComplete) {
      completeMatch(scoringId, score);
      addToast({ type: 'success', message: 'Match completed' });
      const p1Name = getPair(m.pair1Id)?.teamName || '?';
      const p2Name = getPair(m.pair2Id)?.teamName || '?';
      const winnerName = score.winnerId === m.pair1Id ? p1Name : p2Name;
      addNotification({
        tournamentId: tid!,
        type: 'match_complete',
        title: 'Match Completed',
        message: `${winnerName} won! ${p1Name} vs ${p2Name}`,
      });
    } else {
      startMatch(scoringId);
      updateMatchScore(scoringId, score);
      addToast({ type: 'info', message: 'Score saved' });
    }
    setScoringId(null);
  };
  saveScoreRef.current = saveScore;

  const allDone = groups.length > 0 && groups.every(g => {
    const ms = getMatchesByGroup(g.id);
    return ms.length > 0 && ms.every(m => m.status === 'completed' || m.status === 'forfeit');
  });

  const totalGroupMatches = groups.reduce((sum, g) => sum + getMatchesByGroup(g.id).length, 0);
  const completedGroupMatches = groups.reduce(
    (sum, g) => sum + getMatchesByGroup(g.id).filter(m => m.status === 'completed' || m.status === 'forfeit').length,
    0
  );

  // Check if kill game should be shown (sets tied 1-1)
  const getShowKillGame = () => {
    if (!hasKillGame || sets.length < 3) return false;
    let s1Won = 0, s2Won = 0;
    for (let i = 0; i < 2; i++) {
      if (sets[i].pair1Points > sets[i].pair2Points) s1Won++;
      else if (sets[i].pair2Points > sets[i].pair1Points) s2Won++;
    }
    return s1Won === 1 && s2Won === 1;
  };
  const showKillGame = getShowKillGame();

  if (groups.length === 0) {
    // Check if we're in manual assignment mode
    if (assignMode === 'manual' && manualGroups.length > 0) {
      return (
        <div className="space-y-6">
          <div>
            <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">📋 Manual Group Assignment</h2>
            <p className="text-slate-500 dark:text-slate-400 mt-1">Assign each team to a group</p>
          </div>

          <Card>
            <CardHeader title="Assign Teams to Groups" subtitle={`${Object.keys(assignments).length}/${pairs.length} teams assigned`} />
            {courts.length > 0 && (
              <div className="grid gap-2 sm:grid-cols-2 mb-4">
                {manualGroups.map((g) => (
                  <div key={g.id} className="flex items-center gap-2 p-2 rounded-lg border border-slate-100 dark:border-slate-700">
                    <span className="text-xs font-semibold text-slate-600 dark:text-slate-300 min-w-[56px]">Group {g.name}</span>
                    <select
                      value={g.courtId || ''}
                      onChange={(e) => handleManualGroupCourtChange(g.id, e.target.value)}
                      className="flex-1 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-600 text-xs bg-white dark:bg-slate-800 dark:text-slate-100 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 outline-none"
                    >
                      <option value="" disabled>Select court</option>
                      {courts.map((court) => (
                        <option key={court.id} value={court.id}>{court.name}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}
            <div className="space-y-2">
              {pairs.map(pair => (
                <div key={pair.id} className="flex items-center gap-3 p-3 rounded-lg border border-slate-100 dark:border-slate-700">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium text-slate-900 dark:text-slate-100">{pair.teamName}</div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      {pair.player1.name} & {pair.player2.name}
                    </div>
                  </div>
                  <select
                    value={assignments[pair.id] || ''}
                    onChange={(e) => handleAssign(pair.id, e.target.value)}
                    className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-600 text-sm bg-white dark:bg-slate-800 dark:text-slate-100 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 outline-none"
                  >
                    <option value="">Select group...</option>
                    {manualGroups.map(g => (
                      <option key={g.id} value={g.id}>Group {g.name}</option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
            <div className="flex gap-3 mt-6">
              <Button onClick={handleConfirmManual} disabled={!allAssigned} size="lg">
                <CheckCircle size={16} /> Confirm & Generate Matches
              </Button>
              <Button variant="ghost" onClick={() => { setAssignMode('auto'); setManualGroups([]); }}>Cancel</Button>
            </div>
            {!allAssigned && (
              <p className="text-xs text-amber-600 dark:text-amber-400 mt-2">
                Assign all teams before generating matches
              </p>
            )}
          </Card>
        </div>
      );
    }

    return (
      <div className="space-y-6">
        <div><h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Group Stage</h2></div>
        {pairs.length < 4 ? (
          <EmptyState icon={Grid3X3} title="Not enough pairs" description="You need at least 4 pairs to generate groups." />
        ) : (
          <Card className="text-center py-10">
            <p className="text-slate-600 dark:text-slate-400 mb-2">{pairs.length} pairs ready to be divided into groups</p>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">Using {getDesiredGroupCount(pairs.length)} groups (about 3 pairs per group)</p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button onClick={() => setConfirmAction({
                action: handleAutoGenerate,
                title: 'Auto Generate Groups',
                message: `This will randomly distribute ${pairs.length} pairs into ${getDesiredGroupCount(pairs.length)} groups and generate all round-robin matches. Continue?`,
              })} size="lg"><Grid3X3 size={18} /> Auto Generate Groups</Button>
              <Button onClick={handleStartManual} size="lg" variant="secondary"><Users size={18} /> Manual Assignment</Button>
            </div>
          </Card>
        )}

        {/* ConfirmDialog must render here — otherwise it's unreachable due to early return */}
        <ConfirmDialog
          isOpen={!!confirmAction}
          title={confirmAction?.title || ''}
          message={confirmAction?.message || ''}
          confirmLabel="Continue"
          variant="warning"
          onConfirm={() => { confirmAction?.action(); setConfirmAction(null); }}
          onCancel={() => setConfirmAction(null)}
        />
      </div>
    );
  }

  const scoringMatch = scoringId ? getMatch(scoringId) : null;

  return (
    <div className="space-y-6">
      {/* Conflict Banner */}
      <ConflictBanner conflicts={conflicts} onResolve={resolveConflict} onDismiss={dismissConflict} />

      <div className="flex items-start justify-between gap-4">
        <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Group Stage</h2>
        <div className="text-right">
          <Button
            variant="success"
            onClick={() => setConfirmAction({
              action: () => {
                setStatus(tid, 'knockout');
                navigate(`/tournament/${tid}/knockout`);
              },
              title: 'Advance to Knockout Stage',
              message: 'This will move the tournament to the knockout stage. Group stage results will be locked. Continue?',
            })}
            disabled={!allDone}
          >
            Generate Knockout Rounds →
          </Button>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            {completedGroupMatches}/{totalGroupMatches} matches completed
          </p>
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2">
        <button onClick={() => setActiveTab('overview')} className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${activeTab === 'overview' ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'}`}>Overview</button>
        {groups.map(g => (
          <button key={g.id} onClick={() => setActiveTab(g.id)} className={`px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${activeTab === g.id ? 'bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'}`}>Group {g.name}</button>
        ))}
      </div>

      {activeTab === 'overview' ? (
        <div className="grid gap-6 lg:grid-cols-2">
          {groups.map(group => {
            const ms = getMatchesByGroup(group.id);
            const st = calculateGroupStandings(group.pairIds, ms, pairNames, knockoutAdvancersPerGroup);
            return (
              <Card key={group.id}>
                <CardHeader
                  title={`Group ${group.name}`}
                  subtitle={`${ms.filter(m=>m.status==='completed').length}/${ms.length} matches`}
                  action={canManageCourts ? renderCourtSelector(group.id, group.courtId) : undefined}
                />
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-slate-100 dark:border-slate-700">
                    <th className="text-left py-2 px-2 font-medium text-slate-500 dark:text-slate-400">#</th>
                    <th className="text-left py-2 px-2 font-medium text-slate-500 dark:text-slate-400">Team</th>
                    <th className="text-center py-2 px-1 font-medium text-slate-500 dark:text-slate-400">W</th>
                    <th className="text-center py-2 px-1 font-medium text-slate-500 dark:text-slate-400">L</th>
                    <th className="text-center py-2 px-1 font-medium text-slate-500 dark:text-slate-400">PD</th>
                  </tr></thead>
                  <tbody>{st.map(s => (
                    <tr key={s.pairId} className={`border-b border-slate-50 dark:border-slate-700/50 ${s.qualified ? 'bg-green-50/50 dark:bg-green-900/20' : ''}`}>
                      <td className="py-2 px-2 text-slate-700 dark:text-slate-300">{s.rank}</td>
                      <td className="py-2 px-2 font-medium text-slate-900 dark:text-slate-100 truncate max-w-[120px]">{s.teamName}</td>
                      <td className="py-2 px-1 text-center text-green-600 dark:text-green-400 font-medium">{s.wins}</td>
                      <td className="py-2 px-1 text-center text-red-500 dark:text-red-400">{s.losses}</td>
                      <td className="py-2 px-1 text-center text-slate-700 dark:text-slate-300">{s.pointDifference > 0 ? '+' : ''}{s.pointDifference}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </Card>
            );
          })}
        </div>
      ) : (() => {
        const group = groups.find(g => g.id === activeTab);
        if (!group) return null;
        const ms = getMatchesByGroup(group.id);
        const st = calculateGroupStandings(group.pairIds, ms, pairNames, knockoutAdvancersPerGroup);
        const rounds = [...new Set(ms.map(m => m.round || 1))].sort((a, b) => a - b);
        return (
          <div className="space-y-6">
            <Card padding={false}>
              <div className="p-5 pb-3">
                <CardHeader title={`Group ${group.name} Standings`} action={canManageCourts ? renderCourtSelector(group.id, group.courtId) : undefined} />
              </div>
              <ScrollableTable>
                <table className="w-full text-sm">
                  <thead><tr className="border-y border-slate-100 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-800/50">
                    <th className="text-left py-2.5 px-3 font-medium text-slate-500 dark:text-slate-400">#</th>
                    <th className="text-left py-2.5 px-3 font-medium text-slate-500 dark:text-slate-400">Team</th>
                    <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">P</th>
                    <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">W</th>
                    <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">L</th>
                    <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">Sets</th>
                    <th className="text-center py-2.5 px-2 font-medium text-slate-500 dark:text-slate-400">PD</th>
                  </tr></thead>
                  <tbody>{st.map(s => (
                    <tr key={s.pairId} className={`border-b border-slate-50 dark:border-slate-700/50 ${s.qualified ? 'bg-green-50/50 dark:bg-green-900/20' : ''}`}>
                      <td className="py-2.5 px-3"><span className={`inline-flex items-center justify-center w-6 h-6 rounded-full text-xs font-bold ${s.qualified ? 'bg-green-100 dark:bg-green-900/40 text-green-700 dark:text-green-400' : 'bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-400'}`}>{s.rank}</span></td>
                      <td className="py-2.5 px-3 font-medium text-slate-900 dark:text-slate-100">{s.teamName}</td>
                      <td className="py-2.5 px-2 text-center text-slate-700 dark:text-slate-300">{s.played}</td>
                      <td className="py-2.5 px-2 text-center font-medium text-green-600 dark:text-green-400">{s.wins}</td>
                      <td className="py-2.5 px-2 text-center text-red-500 dark:text-red-400">{s.losses}</td>
                      <td className="py-2.5 px-2 text-center text-slate-700 dark:text-slate-300">{s.setsWon}-{s.setsLost}</td>
                      <td className="py-2.5 px-2 text-center text-slate-700 dark:text-slate-300">{s.pointDifference > 0 ? '+' : ''}{s.pointDifference}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </ScrollableTable>
            </Card>
            <Card>
              <CardHeader title="Matches" />
              {rounds.map(round => (
                <div key={round} className="mb-4">
                  <h4 className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider mb-2">Round {round}</h4>
                  <div className="space-y-2">
                    {ms.filter(m => (m.round || 1) === round).map(match => {
                      const a = getPair(match.pair1Id); const b = getPair(match.pair2Id);
                      return (
                        <div key={match.id} className="flex items-center gap-3 p-3 rounded-lg border border-slate-100 dark:border-slate-700 hover:border-slate-200 dark:hover:border-slate-600">
                          <div className="flex-1 min-w-0">
                            <div className={`text-sm font-medium ${match.score.winnerId === match.pair1Id ? 'text-green-700 dark:text-green-400' : 'text-slate-900 dark:text-slate-100'}`}>{a?.teamName || '?'}</div>
                            <div className={`text-sm font-medium ${match.score.winnerId === match.pair2Id ? 'text-green-700 dark:text-green-400' : 'text-slate-900 dark:text-slate-100'}`}>{b?.teamName || '?'}</div>
                          </div>
                          {match.status === 'completed' ? (
                            <div className="text-right">
                              <div className="text-sm font-mono text-slate-700 dark:text-slate-300">{formatMatchScoreLine(match.score.sets)}</div>
                              <Badge variant="success" size="sm"><CheckCircle size={10} /> Done</Badge>
                              {canEditScores && (
                                <div className="mt-1">
                                  <Button size="sm" variant="ghost" onClick={() => openScoring(match.id)}>
                                    Edit Score
                                  </Button>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="text-right space-y-1">
                              {ensureArray(match.score.sets).length > 0 && (
                                <div className="text-xs font-mono text-slate-500 dark:text-slate-400">{formatMatchScoreLine(match.score.sets)}</div>
                              )}
                              {canEditScores ? (
                                <Button size="sm" variant={match.status === 'in_progress' ? 'success' : 'secondary'} onClick={() => openScoring(match.id)}>
                                  <Play size={12} /> {match.status === 'in_progress' ? 'Continue' : 'Score'}
                                </Button>
                              ) : (
                                <Badge variant="info" size="sm"><Eye size={10} /> {match.status === 'in_progress' ? 'In Progress' : 'Pending'}</Badge>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </Card>
          </div>
        );
      })()}

      <Modal isOpen={!!scoringId} onClose={() => { clearEditing(scoringId || ''); setScoringId(null); }} title="Enter Match Score" size="lg">
        {scoringMatch && (
          <div {...swipeHandlers}>
            <div className="flex items-center justify-between mb-6">
              <div className="flex-1 text-center">
                <div className="font-bold text-slate-900 dark:text-slate-100 text-lg">{getPair(scoringMatch.pair1Id)?.teamName}</div>
              </div>
              <div className="px-4">
                <span className="text-xs font-semibold text-slate-400 dark:text-slate-500 uppercase tracking-wider bg-slate-100 dark:bg-slate-700 px-3 py-1 rounded-full">vs</span>
              </div>
              <div className="flex-1 text-center">
                <div className="font-bold text-slate-900 dark:text-slate-100 text-lg">{getPair(scoringMatch.pair2Id)?.teamName}</div>
              </div>
            </div>
            <div className="space-y-3">
              {sets.map((set, i) => {
                const isKillGame = hasKillGame && i === 2;
                const regularSetsToShow = hasKillGame ? 2 : configuredSetCount;
                const shouldShow = i < regularSetsToShow || (isKillGame && showKillGame);

                if (!shouldShow) return null;

                return (
                  <div key={i} className={`flex items-center gap-4 rounded-xl p-3 transition-shadow ${
                    isKillGame
                      ? 'bg-gradient-to-r from-red-50 dark:from-red-900/30 to-orange-50 dark:to-orange-900/20 border-2 border-orange-300 dark:border-orange-700/60'
                      : i === activeSetIndex
                        ? 'bg-slate-50 dark:bg-slate-700/50 ring-2 ring-primary-300 dark:ring-primary-700'
                        : 'bg-slate-50 dark:bg-slate-700/50'
                  }`}>
                    <span className={`text-sm font-semibold w-24 ${
                      isKillGame ? 'text-orange-600 dark:text-orange-400' : 'text-slate-400 dark:text-slate-500'
                    }`}>
                      {formatSetLabel(i, killGamePoints)}
                    </span>
                    <button type="button" onClick={() => incrementScore(i, 'pair1', -1)} className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-600 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-300 dark:hover:bg-slate-500 transition-colors shrink-0"><Minus size={14} /></button>
                    <input type="number" min="0" max={isKillGame ? killGamePoints : 30} value={set.pair1Points}
                      onFocus={() => setActiveSetIndex(i)}
                      onChange={(e) => { const n = [...sets]; n[i] = {...n[i], pair1Points: parseInt(e.target.value) || 0}; setSets(n); }}
                      className={`w-16 px-2 py-2.5 border rounded-xl text-center text-lg font-bold outline-none transition-shadow ${
                        isKillGame
                          ? 'border-orange-300 dark:border-orange-600 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 dark:focus:ring-orange-900/40 bg-white dark:bg-slate-800 dark:text-slate-100'
                          : 'border-slate-200 dark:border-slate-600 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 bg-white dark:bg-slate-800 dark:text-slate-100'
                      }`} />
                    <button type="button" onClick={() => incrementScore(i, 'pair1', 1)} className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400 flex items-center justify-center hover:bg-primary-200 dark:hover:bg-primary-800/40 transition-colors shrink-0"><Plus size={14} /></button>
                    <span className={`font-bold ${isKillGame ? 'text-orange-300 dark:text-orange-600' : 'text-slate-300 dark:text-slate-600'}`}>—</span>
                    <button type="button" onClick={() => incrementScore(i, 'pair2', -1)} className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-600 text-slate-600 dark:text-slate-300 flex items-center justify-center hover:bg-slate-300 dark:hover:bg-slate-500 transition-colors shrink-0"><Minus size={14} /></button>
                    <input type="number" min="0" max={isKillGame ? killGamePoints : 30} value={set.pair2Points}
                      onFocus={() => setActiveSetIndex(i)}
                      onChange={(e) => { const n = [...sets]; n[i] = {...n[i], pair2Points: parseInt(e.target.value) || 0}; setSets(n); }}
                      className={`w-16 px-2 py-2.5 border rounded-xl text-center text-lg font-bold outline-none transition-shadow ${
                        isKillGame
                          ? 'border-orange-300 dark:border-orange-600 focus:border-orange-500 focus:ring-2 focus:ring-orange-100 dark:focus:ring-orange-900/40 bg-white dark:bg-slate-800 dark:text-slate-100'
                          : 'border-slate-200 dark:border-slate-600 focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:focus:ring-primary-900/40 bg-white dark:bg-slate-800 dark:text-slate-100'
                      }`} />
                    <button type="button" onClick={() => incrementScore(i, 'pair2', 1)} className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400 flex items-center justify-center hover:bg-primary-200 dark:hover:bg-primary-800/40 transition-colors shrink-0"><Plus size={14} /></button>
                    {isKillGame && <span className="text-xs text-orange-500 dark:text-orange-400 font-medium">First to {killGamePoints}</span>}
                  </div>
                );
              })}
              {hasKillGame && !showKillGame && sets.length >= 2 && (
                <div className="text-center text-xs text-slate-400 dark:text-slate-500 py-2">
                  🔥 Kill game appears when sets are tied 1-1
                </div>
              )}
            </div>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center mt-3 lg:hidden">
              Swipe right = +1 left team &middot; Swipe left = +1 right team
            </p>
            <p className="text-[10px] text-slate-400 dark:text-slate-500 text-center mt-1 hidden lg:block">
              ⌨️ ← Team 1 +1 · → Team 2 +1 · ↑↓ Switch set · Enter Save · Shift+Arrow −1
            </p>
            {/* Validation errors */}
            {scoreErrors.length > 0 && (
              <div className="mt-3 p-3 rounded-xl bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800">
                {scoreErrors.map((err, i) => (
                  <p key={i} className="text-sm text-red-700 dark:text-red-400">⚠️ {err}</p>
                ))}
              </div>
            )}
            <div className="flex gap-3 mt-4">
              <Button onClick={saveScore} size="lg" className="flex-1">Save Score</Button>
              <Button variant="ghost" size="lg" onClick={() => { clearEditing(scoringId || ''); setScoreErrors([]); setScoringId(null); }}>Cancel</Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm Dialog */}
      <ConfirmDialog
        isOpen={!!confirmAction}
        title={confirmAction?.title || ''}
        message={confirmAction?.message || ''}
        confirmLabel="Continue"
        variant="warning"
        onConfirm={() => { confirmAction?.action(); setConfirmAction(null); }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}

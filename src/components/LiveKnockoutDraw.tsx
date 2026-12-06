import { useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ConfirmDialog } from './common/ConfirmDialog';
import { useCourtStore } from '../stores/courtStore';
import { getCourtIdsHeldByMatches, isUnplayedEarlyFixture } from '../utils/knockoutMaintenance';
import { Button } from './common/Button';
import { ScoringModal } from './ScoringModal';
import { useMatchStore } from '../stores/matchStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { usePairStore } from '../stores/pairStore';
import { usePermissions } from '../hooks/usePermissions';
import { useUnstartAbandonedScoring } from '../hooks/useUnstartAbandonedScoring';
import { buildLiveDraw, hasLiveDraw, type DrawFixture } from '../utils/liveKnockout';
import { calculateMatchScore, getSetWinner, getKnockoutScoringSettings, usesKillGameFormat } from '../utils/scoring/badmintonRules';
import { validateMatchSets } from '../utils/scoring/matchValidation';
import { incompleteMatchMessage } from '../utils/scoring/scoreMessages';
import { getMatchScoreRevision } from '../utils/scoreRevision';
import { formatMatchScoreLine } from '../utils/formatters';
import { ensureArray } from '../utils/firebaseSanitize';
import type { Match, SetScore, Tournament } from '../types';

export function LiveKnockoutDraw({ tournament, publicView = false }: { tournament: Tournament; publicView?: boolean }) {
  const groups = useGroupStore(s => s.groups);
  const teams = usePairStore(s => s.pairs);
  const games = useMatchStore(s => s.matches);
  const draw = useMemo(() => buildLiveDraw(tournament, Object.values(groups), Object.values(games), Object.values(teams)), [tournament, groups, games, teams]);
  const { canManageKnockout, canEditScores } = usePermissions();
  const [entry, setEntry] = useState<{ match: Match; revision: string } | null>(null);
  const [sets, setSets] = useState<SetScore[]>([]);
  const [activeSet, setActiveSet] = useState(0);
  const [error, setError] = useState('');
  const [resetOpen, setResetOpen] = useState(false);
  const pending = useRef<{ matchId: string; revision: string } | null>(null);
  useUnstartAbandonedScoring(() => pending.current);
  const [search] = useSearchParams();
  const matchStore = useMatchStore.getState;
  const settings = getKnockoutScoringSettings(tournament.settings, entry?.match.stage === 'knockout_round_robin');
  const kill = usesKillGameFormat(settings);
  const count = kill ? 3 : settings.numberOfSets;
  const liveModel = () => {
    const t = useTournamentStore.getState().tournaments[tournament.id];
    const g = Object.values(useGroupStore.getState().groups);
    const m = Object.values(matchStore().matches);
    return t && hasLiveDraw(t, g, m) ? buildLiveDraw(t, g, m, Object.values(usePairStore.getState().pairs)) : undefined;
  };
  function open(fixture: DrawFixture) {
    const latest = liveModel();
    const f = latest?.fixtures.find(row => row.match.id === fixture.match.id);
    if (!canEditScores || publicView || !f?.ready || latest?.conflict) return;
    if (f.match.pair1Id !== fixture.match.pair1Id || f.match.pair2Id !== fixture.match.pair2Id) {
      setError('The opponents changed. Review the updated fixture before starting.'); return;
    }
    let m = matchStore().getMatch(f.match.id);
    let projection: Match | undefined;
    if (!m || (isUnplayedEarlyFixture(m) && (m.pair1Id !== f.match.pair1Id || m.pair2Id !== f.match.pair2Id))) {
      if (!canManageKnockout) { setError('Ask an organizer to confirm the updated opponents.'); return; }
      m = { ...f.match, earlyGroupIds: f.groupIds };
      projection = m;
    }
    if (m.status === 'scheduled') {
      const result = matchStore().startMatch(m.id, { expectedRevision: getMatchScoreRevision(m) }, projection);
      if (!result.ok) { setError(result.message); return; }
      m = matchStore().getMatch(m.id)!;
      pending.current = { matchId: m.id, revision: getMatchScoreRevision(m) };
    }
    if (m.status !== 'in_progress') return;
    setEntry({ match: m, revision: getMatchScoreRevision(m) });
    const length = m.stage === 'knockout_round_robin' ? 1 : settings.numberOfSets;
    setSets(Array.from({ length }, (_, i) => ensureArray(m.score.sets)[i] ?? { pair1Points: 0, pair2Points: 0, isComplete: false }));
    setActiveSet(0);
    setError('');
  }
  function close() {
    if (pending.current) matchStore().unstartMatch(pending.current.matchId, { expectedRevision: pending.current.revision });
    pending.current = null;
    setEntry(null);
    setError('');
  }
  function save(progress = false) {
    if (!entry || !canEditScores || publicView) return;
    const latest = liveModel();
    if (latest?.conflict || !latest?.fixtures.some(f => f.match.id === entry.match.id && f.ready)) {
      setError('The draw changed. Reopen this match before saving.'); return;
    }
    const validation = validateMatchSets(sets, settings);
    if (!validation.valid) { setError(validation.errors.join(' ')); return; }
    const score = calculateMatchScore(sets, entry.match.pair1Id, entry.match.pair2Id, settings);
    if (!progress && !score.isComplete) { setError(incompleteMatchMessage(settings)); return; }
    const command = progress ? matchStore().saveMatchProgress : matchStore().completeMatch;
    const result = command(entry.match.id, score, { expectedRevision: entry.revision });
    if (!result.ok) { setError(result.message); return; }
    pending.current = null;
    close();
  }
  function resetEarlyFixtures() {
    if (!canManageKnockout || publicView || !liveModel()?.conflict) return;
    const ids = matchStore().getMatchesByTournament(tournament.id).filter(m => m.earlyGroupIds).map(m => m.id);
    const courts = useCourtStore.getState();
    getCourtIdsHeldByMatches(courts.getCourtsByTournament(tournament.id), ids).forEach(courts.clearStaleCourtAssignment);
    matchStore().deleteMatchesByIds(ids);
    setResetOpen(false);
  }
  function finalize() {
    const latest = liveModel();
    if (!canManageKnockout || publicView || !latest?.allDone || latest.conflict || !latest.fixtures.length
      || latest.fixtures.some(f => f.match.status === 'in_progress')) return;
    // Keep IDs, score revisions, live courts and history when handing over to the normal finals screens.
    const records = latest.fixtures.map(f => f.match);
    const activeIds = new Set(records.map(m => m.id));
    const obsolete = matchStore().getMatchesByTournament(tournament.id).filter(m => isUnplayedEarlyFixture(m) && !activeIds.has(m.id));
    if (obsolete.length) matchStore().deleteMatchesByIds(obsolete.map(m => m.id));
    const missing = records.filter(m => {
      const existing = matchStore().getMatch(m.id);
      return !existing || isUnplayedEarlyFixture(existing);
    });
    if (missing.length) matchStore().addMatches(missing);
    useTournamentStore.getState().updateTournament(tournament.id, {
      status: 'knockout', knockoutBracket: latest.bracket, plateBracket: latest.plateBracket,
      finalPoolMatchIds: latest.bracket ? undefined : records.map(m => m.id),
    });
  }
  const split = kill && !!sets[0] && !!sets[1] && getSetWinner(sets[0], settings, 0) && getSetWinner(sets[1], settings, 1)
    && getSetWinner(sets[0], settings, 0) !== getSetWinner(sets[1], settings, 1);
  return <section aria-label="Live knockout draw" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
    <h2 className="text-xl font-bold">{tournament.categoryLabel ? tournament.categoryLabel + ' · ' : ''}Live knockout draw</h2>
    <p className="text-sm text-slate-600 dark:text-slate-300">Projected opponents update with group results. Confirmed fixtures can go on court.</p>
    {draw.allDone && draw.unresolvedTie && <p role="status">Some group ranks are still tied. Organizers should review the group standings before accepting the full draw.</p>}
    {draw.conflict && <p role="alert">Qualification changed after a match was created. Review the group results and knockout settings before continuing.</p>}
    {draw.conflict && canManageKnockout && !publicView && <Button variant="secondary" onClick={() => setResetOpen(true)}>Reset early fixtures</Button>}
    <ConfirmDialog isOpen={resetOpen} title="Reset early knockout fixtures?" message="This clears the early knockout scores and frees their courts. All group scores are kept."
      confirmLabel="Reset early fixtures" onConfirm={resetEarlyFixtures} onCancel={() => setResetOpen(false)} />
    {error && !entry && <p role="alert">{error}</p>}
    <ul className="grid gap-2 sm:grid-cols-2">{draw.fixtures.filter(f => !f.match.isBye).map(f => {
      const m = f.match;
      const done = m.status === 'completed' || m.status === 'forfeit';
      const stored = games[m.id];
      const label = done ? 'Final score' : m.status === 'in_progress' ? 'On court' : f.ready ? 'Confirmed' : 'Projected';
      return <li key={m.id} className={'rounded-xl border p-3 ' + (search.get('match') === m.id ? 'border-teal-600' : 'border-slate-200 dark:border-slate-700')}>
        <div className="flex flex-wrap justify-between gap-2 text-xs font-semibold"><span>{f.label}</span><span>{label}</span></div>
        <p className="my-2 text-sm font-medium">{f.sides[0]} <span className="text-slate-500">vs</span> {f.sides[1]}</p>
        {done && <strong>{formatMatchScoreLine(ensureArray(m.score.sets))}</strong>}
        {!publicView && canEditScores && (stored || canManageKnockout) && f.ready && !done && !draw.conflict &&
          <Button onClick={() => open(f)}>{m.status === 'in_progress' ? 'Continue scoring' : 'Start scoring'}</Button>}
      </li>;
    })}</ul>
    {!publicView && draw.allDone && draw.fixtures.some(f => f.match.status === 'in_progress') && <p className="text-sm">Finish the matches on court to open the full knockout stage.</p>}
    {!publicView && canManageKnockout && draw.allDone && <Button onClick={finalize} disabled={draw.conflict || !!entry || draw.fixtures.some(f => f.match.status === 'in_progress')}>Open full knockout stage</Button>}
    {entry && <ScoringModal isOpen onClose={close} pair1Name={teams[entry.match.pair1Id]?.teamName || 'Team 1'} pair2Name={teams[entry.match.pair2Id]?.teamName || 'Team 2'}
      sets={sets} setSets={setSets} hasKillGame={kill} killGamePoints={settings.killGamePoints} configuredSetCount={count} showKillGame={!!split}
      activeSetIndex={activeSet} setActiveSetIndex={setActiveSet} incrementScore={(idx, side, delta) => {
        const key = side === 'pair1' ? 'pair1Points' : 'pair2Points';
        setSets(prev => prev.map((s, i) => i === idx ? { ...s, [key]: Math.max(0, s[key] + delta) } : s));
      }} onSave={() => save()} onSaveProgress={() => save(true)} scoreErrors={error ? [error] : []} />}
  </section>;
}

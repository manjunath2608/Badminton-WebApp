import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle, UserX } from 'lucide-react';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { useToastStore } from '../stores/toastStore';
import { Modal } from './common/Modal';
import { Button } from './common/Button';
import { Badge } from './common/Badge';
import { Pair, Match } from '../types';
import { advanceMatchWinner, findBracketForMatch, getBracketMatches, getKnockoutStageStatus } from '../utils/plateBracket';
import { getForfeitScoring } from '../utils/scoring/forfeitScoring';
import { formatMatchSchedule } from '../utils/formatters';
import { getMatchStageLabel } from '../utils/matchStageLabel';
import { resolveWithdrawnWalkovers } from '../utils/knockoutMaintenance';
import { getWithdrawnPairIds } from '../utils/tournamentEligibility';
import { usePermissions } from '../hooks/usePermissions';

interface Props {
  pair: Pair | null;
  isOpen: boolean;
  onClose: () => void;
}

function isTerminal(match: Match) {
  return match.status === 'completed' || match.status === 'forfeit' || match.status === 'cancelled';
}

function opponentId(match: Match, pairId: string): string | undefined {
  if (match.pair1Id === pairId) return match.pair2Id || undefined;
  if (match.pair2Id === pairId) return match.pair1Id || undefined;
  return undefined;
}

export function WithdrawalForfeitWizard({ pair, isOpen, onClose }: Props) {
  const [reason, setReason] = useState('');
  const [working, setWorking] = useState(false);
  const tournament = useTournamentStore((s) => pair ? s.tournaments[pair.tournamentId] : undefined);
  const updateTournament = useTournamentStore((s) => s.updateTournament);
  const setTournamentStatus = useTournamentStore((s) => s.setTournamentStatus);
  const updatePair = usePairStore((s) => s.updatePair);
  const getPair = usePairStore((s) => s.getPair);
  const matchesRecord = useMatchStore((s) => s.matches);
  const forfeitMatch = useMatchStore((s) => s.forfeitMatch);
  const addMatches = useMatchStore((s) => s.addMatches);
  const addToast = useToastStore((s) => s.addToast);
  const { canManageTeams } = usePermissions();

  const tournamentMatches = useMemo(
    () => (pair ? Object.values(matchesRecord).filter((match) => match.tournamentId === pair.tournamentId) : []),
    [matchesRecord, pair]
  );
  const pairMatches = useMemo(() => (
    pair
      ? tournamentMatches.filter((match) => match.pair1Id === pair.id || match.pair2Id === pair.id)
      : []
  ), [pair, tournamentMatches]);
  const pendingMatches = pairMatches.filter((match) => !isTerminal(match));
  const completedMatches = pairMatches.filter(isTerminal);

  const handleClose = () => {
    setReason('');
    onClose();
  };

  const handleConfirm = () => {
    if (!pair || !tournament || !canManageTeams) return;
    setWorking(true);

    const timestamp = new Date().toISOString();
    updatePair(pair.id, {
      withdrawnAt: timestamp,
      withdrawalReason: reason.trim() || undefined,
      checkedIn: false,
      checkedInAt: undefined,
    });

    let currentBracket = tournament.knockoutBracket;
    let currentPlateBracket = tournament.plateBracket;
    let forfeited = 0;
    let skipped = 0;

    pendingMatches.forEach((match) => {
      const winnerId = opponentId(match, pair.id);
      if (!winnerId) {
        skipped += 1;
        return;
      }

      const { setsToWin, pointsPerSet } = getForfeitScoring(match, tournament.settings);
      forfeitMatch(match.id, winnerId, setsToWin, pointsPerSet);
      forfeited += 1;

      if ((currentBracket || currentPlateBracket) && match.stage !== 'group' && match.stage !== 'knockout_round_robin') {
        // Route to the bracket that owns the match (main or plate); the other is untouched.
        const liveTournament = { ...tournament, knockoutBracket: currentBracket, plateBracket: currentPlateBracket };
        const allMatches = Object.values(useMatchStore.getState().matches);
        const handle = findBracketForMatch(liveTournament, match.id);
        if (handle) {
          const loserId = match.pair1Id === winnerId ? match.pair2Id : match.pair1Id;
          const routed = advanceMatchWinner(
            liveTournament,
            match.id,
            winnerId,
            loserId,
            getBracketMatches(handle.bracket, allMatches)
          );
          if (routed) {
            if (routed.knockoutBracket) currentBracket = routed.knockoutBracket;
            if (routed.plateBracket) currentPlateBracket = routed.plateBracket;
            addMatches(routed.matches);
          }
        }
      }
    });

    if (currentBracket || currentPlateBracket) {
      // A winner just advanced may now face a team that withdrew earlier while waiting for a TBD
      // opponent: walk it through too (repeats down the bracket).
      const withdrawnPairIds = getWithdrawnPairIds(
        Object.values(usePairStore.getState().pairs).filter((p) => p.tournamentId === pair.tournamentId)
      );
      withdrawnPairIds.add(pair.id);
      const walked = resolveWithdrawnWalkovers(
        { knockoutBracket: currentBracket, plateBracket: currentPlateBracket },
        withdrawnPairIds,
        {
          getMatches: () => useMatchStore.getState().getMatchesByTournament(pair.tournamentId),
          forfeit: (match, winnerId) => {
            const scoring = getForfeitScoring(match, tournament.settings);
            return forfeitMatch(match.id, winnerId, scoring.setsToWin, scoring.pointsPerSet).ok;
          },
          saveMatches: (matches) => addMatches(matches),
        }
      );
      currentBracket = walked.knockoutBracket;
      currentPlateBracket = walked.plateBracket;
      forfeited += walked.walkovers.length;

      updateTournament(pair.tournamentId, {
        ...(currentBracket ? { knockoutBracket: currentBracket } : {}),
        ...(currentPlateBracket ? { plateBracket: currentPlateBracket } : {}),
      });
      if (currentBracket) {
        try { localStorage.setItem(`badminton-bracket-${pair.tournamentId}`, JSON.stringify(currentBracket)); } catch { /* ignore storage cleanup errors */ }
      }

      // The event is complete only when the main bracket AND the plate (if any) are finished.
      const stageStatus = getKnockoutStageStatus(
        { ...tournament, knockoutBracket: currentBracket, plateBracket: currentPlateBracket },
        Object.values(useMatchStore.getState().matches)
      );
      if (currentBracket && stageStatus.complete) {
        setTournamentStatus(pair.tournamentId, 'completed');
      }
    }

    const updatedFinalPoolMatches = useMatchStore.getState()
      .getMatchesByTournament(pair.tournamentId)
      .filter((match) => match.stage === 'knockout_round_robin');
    if (updatedFinalPoolMatches.length > 0 && updatedFinalPoolMatches.every(isTerminal)) {
      setTournamentStatus(pair.tournamentId, 'completed');
    }

    addToast({
      type: 'warning',
      message: forfeited > 0
        ? `${pair.teamName} withdrawn. ${forfeited} pending match${forfeited === 1 ? '' : 'es'} forfeited${skipped ? `, ${skipped} skipped` : ''}.`
        : `${pair.teamName} marked withdrawn.`,
    });
    setWorking(false);
    handleClose();
  };

  if (!pair || !tournament) return null;

  return (
    <Modal isOpen={isOpen} onClose={handleClose} title="Withdrawal / Forfeit Wizard" size="lg">
      <div className="space-y-5">
        <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 dark:border-amber-800/70 dark:bg-amber-950/25">
          <div className="flex gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-900/50 dark:text-amber-300">
              <UserX size={20} />
            </span>
            <div>
              <div className="text-sm font-black text-amber-950 dark:text-amber-100">{pair.teamName}</div>
              <p className="mt-1 text-sm text-amber-800 dark:text-amber-200">
                This keeps the team record for standings, marks the team withdrawn, and forfeits only unplayed matches to the opponent.
              </p>
            </div>
          </div>
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-semibold text-slate-700 dark:text-slate-200">
            Reason or note
          </label>
          <textarea
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            rows={3}
            className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-base text-slate-900 outline-none sm:text-sm transition focus:border-primary-500 focus:ring-2 focus:ring-primary-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:focus:ring-primary-900/40"
            placeholder="Optional: injury, no-show, schedule conflict..."
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Pending matches</div>
              <Badge variant={pendingMatches.length ? 'warning' : 'success'}>{pendingMatches.length}</Badge>
            </div>
            <div className="max-h-52 space-y-2 overflow-y-auto">
              {pendingMatches.length === 0 ? (
                <div className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                  <CheckCircle size={15} /> No unplayed matches to forfeit.
                </div>
              ) : pendingMatches.map((match) => {
                const opponent = opponentId(match, pair.id);
                return (
                  <div key={match.id} className="rounded-lg bg-slate-50 p-2 text-sm dark:bg-slate-800">
                    <div className="font-semibold text-slate-800 dark:text-slate-100">
                      {getMatchStageLabel(match, tournament)} vs {opponent ? getPair(opponent)?.teamName || 'Opponent' : 'TBD'}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      {formatMatchSchedule(match.scheduledTime) || (match.status === 'in_progress' ? 'Live match' : 'Not scheduled')}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
            <div className="mb-2 flex items-center justify-between gap-2">
              <div className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Already resolved</div>
              <Badge variant="default">{completedMatches.length}</Badge>
            </div>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Completed, cancelled, and already-forfeited matches stay unchanged for auditability.
            </p>
          </div>
        </div>

        {pendingMatches.some((match) => !opponentId(match, pair.id)) && (
          <div className="flex gap-2 rounded-xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
            <AlertTriangle size={16} className="mt-0.5 shrink-0" />
            Some placeholder matches have no opponent yet. They will be left for bracket correction when the opponent is known.
          </div>
        )}

        <div className="flex flex-col-reverse gap-3 sm:flex-row">
          <Button variant="danger" size="lg" onClick={handleConfirm} loading={working} disabled={!canManageTeams}>
            <UserX size={16} /> Confirm Withdrawal
          </Button>
          <Button variant="ghost" size="lg" onClick={handleClose}>Cancel</Button>
        </div>
      </div>
    </Modal>
  );
}

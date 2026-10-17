import { useMemo, useState } from 'react';
import { ChevronRight, Users } from 'lucide-react';
import { Modal } from '../common/Modal';
import { WithdrawalForfeitWizard } from '../WithdrawalForfeitWizard';
import { usePairStore } from '../../stores/pairStore';
import { getCompetingPairs } from '../../utils/tournamentEligibility';
import type { Pair } from '../../types';

interface WithdrawTeamSheetProps {
  tournamentId: string;
  isOpen: boolean;
  onClose: () => void;
}

/**
 * Game-day entry to the withdrawal / walkover flow: a bottom sheet listing the teams still in the
 * event (48px rows). Picking a team closes the list and opens the existing `WithdrawalForfeitWizard`
 * for that team, so the withdrawal rules and what is saved stay in one place.
 */
export function WithdrawTeamSheet({ tournamentId, isOpen, onClose }: WithdrawTeamSheetProps) {
  const pairsById = usePairStore((s) => s.pairs);
  const [selected, setSelected] = useState<Pair | null>(null);

  const teams = useMemo(
    () => getCompetingPairs(Object.values(pairsById).filter((pair) => pair.tournamentId === tournamentId))
      .sort((a, b) => a.teamName.localeCompare(b.teamName)),
    [pairsById, tournamentId],
  );

  const closeAll = () => {
    setSelected(null);
    onClose();
  };

  return (
    <>
      <Modal isOpen={isOpen && !selected} onClose={closeAll} title="Walkover / withdraw" size="sm">
        <p className="type-body mb-3 text-slate-600">Pick the team that is withdrawing or giving a walkover.</p>
        {teams.length === 0 ? (
          <div className="flex items-center gap-2 rounded-lg border border-dashed border-slate-200 px-3 py-4 text-sm text-slate-600">
            <Users size={18} aria-hidden="true" /> No active teams to withdraw.
          </div>
        ) : (
          <ul className="-mx-4 divide-y divide-slate-100 border-y border-slate-100 sm:-mx-5">
            {teams.map((pair) => (
              <li key={pair.id}>
                <button
                  type="button"
                  onClick={() => setSelected(pair)}
                  className="flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 sm:px-5"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-slate-900">{pair.teamName}</span>
                    <span className="type-caption block truncate">{pair.player1.name} &amp; {pair.player2.name}</span>
                  </span>
                  <ChevronRight size={16} className="shrink-0 text-slate-400" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Modal>
      <WithdrawalForfeitWizard pair={selected} isOpen={isOpen && !!selected} onClose={closeAll} />
    </>
  );
}

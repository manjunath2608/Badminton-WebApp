import { useEffect, useMemo } from 'react';
import { Banknote, ChevronRight } from 'lucide-react';
import { SummaryStrip } from '../layout/SummaryStrip';
import { usePermissions } from '../../hooks/usePermissions';
import { usePairStore } from '../../stores/pairStore';
import { subscribeToRegistrationRequests, useRegistrationRequestStore } from '../../stores/registrationRequestStore';
import { useTournamentStore } from '../../stores/tournamentStore';
import { formatSek } from '../../utils/eventBriefing';
import { buildPaymentSummary, feePerTeamFor } from '../../utils/paymentSummary';

export interface PaymentsStripProps {
  /** Category tournament ids this strip covers (one id for a plain tournament). */
  tournamentIds: string[];
  /** Where the row links to (Teams, filtered to unpaid). */
  to: string;
  /** Load the registration requests too (Today has no requests panel that does it). */
  subscribe?: boolean;
}

/**
 * One-line payments status for Today during prep: "5 of 8 paid · 1 200 of 2 400 SEK", linking to Teams.
 * Self-gating: renders NOTHING (and loads nothing) unless `canManagePayments`, and nothing when there is
 * nobody to collect from. Never mount on a public page or on game-day Today.
 */
export function PaymentsStrip({ tournamentIds, to, subscribe = false }: PaymentsStripProps) {
  const { canManagePayments } = usePermissions();
  const pairsRecord = usePairStore((s) => s.pairs);
  const requests = useRegistrationRequestStore((s) => s.requests);
  const tournaments = useTournamentStore((s) => s.tournaments);
  const idKey = tournamentIds.join('|');

  useEffect(() => {
    if (!canManagePayments || !subscribe) return undefined;
    const unsubscribers = (idKey ? idKey.split('|') : []).map((id) => subscribeToRegistrationRequests(id, () => {}));
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe());
  }, [canManagePayments, subscribe, idKey]);

  const summary = useMemo(() => buildPaymentSummary({
    pairs: Object.values(pairsRecord).filter((pair) => pair.isActive),
    requests,
    tournamentIds: new Set(idKey ? idKey.split('|') : []),
    feePerTeamOf: (id) => feePerTeamFor(tournaments, id),
  }), [pairsRecord, requests, tournaments, idKey]);

  if (!canManagePayments || summary.total === 0) return null;

  const collected = formatSek(summary.collected).replace(/\s*SEK$/, '');
  return (
    <SummaryStrip
      icon={Banknote}
      label="Payments"
      value={`${summary.paid} of ${summary.total} paid · ${collected} of ${formatSek(summary.expected)}`}
      status={summary.unpaid > 0 ? 'attention' : 'ok'}
      to={to}
      action={<span className="inline-flex items-center gap-1 text-sm font-semibold text-primary-700">Review<ChevronRight size={16} aria-hidden="true" /></span>}
    />
  );
}

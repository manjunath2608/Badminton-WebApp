import { useEffect, useMemo } from 'react';
import { Banknote, Mail, MessageCircle } from 'lucide-react';
import { Button } from './common/Button';
import { Card, CardHeader } from './common/Card';
import { AccordionSection } from './layout/AccordionSection';
import { useCopy } from '../hooks/useCopy';
import { usePermissions } from '../hooks/usePermissions';
import { usePairStore } from '../stores/pairStore';
import { subscribeToRegistrationRequests, useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { formatSek } from '../utils/eventBriefing';
import { buildPaymentSummary, feePerTeamFor } from '../utils/paymentSummary';

interface PaymentsSummaryProps {
  /** Category tournament ids this summary covers (one id for a plain tournament). */
  tournamentIds: string[];
  /** Load the registration requests too (the dashboard has no requests panel that does it). */
  subscribe?: boolean;
  /** Render without the card and title, for use inside an accordion that already names it "Payments". */
  bare?: boolean;
}

function Tile({ label, value, tone }: { label: string; value: number; tone: 'green' | 'amber' | 'red' }) {
  const tones = {
    green: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    amber: 'border-amber-200 bg-amber-50 text-amber-900',
    red: 'border-red-200 bg-red-50 text-red-800',
  } as const;
  return (
    <div className={`min-h-[72px] rounded-lg border px-3 py-2 ${tones[tone]}`} data-testid={`payments-${label.toLowerCase()}`}>
      <div className="type-stat">{value}</div>
      <div className="mt-1 text-xs font-semibold uppercase tracking-[0.08em]">{label}</div>
    </div>
  );
}

function usePaymentsData(tournamentIds: string[], subscribe: boolean) {
  // Admin / owner only: editors, scorekeepers and viewers get nothing (and no extra data loading).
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

  return { canManagePayments, summary };
}

/**
 * Admin / owner only: who has paid, how much is in, and one-tap reminder lists for the people who
 * have not. Never mount on a public or spectator page.
 */
export function PaymentsSummary({ tournamentIds, subscribe = false, bare = false }: PaymentsSummaryProps) {
  const copy = useCopy();
  const { canManagePayments, summary } = usePaymentsData(tournamentIds, subscribe);

  if (!canManagePayments || summary.total === 0) return null;

  const subtitle = `${summary.total} team${summary.total === 1 ? '' : 's'} and player${summary.total === 1 ? '' : 's'} counted. A team pays the full fee, a player waiting for a partner half.`;

  const body = (
    <>
      <div className="grid grid-cols-3 gap-2 sm:max-w-md">
        <Tile label="Paid" value={summary.paid} tone="green" />
        <Tile label="Reported" value={summary.reported} tone="amber" />
        <Tile label="Unpaid" value={summary.unpaid} tone="red" />
      </div>
      <p className="mt-3 flex flex-wrap items-center gap-x-2 text-sm text-slate-700" data-testid="payments-amounts">
        <Banknote size={16} className="text-slate-500" aria-hidden="true" />
        <span>
          Collected <strong className="tabular-nums">{formatSek(summary.collected)}</strong> of{' '}
          <strong className="tabular-nums">{formatSek(summary.expected)}</strong> expected
        </span>
        {summary.reportedAmount > 0 && (
          <span className="text-amber-800">(+ {formatSek(summary.reportedAmount)} reported, waiting for your confirmation)</span>
        )}
      </p>
      <div className="mt-3 grid gap-2 sm:flex sm:flex-wrap" role="group" aria-label="Remind people who have not paid">
        <Button
          size="md"
          variant="secondary"
          disabled={summary.unpaidPhones.length === 0}
          onClick={() => copy(summary.unpaidPhones.join('\n'), `${summary.unpaidPhones.length} WhatsApp number${summary.unpaidPhones.length === 1 ? '' : 's'}`)}
          title="One number per line, for a WhatsApp broadcast list"
        >
          <MessageCircle size={16} aria-hidden="true" /> Copy WhatsApp numbers of unpaid ({summary.unpaidPhones.length})
        </Button>
        <Button
          size="md"
          variant="secondary"
          disabled={summary.unpaidEmails.length === 0}
          onClick={() => copy(summary.unpaidEmails.join(', '), `${summary.unpaidEmails.length} email${summary.unpaidEmails.length === 1 ? '' : 's'}`)}
          title="Comma-separated, ready for the BCC field"
        >
          <Mail size={16} aria-hidden="true" /> Copy emails of unpaid ({summary.unpaidEmails.length})
        </Button>
      </div>
    </>
  );

  if (bare) {
    return (
      <div>
        <p className="type-caption mb-3">{subtitle}</p>
        {body}
      </div>
    );
  }

  return (
    <Card>
      <CardHeader title="Payments" subtitle={subtitle} />
      {body}
    </Card>
  );
}

/**
 * The Payments accordion on Teams (the canonical home of payments). Admin / owner only: renders nothing
 * (and loads nothing) for anyone else, or when there is nobody to collect from. Collapsed it still says
 * "5 of 8 paid"; the content is the existing `PaymentsSummary`.
 */
export function PaymentsSection({ tournamentIds, subscribe = false, defaultOpen = false }: {
  tournamentIds: string[];
  subscribe?: boolean;
  defaultOpen?: boolean;
}) {
  const { canManagePayments, summary } = usePaymentsData(tournamentIds, subscribe);
  if (!canManagePayments || summary.total === 0) return null;
  const collected = formatSek(summary.collected).replace(/\s*SEK$/, '');
  return (
    <AccordionSection
      id="payments"
      title="Payments"
      summary={`${summary.paid} of ${summary.total} paid · ${collected} of ${formatSek(summary.expected)}`}
      status={summary.unpaid > 0 ? 'attention' : 'ok'}
      defaultOpen={defaultOpen}
    >
      <PaymentsSummary tournamentIds={tournamentIds} bare />
    </AccordionSection>
  );
}

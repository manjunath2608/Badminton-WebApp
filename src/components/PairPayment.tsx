import { Banknote } from 'lucide-react';
import { Badge } from './common/Badge';
import { Button } from './common/Button';
import { usePairStore } from '../stores/pairStore';
import type { Pair } from '../types';
import { PAYMENT_BADGE_VARIANT, PAYMENT_LABELS, pairPaymentState } from '../utils/payment';

/** Organizer-only payment badge for a team. Never rendered on public pages. */
export function PairPaymentBadge({ pair }: { pair: Pair }) {
  const state = pairPaymentState(pair);
  return <Badge variant={PAYMENT_BADGE_VARIANT[state]}>{PAYMENT_LABELS[state]}</Badge>;
}

/** Editor+ control: confirm a team as paid, or flip it back to unpaid. */
export function PairPaymentToggle({ pair }: { pair: Pair }) {
  const setPairPayment = usePairStore((s) => s.setPairPayment);
  const state = pairPaymentState(pair);
  const label = state === 'paid' ? 'Mark unpaid' : state === 'reported_paid' ? 'Confirm paid' : 'Mark paid';
  return (
    <Button
      type="button"
      size="sm"
      variant={state === 'paid' ? 'secondary' : 'success'}
      aria-label={`${label} for ${pair.teamName}`}
      onClick={() => setPairPayment(pair.id, state === 'paid' ? 'unpaid' : 'paid')}
    >
      <Banknote size={13} /> {label}
    </Button>
  );
}

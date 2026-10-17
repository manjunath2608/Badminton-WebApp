import { useState, type KeyboardEvent } from 'react';
import { Check, Clock, X } from 'lucide-react';
import { usePermissions } from '../hooks/usePermissions';
import { usePairStore } from '../stores/pairStore';
import { useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { useToastStore } from '../stores/toastStore';
import type { Pair, PaymentStatus } from '../types';
import type { RegistrationRequest } from '../types/registrationRequest';
import { pairPaymentState, requestPaymentStateOf, type PaymentState } from '../utils/payment';

/**
 * Admin / owner only payment UI (see `canManagePayments` in types/auth.ts). Every wrapper here reads
 * the permission itself and renders NOTHING for anyone else, so no caller can leak payment state by
 * forgetting a prop. Never render any of this on public pages.
 */

const SEGMENT_BASE = 'inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-1.5 whitespace-nowrap px-2 text-sm font-semibold leading-none transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none sm:h-9 sm:w-24 sm:flex-none aria-disabled:cursor-default';
const ICON = 'h-4 w-4 shrink-0';

const BORDER_BY_STATE: Record<PaymentState, string> = {
  unpaid: 'border-red-300',
  reported_paid: 'border-amber-400',
  paid: 'border-emerald-600',
};

interface PaymentControlProps {
  state: PaymentState;
  /** Who is being marked (team name or person name): used in labels and the toast. */
  name: string;
  /** Saving in flight: the control stays the same size but cannot be tapped. */
  pending?: boolean;
  disabled?: boolean;
  onChange: (status: PaymentStatus) => void;
}

/**
 * "Unpaid | Reported | Paid" segmented radiogroup, identical on every row: same size (44px phone /
 * 36px desktop), three equal segments, same icons and colours, and it never changes height between
 * states. "Reported" shows when the registrant said they paid; tapping Paid then confirms it. One tap
 * marks paid, one tap on Unpaid undoes it. Full width under the name on phones, right-aligned on desktop.
 */
export function PaymentControl({ state, name, pending = false, disabled = false, onChange }: PaymentControlProps) {
  const addToast = useToastStore((s) => s.addToast);
  const blocked = pending || disabled;
  const reported = state === 'reported_paid';

  const set = (status: PaymentStatus) => {
    if (blocked) return;
    const next: PaymentState = status === 'paid' ? 'paid' : 'unpaid';
    if (state === next) return;
    onChange(status);
    addToast({ type: 'success', message: `Marked ${name} as ${status}` });
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {
      event.preventDefault();
      set('unpaid');
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      event.preventDefault();
      set('paid');
    }
  };

  const tone = (selected: boolean, selectedClass: string, hoverClass: string) => (
    selected ? selectedClass : `bg-white text-slate-600 ${hoverClass}`
  );

  return (
    <div className="flex w-full justify-stretch sm:justify-end" data-testid="payment-control" data-payment-state={state}>
      <div
        role="radiogroup"
        aria-label={`Payment for ${name}`}
        aria-busy={pending || undefined}
        onKeyDown={onKeyDown}
        className={`flex w-full min-w-0 divide-x divide-slate-200 overflow-hidden rounded-lg border-2 sm:w-auto ${BORDER_BY_STATE[state]}`}
      >
        <button
          type="button"
          role="radio"
          aria-checked={state === 'unpaid'}
          aria-label={`Mark ${name} as unpaid`}
          tabIndex={state === 'paid' ? -1 : 0}
          disabled={blocked}
          onClick={() => set('unpaid')}
          className={`${SEGMENT_BASE} ${tone(state === 'unpaid', 'bg-red-600 text-white', 'hover:bg-red-50 hover:text-red-700')}`}
        >
          <X className={ICON} aria-hidden="true" />
          Unpaid
        </button>
        {/* Status only: the registrant said they paid. Not an action, so it is not focusable. */}
        <span
          role="radio"
          aria-checked={reported}
          aria-disabled="true"
          aria-label="Reported paid by registrant, waiting for confirmation"
          className={`${SEGMENT_BASE} ${reported ? 'bg-amber-100 text-amber-900' : 'bg-white text-slate-400'}`}
        >
          <Clock className={ICON} aria-hidden="true" />
          Reported
        </span>
        <button
          type="button"
          role="radio"
          aria-checked={state === 'paid'}
          aria-label={reported ? `Confirm payment for ${name}` : `Mark ${name} as paid`}
          tabIndex={state === 'unpaid' ? -1 : 0}
          disabled={blocked}
          onClick={() => set('paid')}
          className={`${SEGMENT_BASE} ${tone(state === 'paid', 'bg-emerald-600 text-white', 'hover:bg-emerald-50 hover:text-emerald-800')}`}
        >
          <Check className={ICON} aria-hidden="true" />
          Paid
        </button>
      </div>
    </div>
  );
}

/** Payment control for a team (a pair). Admin / owner only; renders nothing for anyone else. */
export function PairPaymentControl({ pair, className = '' }: { pair: Pair; className?: string }) {
  const { canManagePayments } = usePermissions();
  const setPairPayment = usePairStore((s) => s.setPairPayment);
  if (!canManagePayments) return null;
  return (
    <div className={`w-full ${className}`.trim()}>
      <PaymentControl
        state={pairPaymentState(pair)}
        name={pair.teamName}
        onChange={(status) => setPairPayment(pair.id, status)}
      />
    </div>
  );
}

/** Payment control for a pending team request, a waiting solo player or a team-up request. Admin / owner only. */
export function RequestPaymentControl({ request, name }: { request: RegistrationRequest; name: string }) {
  const { canManagePayments } = usePermissions();
  const setRequestPayment = useRegistrationRequestStore((s) => s.setRequestPayment);
  const addToast = useToastStore((s) => s.addToast);
  const [pending, setPending] = useState(false);
  if (!canManagePayments || request.type === 'check_in') return null;
  return (
    <div className="mt-2 w-full sm:basis-full">
      <PaymentControl
        state={requestPaymentStateOf(request)}
        name={name}
        pending={pending}
        onChange={(status) => {
          setPending(true);
          void setRequestPayment(request.tournamentId, request.id, status)
            .then((result) => {
              if (!result.ok) addToast({ type: 'error', message: `Could not save payment for ${name}. It was reverted.` });
            })
            .finally(() => setPending(false));
        }}
      />
    </div>
  );
}

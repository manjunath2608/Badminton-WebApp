import { Modal } from '../common/Modal';
import { Badge } from '../common/Badge';
import { formatCourtStatus } from '../../utils/formatters';
import type { Court } from '../../types';

interface AssignCourtSheetProps {
  isOpen: boolean;
  onClose: () => void;
  matchLabel: string;
  courts: Court[];
  onAssign: (court: Court) => void;
}

/** Bottom sheet of courts (48px rows) for the "Assign court" action on a queued match. */
export function AssignCourtSheet({ isOpen, onClose, matchLabel, courts, onAssign }: AssignCourtSheetProps) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Assign court" size="sm">
      <p className="type-body mb-3 break-words text-slate-600">{matchLabel}</p>
      {courts.length === 0 ? (
        <p className="rounded-lg border border-dashed border-slate-200 px-3 py-4 text-sm text-slate-600">No court is free right now.</p>
      ) : (
        <ul className="-mx-4 divide-y divide-slate-100 border-y border-slate-100 sm:-mx-5">
          {courts.map((court) => (
            <li key={court.id}>
              <button
                type="button"
                onClick={() => onAssign(court)}
                className="flex min-h-12 w-full items-center justify-between gap-3 px-4 py-2 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500 sm:px-5"
              >
                <span className="min-w-0 truncate text-[15px] font-semibold text-slate-900">{court.name}</span>
                <Badge variant="success">{formatCourtStatus(court.status)}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}

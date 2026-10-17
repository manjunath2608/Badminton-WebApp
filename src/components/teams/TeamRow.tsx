import { useId, useState } from 'react';
import { Check, ChevronDown, FolderInput, Pencil, Trash2, UserX } from 'lucide-react';
import type { Pair } from '../../types';
import { formatSkillLevel } from '../../utils/formatters';
import { Badge } from '../common/Badge';
import { Button } from '../common/Button';
import { IconButton } from '../common/IconButton';
import { OverflowMenu, type OverflowItem } from '../layout/OverflowMenu';
import { PairPaymentControl } from '../PairPayment';
import { TeamContacts } from '../TeamContacts';

export interface TeamRowProps {
  pair: Pair;
  /** Shown in the bubble when the team has no seeding yet. */
  position: number;
  eventName: string;
  /** `canManageTeams`: check-in, row actions and contacts are organizer-only. */
  canManage: boolean;
  onToggleCheckIn: () => void;
  onEdit: () => void;
  onWithdraw: () => void;
  onRemove: () => void;
  /** Present only when the event has other categories to move the team to. */
  onMove?: () => void;
}

/**
 * One registered team. Phones: a card (identity, then a full-width check-in toggle beside a "more"
 * button, then the Paid/Unpaid control, then a collapsed "Contacts" disclosure). From sm up: a 2-line
 * row (identity left, check-in and the edit / move / withdraw / remove icons right; payment control
 * right-aligned on the second line). Payment is rendered by `PairPaymentControl`, which renders nothing
 * unless the user may manage payments.
 */
export function TeamRow({ pair, position, eventName, canManage, onToggleCheckIn, onEdit, onWithdraw, onRemove, onMove }: TeamRowProps) {
  const [contactsOpen, setContactsOpen] = useState(false);
  const contactsId = useId();
  const withdrawn = !!pair.withdrawnAt;
  const name = pair.teamName;
  const topSeed = !!pair.seeding && pair.seeding <= 4;

  const menuItems: OverflowItem[] = [
    { key: 'edit', label: 'Edit pair', icon: Pencil, onSelect: onEdit },
    { key: 'move', label: 'Move to category…', icon: FolderInput, onSelect: onMove, hidden: !onMove },
    { key: 'withdraw', label: 'Withdraw pair', icon: UserX, onSelect: onWithdraw, hidden: withdrawn },
    { key: 'remove', label: 'Remove pair', icon: Trash2, onSelect: onRemove, tone: 'danger' },
  ];

  return (
    <div data-testid="team-row" className="rounded-lg border border-slate-200 bg-white p-3 sm:p-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          <div
            aria-hidden="true"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary-100 text-sm font-bold tabular-nums text-primary-700"
          >
            {pair.seeding || position}
          </div>
          <div className="min-w-0 flex-1">
            <div title={name} className="line-clamp-2 break-words text-base font-semibold leading-snug text-slate-950">{name}</div>
            <div className="type-caption mt-0.5 break-words">
              <span>{pair.player1.name}</span>
              <span aria-hidden="true"> &amp; </span>
              <span>{pair.player2.name}</span>
            </div>
            {(pair.skillLevel || withdrawn || topSeed) && (
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                {pair.skillLevel && (
                  <Badge variant={pair.skillLevel === 'advanced' ? 'danger' : pair.skillLevel === 'intermediate' ? 'warning' : 'success'}>
                    {formatSkillLevel(pair.skillLevel)}
                  </Badge>
                )}
                {topSeed && <Badge variant="warning">Seed {pair.seeding}</Badge>}
                {withdrawn && <Badge variant="danger">Withdrawn</Badge>}
              </div>
            )}
          </div>
        </div>

        {canManage && (
          <div className="flex items-center gap-2 sm:shrink-0 sm:justify-end">
            {!withdrawn && (
              <Button
                type="button"
                size="md"
                variant={pair.checkedIn ? 'success' : 'secondary'}
                className="flex-1 sm:flex-none"
                onClick={onToggleCheckIn}
              >
                <Check size={16} aria-hidden="true" /> {pair.checkedIn ? 'Checked in' : 'Check in'}
              </Button>
            )}
            <div className="hidden items-center gap-1 sm:flex">
              <IconButton variant="ghost" onClick={onEdit} title="Edit pair" aria-label={`Edit pair ${name}`}>
                <Pencil size={18} aria-hidden="true" />
              </IconButton>
              {onMove && (
                <IconButton variant="ghost" onClick={onMove} title="Move to category…" aria-label={`Move ${name} to category…`}>
                  <FolderInput size={18} aria-hidden="true" />
                </IconButton>
              )}
              {!withdrawn && (
                <IconButton variant="ghost" onClick={onWithdraw} title="Withdraw pair" aria-label={`Withdraw pair ${name}`}>
                  <UserX size={18} aria-hidden="true" />
                </IconButton>
              )}
              <IconButton variant="danger" onClick={onRemove} title="Remove pair" aria-label={`Remove pair ${name}`}>
                <Trash2 size={18} aria-hidden="true" />
              </IconButton>
            </div>
            <div className="sm:hidden">
              <OverflowMenu items={menuItems} label={`Actions for ${name}`} />
            </div>
          </div>
        )}
      </div>

      <div className="mt-2 flex flex-col-reverse gap-2 empty:hidden sm:mt-1 sm:flex-row sm:items-center sm:justify-between">
        {canManage && (
          <button
            type="button"
            aria-expanded={contactsOpen}
            aria-controls={contactsId}
            onClick={() => setContactsOpen((open) => !open)}
            className="inline-flex min-h-11 items-center gap-1.5 self-start rounded-lg px-1 text-sm font-semibold text-slate-600 hover:text-slate-950 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
          >
            <ChevronDown size={16} aria-hidden="true" className={`transition-transform motion-reduce:transition-none ${contactsOpen ? 'rotate-180' : ''}`} />
            Contacts
          </button>
        )}
        <PairPaymentControl pair={pair} className="sm:ml-auto sm:w-auto" />
      </div>

      {canManage && contactsOpen && (
        <div id={contactsId} className="mt-2">
          <TeamContacts pair={pair} eventName={eventName} />
        </div>
      )}
    </div>
  );
}

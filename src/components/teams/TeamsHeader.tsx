import { Check, Mail, Plus } from 'lucide-react';
import { Button } from '../common/Button';
import { HeaderChip, PageHeader } from '../common/PageHeader';
import type { OverflowItem } from '../layout/OverflowMenu';

interface TeamsHeaderProps {
  pairCount: number;
  checkedInCount: number;
  /** Teams not paid yet. Pass `undefined` for roles that may not see payments: no chip, no number. */
  unpaidCount?: number;
  /** `canManageTeams`. */
  canManageTeams: boolean;
  /** Hide the actions entirely (e.g. categories are not configured yet). */
  actionsEnabled?: boolean;
  onAddPair: () => void;
  onCheckInAll: () => void;
  /** Show "Contacts & export" in the overflow menu. */
  contactsAvailable: boolean;
  onOpenContacts: () => void;
}

/**
 * Shared Teams header (single event and Tourny Style): title, up to 3 chips, `Add Pair` (primary) and
 * `Check in all` (secondary), everything else in the overflow menu (`Contacts & export`).
 */
export function TeamsHeader({
  pairCount, checkedInCount, unpaidCount, canManageTeams, actionsEnabled = true,
  onAddPair, onCheckInAll, contactsAvailable, onOpenContacts,
}: TeamsHeaderProps) {
  const showActions = canManageTeams && actionsEnabled;
  const overflow: OverflowItem[] = [
    { key: 'contacts', label: 'Contacts & export', icon: Mail, onSelect: onOpenContacts, hidden: !showActions || !contactsAvailable },
  ];
  return (
    <PageHeader
      title="Teams"
      description="Add teams, confirm arrivals and keep seeding tidy before the groups are created."
      meta={
        <>
          <HeaderChip>{pairCount} pair{pairCount === 1 ? '' : 's'}</HeaderChip>
          {pairCount > 0 && <HeaderChip>{checkedInCount}/{pairCount} checked in</HeaderChip>}
          {unpaidCount !== undefined && pairCount > 0 && <HeaderChip>{unpaidCount} unpaid</HeaderChip>}
        </>
      }
      actions={showActions ? (
        <>
          <Button onClick={onAddPair}><Plus size={16} aria-hidden="true" /> Add Pair</Button>
          {pairCount > 0 && (
            <Button variant="secondary" onClick={onCheckInAll}><Check size={16} aria-hidden="true" /> Check in all</Button>
          )}
        </>
      ) : undefined}
      overflow={overflow}
    />
  );
}

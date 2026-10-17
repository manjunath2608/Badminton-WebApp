import type { Pair } from '../../types';
import type { SoloRegistrationRequest } from '../../types/registrationRequest';
import { Modal } from '../common/Modal';
import { ContactAllActions } from '../TeamContacts';

export interface ContactsExportGroup {
  key: string;
  /** Heading above the buttons, e.g. "All categories" or the active category's name. */
  heading: string;
  /** Short line under the heading ("12 teams"). */
  detail: string;
  pairs: Pair[];
  categoryLabelOf: (tournamentId: string) => string;
  /** "tournament" or "category": wording in the group label and the CSV file name. */
  scopeLabel: string;
  eventName: string;
  soloRequests?: SoloRegistrationRequest[];
}

/**
 * The single home for contacts and export: copy all emails, copy all WhatsApp numbers, export CSV.
 * Opened from the Teams header overflow menu. Only mount behind `canManageTeams`.
 */
export function ContactsExportModal({ isOpen, onClose, groups }: { isOpen: boolean; onClose: () => void; groups: ContactsExportGroup[] }) {
  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Contacts & export" size="md">
      <div className="space-y-5">
        <p className="type-body">Copy everyone's email or WhatsApp number, or export a CSV. Contact details stay inside the organizer tools.</p>
        {groups.map((group) => (
          <section key={group.key} aria-label={group.heading} className="space-y-2">
            <div>
              <h4 className="text-sm font-bold text-slate-950">{group.heading}</h4>
              <p className="type-caption">{group.detail}</p>
            </div>
            <ContactAllActions
              pairs={group.pairs}
              categoryLabelOf={group.categoryLabelOf}
              scopeLabel={group.scopeLabel}
              eventName={group.eventName}
              soloRequests={group.soloRequests}
            />
          </section>
        ))}
      </div>
    </Modal>
  );
}

import { Copy, Download, Mail, MessageCircle } from 'lucide-react';
import type { Pair } from '../types';
import type { SoloRegistrationRequest } from '../types/registrationRequest';
import { Button } from './common/Button';
import { useToastStore } from '../stores/toastStore';
import { useCopy } from '../hooks/useCopy';
import { usePermissions } from '../hooks/usePermissions';
import { displayPhone, mailtoLink, whatsappLink } from '../utils/contactLinks';
import {
  buildContactRows,
  buildSoloContactRows,
  buildContactsCsv,
  collectEmails,
  collectPhones,
  contactsCsvFilename,
  downloadTextFile,
  emailsForBcc,
  phonesForClipboard,
} from '../utils/contactsExport';

/**
 * Organizer-only contact UI. Only render these behind a permission check
 * (canManageTeams); contact details never reach the public snapshot.
 */

const ICON_BUTTON = 'inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-primary-300 hover:bg-primary-50 hover:text-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 motion-reduce:transition-none';

interface PlayerContactProps {
  label: string;
  name: string;
  phone?: string;
  email?: string;
  /** Optional prefilled WhatsApp message. */
  whatsappText?: string;
  emailSubject?: string;
}

export function PlayerContact({ label, name, phone, email, whatsappText, emailSubject }: PlayerContactProps) {
  const copy = useCopy();
  const wa = whatsappLink(phone, whatsappText);
  const mail = mailtoLink(email, emailSubject);
  const who = name || label;

  return (
    <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50/70 p-3" data-testid="player-contact">
      <div className="flex items-baseline gap-2">
        <span className="shrink-0 whitespace-nowrap text-[11px] font-bold uppercase tracking-[0.12em] text-slate-500">{label}</span>
        <span title={name || undefined} className="min-w-0 truncate text-sm font-semibold text-slate-900">{name || 'Unnamed player'}</span>
      </div>
      {!phone && !email && <p className="mt-1 text-sm text-slate-500">No contact details saved</p>}
      {phone && (
        <div className="mt-2 flex items-center gap-2">
          <span className="min-w-0 flex-1 break-words text-sm tabular-nums text-slate-700">{displayPhone(phone)}</span>
          {wa ? (
            <a
              href={wa}
              target="_blank"
              rel="noopener noreferrer"
              className={ICON_BUTTON}
              aria-label={`WhatsApp ${who}`}
              title="Open WhatsApp chat"
            >
              <MessageCircle size={16} aria-hidden="true" />
            </a>
          ) : null}
          <button
            type="button"
            className={ICON_BUTTON}
            aria-label={`Copy ${who}'s WhatsApp number`}
            title="Copy number"
            onClick={() => copy(phone, 'Number')}
          >
            <Copy size={16} aria-hidden="true" />
          </button>
        </div>
      )}
      {email && (
        <div className="mt-2 flex items-center gap-2">
          <span className="min-w-0 flex-1 break-all text-sm leading-snug text-slate-700">{email}</span>
          {mail ? (
            <a href={mail} className={ICON_BUTTON} aria-label={`Email ${who}`} title="Write an email">
              <Mail size={16} aria-hidden="true" />
            </a>
          ) : null}
          <button
            type="button"
            className={ICON_BUTTON}
            aria-label={`Copy ${who}'s email`}
            title="Copy email"
            onClick={() => copy(email, 'Email')}
          >
            <Copy size={16} aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}

interface TeamContactsProps {
  pair: Pick<Pair, 'teamName' | 'player1' | 'player2'>;
  eventName?: string;
}

/** Both partners' WhatsApp number and email with one-click actions. */
export function TeamContacts({ pair, eventName }: TeamContactsProps) {
  const text = (name: string) => {
    const first = name.trim().split(/\s+/)[0];
    return `Hi${first ? ` ${first}` : ''}! This is the organizer${eventName ? ` of ${eventName}` : ''}.`;
  };
  return (
    <div className="@container">
    <div className="grid gap-2 @md:grid-cols-2">
      <PlayerContact
        label="Player 1"
        name={pair.player1.name}
        phone={pair.player1.phone}
        email={pair.player1.email}
        whatsappText={text(pair.player1.name)}
        emailSubject={eventName}
      />
      <PlayerContact
        label="Player 2"
        name={pair.player2.name}
        phone={pair.player2.phone}
        email={pair.player2.email}
        whatsappText={text(pair.player2.name)}
        emailSubject={eventName}
      />
    </div>
    </div>
  );
}

interface ContactAllActionsProps {
  pairs: Pair[];
  /** Used for the CSV "Category" column. */
  categoryLabelOf: (tournamentId: string) => string;
  /** "category" or "tournament": wording in labels and file name. */
  scopeLabel: string;
  eventName: string;
  /** Players waiting for a partner: added to the CSV (with their payment status for admins / owners only). */
  soloRequests?: SoloRegistrationRequest[];
}

/** Copy all emails (BCC), copy all WhatsApp numbers, export CSV for a set of teams. */
export function ContactAllActions({ pairs, categoryLabelOf, scopeLabel, eventName, soloRequests = [] }: ContactAllActionsProps) {
  const copy = useCopy();
  const { canManagePayments } = usePermissions();
  const addToast = useToastStore((s) => s.addToast);
  const emailCount = collectEmails(pairs).length;
  const phoneCount = collectPhones(pairs).length;
  const disabled = pairs.length === 0 && soloRequests.length === 0;

  return (
    <div className="grid gap-2 sm:flex sm:flex-wrap sm:items-center" role="group" aria-label={`Contact all teams in this ${scopeLabel}`}>
      <Button
        size="sm"
        variant="secondary"
        className="min-h-11 w-full sm:min-h-9 sm:w-auto"
        disabled={emailCount === 0}
        onClick={() => copy(emailsForBcc(pairs), `${emailCount} email${emailCount === 1 ? '' : 's'}`)}
        title="Comma-separated, ready for the BCC field"
      >
        <Mail size={16} /> Copy all emails ({emailCount})
      </Button>
      <Button
        size="sm"
        variant="secondary"
        className="min-h-11 w-full sm:min-h-9 sm:w-auto"
        disabled={phoneCount === 0}
        onClick={() => copy(phonesForClipboard(pairs), `${phoneCount} WhatsApp number${phoneCount === 1 ? '' : 's'}`)}
        title="One number per line"
      >
        <MessageCircle size={16} /> Copy all WhatsApp numbers ({phoneCount})
      </Button>
      <Button
        size="sm"
        variant="secondary"
        className="min-h-11 w-full sm:min-h-9 sm:w-auto"
        disabled={disabled}
        onClick={() => {
          downloadTextFile(contactsCsvFilename(eventName), buildContactsCsv([...buildContactRows(pairs, categoryLabelOf), ...buildSoloContactRows(soloRequests, categoryLabelOf)], { includePayment: canManagePayments }));
          addToast({ type: 'success', message: 'Contacts exported' });
        }}
        title="Excel-friendly CSV (semicolon separated, UTF-8)"
      >
        <Download size={16} /> Export contacts CSV
      </Button>
    </div>
  );
}

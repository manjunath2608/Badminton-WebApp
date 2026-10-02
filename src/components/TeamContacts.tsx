import { Copy, Download, Mail, MessageCircle } from 'lucide-react';
import type { Pair } from '../types';
import { Button } from './common/Button';
import { useToastStore } from '../stores/toastStore';
import { displayPhone, mailtoLink, whatsappLink } from '../utils/contactLinks';
import {
  buildContactRows,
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

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

function useCopy() {
  const addToast = useToastStore((s) => s.addToast);
  return async (text: string, what: string) => {
    const ok = await copyToClipboard(text);
    addToast(ok
      ? { type: 'success', message: `${what} copied` }
      : { type: 'error', message: `Could not copy ${what.toLowerCase()}` });
  };
}

const ICON_BUTTON = 'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:border-primary-300 hover:bg-primary-50 hover:text-primary-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 motion-reduce:transition-none';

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
    <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5" data-testid="player-contact">
      <div className="flex items-baseline gap-2">
        <span className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500">{label}</span>
        <span className="truncate text-sm font-semibold text-slate-900">{name || 'Unnamed player'}</span>
      </div>
      {!phone && !email && <p className="mt-1 text-xs text-slate-500">No contact details saved</p>}
      {phone && (
        <div className="mt-1.5 flex items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-xs tabular-nums text-slate-700">{displayPhone(phone)}</span>
          {wa ? (
            <a
              href={wa}
              target="_blank"
              rel="noopener noreferrer"
              className={ICON_BUTTON}
              aria-label={`WhatsApp ${who}`}
              title="Open WhatsApp chat"
            >
              <MessageCircle size={14} />
            </a>
          ) : null}
          <button
            type="button"
            className={ICON_BUTTON}
            aria-label={`Copy ${who}'s WhatsApp number`}
            title="Copy number"
            onClick={() => copy(phone, 'Number')}
          >
            <Copy size={14} />
          </button>
        </div>
      )}
      {email && (
        <div className="mt-1.5 flex items-center gap-1.5">
          <span className="min-w-0 flex-1 truncate text-xs text-slate-700">{email}</span>
          {mail ? (
            <a href={mail} className={ICON_BUTTON} aria-label={`Email ${who}`} title="Write an email">
              <Mail size={14} />
            </a>
          ) : null}
          <button
            type="button"
            className={ICON_BUTTON}
            aria-label={`Copy ${who}'s email`}
            title="Copy email"
            onClick={() => copy(email, 'Email')}
          >
            <Copy size={14} />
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
    <div className="grid gap-2 sm:grid-cols-2">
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
  );
}

interface ContactAllActionsProps {
  pairs: Pair[];
  /** Used for the CSV "Category" column. */
  categoryLabelOf: (tournamentId: string) => string;
  /** "category" or "tournament": wording in labels and file name. */
  scopeLabel: string;
  eventName: string;
}

/** Copy all emails (BCC), copy all WhatsApp numbers, export CSV for a set of teams. */
export function ContactAllActions({ pairs, categoryLabelOf, scopeLabel, eventName }: ContactAllActionsProps) {
  const copy = useCopy();
  const addToast = useToastStore((s) => s.addToast);
  const emailCount = collectEmails(pairs).length;
  const phoneCount = collectPhones(pairs).length;
  const disabled = pairs.length === 0;

  return (
    <div className="flex flex-wrap items-center gap-2" role="group" aria-label={`Contact all teams in this ${scopeLabel}`}>
      <Button
        size="sm"
        variant="secondary"
        disabled={emailCount === 0}
        onClick={() => copy(emailsForBcc(pairs), `${emailCount} email${emailCount === 1 ? '' : 's'}`)}
        title="Comma-separated, ready for the BCC field"
      >
        <Mail size={13} /> Copy all emails ({emailCount})
      </Button>
      <Button
        size="sm"
        variant="secondary"
        disabled={phoneCount === 0}
        onClick={() => copy(phonesForClipboard(pairs), `${phoneCount} WhatsApp number${phoneCount === 1 ? '' : 's'}`)}
        title="One number per line"
      >
        <MessageCircle size={13} /> Copy all WhatsApp numbers ({phoneCount})
      </Button>
      <Button
        size="sm"
        variant="secondary"
        disabled={disabled}
        onClick={() => {
          downloadTextFile(contactsCsvFilename(eventName), buildContactsCsv(buildContactRows(pairs, categoryLabelOf)));
          addToast({ type: 'success', message: 'Contacts exported' });
        }}
        title="Excel-friendly CSV (semicolon separated, UTF-8)"
      >
        <Download size={13} /> Export contacts CSV
      </Button>
    </div>
  );
}

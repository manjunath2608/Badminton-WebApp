import { FormEvent, ReactNode, useMemo, useState } from 'react';
import { AlertCircle, Banknote, CheckCircle2, Mail, MessageCircle, Send, ShieldCheck, User, UserPlus, Users, X } from 'lucide-react';
import { Button } from './common/Button';
import { SegmentedChoice, TextField } from './PublicRegistrationFields';
import { useRegistrationRequestStore } from '../stores/registrationRequestStore';
import type { PaymentStatus } from '../types';
import type { PublicSeekingPartner } from '../types/registrationRequest';
import { formatSwedishMobile, formatSwedishPhoneInput, normalizeSwedishMobile } from '../utils/swedishPhone';
import { PUBLIC_NOTE_MAX_LENGTH, validatePublicNote, validateSoloFields } from '../utils/registrationForm';
import { requestReference } from '../utils/registrationContacts';
import { formatSek } from '../utils/eventBriefing';

/**
 * Public side of "looking for a partner":
 *  - SoloRegistrationForm: "I don't have a partner yet" (Player 1 only, optional public listing).
 *  - SeekingPartnersSection: the sanitised public list (first name, category, note) with a
 *    "Team up" action that sends a request to the organizer.
 * Visitors never see another player's contact details; everything here only handles the
 * visitor's OWN details and the four public fields of the list.
 */

const SURFACE = 'rounded-lg border border-slate-200 bg-white';
const FADE_IN = 'motion-safe:animate-fadeIn';

export const SEEKING_PARTNERS_SECTION_ID = 'looking-for-partner';
export const TEAM_UP_CONFIRMATION = 'Your request has been sent to the organizer. They will confirm the team and contact you on WhatsApp/email.';

function feeLine(feePerPerson: number) {
  return feePerPerson === 0 ? 'Entry fee: Free' : `Entry fee: ${formatSek(feePerPerson)} per person`;
}

interface PersonDraft { name: string; whatsapp: string; email: string }
const EMPTY_PERSON: PersonDraft = { name: '', whatsapp: '', email: '' };

interface PersonFieldsProps {
  idPrefix: string;
  draft: PersonDraft;
  setDraft: (next: PersonDraft) => void;
  errors: { name?: string; phone?: string; email?: string };
  show: boolean;
}

function PersonFields({ idPrefix, draft, setDraft, errors, show }: PersonFieldsProps) {
  const phone = normalizeSwedishMobile(draft.whatsapp);
  return (
    <div className="space-y-4">
      <TextField
        id={`${idPrefix}-name`}
        label="Your name"
        required
        value={draft.name}
        onChange={(name) => setDraft({ ...draft, name })}
        error={show ? errors.name : undefined}
        autoComplete="name"
        placeholder="First and last name"
        icon={<User size={18} />}
      />
      <TextField
        id={`${idPrefix}-phone`}
        label="Your WhatsApp number"
        required
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        value={draft.whatsapp}
        onChange={(value) => setDraft({ ...draft, whatsapp: formatSwedishPhoneInput(value) })}
        error={show ? errors.phone : undefined}
        placeholder="070 123 45 67"
        icon={<MessageCircle size={18} />}
        hint={phone.ok
          ? `We will save this as ${formatSwedishMobile(phone.e164)}`
          : 'Swedish: 070 123 45 67. Other countries: start with + and the country code, e.g. +44 7911 123456.'}
      />
      <TextField
        id={`${idPrefix}-email`}
        label="Your email"
        required
        type="email"
        inputMode="email"
        autoComplete="email"
        value={draft.email}
        onChange={(email) => setDraft({ ...draft, email })}
        error={show ? errors.email : undefined}
        placeholder="name@example.com"
        icon={<Mail size={18} />}
      />
    </div>
  );
}

// ── "I don't have a partner yet" ──────────────────────────────────────────

interface SoloRegistrationFormProps {
  /** Chosen category id ('' while none is chosen). */
  categoryId: string;
  categoryLabel?: string;
  /** Fee per person in SEK (the category's per-team fee halved). */
  feePerPerson: number;
  howToPay: string;
  registrationOpen: boolean;
  closedMessage?: string | null;
  /** Called when submitted without a category (the page highlights the chooser). */
  onCategoryMissing?: () => void;
  /** Category + "do you have a partner" sections rendered by the page above the fields. */
  children?: ReactNode;
}

export function SoloRegistrationForm({
  categoryId, categoryLabel, feePerPerson, howToPay, registrationOpen, closedMessage, onCategoryMissing, children,
}: SoloRegistrationFormProps) {
  const submit = useRegistrationRequestStore((s) => s.submitSoloRegistrationRequest);
  const [draft, setDraft] = useState<PersonDraft>(EMPTY_PERSON);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>('');
  const [consent, setConsent] = useState(false);
  const [note, setNote] = useState('');
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ listed: boolean; categoryLabel: string; reference: string } | null>(null);

  const fields = useMemo(() => validateSoloFields(draft), [draft]);
  const noteResult = useMemo(() => validatePublicNote(note), [note]);
  const noteError = consent && !noteResult.ok ? noteResult.error : undefined;

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setAttempted(true);
    if (submitting) return;
    if (!registrationOpen) {
      setError(closedMessage || 'Registration is closed.');
      return;
    }
    if (!categoryId) {
      onCategoryMissing?.();
      return;
    }
    if (!fields.valid || !paymentStatus || noteError) return;
    setSubmitting(true);
    const result = await submit({
      tournamentId: categoryId,
      player: draft,
      paymentStatus,
      publicConsent: consent,
      publicNote: consent ? note : undefined,
    });
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setDone({ listed: consent, categoryLabel: categoryLabel || '', reference: requestReference(result.id) });
    setDraft(EMPTY_PERSON);
    setPaymentStatus('');
    setConsent(false);
    setNote('');
    setAttempted(false);
  };

  if (done) {
    return (
      <section aria-labelledby="solo-done-title" className={`${SURFACE} overflow-hidden ${FADE_IN}`} data-testid="solo-confirmation">
        <div className="flex items-start gap-3 border-b border-primary-100 bg-primary-50 p-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-600 text-white">
            <CheckCircle2 size={24} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 id="solo-done-title" className="text-lg font-bold text-primary-950">You are registered without a partner</h2>
            <p className="mt-0.5 text-sm text-primary-900">
              {done.categoryLabel ? `${done.categoryLabel}. ` : ''}
              The organizer will contact you on WhatsApp or email when a partner is found.
              {done.listed ? ' Your first name will appear on the list of players looking for a partner once your registration has been processed.' : ''}
            </p>
          </div>
        </div>
        <div className="space-y-3 p-5">
          <p className="text-sm text-slate-700" data-testid="solo-reference">
            Your reference: <span className="font-mono font-bold text-slate-950">{done.reference}</span>. Keep it if you contact the organizer.
          </p>
          <div>
            <p className="text-sm font-semibold text-slate-950">What happens next</p>
            <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-slate-700">
              <li>The organizer sees you on the list of players looking for a partner.</li>
              <li>They pair you with another player in the same category, or you can team up with someone on the public list.</li>
              <li>You are contacted on WhatsApp or email once your team is confirmed.</li>
            </ol>
          </div>
          <Button type="button" variant="secondary" onClick={() => setDone(null)}>Register another person</Button>
        </div>
      </section>
    );
  }

  return (
    <form noValidate onSubmit={handleSubmit} className={`flex flex-col gap-4 ${FADE_IN}`} aria-label="Registration without a partner">
      {children}

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800">
          <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <section aria-labelledby="solo-person-title" className={`${SURFACE} p-4 sm:p-5`}>
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-600 text-white">
            <User size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 id="solo-person-title" className="text-base font-bold text-slate-950">Player 1: you</h3>
            <p className="text-xs text-slate-500">The organizer will help you find a partner.</p>
          </div>
        </div>
        <PersonFields idPrefix="solo" draft={draft} setDraft={setDraft} errors={fields.errors} show={attempted} />
      </section>

      <p className="flex items-start gap-2 rounded-lg bg-primary-50 px-4 py-3 text-sm text-primary-900">
        <ShieldCheck size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
        Your contact details are only visible to the organizers.
      </p>

      <section className={`${SURFACE} space-y-4 p-4 sm:p-5`}>
        <label className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
            className="mt-1 h-5 w-5 shrink-0 rounded border-slate-300 text-primary-600 focus:ring-primary-500"
          />
          <span className="text-sm text-slate-800">
            <span className="font-semibold">Show my first name and category on the public list of players looking for a partner</span>
            <span className="mt-0.5 block text-xs text-slate-500">Optional. Only your first name, the category and the note below are shown. Never your phone or email.</span>
          </span>
        </label>
        {consent && (
          <TextField
            id="solo-note"
            label="Short note (optional)"
            value={note}
            onChange={setNote}
            maxLength={PUBLIC_NOTE_MAX_LENGTH}
            placeholder="intermediate, evenings"
            error={attempted || note.length > 0 ? noteError : undefined}
            hint={`${note.length}/${PUBLIC_NOTE_MAX_LENGTH}. Shown publicly. Do not add phone numbers or emails.`}
          />
        )}
      </section>

      <section className={`${SURFACE} p-4 sm:p-5`}>
        <div className="mb-4 rounded-lg bg-primary-50 p-3 text-sm text-primary-950" data-testid="solo-fee">
          <p className="font-semibold">{feeLine(feePerPerson)}</p>
          {howToPay && <p className="mt-1 whitespace-pre-line text-primary-900">{howToPay}</p>}
        </div>
        <SegmentedChoice<PaymentStatus>
          legend="Have you paid your registration fee?"
          name="soloPaymentStatus"
          required
          value={paymentStatus}
          onChange={setPaymentStatus}
          options={[{ value: 'paid', label: 'Yes' }, { value: 'unpaid', label: 'No' }]}
          error={attempted && !paymentStatus ? 'Please answer this question' : undefined}
          hint="The organizer confirms payment. You can answer No and pay later."
        />
      </section>

      <div className="sticky bottom-0 z-10 -mx-4 border-t border-slate-200 bg-white px-4 py-3 sm:static sm:mx-0 sm:rounded-lg sm:border sm:p-4">
        <Button type="submit" size="lg" className="w-full" loading={submitting} disabled={!registrationOpen}>
          <Send size={18} /> Register without a partner
        </Button>
      </div>
    </form>
  );
}

// ── Public list + "Team up" ───────────────────────────────────────────────

interface TeamUpFormProps {
  partner: PublicSeekingPartner;
  categoryLabel: string;
  feePerPerson: number;
  onClose: () => void;
}

function TeamUpForm({ partner, categoryLabel, feePerPerson, onClose }: TeamUpFormProps) {
  const submit = useRegistrationRequestStore((s) => s.submitPartnerInterestRequest);
  const [draft, setDraft] = useState<PersonDraft>(EMPTY_PERSON);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>('');
  const [attempted, setAttempted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<{ reference: string } | null>(null);
  const fields = useMemo(() => validateSoloFields(draft), [draft]);

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    setAttempted(true);
    if (submitting || !fields.valid || !paymentStatus) return;
    setSubmitting(true);
    const result = await submit({
      tournamentId: partner.categoryId,
      targetSoloId: partner.id,
      requester: draft,
      paymentStatus,
    });
    setSubmitting(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setSent({ reference: requestReference(result.id) });
  };

  if (sent) {
    return (
      <div role="status" className={`mt-3 flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-900 ${FADE_IN}`} data-testid="team-up-confirmation">
        <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
        <div>
          <p>{TEAM_UP_CONFIRMATION}</p>
          <p className="mt-1 font-normal" data-testid="team-up-reference">
            Your reference: <span className="font-mono font-bold">{sent.reference}</span>. The organizer will contact you once the team is confirmed.
          </p>
          <button type="button" onClick={onClose} className="mt-2 text-sm font-semibold text-emerald-900 underline">Close</button>
        </div>
      </div>
    );
  }

  return (
    <form
      noValidate
      onSubmit={handleSubmit}
      aria-label={`Team up with ${partner.firstName}`}
      className={`mt-3 space-y-4 rounded-lg border border-primary-200 bg-primary-50/40 p-4 ${FADE_IN}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h4 className="text-base font-bold text-slate-950">Team up with {partner.firstName}</h4>
          <p className="mt-0.5 text-xs text-slate-600">
            The organizer gets your request and confirms the team. You will not see {partner.firstName}&apos;s contact details.
          </p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close" className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-white">
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <div>
        <p className="text-sm font-semibold text-slate-800">Category</p>
        <p className="mt-1.5 flex min-h-12 items-center gap-2 rounded-lg border border-primary-200 bg-white px-3.5 text-base font-semibold text-primary-900">
          <Users size={18} aria-hidden="true" /> {categoryLabel}
        </p>
      </div>
      <PersonFields idPrefix={`teamup-${partner.id}`} draft={draft} setDraft={setDraft} errors={fields.errors} show={attempted} />
      <div className="rounded-lg bg-white p-3 text-sm text-primary-950">
        <p className="flex items-center gap-2 font-semibold"><Banknote size={16} aria-hidden="true" /> {feeLine(feePerPerson)}</p>
      </div>
      <SegmentedChoice<PaymentStatus>
        legend="Have you paid your registration fee?"
        name={`teamupPayment-${partner.id}`}
        required
        value={paymentStatus}
        onChange={setPaymentStatus}
        options={[{ value: 'paid', label: 'Yes' }, { value: 'unpaid', label: 'No' }]}
        error={attempted && !paymentStatus ? 'Please answer this question' : undefined}
      />
      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm font-medium text-red-800">
          <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}
      <Button type="submit" size="lg" className="w-full" loading={submitting}>
        <Send size={18} /> Send request to the organizer
      </Button>
    </form>
  );
}

interface SeekingPartnersSectionProps {
  partners: PublicSeekingPartner[];
  categoryLabels: Record<string, string>;
  /** Fee per person (SEK) for a category. */
  feePerPersonFor: (categoryId: string) => number;
  /** Scroll to the form with "I don't have a partner yet" selected. */
  onRegisterSolo?: () => void;
}

export function SeekingPartnersSection({ partners, categoryLabels, feePerPersonFor, onRegisterSolo }: SeekingPartnersSectionProps) {
  const [openId, setOpenId] = useState<string | null>(null);
  const groups = useMemo(() => {
    const byCategory = new Map<string, PublicSeekingPartner[]>();
    partners.forEach((partner) => byCategory.set(partner.categoryId, [...(byCategory.get(partner.categoryId) || []), partner]));
    return Array.from(byCategory.entries())
      .map(([categoryId, list]) => ({ categoryId, label: categoryLabels[categoryId] || 'Category', list }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [partners, categoryLabels]);

  if (groups.length === 0) return null;

  return (
    <section
      id={SEEKING_PARTNERS_SECTION_ID}
      aria-labelledby="seeking-partners-title"
      tabIndex={-1}
      className={`${SURFACE} scroll-mt-16 p-4 focus:outline-none sm:p-5`}
      data-testid="seeking-partners"
    >
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h2 id="seeking-partners-title" className="text-lg font-bold text-slate-950">Players looking for a partner</h2>
          <p className="mt-1 text-sm text-slate-600">Want to play doubles? Team up with someone who is still looking.</p>
        </div>
        {onRegisterSolo && (
          <Button type="button" size="sm" variant="secondary" onClick={onRegisterSolo}>
            <UserPlus size={14} aria-hidden="true" /> I need a partner too
          </Button>
        )}
      </div>
      <div className="mt-4 space-y-5">
        {groups.map((group) => (
          <div key={group.categoryId}>
            <h3 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.12em] text-slate-500">
              {group.label}
              <span className="rounded-full bg-primary-50 px-2 py-0.5 text-[11px] normal-case tracking-normal text-primary-800">{group.list.length}</span>
            </h3>
            <ul className="space-y-2">
              {group.list.map((partner) => (
                <li key={partner.id} className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-base font-semibold text-slate-950">{partner.firstName}</p>
                      {partner.note && <p className="mt-0.5 text-sm text-slate-600">{partner.note}</p>}
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant={openId === partner.id ? 'ghost' : 'primary'}
                      aria-expanded={openId === partner.id}
                      onClick={() => setOpenId(openId === partner.id ? null : partner.id)}
                    >
                      Team up with {partner.firstName}
                    </Button>
                  </div>
                  {openId === partner.id && (
                    <TeamUpForm
                      partner={partner}
                      categoryLabel={group.label}
                      feePerPerson={feePerPersonFor(partner.categoryId)}
                      onClose={() => setOpenId(null)}
                    />
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

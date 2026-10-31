import { FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import {
  AlertCircle, Banknote, CheckCircle2, ClipboardCheck, Clock3, Lock, Mail, MessageCircle,
  RotateCcw, Search, Send, ShieldCheck, Trophy, User, UserPlus,
} from 'lucide-react';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { EmptyState } from '../components/common/EmptyState';
import { RegistrationBanner } from '../components/RegistrationBanner';
import { EventBriefingPanel, EventWelcome } from '../components/EventBriefingPanel';
import { BRIEFING_SECTION_IDS, scrollToSection } from '../utils/briefingNav';
import { readRegistrationLinkState } from '../utils/registrationNav';
import { CategoryCardChoice, SegmentedChoice, SelectField, TextField } from '../components/PublicRegistrationFields';
import { useRegistrationWindow } from '../hooks/useRegistrationWindow';
import { registrationRejectionMessage } from '../utils/registrationWindow';
import { getOpenRegistrationCategories, getRegistrationCategories, tournamentCategoryLabel } from '../utils/registrationCategories';
import { usePairStore } from '../stores/pairStore';
import { useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { useSeekingPartnersStore } from '../stores/seekingPartnersStore';
import { SEEKING_PARTNERS_SECTION_ID, SeekingPartnersSection, SoloRegistrationForm } from '../components/SeekingPartnersPublic';
import { useTournamentStore } from '../stores/tournamentStore';
import type { Pair, PaymentStatus } from '../types';
import { formatSwedishMobile, formatSwedishPhoneInput, normalizeSwedishMobile } from '../utils/swedishPhone';
import { normalizeEmail } from '../utils/email';
import { DUPLICATE_CONTACT_MESSAGE, requestIsTeamRegistration, sharedContact, teamRequestContacts } from '../utils/registrationContacts';
import { cleanPlayerName, validateTeamFields, type TeamFieldKey } from '../utils/registrationForm';
import { getActivePairsForTournament, normalizePlayerName } from '../utils/pairs';
import { buildEventBriefing, resolveCategoryFee, formatSek, feePerPerson } from '../utils/eventBriefing';

type PortalMode = 'register' | 'check_in';

interface PlayerDraft {
  name: string;
  whatsapp: string;
  email: string;
}

interface Confirmation {
  id: string;
  type: PortalMode;
  teamName: string;
  categoryLabel: string;
  players?: Array<{ name: string; phone: string; email: string }>;
  paymentStatus?: PaymentStatus;
}

const EMPTY_PLAYER: PlayerDraft = { name: '', whatsapp: '', email: '' };

function hasCaptainContact(email: string, phone: string) {
  return !!email.trim() || !!phone.trim();
}

function requestReference(id: string) {
  return id.slice(0, 8).toUpperCase();
}

const SURFACE = 'rounded-lg border border-slate-200 bg-white';
const FADE_IN = 'motion-safe:animate-fadeIn';

export function PublicRegistrationPage() {
  const { id } = useParams<{ id: string }>();
  const tournaments = useTournamentStore((s) => s.tournaments);
  const pairsRecord = usePairStore((s) => s.pairs);
  const requestsRecord = useRegistrationRequestStore((s) => s.requests);
  const submitTeamRegistrationRequest = useRegistrationRequestStore((s) => s.submitTeamRegistrationRequest);
  const submitCheckInRequest = useRegistrationRequestStore((s) => s.submitCheckInRequest);
  const rootTournament = id ? tournaments[id] : undefined;

  // Re-evaluate which categories are open when a window opens or closes while the page stays open.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, []);

  // Categories exactly as created in tournament setup (child tournaments of the event).
  const allCategories = useMemo(() => getRegistrationCategories(rootTournament, tournaments), [rootTournament, tournaments]);
  const openCategories = useMemo(
    () => getOpenRegistrationCategories(rootTournament, tournaments, now),
    [rootTournament, tournaments, now]
  );

  const [mode, setMode] = useState<PortalMode>('register');
  // "I don't have a partner yet": the solo form replaces the two-player form.
  const location = useLocation();
  // Links from the spectator page can preselect a category and/or the "no partner yet" form.
  const linkState = useMemo(() => readRegistrationLinkState(location.state), [location.state]);
  const [hasPartner, setHasPartner] = useState<'yes' | 'no'>(linkState.registerSolo ? 'no' : 'yes');
  const seekingPartnersRecord = useSeekingPartnersStore((s) => s.partners);
  const [registerCategoryId, setRegisterCategoryId] = useState(linkState.registerCategoryId ?? '');
  const [checkInCategoryId, setCheckInCategoryId] = useState('');
  // A single open category (or a link to one category) is pre-selected.
  const registerTarget = openCategories.length === 1
    ? openCategories[0]
    : openCategories.find((category) => category.id === registerCategoryId);
  const checkInTarget = allCategories.length === 1
    ? allCategories[0]
    : allCategories.find((category) => category.id === checkInCategoryId) || openCategories[0] || allCategories[0];
  const activeTarget = mode === 'register' ? registerTarget : checkInTarget;
  const bannerTarget = activeTarget || openCategories[0] || allCategories[0];
  const registrationWindow = useRegistrationWindow(bannerTarget);
  const targetTournamentId = activeTarget?.id || '';

  const pairs = useMemo<Pair[]>(
    () => getActivePairsForTournament(pairsRecord, targetTournamentId),
    [pairsRecord, targetTournamentId]
  );
  const publicTeamCount = useMemo(
    () => allCategories.reduce((sum, category) => sum + getActivePairsForTournament(pairsRecord, category.id).length, 0),
    [allCategories, pairsRecord]
  );

  const briefing = useMemo(() => {
    if (!rootTournament) return null;
    const teamCounts = Object.fromEntries(
      allCategories.map((category) => [category.id, getActivePairsForTournament(pairsRecord, category.id).length])
    );
    return buildEventBriefing(rootTournament, allCategories, now, teamCounts);
  }, [rootTournament, allCategories, pairsRecord, now]);

  const [player1, setPlayer1] = useState<PlayerDraft>(EMPTY_PLAYER);
  const [player2, setPlayer2] = useState<PlayerDraft>(EMPTY_PLAYER);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus | ''>('');
  const [touched, setTouched] = useState<Partial<Record<string, boolean>>>({});
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [pairId, setPairId] = useState('');
  const [checkInCaptainName, setCheckInCaptainName] = useState('');
  const [checkInCaptainEmail, setCheckInCaptainEmail] = useState('');
  const [checkInCaptainPhone, setCheckInCaptainPhone] = useState('');
  const [checkInNote, setCheckInNote] = useState('');
  const [checkInSearch, setCheckInSearch] = useState('');
  const [checkInErrors, setCheckInErrors] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);

  const localRequests = useMemo(() => (
    Object.values(requestsRecord).filter((request) => request.tournamentId === targetTournamentId)
  ), [requestsRecord, targetTournamentId]);
  const localPendingRequests = localRequests.filter((request) => request.status === 'pending');
  const selectedPair = pairs.find((pair) => pair.id === pairId);
  const selectedPairPendingCheckIn = !!selectedPair && localPendingRequests.some((request) => (
    request.type === 'check_in' && request.pairId === selectedPair.id
  ));
  const filteredPairs = useMemo(() => {
    const query = checkInSearch.trim().toLowerCase();
    if (!query) return pairs;
    return pairs.filter((pair) => pair.teamName.toLowerCase().includes(query));
  }, [checkInSearch, pairs]);

  const teamFields = useMemo(
    () => validateTeamFields({ player1, player2 }),
    [player1, player2]
  );
  const fieldErrors = useMemo(() => {
    const errors = { ...teamFields.errors };
    const generated = `${cleanPlayerName(player1.name)} / ${cleanPlayerName(player2.name)}`.toLowerCase();
    if (!errors.p2Name && cleanPlayerName(player1.name) && cleanPlayerName(player2.name)
      && pairs.some((pair) => pair.teamName.toLowerCase() === generated)) {
      errors.p2Name = 'This team is already registered';
    }
    return errors;
  }, [teamFields, player1.name, player2.name, pairs]);
  const registerFee = rootTournament
    ? resolveCategoryFee(rootTournament, registerTarget?.id || '').fee
    : 0;
  // Public "looking for a partner" list: first name + category + note, only for categories that
  // are still open (the list disappears when the registration window closes).
  const visibleSeekingPartners = useMemo(() => {
    const openIds = new Set(openCategories.map((category) => category.id));
    return Object.values(seekingPartnersRecord).filter((partner) => openIds.has(partner.categoryId));
  }, [seekingPartnersRecord, openCategories]);
  // Arriving from the scoreboard's "Team up" link: scroll to the list once it has rendered.
  const wantsPartnersSection = linkState.scrollTo === SEEKING_PARTNERS_SECTION_ID;
  const scrolledToPartners = useRef(false);
  const hasVisibleSeekingPartners = visibleSeekingPartners.length > 0;
  useEffect(() => {
    if (!wantsPartnersSection || scrolledToPartners.current || !hasVisibleSeekingPartners) return;
    scrolledToPartners.current = true;
    requestAnimationFrame(() => scrollToSection(SEEKING_PARTNERS_SECTION_ID));
  }, [wantsPartnersSection, hasVisibleSeekingPartners]);
  // Arriving with a preselected category / "no partner" choice / rules link: bring that part into view once.
  const arrivalHandled = useRef(false);
  const arrivalTarget = linkState.registerCategoryId || linkState.registerSolo
    ? BRIEFING_SECTION_IDS.form
    : linkState.scrollTo === BRIEFING_SECTION_IDS.rules ? BRIEFING_SECTION_IDS.rules : null;
  const pageReady = !!rootTournament && allCategories.length > 0;
  useEffect(() => {
    if (!arrivalTarget || arrivalHandled.current || !pageReady) return;
    arrivalHandled.current = true;
    requestAnimationFrame(() => scrollToSection(arrivalTarget));
  }, [arrivalTarget, pageReady]);
  const categoryLabelsById = useMemo(
    () => Object.fromEntries(allCategories.map((category) => [category.id, tournamentCategoryLabel(category)])),
    [allCategories]
  );
  const categoryError = !registerTarget ? 'Please choose a category' : undefined;
  const [categoryAttempted, setCategoryAttempted] = useState(false);

  if (!rootTournament || !briefing || allCategories.length === 0 || !bannerTarget) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-10">
        <div className="mx-auto max-w-3xl">
          <EmptyState
            title="Registration link unavailable"
            description="The tournament snapshot for this public link is not available yet."
            icon={AlertCircle}
          />
        </div>
      </div>
    );
  }

  const registrationOpen = openCategories.length > 0;
  const registrationClosedMessage = registrationWindow ? registrationRejectionMessage(registrationWindow) : null;
  const statusLabel = registrationOpen
    ? 'Registration open'
    : registrationWindow?.phase === 'before_open' ? 'Registration not open yet' : 'Registration closed';

  const showError = (key: TeamFieldKey) => (touched[key] || submitAttempted ? fieldErrors[key] : undefined);
  const isValid = (key: TeamFieldKey, value: string) => !!touched[key] && !fieldErrors[key] && !!value.trim();
  const touch = (key: TeamFieldKey) => setTouched((prev) => (prev[key] ? prev : { ...prev, [key]: true }));

  const switchMode = (next: PortalMode) => {
    setMode(next);
    setCheckInErrors({});
    setMessage(null);
    setConfirmation(null);
  };

  /** Friendly pre-check for this device's own earlier requests (the store enforces contacts too). */
  const existingRegistrationMessage = (): string | null => {
    const submittedNames = [player1.name, player2.name].map((name) => normalizePlayerName(name)).filter(Boolean);
    const phones = [player1.whatsapp, player2.whatsapp]
      .map((value) => normalizeSwedishMobile(value))
      .flatMap((result) => (result.ok ? [result.e164] : []));
    const candidate = {
      phones,
      emails: [player1.email, player2.email].map((value) => normalizeEmail(value)).filter(Boolean),
    };

    for (const request of localRequests) {
      if (!requestIsTeamRegistration(request)) continue;
      if (request.status !== 'pending' && request.status !== 'approved') continue;
      const existingNames = [request.player1.name, request.player2.name]
        .map((name) => normalizePlayerName(name))
        .filter(Boolean);
      if (existingNames.some((name) => submittedNames.includes(name))) {
        return 'You have already registered in this category. Your team will appear in the tournament once it has been processed.';
      }
      const shared = sharedContact(candidate, teamRequestContacts(request));
      if (shared) return DUPLICATE_CONTACT_MESSAGE[shared];
    }
    return null;
  };

  const focusFirstInvalid = (errors: Partial<Record<TeamFieldKey | 'category' | 'payment', string>>) => {
    const order: Array<TeamFieldKey | 'category' | 'payment'> = ['category', 'p1Name', 'p1Phone', 'p1Email', 'p2Name', 'p2Phone', 'p2Email', 'payment'];
    const first = order.find((key) => errors[key]);
    if (!first) return;
    requestAnimationFrame(() => document.getElementById(first === 'category' ? BRIEFING_SECTION_IDS.categories : `reg-${first}`)?.focus());
  };

  const handleRegistrationSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    setSubmitAttempted(true);
    setCategoryAttempted(true);
    if (!registrationOpen) {
      setMessage({ type: 'error', text: registrationClosedMessage || 'Registration is closed.' });
      return;
    }
    const errors = {
      ...fieldErrors,
      ...(categoryError ? { category: categoryError } : {}),
      ...(!paymentStatus ? { payment: 'Please answer this question' } : {}),
    };
    if (Object.keys(errors).length > 0) {
      focusFirstInvalid(errors);
      return;
    }
    if (!registerTarget || !teamFields.valid) return;

    const existingMessage = existingRegistrationMessage();
    if (existingMessage) {
      setMessage({ type: 'error', text: existingMessage });
      return;
    }

    setIsSubmitting(true);
    const result = await submitTeamRegistrationRequest({
      tournamentId: registerTarget.id,
      player1,
      player2,
      paymentStatus: paymentStatus || undefined,
    });
    setIsSubmitting(false);

    if (!result.ok) {
      setMessage({ type: 'error', text: result.error });
      return;
    }

    const { player1: p1, player2: p2 } = teamFields.valid;
    setConfirmation({
      id: result.id,
      type: 'register',
      teamName: `${p1.name} / ${p2.name}`,
      categoryLabel: tournamentCategoryLabel(registerTarget),
      players: [p1, p2],
      ...(paymentStatus ? { paymentStatus } : {}),
    });
    setPlayer1(EMPTY_PLAYER);
    setPlayer2(EMPTY_PLAYER);
    setPaymentStatus('');
    setTouched({});
    setSubmitAttempted(false);
    setRegisterCategoryId('');
    setCategoryAttempted(false);
  };

  const handleCheckInSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setMessage(null);
    const nextErrors: Record<string, string> = {};
    if (!pairId) nextErrors.pairId = 'Choose your team';
    if (!checkInCaptainName.trim()) nextErrors.checkInCaptainName = 'Captain name is required';
    if (!hasCaptainContact(checkInCaptainEmail, checkInCaptainPhone)) {
      nextErrors.checkInCaptainEmail = 'Email or phone is required';
    }
    if (selectedPair?.checkedIn) nextErrors.pairId = 'This team is already checked in';
    if (selectedPairPendingCheckIn) nextErrors.pairId = 'A check-in request is already pending from this device';
    setCheckInErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0 || !selectedPair) return;

    setIsSubmitting(true);
    const result = await submitCheckInRequest({
      tournamentId: targetTournamentId,
      pairId: selectedPair.id,
      teamName: selectedPair.teamName,
      requester: { name: checkInCaptainName, email: checkInCaptainEmail, phone: checkInCaptainPhone },
      note: checkInNote,
    });
    setIsSubmitting(false);

    if (!result.ok) {
      setMessage({ type: 'error', text: result.error });
      return;
    }

    setMessage({ type: 'success', text: `Check-in request submitted for organizer approval. Reference ${requestReference(result.id)}.` });
    setConfirmation({
      id: result.id,
      type: 'check_in',
      teamName: selectedPair.teamName,
      categoryLabel: tournamentCategoryLabel(checkInTarget),
    });
    setPairId('');
    setCheckInCaptainName('');
    setCheckInCaptainEmail('');
    setCheckInCaptainPhone('');
    setCheckInNote('');
  };

  const partnerChoice = (
    <SegmentedChoice<'yes' | 'no'>
      legend="Do you have a partner?"
      name="hasPartner"
      value={hasPartner}
      onChange={(value) => { setHasPartner(value); setMessage(null); }}
      options={[{ value: 'yes', label: 'Yes, I have a partner' }, { value: 'no', label: "I don't have a partner yet" }]}
    />
  );

  const categoryField = (
    <CategoryCardChoice
      id={BRIEFING_SECTION_IDS.categories}
      options={briefing.categories.filter((category) => openCategories.some((open) => open.id === category.id))}
      value={registerTarget?.id || ''}
      onChange={(value) => { setRegisterCategoryId(value); setMessage(null); }}
      error={categoryAttempted ? categoryError : undefined}
    />
  );

  const registrationIntro = (title: string, text: string) => (
    <section className={`${SURFACE} space-y-4 p-4 sm:p-5`}>
      <div>
        <h2 className="text-lg font-bold text-slate-950">{title}</h2>
        <p className="mt-1 text-sm text-slate-600">{text}</p>
      </div>
      {categoryField}
      {partnerChoice}
    </section>
  );

  /** The category chooser only exists in the register form; fall back to the form anchor if it is not shown. */
  const jumpTo = (target: string) => {
    if (target !== BRIEFING_SECTION_IDS.categories) {
      scrollToSection(target);
      return;
    }
    if (mode !== 'register') switchMode('register');
    requestAnimationFrame(() => scrollToSection(document.getElementById(target) ? target : BRIEFING_SECTION_IDS.form));
  };

  const scrollToSoloForm = () => {
    setMode('register');
    setHasPartner('no');
    setConfirmation(null);
    requestAnimationFrame(() => scrollToSection(BRIEFING_SECTION_IDS.form));
  };

  const renderPartner = (index: 1 | 2) => {
    const draft = index === 1 ? player1 : player2;
    const setDraft = index === 1 ? setPlayer1 : setPlayer2;
    const key = (field: 'Name' | 'Phone' | 'Email') => `p${index}${field}` as TeamFieldKey;
    const phoneResult = normalizeSwedishMobile(draft.whatsapp);
    return (
      <section
        aria-labelledby={`partner-${index}-title`}
        className={`${SURFACE} p-4 sm:p-5`}
      >
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-600 text-white">
            <User size={20} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h3 id={`partner-${index}-title`} className="text-base font-bold text-slate-950">Player {index}</h3>
            <p className="text-xs text-slate-500">
              {index === 1 ? 'You, the person registering the team' : 'Your partner'}
            </p>
          </div>
        </div>
        <div className="space-y-4">
          <TextField
            id={`reg-${key('Name')}`}
            label={`Player ${index} name`}
            required
            value={draft.name}
            onChange={(value) => setDraft((prev) => ({ ...prev, name: value }))}
            onBlur={() => touch(key('Name'))}
            error={showError(key('Name'))}
            valid={isValid(key('Name'), draft.name)}
            autoComplete={index === 1 ? 'name' : 'off'}
            placeholder="First and last name"
            icon={<User size={18} />}
          />
          <TextField
            id={`reg-${key('Phone')}`}
            label={`Player ${index} WhatsApp number`}
            required
            type="tel"
            inputMode="tel"
            autoComplete={index === 1 ? 'tel' : 'off'}
            value={draft.whatsapp}
            onChange={(value) => setDraft((prev) => ({ ...prev, whatsapp: formatSwedishPhoneInput(value) }))}
            onBlur={() => touch(key('Phone'))}
            error={showError(key('Phone'))}
            valid={isValid(key('Phone'), draft.whatsapp)}
            placeholder="070 123 45 67"
            icon={<MessageCircle size={18} />}
            hint={phoneResult.ok
              ? `We will save this as ${formatSwedishMobile(phoneResult.e164)}`
              : 'Swedish: 070 123 45 67. Other countries: start with + and the country code, e.g. +44 7911 123456.'}
          />
          <TextField
            id={`reg-${key('Email')}`}
            label={`Player ${index} email`}
            required
            type="email"
            inputMode="email"
            autoComplete={index === 1 ? 'email' : 'off'}
            value={draft.email}
            onChange={(value) => setDraft((prev) => ({ ...prev, email: value }))}
            onBlur={() => touch(key('Email'))}
            error={showError(key('Email'))}
            valid={isValid(key('Email'), draft.email)}
            placeholder="name@example.com"
            icon={<Mail size={18} />}
          />
        </div>
      </section>
    );
  };

  const renderConfirmation = (details: Confirmation) => (
    <section
      aria-labelledby="confirmation-title"
      className={`${SURFACE} overflow-hidden ${FADE_IN}`}
      data-testid="registration-confirmation"
    >
      <div className="flex items-start gap-3 border-b border-primary-100 bg-primary-50 p-5">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary-600 text-white">
          <CheckCircle2 size={24} aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 id="confirmation-title" className="text-lg font-bold text-primary-950">
            {details.type === 'register' ? 'Registration received' : 'Check-in request received'}
          </h2>
          <p className="mt-0.5 text-sm text-primary-900">
            {details.type === 'register'
              ? 'Your team will be added to the tournament. We will contact you on WhatsApp or email if anything is needed.'
              : 'The organizer will confirm your arrival.'}
          </p>
        </div>
      </div>
      <dl className="grid gap-4 p-5 sm:grid-cols-2">
        <div>
          <dt className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Reference</dt>
          <dd className="mt-1 font-mono text-base font-bold tracking-wider text-slate-950">{requestReference(details.id)}</dd>
        </div>
        <div>
          <dt className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Category</dt>
          <dd className="mt-1 text-base font-semibold text-slate-950">{details.categoryLabel}</dd>
        </div>
        <div className={details.players ? 'sm:col-span-2' : ''}>
          <dt className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Team</dt>
          <dd className="mt-1 text-base font-semibold text-slate-950">{details.teamName}</dd>
        </div>
        {details.players && details.players.map((player, index) => (
          <div key={index} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
            <dt className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Player {index + 1}</dt>
            <dd className="mt-1 space-y-0.5 text-sm text-slate-800">
              <p className="font-semibold text-slate-950">{player.name}</p>
              <p className="flex items-center gap-1.5"><MessageCircle size={13} aria-hidden="true" /> {formatSwedishMobile(player.phone)}</p>
              <p className="flex items-center gap-1.5 break-all"><Mail size={13} aria-hidden="true" /> {player.email}</p>
            </dd>
          </div>
        ))}
        {details.type === 'register' && details.paymentStatus && (
          <div className="sm:col-span-2">
            <dt className="text-xs font-bold uppercase tracking-[0.12em] text-slate-500">Payment</dt>
            <dd className="mt-1 flex items-start gap-2 text-sm text-slate-800">
              <Banknote size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              {details.paymentStatus === 'paid'
                ? 'You reported that you have paid. The organizer will confirm.'
                : 'Not paid yet. Please pay the registration fee as instructed by the organizer.'}
            </dd>
          </div>
        )}
      </dl>
      {details.type === 'register' && (
        <div className="border-t border-slate-200 p-5">
          <h3 className="text-sm font-bold text-slate-950">What happens next</h3>
          <ol className="mt-3 space-y-2.5 text-sm text-slate-700">
            {[
              'Your team is added to the category you chose.',
              'Tournament updates are sent to both players on WhatsApp and email.',
              'Keep your reference. It helps the organizer find you on the day.',
            ].map((step, index) => (
              <li key={step} className="flex items-start gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-100 text-xs font-bold text-primary-800">{index + 1}</span>
                <span className="pt-0.5">{step}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      <div className="border-t border-slate-200 p-5">
        <Button type="button" variant="secondary" onClick={() => setConfirmation(null)}>
          <RotateCcw size={16} /> {details.type === 'register' ? 'Register another team' : 'Submit another request'}
        </Button>
      </div>
    </section>
  );

  return (
    <div className="safe-area-pt min-h-screen bg-slate-50 px-4 pb-6 text-slate-950 sm:pb-10">
      <main className="mx-auto flex w-full max-w-3xl flex-col gap-4 pt-6 sm:gap-5 sm:pt-10">
        <header className={`${SURFACE} p-5`}>
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="mb-3 flex flex-wrap items-center gap-2">
                <Badge variant="info">Public portal</Badge>
                <Badge variant={registrationOpen ? 'success' : 'warning'}>{statusLabel}</Badge>
              </div>
              <EventWelcome briefing={briefing} />
            </div>
            <div className="flex shrink-0 items-center gap-2 self-start rounded-lg bg-primary-50 px-3 py-2 text-sm font-semibold text-primary-900">
              <Trophy size={18} aria-hidden="true" />
              {publicTeamCount} team{publicTeamCount !== 1 ? 's' : ''}
            </div>
          </div>
        </header>

        <RegistrationBanner tournament={bannerTarget} variant="compact" />

        <nav aria-label="Page sections" className="sp-sticky-top sticky z-20 -mx-4 flex items-center gap-2 border-b border-slate-200 bg-slate-50/95 px-4 py-2 backdrop-blur sm:mx-0 sm:rounded-lg sm:border">
          <div className="flex min-w-0 flex-1 gap-1 overflow-x-auto">
            {([
              ['Choose category', BRIEFING_SECTION_IDS.categories],
              ['Price', BRIEFING_SECTION_IDS.price],
              ['Rules', BRIEFING_SECTION_IDS.rules],
            ] as const).map(([label, target]) => (
              <button
                key={target}
                type="button"
                onClick={() => jumpTo(target)}
                className="min-h-11 shrink-0 rounded-md px-3 text-sm font-semibold text-slate-700 hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
              >
                {label}
              </button>
            ))}
          </div>
          {/* Once registration has closed only check-in is left: never offer "Register now". */}
          <Button type="button" size="sm" className="min-h-11" onClick={() => scrollToSection(BRIEFING_SECTION_IDS.form)}>
            {registrationOpen
              ? <><UserPlus size={16} aria-hidden="true" /> Register now</>
              : <><ClipboardCheck size={16} aria-hidden="true" /> Check in</>}
          </Button>
        </nav>

        <EventBriefingPanel briefing={briefing} />

        <SeekingPartnersSection
          partners={visibleSeekingPartners}
          categoryLabels={categoryLabelsById}
          feePerPersonFor={(categoryId) => feePerPerson(resolveCategoryFee(rootTournament, categoryId).fee)}
          onRegisterSolo={registrationOpen ? scrollToSoloForm : undefined}
        />

        <div id={BRIEFING_SECTION_IDS.form} tabIndex={-1} className="scroll-mt-16 focus:outline-none" />

        <div role="group" aria-label="Choose what to do" className="grid grid-cols-2 gap-1 rounded-lg bg-slate-200/70 p-1">
          {([
            ['register', 'Register', UserPlus],
            ['check_in', 'Check in', ClipboardCheck],
          ] as const).map(([value, label, Icon]) => (
            <button
              key={value}
              type="button"
              aria-pressed={mode === value}
              onClick={() => switchMode(value)}
              className={`inline-flex min-h-12 items-center justify-center gap-2 rounded-md text-base font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 motion-reduce:transition-none ${
                mode === value ? 'bg-white text-primary-800 shadow-sm' : 'text-slate-600 hover:bg-white/60'
              }`}
            >
              <Icon size={18} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>

        {message && message.type === 'error' && (
          <div role="alert" className={`flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4 text-sm font-medium text-red-800 ${FADE_IN}`}>
            <AlertCircle size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{message.text}</span>
          </div>
        )}
        {message && message.type === 'success' && mode === 'check_in' && (
          <div role="status" className={`flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm font-medium text-emerald-800 ${FADE_IN}`}>
            <CheckCircle2 size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
            <span>{message.text}</span>
          </div>
        )}

        {confirmation && confirmation.type === mode ? renderConfirmation(confirmation) : mode === 'register' && !registrationOpen ? (
          <section className={`${SURFACE} p-5`}>
            <div role="status" className="flex items-start gap-3 text-sm text-slate-700">
              <Lock size={18} className="mt-0.5 shrink-0 text-slate-400" aria-hidden="true" />
              <div>
                <p className="font-bold text-slate-950">Team registration is not available</p>
                <p className="mt-1">{registrationClosedMessage || 'Registration is closed.'} You can still request a check-in for a registered team.</p>
              </div>
            </div>
          </section>
        ) : mode === 'register' && hasPartner === 'no' ? (
          <SoloRegistrationForm
            categoryId={registerTarget?.id || ''}
            categoryLabel={registerTarget ? tournamentCategoryLabel(registerTarget) : undefined}
            feePerPerson={feePerPerson(registerFee)}
            howToPay={briefing.price.howToPay || briefing.price.paymentFallback || ''}
            registrationOpen={registrationOpen}
            closedMessage={registrationClosedMessage}
            onCategoryMissing={() => {
              setCategoryAttempted(true);
              requestAnimationFrame(() => document.getElementById(BRIEFING_SECTION_IDS.categories)?.focus());
            }}
          >
            {registrationIntro('Registration without a partner', "No partner yet? Register on your own and the organizer will help you find one.")}
          </SoloRegistrationForm>
        ) : mode === 'register' ? (
          <form noValidate onSubmit={handleRegistrationSubmit} className={`flex flex-col gap-4 ${FADE_IN}`} aria-label="Team registration">
            {registrationIntro('Team registration', 'Enter both partners. We need a WhatsApp number and an email for each of you.')}

            <div className="grid gap-4 md:grid-cols-2">
              {renderPartner(1)}
              {renderPartner(2)}
            </div>

            <p className="flex items-start gap-2 rounded-lg bg-primary-50 px-4 py-3 text-sm text-primary-900">
              <ShieldCheck size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
              We'll send tournament updates on WhatsApp and email. Your details are only visible to the organizers.
            </p>

            <section className={`${SURFACE} p-4 sm:p-5`}>
              <div className="mb-4 rounded-lg bg-primary-50 p-3 text-sm text-primary-950" data-testid="payment-fee">
                <p className="font-semibold">
                  {registerFee === 0 ? 'Entry fee: Free' : `Entry fee: ${formatSek(registerFee)} per team (${formatSek(feePerPerson(registerFee))} per person)`}
                </p>
                <p className="mt-1 whitespace-pre-line text-primary-900">
                  {briefing.price.howToPay || briefing.price.paymentFallback}
                </p>
              </div>
              <SegmentedChoice<PaymentStatus>
                legend="Have you paid the registration fee?"
                name="paymentStatus"
                required
                value={paymentStatus}
                onChange={setPaymentStatus}
                options={[{ value: 'paid', label: 'Yes' }, { value: 'unpaid', label: 'No' }]}
                error={submitAttempted && !paymentStatus ? 'Please answer this question' : undefined}
                hint="The organizer confirms payment. You can answer No and pay later."
              />
            </section>

            <div className="sticky bottom-0 z-10 -mx-4 border-t border-slate-200 bg-white px-4 py-3 sm:static sm:mx-0 sm:rounded-lg sm:border sm:p-4">
              <Button type="submit" size="lg" className="w-full" loading={isSubmitting} disabled={!registrationOpen}>
                <Send size={18} /> Submit Registration
              </Button>
            </div>
          </form>
        ) : (
          <form className={`${SURFACE} flex flex-col gap-4 p-4 sm:p-5 ${FADE_IN}`} noValidate onSubmit={handleCheckInSubmit} aria-label="Check-in request">
            <div>
              <h2 className="text-lg font-bold text-slate-950">Check-in request</h2>
              <p className="mt-1 text-sm text-slate-600">The organizer will confirm arrival before the team is marked checked in.</p>
            </div>
            {allCategories.length > 1 && (
              <SelectField
                label="Category"
                value={checkInTarget?.id || ''}
                onChange={(value) => {
                  setCheckInCategoryId(value);
                  setPairId('');
                  setCheckInSearch('');
                  setCheckInErrors({});
                  setMessage(null);
                }}
                options={allCategories.map((category) => ({
                  value: category.id,
                  label: tournamentCategoryLabel(category),
                }))}
              />
            )}
            <TextField
              label="Find team"
              value={checkInSearch}
              onChange={(value) => {
                setCheckInSearch(value);
                setPairId('');
                setCheckInErrors((prev) => {
                  const { pairId: _, ...rest } = prev;
                  return rest;
                });
              }}
              placeholder="Search by team name"
              icon={<Search size={18} />}
              disabled={pairs.length === 0}
            />
            <SelectField
              label="Team"
              value={pairId}
              onChange={setPairId}
              error={checkInErrors.pairId}
              disabled={pairs.length === 0}
              options={[
                { value: '', label: pairs.length === 0 ? 'No registered teams yet' : filteredPairs.length === 0 ? 'No matching teams' : 'Choose team' },
                ...filteredPairs.map((pair) => ({
                  value: pair.id,
                  label: pair.checkedIn ? `${pair.teamName} (checked in)` : pair.teamName,
                })),
              ]}
            />
            {selectedPair && (
              <div className={`rounded-lg border p-3 text-sm ${
                selectedPair.checkedIn
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : selectedPairPendingCheckIn
                    ? 'border-sky-200 bg-sky-50 text-sky-800'
                    : 'border-slate-200 bg-slate-50 text-slate-700'
              }`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold">{selectedPair.teamName}</span>
                  {selectedPair.checkedIn ? (
                    <Badge variant="success">Already checked in</Badge>
                  ) : selectedPairPendingCheckIn ? (
                    <Badge variant="info">Request pending</Badge>
                  ) : (
                    <Badge variant="warning">Needs organizer approval</Badge>
                  )}
                </div>
              </div>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Captain name"
                required
                value={checkInCaptainName}
                onChange={setCheckInCaptainName}
                error={checkInErrors.checkInCaptainName}
                icon={<User size={18} />}
              />
              <TextField
                label="Captain email"
                type="email"
                inputMode="email"
                value={checkInCaptainEmail}
                onChange={setCheckInCaptainEmail}
                error={checkInErrors.checkInCaptainEmail}
                icon={<Mail size={18} />}
              />
            </div>
            <TextField
              label="Captain phone"
              type="tel"
              inputMode="tel"
              value={checkInCaptainPhone}
              onChange={setCheckInCaptainPhone}
              icon={<MessageCircle size={18} />}
            />
            <div className="space-y-1.5">
              <label htmlFor="check-in-note" className="block text-sm font-semibold text-slate-800">Note</label>
              <textarea
                id="check-in-note"
                value={checkInNote}
                onChange={(event) => setCheckInNote(event.target.value)}
                rows={3}
                className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-3 text-base text-slate-950 outline-none transition-colors duration-150 placeholder:text-slate-400 hover:border-primary-400 focus:border-primary-600 focus:ring-2 focus:ring-primary-200 motion-reduce:transition-none"
              />
            </div>
            <Button
              type="submit"
              size="lg"
              className="w-full sm:w-auto"
              disabled={pairs.length === 0 || !pairId || selectedPair?.checkedIn || selectedPairPendingCheckIn}
              loading={isSubmitting}
            >
              <Send size={18} /> Submit Check-In
            </Button>
          </form>
        )}

        {localPendingRequests.length > 0 && (
          <p className="flex items-center gap-2 text-sm text-slate-600">
            <Clock3 size={15} aria-hidden="true" />
            {localPendingRequests.length} request{localPendingRequests.length === 1 ? '' : 's'} pending from this device
          </p>
        )}
      </main>
    </div>
  );
}

import { useEffect, useId, useState } from 'react';
import { ExternalLink, FileText, RotateCcw } from 'lucide-react';
import { Button } from './common/Button';
import { RulesSections } from './EventBriefingPanel';
import { useTournamentStore } from '../stores/tournamentStore';
import { useToastStore } from '../stores/toastStore';
import { getRegistrationCategories, tournamentCategoryLabel } from '../utils/registrationCategories';
import {
  DEFAULT_ENTRY_FEE_PER_TEAM,
  DEFAULT_RULES_SECTIONS,
  PAYMENT_FALLBACK_TEXT,
  formatEventDates,
  formatSek,
  feePerPerson,
  parseRulesText,
  rulesToText,
  sanitizeRulesSections,
} from '../utils/eventBriefing';
import type { RegistrationInfo } from '../types';

const defaultRulesText = rulesToText(DEFAULT_RULES_SECTIONS);

const FIELD = 'min-h-11 w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-base sm:text-sm text-slate-950 outline-none placeholder:text-slate-400 hover:border-slate-300 focus:border-primary-500 focus:ring-[3px] focus:ring-primary-500/20';

function parseFee(text: string): number | undefined | null {
  const trimmed = text.trim().replace(',', '.').replace(/\s/g, '');
  if (!trimmed) return undefined;
  const n = Number(trimmed);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

function Field({ label, hint, children, htmlFor }: { label: string; hint?: string; children: React.ReactNode; htmlFor: string }) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-semibold text-slate-700">{label}</label>
      {children}
      {hint && <p className="text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

interface Props {
  /** The root (event) tournament; category tournaments inherit its content. */
  tournamentId: string;
  /** Reports whether any field differs from the last saved state (drives the Settings section state). */
  onDirtyChange?: (dirty: boolean) => void;
}

/** Organizer editor for the public registration page content (stored as tournament.registrationInfo). */
export function RegistrationContentEditor({ tournamentId, onDirtyChange }: Props) {
  const uid = useId();
  const tournament = useTournamentStore((s) => s.tournaments[tournamentId]);
  const tournaments = useTournamentStore((s) => s.tournaments);
  const updateTournament = useTournamentStore((s) => s.updateTournament);
  const addToast = useToastStore((s) => s.addToast);
  const info = tournament?.registrationInfo;

  const [title, setTitle] = useState(info?.title ?? '');
  const [welcomeText, setWelcomeText] = useState(info?.welcomeText ?? '');
  const [venue, setVenue] = useState(info?.venueOverride ?? '');
  const [dateText, setDateText] = useState(info?.dateText ?? '');
  const [fee, setFee] = useState(info?.entryFeePerTeam !== undefined ? String(info.entryFeePerTeam) : '');
  const [catFees, setCatFees] = useState<Record<string, string>>(
    Object.fromEntries(Object.entries(info?.categoryFees ?? {}).map(([id, v]) => [id, String(v)]))
  );
  const [howToPay, setHowToPay] = useState(info?.howToPay ?? '');
  const [rulesText, setRulesText] = useState(() => rulesToText(sanitizeRulesSections(info?.rulesSections) ?? DEFAULT_RULES_SECTIONS));
  const [notesText, setNotesText] = useState((info?.extraRules ?? []).filter(Boolean).join('\n'));
  const [error, setError] = useState<string | null>(null);
  const snapshot = JSON.stringify({ title, welcomeText, venue, dateText, fee, catFees, howToPay, rulesText, notesText });
  // The last saved (or initially loaded) form state; typing is "dirty" until Save content is pressed.
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot);
  const dirty = snapshot !== savedSnapshot;
  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  if (!tournament) return null;
  const categories = getRegistrationCategories(tournament, tournaments);
  const showCategoryFees = categories.length > 1;
  const baseFee = parseFee(fee);
  const effectiveFee = typeof baseFee === 'number' ? baseFee : DEFAULT_ENTRY_FEE_PER_TEAM;
  const previewHref = `${window.location.pathname}${window.location.search}#/tournament/${tournament.id}/join`;

  const save = () => {
    if (baseFee === null) return setError('Entry fee must be a number of 0 or more');
    const categoryFees: Record<string, number> = {};
    for (const category of categories) {
      const parsed = parseFee(catFees[category.id] ?? '');
      if (parsed === null) return setError(`Fee for ${tournamentCategoryLabel(category)} must be a number of 0 or more`);
      if (parsed !== undefined) categoryFees[category.id] = parsed;
    }
    setError(null);
    const next: RegistrationInfo = {};
    if (title.trim()) next.title = title.trim();
    if (welcomeText.trim()) next.welcomeText = welcomeText.trim();
    if (venue.trim()) next.venueOverride = venue.trim();
    if (dateText.trim()) next.dateText = dateText.trim();
    if (baseFee !== undefined) next.entryFeePerTeam = baseFee;
    if (Object.keys(categoryFees).length > 0) next.categoryFees = categoryFees;
    if (howToPay.trim()) next.howToPay = howToPay.trim();
    const parsedRules = parseRulesText(rulesText);
    // Unchanged default text is not stored, so those tournaments keep following the default.
    if (rulesToText(parsedRules) !== defaultRulesText) next.rulesSections = parsedRules;
    const notes = notesText.split('\n').map((line) => line.replace(/^\s*[-*\u2022]\s*/, '').trim()).filter(Boolean);
    if (notes.length > 0) next.extraRules = notes;
    updateTournament(tournament.id, { registrationInfo: next });
    setSavedSnapshot(snapshot);
    addToast({ type: 'success', message: 'Registration page content saved' });
  };

  const id = (name: string) => `${uid}-${name}`;

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4" data-testid="registration-content-editor">
      <div className="flex items-start gap-3">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-100 text-primary-700">
          <FileText size={16} />
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-bold text-slate-900">Registration page content</h3>
          <p className="mt-0.5 text-xs text-slate-500">
            Shown to participants above the registration form. Everything here is public. Do not enter personal data.
          </p>
        </div>
      </div>

      <div className="mt-3 grid gap-3">
        <Field label="Welcome title" htmlFor={id('title')} hint={`Shown as "Welcome to ...". Leave empty to use the tournament name (${tournament.name}).`}>
          <input id={id('title')} className={FIELD} value={title} onChange={(e) => setTitle(e.target.value)} placeholder={tournament.name} />
        </Field>
        <Field label="Welcome text" htmlFor={id('welcome')}>
          <textarea id={id('welcome')} rows={3} className={FIELD} value={welcomeText} onChange={(e) => setWelcomeText(e.target.value)} placeholder="A short welcome for participants" />
        </Field>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Venue (optional)" htmlFor={id('venue')} hint="Empty uses the tournament venue.">
            <input id={id('venue')} className={FIELD} value={venue} onChange={(e) => setVenue(e.target.value)} placeholder={tournament.venue} />
          </Field>
          <Field label="Date and time text (optional)" htmlFor={id('date')} hint="Empty uses the tournament date (Stockholm time, 24h).">
            <input id={id('date')} className={FIELD} value={dateText} onChange={(e) => setDateText(e.target.value)} placeholder={formatEventDates(tournament)} />
          </Field>
        </div>

        <Field
          label="Entry fee per team (SEK)"
          htmlFor={id('fee')}
          hint={`Default ${DEFAULT_ENTRY_FEE_PER_TEAM} SEK. Currently ${formatSek(effectiveFee)} per team, ${formatSek(feePerPerson(effectiveFee))} per person.`}
        >
          <input id={id('fee')} inputMode="decimal" className={FIELD} value={fee} onChange={(e) => setFee(e.target.value)} placeholder={String(DEFAULT_ENTRY_FEE_PER_TEAM)} />
        </Field>

        {showCategoryFees && (
          <fieldset className="space-y-2">
            <legend className="text-sm font-semibold text-slate-700">Fee per category (optional override, SEK per team)</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {categories.map((category) => (
                <div key={category.id} className="space-y-1">
                  <label htmlFor={id(`cat-${category.id}`)} className="block text-xs font-medium text-slate-600">{tournamentCategoryLabel(category)}</label>
                  <input
                    id={id(`cat-${category.id}`)}
                    inputMode="decimal"
                    className={FIELD}
                    value={catFees[category.id] ?? ''}
                    onChange={(e) => setCatFees((prev) => ({ ...prev, [category.id]: e.target.value }))}
                    placeholder={`${effectiveFee} (default)`}
                  />
                </div>
              ))}
            </div>
          </fieldset>
        )}

        <Field label="How to pay" htmlFor={id('pay')} hint={`Public. Leave empty to show "${PAYMENT_FALLBACK_TEXT}".`}>
          <textarea id={id('pay')} rows={3} className={FIELD} value={howToPay} onChange={(e) => setHowToPay(e.target.value)} placeholder="Payment instructions" />
        </Field>

        <div className="space-y-2">
          <Field
            label="Format and rules"
            htmlFor={id('rules')}
            hint="Simple format: a line starting with '# ' is a heading, '* ' is a bullet, anything else is a paragraph. A 'Lead-in:' at the start of a line is shown in bold."
          >
            <textarea id={id('rules')} rows={16} className={`${FIELD} font-mono text-xs leading-relaxed`} value={rulesText} onChange={(e) => setRulesText(e.target.value)} />
          </Field>
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" onClick={() => setRulesText(defaultRulesText)}>
              <RotateCcw size={14} aria-hidden="true" /> Reset to default
            </Button>
            <span className="text-xs text-slate-500">
              {rulesText.trim() === defaultRulesText.trim() ? 'Using the default text.' : 'Customised text.'}
            </span>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3.5" data-testid="rules-preview">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Preview</p>
            <div className="space-y-5">
              <RulesSections sections={parseRulesText(rulesText)} />
            </div>
          </div>
        </div>

        <Field label="Additional notes (optional, one per line)" htmlFor={id('notes')} hint="Shown as a bullet list under the rules. Leave empty for none.">
          <textarea id={id('notes')} rows={3} className={FIELD} value={notesText} onChange={(e) => setNotesText(e.target.value)} />
        </Field>
      </div>

      {error && <p role="alert" className="mt-2 text-xs font-medium text-red-600">{error}</p>}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button onClick={save}>Save content</Button>
        <a
          href={previewHref}
          target="_blank"
          rel="noreferrer"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-primary-700 hover:bg-primary-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
        >
          <ExternalLink size={14} aria-hidden="true" /> Preview public page
        </a>
      </div>
      <p className={`mt-1 text-xs ${dirty ? 'font-semibold text-amber-700' : 'text-slate-500'}`}>
        {dirty
          ? 'Unsaved changes: press Save content. This does not use the Save settings button.'
          : 'The page content saves with this button. The preview shows saved content: save first, then refresh the preview.'}
      </p>
    </div>
  );
}

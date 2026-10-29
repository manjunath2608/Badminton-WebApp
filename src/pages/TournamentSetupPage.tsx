import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useCourtStore } from '../stores/courtStore';
import { useMatchStore } from '../stores/matchStore';
import { useTemplateStore } from '../stores/templateStore';
import { useToastStore } from '../stores/toastStore';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { Select } from '../components/common/Select';
import { Modal } from '../components/common/Modal';
import { AccordionSection, HeaderChip, PageContainer, PageHeader, StickyActionBar, type SectionStatus } from '../components/layout/index';
import { ArrowRight, BookmarkPlus, Flame, ShieldAlert, Layers, Trophy, Pencil, Calendar, Clock, MapPin, Medal } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { KnockoutFormat, TOURNAMENT_TYPES, CategoryConfig, EventMode, TournamentFormat, FORMAT_META, getEventMode, isSelectableTournamentFormat, DeuceRule, TournamentSettings, Tournament } from '../types';
import { usePermissions } from '../hooks/usePermissions';
import { useRegistrationWindow } from '../hooks/useRegistrationWindow';
import { usePhase } from '../navigation/phase';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { reconcileChildTournaments, disableTournyStyleCascade } from '../utils/tournamentActions';
import { CategoryEditor } from '../components/CategoryEditor';
import { FormatPickerModal } from '../components/FormatPickerModal';
import { RegistrationWindowEditor } from '../components/RegistrationWindowEditor';
import { RegistrationContentEditor } from '../components/RegistrationContentEditor';
import { VenueSearch } from '../components/VenueSearch';
import { VenueMap } from '../components/VenueMap';
import { formatUsesGroups as doesFormatUseGroups, formatUsesGroupQualifiers as doesFormatUseGroupQualifiers, formatUsesKnockoutSettings, getDefaultKnockoutFormatForCourts, normalizeFormatForSetup } from '../utils/tournamentFormats';
import { getKnockoutMatchIds, hasManualKnockoutResults } from '../utils/knockoutMaintenance';
import { PlateSettingsFields } from '../components/PlateSettingsFields';
import { buildKnockoutSettings, canOfferPlate, DEFAULT_PLATE_FORM, plateFormFromKnockout, type PlateFormState } from '../utils/plateSettings';
import { usePairStore } from '../stores/pairStore';
import { useGroupStore } from '../stores/groupStore';
import { getCompetingPairs } from '../utils/tournamentEligibility';
import { isAutoAcceptEnabled } from '../utils/registrationAutoAccept';
import { instantToStockholmLocal } from '../utils/registrationWindow';

type SectionKey = 'event' | 'registration' | 'format' | 'operations' | 'categories' | 'template';
const SECTION_KEYS: readonly SectionKey[] = ['event', 'registration', 'format', 'operations', 'categories', 'template'];
/** DOM ids of the accordion sections. `registration-settings` is the public anchor used by deep links. */
const SECTION_ID: Record<SectionKey, string> = {
  event: 'event-settings',
  registration: 'registration-settings',
  format: 'format-settings',
  operations: 'operations-settings',
  categories: 'categories-settings',
  template: 'template-settings',
};

/** Every value the page form edits, derived from the saved tournament (also the baseline for "Unsaved changes"). */
interface FormValues {
  name: string; date: string;
  startDate: string; startTime: string; endDate: string; endTime: string;
  venue: string; venueLat?: number; venueLon?: number;
  courts: string; pts: string; numSets: string; deuce: DeuceRule; allowMatchDraws: boolean;
  numGroups: string; courtNamesInput: string; pairsAdvancing: string; killGamePts: string;
  knockoutFormat: KnockoutFormat; knockoutPts: string; knockoutNumSets: string; knockoutDeuce: DeuceRule; knockoutKillGamePts: string;
  plateForm: PlateFormState;
  tournamentType: string; customType: string;
  eventMode: EventMode; format: TournamentFormat; categories: CategoryConfig[];
}

const EVENT_FIELDS: (keyof FormValues)[] = ['eventMode', 'name', 'startDate', 'startTime', 'endDate', 'endTime', 'venue', 'venueLat', 'venueLon'];
const FORMAT_FIELDS: (keyof FormValues)[] = [
  'format', 'pts', 'numSets', 'deuce', 'allowMatchDraws', 'killGamePts', 'pairsAdvancing',
  'knockoutFormat', 'knockoutPts', 'knockoutNumSets', 'knockoutDeuce', 'knockoutKillGamePts', 'plateForm',
];
const OPERATIONS_FIELDS: (keyof FormValues)[] = ['courts', 'numGroups', 'courtNamesInput', 'tournamentType', 'customType'];
const CATEGORY_FIELDS: (keyof FormValues)[] = ['categories'];

function formValuesFrom(tournament: Tournament, existingCourtNames: string[]): FormValues {
  const [startD, startT] = tournament.startsAt ? tournament.startsAt.split('T') : [];
  const [endD, endT] = tournament.endsAt ? tournament.endsAt.split('T') : [];
  const tt = tournament.tournamentType || '';
  const isBuiltIn = TOURNAMENT_TYPES.some((t) => t.value === tt);
  const knownType = isBuiltIn || !tt;
  const normalizedFormat = normalizeFormatForSetup(tournament.format, tournament.settings.knockoutFormat);
  return {
    name: tournament.name,
    date: tournament.date,
    // Date+time fields (derive from startsAt/endsAt or fall back to legacy `date`)
    startDate: tournament.startsAt ? (startD || tournament.date) : tournament.date,
    startTime: tournament.startsAt ? (startT || '09:00:00').slice(0, 5) : '09:00',
    endDate: tournament.endsAt ? (endD || tournament.date) : tournament.date,
    endTime: tournament.endsAt ? (endT || '17:00:00').slice(0, 5) : '17:00',
    venue: tournament.venue,
    venueLat: tournament.venueLat,
    venueLon: tournament.venueLon,
    courts: String(tournament.numberOfCourts),
    pts: String(tournament.settings.pointsPerSet),
    numSets: String(tournament.settings.numberOfSets),
    deuce: tournament.settings.deuceRule,
    allowMatchDraws: !!tournament.settings.allowMatchDraws,
    numGroups: String(tournament.settings.numberOfGroups || 0),
    pairsAdvancing: String(tournament.settings.pairsAdvancingPerGroup || 1),
    killGamePts: String(tournament.settings.killGamePoints || 3),
    knockoutFormat: normalizedFormat.knockoutFormat,
    knockoutPts: String(tournament.settings.knockoutSettings?.pointsPerSet || tournament.settings.pointsPerSet || 21),
    knockoutNumSets: String(tournament.settings.knockoutSettings?.numberOfSets || 1),
    knockoutDeuce: tournament.settings.knockoutSettings?.deuceRule || 'standard',
    knockoutKillGamePts: String(tournament.settings.knockoutSettings?.killGamePoints || 3),
    plateForm: plateFormFromKnockout(tournament.settings.knockoutSettings),
    tournamentType: knownType ? tt : 'custom',
    customType: knownType ? '' : tt,
    courtNamesInput: existingCourtNames.length > 0
      ? existingCourtNames.join(', ')
      : Array.from({ length: tournament.numberOfCourts }, (_, i) => `Court ${i + 1}`).join(', '),
    eventMode: getEventMode(tournament),
    format: normalizedFormat.format,
    // Categories: preserve user-named ones; legacy ones flow through unchanged
    categories: tournament.tournyStyleCategories?.length ? tournament.tournyStyleCategories : [],
  };
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function shortDate(iso: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return '';
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return `${DAY_NAMES[d.getUTCDay()]} ${Number(m[3])} ${MONTH_NAMES[Number(m[2]) - 1]}`;
}

/** "28 Oct 17:00" (Stockholm time) from an ISO instant. */
function shortInstant(iso: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(instantToStockholmLocal(iso));
  return m ? `${Number(m[3])} ${MONTH_NAMES[Number(m[2]) - 1]} ${m[4]}` : '';
}

/** "Sat 17 Oct 09:00-17:00" (same day) or "Sat 17 Oct 09:00 to Sun 18 Oct 17:00". */
function scheduleSummary(startDate: string, startTime: string, endDate: string, endTime: string): string {
  if (!startDate) return '';
  const start = `${shortDate(startDate)} ${startTime}`.trim();
  if (!endDate || !endTime) return start;
  return endDate === startDate ? `${start}-${endTime}` : `${start} to ${shortDate(endDate)} ${endTime}`;
}

/** Leading state word of a section summary: the page-saved sections and the registration editors share it. */
function SaveState({ dirty, children }: { dirty: boolean; children?: ReactNode }) {
  return (
    <>
      <span className={dirty ? 'font-semibold text-amber-700' : 'font-semibold text-emerald-700'}>{dirty ? 'Unsaved changes' : 'Saved'}</span>
      {children ? <> · {children}</> : null}
    </>
  );
}

function SubSection({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <div className="space-y-3">
      <div>
        <h4 className="text-sm font-bold text-slate-900">{title}</h4>
        {description && <p className="type-caption mt-0.5">{description}</p>}
      </div>
      {children}
    </div>
  );
}

const INPUT_CLASS = 'w-full min-h-11 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-base outline-none transition-all focus:border-primary-500 focus:ring-2 focus:ring-primary-200 sm:text-sm';

export function TournamentSetupPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { canEditSettings } = usePermissions();
  const tournament = useTournamentStore((s) => id ? s.tournaments[id] : undefined);
  const allTournaments = useTournamentStore((s) => s.tournaments);
  const updateTournament = useTournamentStore((s) => s.updateTournament);
  const setStatus = useTournamentStore((s) => s.setTournamentStatus);
  const { createCourts, getCourtsByTournament, deleteCourtsByTournament, updateCourtName } = useCourtStore();
  const { getMatchesByTournament, deleteMatchesByIds } = useMatchStore();
  const { addTemplate } = useTemplateStore();
  const getPairsByTournament = usePairStore((st) => st.getPairsByTournament);
  const getGroupsByTournament = useGroupStore((st) => st.getGroupsByTournament);
  const addToast = useToastStore((s) => s.addToast);
  const phase = usePhase(id);
  const rootTournament = tournament ? allTournaments[tournament.parentTournamentId || tournament.id] : undefined;
  const registrationWindow = useRegistrationWindow(rootTournament);

  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [startDate, setStartDate] = useState('');
  const [startTime, setStartTime] = useState('09:00');
  const [endDate, setEndDate] = useState('');
  const [endTime, setEndTime] = useState('17:00');
  const [venue, setVenue] = useState('');
  const [venueLat, setVenueLat] = useState<number | undefined>(undefined);
  const [venueLon, setVenueLon] = useState<number | undefined>(undefined);
  const [courts, setCourts] = useState('2');
  const [pts, setPts] = useState('21');
  const [numSets, setNumSets] = useState('3');
  const [deuce, setDeuce] = useState<DeuceRule>('standard');
  const [allowMatchDraws, setAllowMatchDraws] = useState(false);
  const [numGroups, setNumGroups] = useState('0');
  const [courtNamesInput, setCourtNamesInput] = useState('');
  const [pairsAdvancing, setPairsAdvancing] = useState('1');
  const [killGamePts, setKillGamePts] = useState('3');
  const [knockoutFormat, setKnockoutFormat] = useState<KnockoutFormat>('bracket');
  const [knockoutPts, setKnockoutPts] = useState('21');
  const [knockoutNumSets, setKnockoutNumSets] = useState('1');
  const [knockoutDeuce, setKnockoutDeuce] = useState<DeuceRule>('standard');
  const [knockoutKillGamePts, setKnockoutKillGamePts] = useState('3');
  const [plateForm, setPlateForm] = useState<PlateFormState>(DEFAULT_PLATE_FORM);
  const [tournamentType, setTournamentType] = useState('');
  const [customType, setCustomType] = useState('');
  const [showSaveTemplate, setShowSaveTemplate] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [templateDesc, setTemplateDesc] = useState('');

  // ── Event mode + Tourny Style state ──
  const [eventMode, setEventMode] = useState<EventMode>('shuttle_smashers');
  const [categories, setCategories] = useState<CategoryConfig[]>([]);
  const [format, setFormat] = useState<TournamentFormat>('pool_to_bracket');
  const [showFormatPicker, setShowFormatPicker] = useState(false);
  const [showDisableTournyConfirm, setShowDisableTournyConfirm] = useState(false);

  // ── Accordion state: Event always open, Registration open while preparing, ?section= opens its section ──
  const requestedSection = SECTION_KEYS.find((key) => key === searchParams.get('section')) ?? null;
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => ({
    event: true,
    registration: phase === 'prep',
    ...(requestedSection ? { [requestedSection]: true } : {}),
  }));
  // A ?section= change while the page is already mounted (the strip's Edit link) opens that section too.
  const [appliedSection, setAppliedSection] = useState(requestedSection);
  if (requestedSection !== appliedSection) {
    setAppliedSection(requestedSection);
    if (requestedSection) setOpenSections((prev) => (prev[requestedSection] ? prev : { ...prev, [requestedSection]: true }));
  }
  // The registration editors own their state and their own Save buttons; they only report whether they are dirty.
  const [registrationWindowDirty, setRegistrationWindowDirty] = useState(false);
  const [registrationContentDirty, setRegistrationContentDirty] = useState(false);

  // The saved values as the form edits them. The form re-syncs only when these change, so saving the
  // registration window or content (which also updates the tournament) never wipes unsaved page edits.
  const savedKey = tournament
    ? JSON.stringify(formValuesFrom(tournament, getCourtsByTournament(tournament.id).map((court) => court.name)))
    : '';
  const [syncedKey, setSyncedKey] = useState('');

  if (savedKey && savedKey !== syncedKey) {
    const v = JSON.parse(savedKey) as FormValues;
    setName(v.name); setDate(v.date); setVenue(v.venue);
    setVenueLat(v.venueLat);
    setVenueLon(v.venueLon);
    setStartDate(v.startDate); setStartTime(v.startTime);
    setEndDate(v.endDate); setEndTime(v.endTime);
    setCourts(v.courts); setPts(v.pts);
    setNumSets(v.numSets); setDeuce(v.deuce);
    setAllowMatchDraws(v.allowMatchDraws);
    setNumGroups(v.numGroups);
    setPairsAdvancing(v.pairsAdvancing);
    setKillGamePts(v.killGamePts);
    setKnockoutFormat(v.knockoutFormat);
    setKnockoutPts(v.knockoutPts);
    setKnockoutNumSets(v.knockoutNumSets);
    setKnockoutDeuce(v.knockoutDeuce);
    setKnockoutKillGamePts(v.knockoutKillGamePts);
    setPlateForm(v.plateForm);
    setTournamentType(v.tournamentType);
    setCustomType(v.customType);
    setCourtNamesInput(v.courtNamesInput);
    setEventMode(v.eventMode);
    setFormat(v.format);
    setCategories(v.categories);
    setSyncedKey(savedKey);
  }

  if (!tournament || !id) return null;

  // Owners and admins can access tournament settings.
  if (!canEditSettings) {
    return (
      <PageContainer width="form">
        <div className="flex flex-col items-center justify-center py-20 text-center">
          <ShieldAlert size={48} className="text-slate-300 mb-4" />
          <h2 className="text-xl font-bold text-slate-800 mb-2">Access Denied</h2>
          <p className="text-slate-500 mb-4">Only owners and admins can modify tournament settings.</p>
          <Button onClick={() => navigate(`/tournament/${id}`)}>Go to Dashboard</Button>
        </div>
      </PageContainer>
    );
  }

  // ── Per-section "Unsaved changes": current form vs. the saved values (only once the form has synced) ──
  const currentValues: FormValues = {
    name, date, startDate, startTime, endDate, endTime, venue, venueLat, venueLon,
    courts, pts, numSets, deuce, allowMatchDraws, numGroups, courtNamesInput, pairsAdvancing, killGamePts,
    knockoutFormat, knockoutPts, knockoutNumSets, knockoutDeuce, knockoutKillGamePts, plateForm,
    tournamentType, customType, eventMode, format, categories,
  };
  const savedValues = savedKey && syncedKey === savedKey ? (JSON.parse(savedKey) as FormValues) : undefined;
  const sectionDirty = (fields: (keyof FormValues)[]) => (
    !!savedValues && fields.some((field) => JSON.stringify(currentValues[field]) !== JSON.stringify(savedValues[field]))
  );
  const eventDirty = sectionDirty(EVENT_FIELDS);
  const formatDirty = eventMode !== 'tourny_style' && sectionDirty(FORMAT_FIELDS);
  const operationsDirty = sectionDirty(OPERATIONS_FIELDS);
  const categoriesDirty = eventMode === 'tourny_style' && sectionDirty(CATEGORY_FIELDS);
  const registrationDirty = registrationWindowDirty || registrationContentDirty;
  const dirtySectionNames = [
    eventDirty && 'Event',
    formatDirty && 'Format & rules',
    operationsDirty && 'Courts & groups',
    categoriesDirty && 'Categories',
  ].filter((entry): entry is string => !!entry);
  const stickyNote = (dirtySectionNames.length > 0 || registrationDirty) ? (
    <span className="block text-amber-800">
      {dirtySectionNames.length > 0 && <span className="block font-semibold">Unsaved changes in {dirtySectionNames.join(', ')}. Save Settings saves them.</span>}
      {registrationDirty && <span className="block">Registration has unsaved changes. Use Save window or Save content in that section.</span>}
    </span>
  ) : undefined;

  const showKillGame = numSets === '2' && !allowMatchDraws;
  const showKnockoutKillGame = knockoutNumSets === '2';
  const currentFormatMeta = FORMAT_META[format];
  const activeCategories = categories.filter(c => c.isActive);
  const activeCategoryCount = activeCategories.length;
  const formatUsesGroups = doesFormatUseGroups(format);
  const formatUsesGroupQualifiers = doesFormatUseGroupQualifiers(format);
  const showKnockoutSettings = formatUsesKnockoutSettings(format);
  const selectedFormatUsesRoundRobinPlayoff = format === 'pool_to_round_robin_playoff';

  const buildCourtNames = (count: number) => {
    const parsed = courtNamesInput
      .split(/[\n,]/)
      .map((x) => x.trim())
      .filter(Boolean);
    return Array.from({ length: count }, (_, i) => parsed[i] || `Court ${i + 1}`);
  };
  const setupCourtCount = Math.max(1, parseInt(courts) || 1);
  const setupCourtNames = buildCourtNames(setupCourtCount);
  const categoryTeamCounts: Record<string, number> = {};
  Object.values(allTournaments).forEach((child) => {
    if (child.parentTournamentId === id && child.categoryId) {
      categoryTeamCounts[child.categoryId] = getCompetingPairs(getPairsByTournament(child.id)).length;
    }
  });
  const setupCompetingTeamCount = getCompetingPairs(getPairsByTournament(id)).length;
  const setupGroups = getGroupsByTournament(id);
  const setupGroupSizes = setupGroups.length > 0 ? setupGroups.map((g) => g.pairIds.length) : undefined;
  const advancingPerGroup = formatUsesGroupQualifiers ? parseInt(pairsAdvancing) || 1 : 1;
  const plateOffered = canOfferPlate(format, knockoutFormat);
  const buildFinalsScoring = () => ({
    pointsPerSet: parseInt(knockoutPts) || parseInt(pts) || 21,
    numberOfSets: parseInt(knockoutNumSets) || 1,
    deuceRule: knockoutDeuce,
    ...(showKnockoutKillGame ? { killGamePoints: parseInt(knockoutKillGamePts) || 3 } : {}),
  });
  const groupScoringForPlate = () => ({
    pointsPerSet: parseInt(pts) || 21,
    numberOfSets: parseInt(numSets) || 3,
    deuceRule: deuce,
    ...(showKillGame ? { killGamePoints: parseInt(killGamePts) || 3 } : {}),
  });
  const categoryDefaultSettings: TournamentSettings = {
    pointsPerSet: parseInt(pts) || 21,
    numberOfSets: parseInt(numSets) || 3,
    deuceRule: deuce,
    allowMatchDraws: numSets === '2' ? allowMatchDraws : false,
    pairsAdvancingPerGroup: formatUsesGroupQualifiers ? parseInt(pairsAdvancing) || 1 : 1,
    thirdPlacePlayoff: true,
    numberOfGroups: formatUsesGroups ? parseInt(numGroups) || 0 : 0,
    ...(showKillGame ? { killGamePoints: parseInt(killGamePts) || 3 } : {}),
    knockoutFormat: showKnockoutSettings ? knockoutFormat : 'bracket',
    ...(buildKnockoutSettings(
      showKnockoutSettings ? buildFinalsScoring() : undefined,
      plateOffered ? plateForm : undefined,
      groupScoringForPlate(),
      advancingPerGroup
    ) ? {
      knockoutSettings: buildKnockoutSettings(
        showKnockoutSettings ? buildFinalsScoring() : undefined,
        plateOffered ? plateForm : undefined,
        groupScoringForPlate(),
        advancingPerGroup
      ),
    } : {}),
  };
  const categoryCourtNamesPreview = (category: CategoryConfig) => {
    const courtCount = Math.max(1, category.numberOfCourts || setupCourtCount);
    const configuredNames = category.courtNames?.map((courtName) => courtName.trim()).filter(Boolean) || [];
    return Array.from({ length: courtCount }, (_, index) => (
      configuredNames[index] || setupCourtNames[index] || `Court ${index + 1}`
    ));
  };
  const categoryGroupsLabel = (category: CategoryConfig) => {
    const categoryFormat = category.format || format;
    if (!doesFormatUseGroups(categoryFormat)) return 'No groups';
    const categorySettings = { ...categoryDefaultSettings, ...(category.settings || {}) };
    if (!categorySettings.numberOfGroups) return 'Auto groups';
    return `${categorySettings.numberOfGroups} group${categorySettings.numberOfGroups === 1 ? '' : 's'}`;
  };

  const handleCourtCountChange = (value: string) => {
    setCourts(value);
    if (eventMode === 'shuttle_smashers') {
      setKnockoutFormat(getDefaultKnockoutFormatForCourts(eventMode, Math.max(1, parseInt(value) || 1)));
    }
  };

  const handleSave = () => {
    if (!currentFormatMeta?.available || !isSelectableTournamentFormat(format)) {
      addToast({ type: 'error', message: `${currentFormatMeta?.label || 'This format'} is not event-ready yet. Choose a supported format before saving.` });
      return false;
    }

    if (eventMode === 'tourny_style') {
      const activeCategories = categories.filter(c => c.isActive);
      const categoryNames = categories.map(c => (c.name ?? c.label ?? '').trim());
      const duplicateCategoryName = categoryNames.find((name, index) => name && categoryNames.findIndex(other => other.toLowerCase() === name.toLowerCase()) !== index);

      if (activeCategories.length === 0) {
        addToast({ type: 'error', message: 'Add at least one active category before saving' });
        return false;
      }

      if (categoryNames.some(name => !name)) {
        addToast({ type: 'error', message: 'Name every category before saving' });
        return false;
      }

      if (duplicateCategoryName) {
        addToast({ type: 'error', message: `Rename duplicate category "${duplicateCategoryName}" before saving` });
        return false;
      }
    }

    const killGamePoints = showKillGame ? parseInt(killGamePts) || 3 : undefined;
    const courtCount = Math.max(1, parseInt(courts) || 1);
    const targetCourtNames = buildCourtNames(courtCount);
    const resolvedKnockoutFormat = eventMode === 'shuttle_smashers'
      ? getDefaultKnockoutFormatForCourts(eventMode, courtCount)
      : knockoutFormat;
    const existingCourts = getCourtsByTournament(id);
    if (existingCourts.length !== courtCount && existingCourts.some(court => court.status === 'in_use')) {
      addToast({ type: 'error', message: 'Cannot change court count while a match is live. Finish or release live courts first.' });
      return false;
    }
    const resolvedType = tournamentType === 'custom' ? customType.trim() : tournamentType;
    const startsAt = startDate ? `${startDate}T${startTime || '09:00'}:00` : undefined;
    const endsAt = endDate ? `${endDate}T${endTime || '17:00'}:00` : undefined;
    const tournyStyleEnabled = eventMode === 'tourny_style' && categories.some(c => c.isActive);
    const existingMatches = getMatchesByTournament(id);
    const knockoutMatchIds = getKnockoutMatchIds(existingMatches);
    const oldKnockoutFormat = tournament.settings.knockoutFormat || 'bracket';
    const nextKnockoutFormat = showKnockoutSettings ? resolvedKnockoutFormat : 'bracket';
    // knockoutSettings is also the home of the Plate switches, so it is persisted even when the
    // format has no separate Finals-scoring card (scoring then mirrors the group rules).
    const knockoutSettings = buildKnockoutSettings(
      showKnockoutSettings ? buildFinalsScoring() : undefined,
      canOfferPlate(format, nextKnockoutFormat) ? plateForm : undefined,
      groupScoringForPlate(),
      advancingPerGroup
    );
    const knockoutFormatChanged = oldKnockoutFormat !== nextKnockoutFormat;
    const shouldResetUnscoredKnockout = knockoutFormatChanged && knockoutMatchIds.length > 0;

    if (shouldResetUnscoredKnockout) {
      if (hasManualKnockoutResults(existingMatches)) {
        addToast({ type: 'error', message: 'Knockout results already exist. Reset or correct finals before changing the knockout format.' });
        return false;
      }
      deleteMatchesByIds(knockoutMatchIds);
      try { localStorage.removeItem(`badminton-bracket-${id}`); } catch { /* ignore storage cleanup errors */ }
    }

    updateTournament(id, {
      name,
      date: startDate || date,
      startsAt,
      endsAt,
      venue,
      venueLat,
      venueLon,
      numberOfCourts: courtCount,
      tournamentType: resolvedType || undefined,
      eventMode,
      format,
      tournyStyleEnabled,
      tournyStyleCategories: eventMode === 'tourny_style' ? categories : undefined,
      settings: {
        pointsPerSet: parseInt(pts),
        numberOfSets: parseInt(numSets),
        deuceRule: deuce as DeuceRule,
        allowMatchDraws: numSets === '2' ? allowMatchDraws : false,
        pairsAdvancingPerGroup: formatUsesGroupQualifiers ? parseInt(pairsAdvancing) || 1 : 1,
        thirdPlacePlayoff: true,
        numberOfGroups: formatUsesGroups ? parseInt(numGroups) || 0 : 0,
        killGamePoints,
        knockoutFormat: nextKnockoutFormat,
        knockoutSettings,
      } });
    if (shouldResetUnscoredKnockout) {
      updateTournament(id, { knockoutBracket: undefined, plateBracket: undefined });
      addToast({ type: 'warning', message: 'Unscored knockout matches were reset for the new format.' });
    }
    const ex = existingCourts;
    if (ex.length !== courtCount) {
      deleteCourtsByTournament(id);
      createCourts(id, courtCount, targetCourtNames);
    } else if (ex.length === 0) {
      createCourts(id, courtCount, targetCourtNames);
    } else {
      ex.forEach((court, idx) => {
        const nextName = targetCourtNames[idx];
        if (nextName && court.name !== nextName) {
          updateCourtName(court.id, nextName);
        }
      });
    }
    // ── Tourny Style: reconcile children (add new, remove unchecked) ──
    if (tournyStyleEnabled) {
      reconcileChildTournaments(id, categories, targetCourtNames);
    }

    addToast({ type: 'success', message: 'Tournament settings saved' });
    return true;
  };

  const handleSaveAndGoToRegistration = () => {
    if (handleSave()) {
      if (tournament.status === 'setup') setStatus(id, 'registration');
      navigate(`/tournament/${id}/registration`);
    }
  };

  const handleSaveTemplate = () => {
    if (!templateName.trim()) return;
    const killGamePoints = showKillGame ? parseInt(killGamePts) || 3 : undefined;
    const knockoutSettings = buildKnockoutSettings(
      showKnockoutSettings ? buildFinalsScoring() : undefined,
      canOfferPlate(format, knockoutFormat) ? plateForm : undefined,
      groupScoringForPlate(),
      advancingPerGroup
    );
    addTemplate({
      id: `custom-${Date.now()}`,
      name: templateName.trim(),
      description: templateDesc.trim() || `${pts}pts, ${numSets === '1' ? '1 set' : `Best of ${numSets}`}, ${courts} courts`,
      isBuiltIn: false,
      icon: '📋',
      settings: {
        pointsPerSet: parseInt(pts),
        numberOfSets: parseInt(numSets),
        deuceRule: deuce as DeuceRule,
        allowMatchDraws: numSets === '2' ? allowMatchDraws : false,
        pairsAdvancingPerGroup: parseInt(pairsAdvancing) || 1,
        thirdPlacePlayoff: true,
        numberOfGroups: parseInt(numGroups) || 0,
        killGamePoints,
        knockoutFormat,
        knockoutSettings,
      },
      numberOfCourts: parseInt(courts),
      createdAt: new Date().toISOString(),
    });
    addToast({ type: 'success', message: `Template "${templateName.trim()}" saved` });
    setShowSaveTemplate(false);
    setTemplateName('');
    setTemplateDesc('');
  };

  // ── Summary lines + statuses (what the collapsed page shows) ──
  const modeLabel = eventMode === 'tourny_style' ? 'Tourny Style' : 'Shuttle Smashers';
  const eventSummaryParts = [
    name || tournament.name,
    scheduleSummary(startDate, startTime, endDate, endTime),
    venue,
  ].filter(Boolean);
  const registrationAutoAdd = isAutoAcceptEnabled(rootTournament, allTournaments);
  let registrationSummaryText = 'Not set';
  if (registrationWindow) {
    if (registrationWindow.phase === 'closed') registrationSummaryText = 'Closed';
    else if (registrationWindow.phase === 'before_open') registrationSummaryText = `Opens ${shortInstant(registrationWindow.opensAt)}`;
    else if (registrationWindow.deadlineAt) registrationSummaryText = `Open · closes ${shortInstant(registrationWindow.deadlineAt)}`;
    else registrationSummaryText = registrationWindow.opensAt ? 'Open · no deadline' : 'Not set';
    if (registrationWindow.phase !== 'closed') registrationSummaryText += registrationAutoAdd ? ' · auto-add on' : ' · you review sign-ups';
  }
  const registrationStatus: SectionStatus = registrationDirty || (phase === 'prep' && !registrationWindow?.deadlineAt)
    ? 'attention'
    : registrationWindow?.phase === 'open' ? 'ok' : 'neutral';
  const formatSelectable = !!currentFormatMeta?.available && isSelectableTournamentFormat(format);
  const formatSummaryParts = [
    currentFormatMeta?.label || 'Pool Play',
    `${pts} pts, ${numSets === '1' ? '1 set' : `best of ${numSets}`}`,
  ];
  const courtsSummaryParts = eventMode === 'tourny_style'
    ? [`${activeCategoryCount} active ${activeCategoryCount === 1 ? 'category' : 'categories'}`, 'courts set per category']
    : [
      `${setupCourtCount} ${setupCourtCount === 1 ? 'court' : 'courts'}`,
      formatUsesGroups ? (numGroups === '0' ? 'auto groups' : `${numGroups} groups`) : 'no groups',
    ];
  const categoriesSummary = `${categories.length} ${categories.length === 1 ? 'category' : 'categories'}${categories.length !== activeCategoryCount ? ` · ${activeCategoryCount} active` : ''}`;
  const toggleSection = (key: SectionKey) => (open: boolean) => setOpenSections((prev) => ({ ...prev, [key]: open }));
  const scrollTo = (key: SectionKey) => requestedSection === key;

  return (
    <PageContainer width="form">
      <PageHeader
        title="Settings"
        description={`Event setup for ${name || tournament.name}: details, registration, rules and categories.`}
        meta={(
          <>
            <HeaderChip>Mode · {modeLabel}</HeaderChip>
            <HeaderChip>Format · {currentFormatMeta?.label || 'Pool Play'}</HeaderChip>
            <HeaderChip>{eventMode === 'tourny_style' ? `${activeCategoryCount} active categories` : `${courts} courts`}</HeaderChip>
          </>
        )}
      />

      {/* ═══ 1. Event: mode, general info, schedule and venue ═══ */}
      <AccordionSection
        id={SECTION_ID.event}
        title="Event"
        summary={<SaveState dirty={eventDirty}>{eventSummaryParts.join(' · ')}</SaveState>}
        status={eventDirty ? 'attention' : 'neutral'}
        open={!!openSections.event}
        onOpenChange={toggleSection('event')}
        scrollIntoViewOnOpen={scrollTo('event')}
      >
        <p className="type-caption">Saved with the Save Settings button at the bottom of the page.</p>

        <SubSection title="Event mode" description="Switching mode changes which sections appear below.">
          <div className="grid gap-3 sm:grid-cols-2">
            {([
              { value: 'shuttle_smashers' as const, label: 'Shuttle Smashers', icon: Trophy, desc: 'One bracket: quick weekly game' },
              { value: 'tourny_style' as const, label: 'Tourny Style', icon: Layers, desc: 'Multi-category event with skill tiers' },
            ]).map((opt) => {
              const selected = eventMode === opt.value;
              const switchingFromTourny = !selected && eventMode === 'tourny_style' && (tournament.childTournamentIds?.length || 0) > 0;
              return (
                <button
                  key={opt.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => {
                    if (switchingFromTourny) {
                      setShowDisableTournyConfirm(true);
                    } else {
                      setEventMode(opt.value);
                      if (opt.value === 'shuttle_smashers') {
                        setKnockoutFormat(getDefaultKnockoutFormatForCourts(opt.value, Math.max(1, parseInt(courts) || 1)));
                      }
                    }
                  }}
                  className={`min-h-11 rounded-lg border-2 p-3 text-left transition-all ${
                    selected
                      ? 'border-primary-500 bg-primary-50 shadow-sm shadow-primary-200/40'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${selected ? 'bg-primary-600 text-white' : 'bg-slate-100 text-slate-500'}`}>
                      <opt.icon size={18} />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className={`block text-sm font-semibold ${selected ? 'text-primary-700' : 'text-slate-800'}`}>{opt.label}</span>
                      <span className="block text-xs text-slate-500">{opt.desc}</span>
                    </span>
                    {selected && <span className="shrink-0 text-xs font-medium text-primary-600">Current</span>}
                  </div>
                </button>
              );
            })}
          </div>
        </SubSection>

        <SubSection title="General information">
          <Input label="Tournament Name" value={name} onChange={(e) => setName(e.target.value)} required />
        </SubSection>

        <SubSection title="Schedule & venue">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-700"><Calendar size={12} className="mr-1 inline" /> Starts</label>
              <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-2">
                <input type="date" aria-label="Start date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={INPUT_CLASS} />
                <input type="time" aria-label="Start time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={INPUT_CLASS} />
              </div>
            </div>
            <div>
              <label className="mb-1.5 block text-sm font-semibold text-slate-700"><Clock size={12} className="mr-1 inline" /> Ends</label>
              <div className="grid grid-cols-[minmax(0,1fr)_7.5rem] gap-2">
                <input type="date" aria-label="End date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={INPUT_CLASS} />
                <input type="time" aria-label="End time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={INPUT_CLASS} />
              </div>
            </div>
          </div>
          <div>
            <label className="mb-1.5 block text-sm font-semibold text-slate-700"><MapPin size={12} className="mr-1 inline" /> Venue</label>
            <VenueSearch
              value={venue}
              onChange={(v) => { setVenue(v); setVenueLat(undefined); setVenueLon(undefined); }}
              onSelect={(s) => { setVenue(s.name); setVenueLat(s.lat); setVenueLon(s.lon); }}
              placeholder="e.g. City Sports Hall"
            />
          </div>
          {venueLat !== undefined && venueLon !== undefined && (
            <VenueMap lat={venueLat} lon={venueLon} name={venue} className="bg-white" />
          )}
        </SubSection>
      </AccordionSection>

      {/* ═══ 2. Registration: the single home of the window, the review toggle and the page content ═══ */}
      <AccordionSection
        id={SECTION_ID.registration}
        title="Registration"
        summary={<SaveState dirty={registrationDirty}>{registrationSummaryText}</SaveState>}
        status={registrationStatus}
        open={!!openSections.registration}
        onOpenChange={toggleSection('registration')}
        scrollIntoViewOnOpen={scrollTo('registration')}
      >
        <p className="type-caption">
          When public registration opens and closes (Stockholm time), whether new sign-ups are added
          automatically, and the text visitors see on the registration page. These save on their own
          buttons (Save window, Save content), separate from Save Settings.
        </p>
        <RegistrationWindowEditor tournamentId={tournament.parentTournamentId || tournament.id} onDirtyChange={setRegistrationWindowDirty} />
        <details className="rounded-lg border border-slate-200 bg-white">
          <summary className="min-h-11 cursor-pointer select-none px-4 py-3 text-sm font-semibold text-slate-800">
            Registration page content (welcome text, fees, payment, rules)
            {registrationContentDirty && <span className="ml-2 text-xs font-semibold text-amber-700">Unsaved changes</span>}
          </summary>
          <div className="border-t border-slate-200 p-4">
            <RegistrationContentEditor tournamentId={tournament.parentTournamentId || tournament.id} onDirtyChange={setRegistrationContentDirty} />
          </div>
        </details>
      </AccordionSection>

      {/* ═══ 3. Format & rules (Shuttle Smashers; Tourny Style sets these per category) ═══ */}
      {eventMode !== 'tourny_style' && (
        <AccordionSection
          id={SECTION_ID.format}
          title="Format & rules"
          summary={<SaveState dirty={formatDirty}>{formatSummaryParts.join(' · ')}</SaveState>}
          status={!formatSelectable ? 'problem' : formatDirty ? 'attention' : 'neutral'}
          open={!!openSections.format}
          onOpenChange={toggleSection('format')}
          scrollIntoViewOnOpen={scrollTo('format')}
        >
          <p className="type-caption">Saved with the Save Settings button at the bottom of the page.</p>

          <SubSection title="Format" description="How teams will play each other">
            <button
              type="button"
              onClick={() => setShowFormatPicker(true)}
              className="group min-h-11 w-full rounded-lg border-2 border-slate-200 bg-slate-50 p-4 text-left transition-colors hover:border-primary-300 hover:bg-primary-50/30"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="mb-0.5 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-500">
                    Selected format
                  </div>
                  <div className="text-base font-semibold text-slate-900">{FORMAT_META[format]?.label || 'Pool Play → Bracket'}</div>
                  <p className="mt-1 line-clamp-2 text-xs text-slate-500">{FORMAT_META[format]?.description}</p>
                  {!formatSelectable && (
                    <p className="mt-2 inline-flex rounded-full bg-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600">
                      Not event-ready - choose a supported format before saving
                    </p>
                  )}
                </div>
                <div className="inline-flex shrink-0 items-center gap-1 text-xs font-medium text-primary-600">
                  <Pencil size={13} /> Change
                </div>
              </div>
            </button>
          </SubSection>

          <SubSection title="Match rules" description="Configure scoring and game format">
            <div className="grid gap-4 sm:grid-cols-3">
              <Select label="Points per Set" value={pts} onChange={(e) => setPts(e.target.value)}
                options={[{value:'11',label:'11 points'},{value:'15',label:'15 points'},{value:'21',label:'21 points'}]} />
              <Select label="Sets per Match" value={numSets} onChange={(e) => setNumSets(e.target.value)}
                options={[
                  { value: '1', label: 'Single set' },
                  { value: '2', label: 'Best of 2 games' },
                  { value: '3', label: 'Best of 3' },
                  { value: '5', label: 'Best of 5' },
                ]} />
              {numSets === '2' && (
                <Select label="2-game Result" value={allowMatchDraws ? 'draw' : 'tiebreaker'} onChange={(e) => setAllowMatchDraws(e.target.value === 'draw')}
                  options={[
                    { value: 'draw', label: 'Allow 1-1 draw' },
                    { value: 'tiebreaker', label: 'Use tiebreaker game' },
                  ]} />
              )}
              <Select label="Deuce Rule" value={deuce} onChange={(e) => setDeuce(e.target.value as DeuceRule)}
                options={[{value:'standard',label:'Standard (2pt lead, cap 30)'},{value:'no_deuce',label:'No deuce'}]} />
            </div>

            {showKillGame && (
              <div className="rounded-lg border border-orange-200 bg-orange-50/70 p-4">
                <div className="mb-3 flex items-center gap-2">
                  <Flame size={18} className="text-orange-600" aria-hidden="true" />
                  <h5 className="font-semibold text-slate-800">Tiebreaker Game (3rd Set Decider)</h5>
                </div>
                <p className="mb-3 text-xs text-slate-500">
                  When both teams win one set each, a short tiebreaker game decides the match. First team to reach the selected points wins, no deuce.
                </p>
                <div className="max-w-52">
                  <Select label="Tiebreaker Points" value={killGamePts} onChange={(e) => setKillGamePts(e.target.value)}
                    options={[{value:'3',label:'3 points (fastest)'},{value:'5',label:'5 points'},{value:'7',label:'7 points'},{value:'11',label:'11 points'}]} />
                </div>
              </div>
            )}

            <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-sm text-amber-900">
              <Medal size={18} className="mt-0.5 shrink-0 text-amber-600" />
              <div>
                <div className="font-semibold">3rd place is always awarded</div>
                <p className="mt-0.5 text-xs text-amber-800/80">
                  Bracket formats include the required 3rd-place resolution. Round-robin formats award the podium from final standings.
                </p>
              </div>
            </div>
          </SubSection>

          {showKnockoutSettings && (
            <SubSection title="Knockout format" description="How the knockout stage is played">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <Select label="Teams Advancing to Knockout" value={pairsAdvancing} onChange={(e) => {
                    const val = e.target.value;
                    setPairsAdvancing(val);
                    if (val === '2' && !selectedFormatUsesRoundRobinPlayoff) setKnockoutFormat('bracket');
                  }}
                    options={[
                      {value:'1',label:'1 team per group (group winners only)'},
                      {value:'2',label:'2 teams per group (top 2 → Super 8)'},
                    ]} />
                  <p className="mt-1.5 text-xs text-slate-500">More teams advancing = more knockout matches and a longer tournament.</p>
                </div>
                {selectedFormatUsesRoundRobinPlayoff ? (
                  <div className="rounded-lg border border-primary-100 bg-primary-50/60 p-3 text-sm text-primary-900">
                    <div className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-500">Playoff format</div>
                    <div className="mt-1 font-semibold">Round-Robin Playoffs</div>
                    <p className="mt-1 text-xs text-primary-800/75">All qualified teams play one final pool.</p>
                  </div>
                ) : (
                  <Select label="Knockout Format" value={knockoutFormat} onChange={(e) => setKnockoutFormat(e.target.value as KnockoutFormat)}
                    disabled={pairsAdvancing === '2'}
                    options={[
                      {value:'bracket',label: pairsAdvancing === '2' ? 'Super 8 Bracket (QF → SF → Final)' : 'Bracket (Semis + Final)'},
                      {value:'round_robin_points',label:'Round-Robin (Total Points)'},
                    ]} />
                )}
              </div>
              <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
                {selectedFormatUsesRoundRobinPlayoff ? (
                  <span><strong>Round-Robin Playoffs:</strong> Every qualified team plays every other qualified team once. Final standings award 1st, 2nd, and 3rd place.</span>
                ) : pairsAdvancing === '2' ? (
                  <span><strong>Super 8 format:</strong> Top 2 from each group advance. Quarter-finals → Semi-finals → Final. Group winners face runners-up from different groups.</span>
                ) : knockoutFormat === 'bracket' ? (
                  <span><strong>Bracket mode:</strong> Group winners play in a bracket (semis → final). With 4 groups: Court A vs Court C, Court B vs Court D.</span>
                ) : (
                  <span><strong>Round-Robin mode:</strong> All group winners play each other once. Team with the highest total points scored wins the tournament!</span>
                )}
              </div>

              <div className="rounded-lg border border-primary-100 bg-primary-50/55 p-4">
                <div className="mb-3">
                  <div className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-600">Knockout scoring</div>
                  <p className="mt-1 text-xs text-primary-900/75">
                    These rules apply to every knockout round: quarter-finals, semi-finals, the final and the lower-tier bracket. Use them when the knockout is scored differently from the group stage.
                  </p>
                </div>
                <div className="grid gap-4 sm:grid-cols-3">
                  <Select label="Knockout Points" value={knockoutPts} onChange={(e) => setKnockoutPts(e.target.value)}
                    options={[{value:'11',label:'11 points'},{value:'15',label:'15 points'},{value:'21',label:'21 points'}]} />
                  <Select label="Knockout Sets" value={knockoutNumSets} onChange={(e) => setKnockoutNumSets(e.target.value)}
                    options={[
                      { value: '1', label: 'Single set' },
                      { value: '2', label: 'Best of 2 + tiebreaker' },
                      { value: '3', label: 'Best of 3' },
                      { value: '5', label: 'Best of 5' },
                    ]} />
                  <Select label="Knockout Deuce" value={knockoutDeuce} onChange={(e) => setKnockoutDeuce(e.target.value as DeuceRule)}
                    options={[{value:'standard',label:'Standard (2pt lead, cap 30)'},{value:'no_deuce',label:'No deuce'}]} />
                  {showKnockoutKillGame && (
                    <Select label="Knockout Tiebreaker" value={knockoutKillGamePts} onChange={(e) => setKnockoutKillGamePts(e.target.value)}
                      options={[{value:'3',label:'3 points'},{value:'5',label:'5 points'},{value:'7',label:'7 points'},{value:'11',label:'11 points'}]} />
                  )}
                </div>
              </div>

              {plateOffered && (
                <PlateSettingsFields
                  value={plateForm}
                  onChange={setPlateForm}
                  advancingPerGroup={advancingPerGroup}
                  wildcardAdvancers={tournament.settings.wildcardAdvancers || 0}
                  teamCount={setupCompetingTeamCount}
                  groupCount={parseInt(numGroups) || 0}
                  groupSizes={setupGroupSizes}
                />
              )}
              {plateOffered && plateForm.enabled && (tournament.knockoutBracket?.slots?.length ?? 0) > 0 && (
                <p className="text-xs text-amber-800">The knockout bracket already exists. Plate changes apply the next time it is generated (use Reset Finals on the Knockout page).</p>
              )}
            </SubSection>
          )}
        </AccordionSection>
      )}

      {/* ═══ 4. Courts & groups (+ partner type) ═══ */}
      <AccordionSection
        id={SECTION_ID.operations}
        title="Courts & groups"
        summary={<SaveState dirty={operationsDirty}>{courtsSummaryParts.join(' · ')}</SaveState>}
        status={operationsDirty ? 'attention' : 'neutral'}
        open={!!openSections.operations}
        onOpenChange={toggleSection('operations')}
        scrollIntoViewOnOpen={scrollTo('operations')}
      >
        <p className="type-caption">Saved with the Save Settings button at the bottom of the page.</p>

        <SubSection title="Operations">
          {eventMode === 'tourny_style' ? (
            <div>
              <div className="flex flex-col gap-2 rounded-lg border border-primary-100 bg-primary-50/55 p-3 text-sm text-primary-950 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold">Category-specific operations</p>
                  <p className="mt-0.5 text-xs text-primary-900/70">Courts, groups, and court names are managed inside each category lane.</p>
                </div>
                <span className="inline-flex w-fit items-center rounded-full border border-primary-200 bg-white px-3 py-1 text-xs font-semibold text-primary-700">
                  {activeCategoryCount} active
                </span>
              </div>

              {activeCategories.length > 0 ? (
                <div className="mt-3 grid gap-3 md:grid-cols-2">
                  {activeCategories.map((category) => {
                    const categoryName = (category.name ?? category.label ?? 'Category').trim() || 'Category';
                    const courtNames = categoryCourtNamesPreview(category);
                    return (
                      <div key={category.id} className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm shadow-slate-900/5">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-950">{categoryName}</p>
                            <p className="mt-1 text-xs font-semibold text-slate-500">
                              {courtNames.length} court{courtNames.length === 1 ? '' : 's'} · {categoryGroupsLabel(category)}
                            </p>
                          </div>
                          <span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-500">
                            {category.format ? FORMAT_META[category.format]?.label || 'Custom' : currentFormatMeta?.label || 'Pool Play'}
                          </span>
                        </div>
                        <p className="mt-2 truncate text-xs text-slate-500" title={courtNames.join(', ')}>
                          {courtNames.join(', ')}
                        </p>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-3 rounded-lg border border-dashed border-slate-300 bg-white/70 p-4 text-sm font-medium text-slate-500">
                  Add active categories in the Categories section to configure category courts and groups.
                </div>
              )}
            </div>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              <Input label="Number of Courts" type="number" min="1" max="10" value={courts} onChange={(e) => handleCourtCountChange(e.target.value)} />
              {formatUsesGroups && (
                <div>
                  <Select label="Number of Groups" value={numGroups} onChange={(e) => setNumGroups(e.target.value)}
                    options={[
                    {value:'0',label:'Auto (recommended — ~3 teams per group)'},
                    {value:'2',label:'2 groups'},
                    {value:'3',label:'3 groups'},
                    {value:'4',label:'4 groups'},
                    {value:'5',label:'5 groups'},
                    {value:'6',label:'6 groups'},
                    {value:'7',label:'7 groups'},
                    {value:'8',label:'8 groups'},
                    {value:'9',label:'9 groups'},
                    {value:'10',label:'10 groups'},
                    {value:'11',label:'11 groups'},
                    {value:'12',label:'12 groups'},
                  ]} />
                  <p className="mt-1.5 text-xs text-slate-500">More groups = fewer matches per team. Auto works best for most tournaments.</p>
                </div>
              )}
              <div className="sm:col-span-2">
                <Input
                  label="Court Names (comma separated)"
                  value={courtNamesInput}
                  onChange={(e) => setCourtNamesInput(e.target.value)}
                  placeholder="e.g. Court 7, Court 8, Center Court"
                />
              </div>
            </div>
          )}
        </SubSection>

        <SubSection title="Tournament type" description="How partners are chosen">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {TOURNAMENT_TYPES.map((tt) => (
              <button
                key={tt.value}
                type="button"
                aria-pressed={tournamentType === tt.value}
                onClick={() => { setTournamentType(tt.value); setCustomType(''); }}
                className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg border-2 p-3 text-center transition-all ${
                  tournamentType === tt.value
                    ? 'border-primary-400 bg-primary-50 ring-2 ring-primary-200'
                    : 'border-slate-200 bg-white hover:border-slate-300'
                }`}
              >
                <span className="text-xs font-semibold text-slate-800">{tt.label}</span>
                <span className="text-[11px] leading-tight text-slate-500">{tt.description}</span>
              </button>
            ))}
            <button
              type="button"
              aria-pressed={tournamentType === 'custom'}
              onClick={() => setTournamentType('custom')}
              className={`flex min-h-11 flex-col items-center justify-center gap-1 rounded-lg border-2 p-3 text-center transition-all ${
                tournamentType === 'custom'
                  ? 'border-primary-400 bg-primary-50 ring-2 ring-primary-200'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <Pencil size={18} className="text-slate-600" aria-hidden="true" />
              <span className="text-xs font-semibold text-slate-800">Custom</span>
              <span className="text-[11px] leading-tight text-slate-500">Define your own type</span>
            </button>
          </div>
          {tournamentType === 'custom' && (
            <Input
              label="Custom Tournament Type"
              value={customType}
              onChange={(e) => setCustomType(e.target.value)}
              placeholder="e.g. Mixed Doubles, Ladies Only"
            />
          )}
        </SubSection>
      </AccordionSection>

      {/* ═══ 5. Categories (Tourny Style only) ═══ */}
      {eventMode === 'tourny_style' && (
        <AccordionSection
          id={SECTION_ID.categories}
          title="Categories"
          summary={<SaveState dirty={categoriesDirty}>{categoriesSummary}</SaveState>}
          status={categoriesDirty || activeCategoryCount === 0 ? 'attention' : 'neutral'}
          open={!!openSections.categories}
          onOpenChange={toggleSection('categories')}
          scrollIntoViewOnOpen={scrollTo('categories')}
        >
          <p className="type-caption">
            Category Builder: create clean lanes for registration, group play, and knockout management.
            Saved with the Save Settings button at the bottom of the page.
          </p>
          <CategoryEditor
            categories={categories}
            onChange={setCategories}
            defaultFormat={format}
            defaultSettings={categoryDefaultSettings}
            defaultCourtCount={setupCourtCount}
            defaultCourtNames={setupCourtNames}
            teamCounts={categoryTeamCounts}
          />
        </AccordionSection>
      )}

      {/* ═══ 6. Template ═══ */}
      <AccordionSection
        id={SECTION_ID.template}
        title="Template"
        summary="Reuse these settings"
        open={!!openSections.template}
        onOpenChange={toggleSection('template')}
        scrollIntoViewOnOpen={scrollTo('template')}
      >
        <p className="type-body">
          Save the current rules, court count and format as a template to start future tournaments from the same settings.
          Saving a template does not change this tournament.
        </p>
        <div>
          <Button variant="secondary" onClick={() => setShowSaveTemplate(true)}>
            <BookmarkPlus size={16} /> Save as Template
          </Button>
        </div>
      </AccordionSection>

      {/* `contents` keeps the bar out of PageContainer's space-y margin-bottom (it would lift the fixed bar 16px off the nav). */}
      <div className="contents">
        <StickyActionBar note={stickyNote}>
          <Button onClick={handleSave}>Save Settings</Button>
          <Button variant="secondary" onClick={handleSaveAndGoToRegistration}>
            Go to Registration <ArrowRight size={16} aria-hidden="true" />
          </Button>
        </StickyActionBar>
      </div>

      <Modal isOpen={showSaveTemplate} onClose={() => setShowSaveTemplate(false)} title="Save as Template" size="sm">
        <div className="space-y-4">
          <Input label="Template Name" value={templateName} onChange={(e) => setTemplateName(e.target.value)} placeholder="e.g. My Custom Format" required autoFocus />
          <Input label="Description (optional)" value={templateDesc} onChange={(e) => setTemplateDesc(e.target.value)} placeholder="Brief description of the format" />
          <div className="rounded-lg bg-slate-50 p-3 text-xs text-slate-500">
            Settings: {pts}pts · {numSets === '1' ? '1 set' : numSets === '2' && allowMatchDraws ? '2 games, draws allowed' : `Best of ${numSets}`} · {deuce === 'standard' ? 'Standard deuce' : 'No deuce'} · {courts} courts · {numGroups === '0' ? 'Auto groups' : `${numGroups} groups`}
            {showKillGame && ` · Tiebreaker ${killGamePts}pts`}
            {showKnockoutSettings && ` · Knockout ${knockoutPts}pts ${knockoutDeuce === 'standard' ? 'with deuce' : 'no deuce'}`}
          </div>
          <div className="flex gap-3">
            <Button onClick={handleSaveTemplate} disabled={!templateName.trim()}>Save Template</Button>
            <Button variant="ghost" onClick={() => setShowSaveTemplate(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={showDisableTournyConfirm}
        title="Switch to Shuttle Smashers?"
        message="This will delete all category sub-tournaments and their registered pairs, groups, and matches. This cannot be undone."
        confirmLabel="Switch & Delete Categories"
        variant="danger"
        onConfirm={() => {
          disableTournyStyleCascade(id);
          setEventMode('shuttle_smashers');
          setKnockoutFormat(getDefaultKnockoutFormatForCourts('shuttle_smashers', Math.max(1, parseInt(courts) || 1)));
          setCategories([]);
          setShowDisableTournyConfirm(false);
          addToast({ type: 'success', message: 'Switched to Shuttle Smashers — categories removed' });
        }}
        onCancel={() => setShowDisableTournyConfirm(false)}
      />

      <FormatPickerModal
        isOpen={showFormatPicker}
        onClose={() => setShowFormatPicker(false)}
        current={format}
        onChange={(f) => {
          setFormat(f);
          if (f === 'single_elimination') {
            setNumGroups('0');
            setPairsAdvancing('1');
            setKnockoutFormat('bracket');
          }
        }}
      />
    </PageContainer>
  );
}

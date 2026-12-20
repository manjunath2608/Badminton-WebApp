import { MAX_TOURNAMENT_COURTS, tournamentSetupError } from '../utils/tournamentSetupValidation';
import { startInstantMs } from '../utils/eventStart';
import { useNavigate } from 'react-router-dom';
import { useDisplayStatusOf } from '../navigation/phase';
import { useTournamentStore } from '../stores/tournamentStore';
import { useCourtStore } from '../stores/courtStore';
import { Button } from '../components/common/Button';
import { TournamentEntry, TournamentPoster } from '../components/TournamentEvents';
import '../styles/tournament-home.css';
import { Card } from '../components/common/Card';
import { PageContainer } from '../components/layout/index';
import { Select } from '../components/common/Select';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { ToastContainer } from '../components/common/Toast';
import { HomeHeader } from '../components/HomeHeader';
import { TournamentCardSkeleton } from '../components/common/Skeleton';
import { EmptyState } from '../components/common/EmptyState';
import { AppBackground } from '../components/AppBackground';
import organizerManjunath from '../assets/organizer-manjunath.png';
import { Plus, Search, Phone, Mail, Layers, Trophy, Calendar, MapPin, Clock, Activity, Repeat, Target, Zap, Shuffle, Settings, Grid3X3, Medal, Sprout } from 'lucide-react';
import { seedSpringTestTournaments } from '../utils/springTestSeed';
import { useMemo, useState } from 'react';
import { formatDate, formatDateRange } from '../utils/formatters';
import { deleteTournamentCascade, duplicateTournamentCascade, reconcileChildTournaments } from '../utils/tournamentActions';
import { useToastStore } from '../stores/toastStore';
import { useAuth } from '../components/AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { ClubFooter } from '../components/ClubFooter';
import { TournamentStatus, EventMode, TournamentFormat, FORMAT_META, SELECTABLE_TOURNAMENT_FORMATS, DeuceRule, KnockoutFormat, CategoryConfig, TournamentSettings } from '../types';
import { useSyncStatus } from '../components/FirebaseSyncProvider';
import { VenueSearch } from '../components/VenueSearch';
import { CategoryEditor } from '../components/CategoryEditor';
import { formatUsesGroups as doesFormatUseGroups, formatUsesGroupQualifiers as doesFormatUseGroupQualifiers, formatUsesKnockoutSettings, getDefaultKnockoutFormatForCourts } from '../utils/tournamentFormats';

const FORMAT_ICONS: Record<TournamentFormat, typeof Trophy> = {
  pool_to_bracket: Trophy,
  round_robin: Repeat,
  pool_to_round_robin_playoff: Target,
  single_elimination: Zap,
  double_elimination: Shuffle,
  swiss_ladder: Layers,
  custom: Settings,
};

const buildCourtNames = (count: number, input: string): string[] => {
  const parsed = input
    .split(/[\n,]/)
    .map((x) => x.trim())
    .filter(Boolean);
  return Array.from({ length: count }, (_, index) => parsed[index] || `Court ${index + 1}`);
};

export function HomePage() {
  const navigate = useNavigate();
  const tournaments = useTournamentStore((s) => s.tournaments);
  const createTournament = useTournamentStore((s) => s.createTournament);
  const setTournamentStatus = useTournamentStore((s) => s.setTournamentStatus);
  const createCourts = useCourtStore((s) => s.createCourts);
  const addToast = useToastStore((s) => s.addToast);
  const { user, appUser, signOut, isConfigured } = useAuth();
  const { canCreateTournament, canDeleteTournament, label: currentRoleLabel, role } = usePermissions();
  const syncStatus = useSyncStatus();
  const defaultEventDate = useMemo(() => new Date().toISOString().split('T')[0], []);

  const [showCreate, setShowCreate] = useState(false);
  const [name, setName] = useState('');
  const [eventMode, setEventMode] = useState<EventMode>('shuttle_smashers');
  const [format, setFormat] = useState<TournamentFormat>('pool_to_bracket');
  const [pointsPerSet, setPointsPerSet] = useState('21');
  const [numberOfSets, setNumberOfSets] = useState('3');
  const [deuceRule, setDeuceRule] = useState<DeuceRule>('standard');
  const [allowMatchDraws, setAllowMatchDraws] = useState(false);
  const [pairsAdvancing, setPairsAdvancing] = useState('1');
  const [numberOfGroups, setNumberOfGroups] = useState('0');
  const [killGamePoints, setKillGamePoints] = useState('3');
  const [knockoutFormat, setKnockoutFormat] = useState<KnockoutFormat>('bracket');
  const [choseKnockoutFormat, setChoseKnockoutFormat] = useState(false);
  const [courtCount, setCourtCount] = useState('2');
  const [courtNamesInput, setCourtNamesInput] = useState('');
  const [categories, setCategories] = useState<CategoryConfig[]>([]);
  // Split date/time fields for the Tourny-style picker
  const [startDate, setStartDate] = useState(defaultEventDate);
  const [startTime, setStartTime] = useState('09:00');
  const [endDate, setEndDate] = useState(defaultEventDate);
  const [endTime, setEndTime] = useState('17:00');
  const [venue, setVenue] = useState('');
  const [venueLat, setVenueLat] = useState<number | undefined>(undefined);
  const [venueLon, setVenueLon] = useState<number | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<TournamentStatus | 'all'>('all');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const eventModes = [
    {
      value: 'shuttle_smashers' as const,
      label: 'Shuttle Smashers',
      icon: Trophy,
      desc: 'One bracket — quick weekly game',
      detail: 'Ideal for a fast single-draw event where everyone signs up into one flow.',
    },
    {
      value: 'tourny_style' as const,
      label: 'Tourny Style',
      icon: Layers,
      desc: 'Multi-category event with skill tiers',
      detail: 'Best when you want separate categories, divisions, or skill-based sub-tournaments.',
    },
  ] as const;
  const tournamentCount = Object.keys(tournaments).length;
  const showSkeletons = tournamentCount === 0 && syncStatus === 'syncing';

  const list = useMemo(
    () => Object.values(tournaments)
      .filter(t => !t.parentTournamentId) // Hide child sub-tournaments (Tourny Style)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [tournaments]
  );
  // A finished multi-category event keeps a stored 'registration' status: read it through its categories.
  const statusOf = useDisplayStatusOf();
  const filtered = useMemo(() => list
    .filter(t => statusFilter === 'all' || statusOf(t) === statusFilter)
    .filter(t => {
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return t.name.toLowerCase().includes(q) || t.venue.toLowerCase().includes(q);
    }), [list, search, statusFilter, statusOf]);

  const [openedAt] = useState(() => Date.now());
  // Featured "happening now": prefer a live tournament; fallback to nearest upcoming
  const featured = useMemo(() => {
    const liveTournament = list.find(t => statusOf(t) === 'group_stage' || statusOf(t) === 'knockout');
    const nextUpcoming = list
      .filter(t => statusOf(t) === 'setup' || statusOf(t) === 'registration')
      .sort((a, b) => (a.startsAt || a.date).localeCompare(b.startsAt || b.date))[0];
    const latestCompleted = !liveTournament && !nextUpcoming
      ? list.filter(t => statusOf(t) === 'completed')
          .sort((a, b) => (b.endsAt || b.startsAt || b.date).localeCompare(a.endsAt || a.startsAt || a.date))[0]
      : undefined;
    return liveTournament || nextUpcoming || latestCompleted;
  }, [list, statusOf]);
  // "Happening now" only from the start time: a drawn event (group stage) before its day is still "Up next".
  const featuredIsLive = !!featured && (statusOf(featured) === 'group_stage' || statusOf(featured) === 'knockout')
    && (startInstantMs(featured) ?? 0) <= openedAt;

  const resetCreateFlow = () => {
    setShowCreate(false);
    setName('');
    setVenue('');
    setVenueLat(undefined);
    setVenueLon(undefined);
    setEventMode('shuttle_smashers');
    setFormat('pool_to_bracket');
    setPointsPerSet('21');
    setNumberOfSets('3');
    setDeuceRule('standard');
    setAllowMatchDraws(false);
    setPairsAdvancing('1');
    setNumberOfGroups('0');
    setKillGamePoints('3');
    setKnockoutFormat('bracket');
    setCourtCount('2');
    setChoseKnockoutFormat(false);
    setCourtNamesInput('');
    setCategories([]);
    setStartDate(defaultEventDate);
    setEndDate(defaultEventDate);
    setStartTime('09:00');
    setEndTime('17:00');
  };

  const activeCategories = categories.filter((category) => category.isActive);
  const categoryNames = categories.map((category) => (category.name ?? category.label ?? '').trim());
  const duplicateCategoryName = categoryNames.find((categoryName, index) => (
    categoryName && categoryNames.findIndex(other => other.toLowerCase() === categoryName.toLowerCase()) !== index
  ));
  const categorySetupReady = eventMode !== 'tourny_style'
    || (activeCategories.length > 0 && categoryNames.every(Boolean) && !duplicateCategoryName);
  const createButtonDisabled = !name.trim() || !categorySetupReady || !FORMAT_META[format]?.available;

  const handleCreate = () => {
    if (!name.trim()) return;
    const setupError = tournamentSetupError(courtCount, startDate, startTime, endDate, endTime, MAX_TOURNAMENT_COURTS);
    if (setupError) {
      addToast({ type: 'error', message: setupError });
      return;
    }
    const selectedFormatMeta = FORMAT_META[format];
    if (!selectedFormatMeta?.available) {
      addToast({ type: 'error', message: `${selectedFormatMeta?.label || 'This format'} is coming soon. Choose a supported format first.` });
      return;
    }
    if (eventMode === 'tourny_style') {
      if (activeCategories.length === 0) {
        addToast({ type: 'error', message: 'Add at least one active category before creating the tournament' });
        return;
      }
      if (categoryNames.some(categoryName => !categoryName)) {
        addToast({ type: 'error', message: 'Name every category before creating the tournament' });
        return;
      }
      if (duplicateCategoryName) {
        addToast({ type: 'error', message: `Rename duplicate category "${duplicateCategoryName}" before creating the tournament` });
        return;
      }
    }

    const parsedCourtCount = Math.max(1, parseInt(courtCount) || 1);
    const courtNames = buildCourtNames(parsedCourtCount, courtNamesInput);
    const showKillGame = numberOfSets === '2' && !allowMatchDraws;
    const usesGroups = doesFormatUseGroups(format);
    const usesGroupQualifiers = doesFormatUseGroupQualifiers(format);
    const usesKnockoutPicker = formatUsesKnockoutSettings(format);
    const settings = {
      pointsPerSet: parseInt(pointsPerSet) || 21,
      numberOfSets: parseInt(numberOfSets) || 3,
      deuceRule,
      allowMatchDraws: numberOfSets === '2' ? allowMatchDraws : false,
      pairsAdvancingPerGroup: usesGroupQualifiers ? parseInt(pairsAdvancing) || 1 : 1,
      thirdPlacePlayoff: true,
      numberOfGroups: usesGroups ? parseInt(numberOfGroups) || 0 : 0,
      killGamePoints: showKillGame ? parseInt(killGamePoints) || 3 : undefined,
      knockoutFormat: format === 'pool_to_round_robin_playoff' ? 'round_robin_points' as const : usesKnockoutPicker ? knockoutFormat : 'bracket' as const,
    };
    const startsAt = `${startDate}T${startTime}:00`;
    const endsAt = endDate ? `${endDate}T${endTime || '17:00'}:00` : undefined;
    const id = createTournament({
      name: name.trim(),
      date: startDate,
      startsAt,
      endsAt,
      venue: venue.trim(),
      venueLat,
      venueLon,
      numberOfCourts: parsedCourtCount,
      settings,
      eventMode,
      format,
    });
    createCourts(id, parsedCourtCount, courtNames);
    if (eventMode === 'tourny_style') {
      reconcileChildTournaments(id, categories, courtNames);
    }
    setTournamentStatus(id, 'registration');
    addToast({ type: 'success', message: `Tournament "${name.trim()}" created` });
    resetCreateFlow();
    navigate(`/tournament/${id}/registration`);
  };

  // Owner-only dummy data: "Spring Test" (15+15 dummy teams; an existing one is
  // topped up, real teams preserved) and the fully played "Spring agent test".
  const handleSeedSpringTests = () => {
    const result = seedSpringTestTournaments();
    const toppedUpTotal = Object.values(result.toppedUp).reduce((sum, n) => sum + n, 0);
    if (result.created.length === 0 && toppedUpTotal === 0) {
      addToast({ type: 'info', message: 'Spring Test already has its 15 + 15 dummy teams and Spring agent test already exists — nothing added.' });
      return;
    }
    const parts: string[] = [];
    if (result.created.length > 0) parts.push(`Created ${result.created.join(' and ')}.`);
    if (toppedUpTotal > 0) {
      parts.push(`Added ${result.toppedUp["Men's Doubles"] ?? 0} Men's + ${result.toppedUp['Mixed Doubles'] ?? 0} Mixed dummy teams to Spring Test.`);
    }
    const winners = Object.entries(result.winners)
      .map(([category, winner]) => `${category}: ${winner}`)
      .join(' · ');
    addToast({
      type: 'success',
      message: `${parts.join(' ')}${winners ? ` Champions — ${winners}` : ''}`,
    });
  };

  const handleDelete = () => {
    if (!deleteId) return;
    const t = tournaments[deleteId];
    deleteTournamentCascade(deleteId);
    addToast({ type: 'success', message: `"${t?.name}" deleted` });
    setDeleteId(null);
  };

  const handleDuplicate = (tournamentId: string) => {
    const source = tournaments[tournamentId];
    if (!source) return;
    const newId = duplicateTournamentCascade(tournamentId, `Copy of ${source.name}`);
    if (newId) {
      addToast({ type: 'success', message: 'Tournament duplicated — opening registration' });
      navigate(`/tournament/${newId}/registration`);
    }
  };

  const handleEventModeChange = (nextMode: EventMode) => {
    setEventMode(nextMode);
    if (nextMode === 'shuttle_smashers' && !choseKnockoutFormat) {
      setKnockoutFormat(getDefaultKnockoutFormatForCourts(nextMode, Math.max(1, parseInt(courtCount) || 1)));
    }
  };

  const handleCourtCountChange = (value: string) => {
    setCourtCount(value);
    if (eventMode === 'shuttle_smashers' && !choseKnockoutFormat) {
      setKnockoutFormat(getDefaultKnockoutFormatForCourts(eventMode, Math.max(1, parseInt(value) || 1)));
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  // Note: no 'setup' filter — tournaments move straight to registration on create.
  const statusFilters: { key: TournamentStatus | 'all'; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'registration', label: 'Registration' },
    { key: 'group_stage', label: 'Group Stage' },
    { key: 'knockout', label: 'Knockout' },
    { key: 'completed', label: 'Completed' },
  ];

  const listSummary = `${filtered.length} tournament${filtered.length === 1 ? '' : 's'} shown`;
  const floatingFormCard = 'surface-glass surface-glass-strong relative overflow-hidden rounded-lg';
  const formPanel = 'surface-glass rounded-lg p-4';
  const sectionEyebrow = 'text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-700 dark:text-primary-300';
  const createInputClass = 'w-full min-w-0 rounded-lg border border-slate-200 bg-white px-4 py-3.5 text-[15px] text-slate-950 shadow-sm shadow-slate-900/5 outline-none transition-all hover:border-slate-300 focus:border-primary-500 focus:ring-[3px] focus:ring-primary-500/20 dark:border-slate-700/70 dark:bg-slate-900/72 dark:text-slate-100 dark:hover:border-primary-700 dark:focus:ring-primary-900/40';
  const compactInfoPanel = 'surface-glass rounded-lg p-4';
  // Same column as every other full-width page (Layout's max-w-7xl); HomeHeader lines up with it.
  const pageShellWidth = 'max-w-7xl';
  const selectedModeMeta = eventModes.find((option) => option.value === eventMode) ?? eventModes[0];
  const currentFormatMeta = FORMAT_META[format];
  const formatUsesGroups = doesFormatUseGroups(format);
  const formatUsesGroupQualifiers = doesFormatUseGroupQualifiers(format);
  const formatUsesKnockout = formatUsesKnockoutSettings(format);
  const selectedFormatUsesRoundRobinPlayoff = format === 'pool_to_round_robin_playoff';
  const createCourtCount = Math.min(MAX_TOURNAMENT_COURTS, Math.max(1, parseInt(courtCount) || 1));
  const createCourtNames = buildCourtNames(createCourtCount, courtNamesInput);
  const createShowKillGame = numberOfSets === '2' && !allowMatchDraws;
  const categoryDefaultSettings: TournamentSettings = {
    pointsPerSet: parseInt(pointsPerSet) || 21,
    numberOfSets: parseInt(numberOfSets) || 3,
    deuceRule,
    allowMatchDraws: numberOfSets === '2' ? allowMatchDraws : false,
    pairsAdvancingPerGroup: formatUsesGroupQualifiers ? parseInt(pairsAdvancing) || 1 : 1,
    thirdPlacePlayoff: true,
    numberOfGroups: formatUsesGroups ? parseInt(numberOfGroups) || 0 : 0,
    ...(createShowKillGame ? { killGamePoints: parseInt(killGamePoints) || 3 } : {}),
    knockoutFormat: formatUsesKnockout ? knockoutFormat : 'bracket',
  };
  const startsAtDraft = `${startDate}T${startTime}:00`;
  const endsAtDraft = `${endDate}T${endTime || '17:00'}:00`;
  const draftSchedule = formatDateRange(startsAtDraft, endsAtDraft, startDate) || formatDate(startDate);
  const draftVenueLabel = venue.trim() || 'Venue not set yet';

  return (
    <div className="tournament-home min-h-screen relative">
      {/* App-wide themed background (photo + tone-down overlay) */}
      <AppBackground />

      {/* ═══ App bar: one solid 56px row (safe-area aware) ═══ */}
      {isConfigured && (appUser || user) && (
        <HomeHeader onSignOut={handleSignOut} maxWidthClass={pageShellWidth} />
      )}

      {/* ═══ Main content (single light flow over photo bg) ═══ */}
      <PageContainer gutter width="full" className="relative">
        {!showCreate && (
          <>
            <div className="event-heading">
              <div>
                <p>Shuttle Smashers Club</p>
                <h1>Tournaments</h1>
              </div>
              <div className="flex items-center gap-2">
              {role === 'owner' && (
                <button
                  className="event-create"
                  aria-label="Create Spring test tournaments"
                  onClick={handleSeedSpringTests}
                >
                  <Sprout size={18} aria-hidden="true" />
                  <span className="hidden sm:inline">Spring test data</span>
                  <span className="sm:hidden">Spring</span>
                </button>
              )}
              {canCreateTournament && (
                <button
                  className="event-create"
                  aria-label="Create tournament"
                  onClick={() => setShowCreate(true)}
                >
                  <Plus size={18} aria-hidden="true" />
                  <span className="hidden sm:inline">Create tournament</span>
                  <span className="sm:hidden">New</span>
                </button>
              )}
              </div>
            </div>
            {featured && (
              <TournamentPoster event={featured} status={statusOf(featured)} live={featuredIsLive} />
            )}
            {!featured && !showSkeletons && (
              <section className="event-poster event-poster-empty">
                <h2>No tournaments scheduled</h2>
              </section>
            )}
          </>
        )}

        <div>
        {/* Create form (home entry points live up top now) */}
        {!showCreate ? null : (
          <Card className={`${floatingFormCard} mb-6 animate-fadeIn`} padding={false}>
            <div className="absolute inset-x-0 top-0 h-1 bg-primary-500" />
            <div className="relative p-5 sm:p-6 xl:p-8">
              <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between xl:mb-8">
                <div className="max-w-3xl">
                  <p className={sectionEyebrow}>Create Tournament</p>
                  <h3 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">Create an event</h3>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {eventMode === 'tourny_style'
                      ? 'Set the event basics and category lanes now, then tune each category after creation.'
                      : 'Set format, scoring, courts, timing, and venue before registration starts.'}
                  </p>
                </div>
              </div>

              <div className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)] 2xl:grid-cols-[minmax(0,1.25fr)_minmax(360px,0.75fr)]">
                <div className="space-y-5">
                  <div className={formPanel}>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <p className={sectionEyebrow}>Identity</p>
                        <label className="mt-3 block text-sm font-medium text-slate-700 dark:text-slate-300">What's the name of your event?</label>
                      </div>
                      <p className="text-xs text-slate-400 dark:text-slate-500">This is what players will see in registration and results.</p>
                    </div>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="e.g. Spring Championship 2026"
                      className={`${createInputClass} mt-3`}
                      autoFocus
                    />
                  </div>

                  <div className={formPanel}>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <p className={sectionEyebrow}>Schedule</p>
                        <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">Set the day and timing before opening registrations.</p>
                      </div>
                      <span className="inline-flex items-center rounded-full border border-primary-200/80 dark:border-primary-800/60 bg-primary-50/85 dark:bg-primary-900/24 px-3 py-1 text-[11px] font-semibold text-primary-700 dark:text-primary-200">
                        {draftSchedule}
                      </span>
                    </div>
                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                      <div className={compactInfoPanel}>
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                          <Calendar size={15} className="text-primary-600 dark:text-primary-300" />
                          Starts
                        </div>
                        <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(150px,0.8fr)]">
                          <div>
                            <label className="mb-1.5 block text-xs font-medium uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">Date</label>
                            <input type="date" aria-label="Start date" value={startDate} onChange={(e) => {
                      const next = e.target.value;
                      if (endDate && (endDate === startDate || endDate < next)) setEndDate(next);
                      setStartDate(next);
                    }} className={`${createInputClass} min-w-[9rem]`} />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-medium uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">Time</label>
                            <input type="time" aria-label="Start time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={`${createInputClass} min-w-[7.25rem]`} />
                          </div>
                        </div>
                      </div>

                      <div className={compactInfoPanel}>
                        <div className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                          <Clock size={15} className="text-primary-600 dark:text-primary-300" />
                          Ends
                        </div>
                        <div className="mt-3 grid gap-3 sm:grid-cols-[minmax(0,1.2fr)_minmax(150px,0.8fr)]">
                          <div>
                            <label className="mb-1.5 block text-xs font-medium uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">Date</label>
                            <input type="date" aria-label="End date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={`${createInputClass} min-w-[9rem]`} />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-medium uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">Time</label>
                            <input type="time" aria-label="End time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={`${createInputClass} min-w-[7.25rem]`} />
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className={formPanel}>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <p className={sectionEyebrow}>Venue</p>
                        <label className="mt-3 block text-sm font-medium text-slate-700 dark:text-slate-300"><MapPin size={12} className="mr-1 inline" /> Where will it be played?</label>
                      </div>
                      <p className="text-xs text-slate-400 dark:text-slate-500">Search a hall or type your own venue freely.</p>
                    </div>
                    <VenueSearch
                      className="mt-3"
                      value={venue}
                      onChange={(v) => { setVenue(v); setVenueLat(undefined); setVenueLon(undefined); }}
                      onSelect={(s) => { setVenue(s.name); setVenueLat(s.lat); setVenueLon(s.lon); }}
                      placeholder="Type to search a venue or enter a custom one"
                    />
                    <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
                      <span className="inline-flex items-center rounded-full bg-slate-100 dark:bg-slate-700/70 px-2.5 py-1 text-slate-600 dark:text-slate-300">
                        {venue ? 'Venue captured' : 'Venue still optional'}
                      </span>
                      {venueLat !== undefined && venueLon !== undefined && (
                        <span className="inline-flex items-center rounded-full bg-primary-50 dark:bg-primary-900/24 px-2.5 py-1 text-primary-700 dark:text-primary-200">
                          Pinned map position · {venueLat.toFixed(4)}, {venueLon.toFixed(4)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className={formPanel}>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <p className={sectionEyebrow}>Event Mode</p>
                        <label className="mt-3 block text-sm font-medium text-slate-700 dark:text-slate-300">What type of event are you running?</label>
                      </div>
                      <p className="text-xs text-slate-400 dark:text-slate-500">Choose the structure that matches how you want registration and brackets to work.</p>
                    </div>
                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      {eventModes.map((opt) => {
                        const selected = eventMode === opt.value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => handleEventModeChange(opt.value)}
                            className={`relative overflow-hidden rounded-lg border-2 p-5 text-left transition-all sm:p-6 ${
                              selected
                                ? 'border-primary-400 bg-primary-50/70 shadow-lg shadow-primary-900/10 dark:border-primary-400 dark:bg-primary-900/22'
                                : 'border-slate-200 dark:border-slate-700/70 bg-white dark:bg-slate-800/60 hover:border-primary-200 dark:hover:border-primary-700 hover:-translate-y-0.5'
                            }`}
                          >
                            <div className={`absolute inset-x-0 top-0 h-1 ${selected ? 'accent-bar' : 'bg-slate-100 dark:bg-slate-700'}`} />
                            <div className="relative flex h-full flex-col">
                              <div className="flex items-start gap-3">
                                <span className={`flex h-12 w-12 shrink-0 items-center justify-center ${selected ? 'icon-glass' : 'icon-glass-muted'}`}>
                                  <opt.icon size={20} />
                                </span>
                                <div className="min-w-0 flex-1">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className={`text-base font-semibold ${selected ? 'text-primary-800 dark:text-primary-200' : 'text-slate-900 dark:text-slate-100'}`}>{opt.label}</span>
                                    {selected && <span className="rounded-full bg-primary-100 dark:bg-primary-900/45 px-2.5 py-1 text-[11px] font-semibold text-primary-700 dark:text-primary-200">Selected</span>}
                                  </div>
                                  <p className="mt-1 text-sm leading-relaxed text-slate-600 dark:text-slate-300">{opt.desc}</p>
                                </div>
                              </div>
                              <p className="mt-4 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{opt.detail}</p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className={formPanel}>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <p className={sectionEyebrow}>Tournament Format</p>
                        <h3 className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Choose how the event will be played</h3>
                      </div>
                      <p className="text-xs text-slate-400 dark:text-slate-500">This drives the Teams, Groups, and Knockout flow.</p>
                    </div>
                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      {SELECTABLE_TOURNAMENT_FORMATS.map((option) => {
                        const meta = FORMAT_META[option];
                        const Icon = FORMAT_ICONS[option];
                        const selected = format === option;
                        const disabled = !meta.available;
                        return (
                          <button
                            key={option}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              if (disabled) return;
                              setFormat(option);
                              if (option === 'single_elimination') {
                                setNumberOfGroups('0');
                                setPairsAdvancing('1');
                                setKnockoutFormat('bracket');
                              }
                            }}
                            className={`relative min-h-[8.25rem] overflow-hidden rounded-lg border-2 p-4 text-left transition-all ${
                              disabled
                                ? 'cursor-not-allowed border-slate-200 bg-slate-50 opacity-70 dark:border-slate-700 dark:bg-slate-800/50'
                                : selected
                                ? 'border-primary-400 bg-primary-50/75 shadow-lg shadow-primary-900/10 dark:border-primary-400 dark:bg-primary-900/22'
                                : 'border-slate-200 bg-white hover:-translate-y-0.5 hover:border-primary-200 dark:border-slate-700/70 dark:bg-slate-800/60 dark:hover:border-primary-700'
                            }`}
                          >
                            {meta.recommended && (
                              <span className="absolute right-3 top-3 rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300">Recommended</span>
                            )}
                            {disabled && (
                              <span className="absolute right-3 top-3 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-bold text-slate-600 dark:bg-slate-700 dark:text-slate-300">Not ready</span>
                            )}
                            <div className="flex items-start gap-3">
                              <span className={`flex h-10 w-10 shrink-0 items-center justify-center ${selected ? 'icon-glass' : 'icon-glass-muted'}`}>
                                <Icon size={18} />
                              </span>
                              <div className="min-w-0 pr-16">
                                <div className={`text-sm font-bold ${selected ? 'text-primary-800 dark:text-primary-200' : 'text-slate-900 dark:text-slate-100'}`}>{meta.label}</div>
                                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{meta.description}</p>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className={formPanel}>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <p className={sectionEyebrow}>Scoring & Advancement</p>
                        <h3 className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Set rules before teams arrive</h3>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-[11px] font-semibold text-amber-700 dark:border-amber-800/60 dark:bg-amber-900/24 dark:text-amber-200">
                        <Medal size={12} /> 3rd place included
                      </span>
                    </div>

                    <div className="mt-4 grid gap-4 md:grid-cols-3">
                      <Select label="Points per Set" value={pointsPerSet} onChange={(e) => setPointsPerSet(e.target.value)}
                        options={[{ value: '11', label: '11 points' }, { value: '15', label: '15 points' }, { value: '21', label: '21 points' }]} />
                      <Select label="Sets per Match" value={numberOfSets} onChange={(e) => setNumberOfSets(e.target.value)}
                        options={[
                          { value: '1', label: 'Single set' },
                          { value: '2', label: '2 games' },
                          { value: '3', label: 'Best of 3' },
                          { value: '5', label: 'Best of 5' },
                        ]} />
                      {numberOfSets === '2' && (
                        <Select label="2-game Result" value={allowMatchDraws ? 'draw' : 'tiebreaker'} onChange={(e) => setAllowMatchDraws(e.target.value === 'draw')}
                          options={[
                            { value: 'draw', label: 'Allow 1-1 draw' },
                            { value: 'tiebreaker', label: 'Use tiebreaker game' },
                          ]} />
                      )}
                      <Select label="Deuce Rule" value={deuceRule} onChange={(e) => setDeuceRule(e.target.value as DeuceRule)}
                        options={[{ value: 'standard', label: 'Standard deuce' }, { value: 'no_deuce', label: 'No deuce' }]} />
                      {createShowKillGame && (
                        <Select label="Tiebreaker Points" value={killGamePoints} onChange={(e) => setKillGamePoints(e.target.value)}
                          options={[{ value: '3', label: '3 points' }, { value: '5', label: '5 points' }, { value: '7', label: '7 points' }, { value: '11', label: '11 points' }]} />
                      )}
                      {formatUsesGroups && (
                        <Select label="Groups" value={numberOfGroups} onChange={(e) => setNumberOfGroups(e.target.value)}
                          options={[
                            { value: '0', label: 'Auto groups' },
                            { value: '1', label: '1 group' },
                            { value: '2', label: '2 groups' },
                            { value: '3', label: '3 groups' },
                            { value: '4', label: '4 groups' },
                            { value: '5', label: '5 groups' },
                            { value: '6', label: '6 groups' },
                          ]} />
                      )}
                      {formatUsesGroupQualifiers && (
                        <Select label="Teams Advancing" value={pairsAdvancing} onChange={(e) => setPairsAdvancing(e.target.value)}
                          options={[{ value: '1', label: '1 team per group' }, { value: '2', label: '2 teams per group' }]} />
                      )}
                      {formatUsesKnockout && !selectedFormatUsesRoundRobinPlayoff && (
                        <Select label="Knockout Format" value={knockoutFormat} onChange={(e) => {
                          setKnockoutFormat(e.target.value as KnockoutFormat);
                          setChoseKnockoutFormat(true);
                        }}
                          options={[{ value: 'bracket', label: 'Bracket' }, { value: 'round_robin_points', label: 'Round-robin playoff' }]} />
                      )}
                    </div>
                  </div>

                  <div className={formPanel}>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                      <div>
                        <p className={sectionEyebrow}>Court Setup</p>
                        <h3 className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Prepare courts before scheduling</h3>
                      </div>
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-3 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-700/70 dark:text-slate-300">
                        <Grid3X3 size={12} /> {createCourtCount} court{createCourtCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="mt-4 grid gap-4 md:grid-cols-[180px_minmax(0,1fr)]">
                      <div>
                        <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Number of Courts</label>
                        <input
                          type="number"
                          min="1"
                          aria-label="Number of Courts" max={MAX_TOURNAMENT_COURTS}
                          value={courtCount}
                          onChange={(e) => handleCourtCountChange(e.target.value)}
                          className={createInputClass}
                        />
                      </div>
                      <div>
                        <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Court Names</label>
                        <input
                          value={courtNamesInput}
                          onChange={(e) => setCourtNamesInput(e.target.value)}
                          placeholder="Court 1, Court 2, Center Court"
                          className={createInputClass}
                        />
                        <p className="mt-1.5 text-xs text-slate-400 dark:text-slate-500">
                          Leave blank to create {createCourtNames.join(', ')}.
                        </p>
                      </div>
                    </div>
                  </div>

                  {eventMode === 'tourny_style' && (
                    <div className={formPanel}>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                        <div>
                          <p className={sectionEyebrow}>Categories</p>
                          <h3 className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Choose category lanes</h3>
                        </div>
                        <span className={`inline-flex items-center rounded-full px-3 py-1 text-[11px] font-semibold ${
                          categorySetupReady
                            ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/35 dark:text-emerald-300'
                            : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-200'
                        }`}>
                          {activeCategories.length} active
                        </span>
                      </div>
                      <div className="mt-4">
                        <CategoryEditor
                          categories={categories}
                          onChange={setCategories}
                          defaultFormat={format}
                          defaultSettings={categoryDefaultSettings}
                          defaultCourtCount={createCourtCount}
                          defaultCourtNames={createCourtNames}
                          mode="create"
                        />
                      </div>
                    </div>
                  )}
                </div>

                <div className="space-y-4 xl:sticky xl:top-24 xl:self-start">
                  <div className="surface-glass surface-glass-dark relative overflow-hidden rounded-lg">
                    <div className="accent-bar absolute inset-x-0 top-0" />
                    <div className="relative p-5 sm:p-6">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-sky-300">Ready to Create</p>
                      <h3 className="mt-3 text-2xl font-bold text-white break-words">{name.trim() || 'Your next tournament'}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-300">
                        This preview helps you catch the full tournament blueprint before team registration starts.
                      </p>

                      <div className="mt-5 space-y-3">
                        <div className="rounded-lg bg-white/8 px-4 py-3">
                          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                            <Activity size={12} className="text-sky-300" />
                            Event Mode
                          </div>
                          <div className="mt-2 text-sm font-semibold text-white">{selectedModeMeta.label}</div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-300">{selectedModeMeta.detail}</p>
                        </div>

                        <div className="rounded-lg bg-white/8 px-4 py-3">
                          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                            <Trophy size={12} className="text-sky-300" />
                            Format
                          </div>
                          <div className="mt-2 text-sm font-semibold text-white">{currentFormatMeta.label}</div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-300">
                            {pointsPerSet} pts · {numberOfSets === '1' ? '1 set' : numberOfSets === '2' ? (allowMatchDraws ? '2 games, draws allowed' : `best of 2 + ${killGamePoints}-point tiebreaker`) : `best of ${numberOfSets}`} · 3rd place awarded
                          </p>
                        </div>

                        <div className="rounded-lg bg-white/8 px-4 py-3">
                          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                            <Calendar size={12} className="text-sky-300" />
                            Schedule
                          </div>
                          <div className="mt-2 text-sm font-semibold text-white">{draftSchedule}</div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-300">You can still fine-tune the times later in setup if plans change.</p>
                        </div>

                        <div className="rounded-lg bg-white/8 px-4 py-3">
                          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                            <MapPin size={12} className="text-sky-300" />
                            Venue
                          </div>
                          <div className="mt-2 text-sm font-semibold text-white break-words">{draftVenueLabel}</div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-300">
                            {venue ? 'Players will see this immediately in registration and tournament details.' : 'You can leave this flexible for now and update it once the hall is confirmed.'}
                          </p>
                        </div>

                        <div className="rounded-lg bg-white/8 px-4 py-3">
                          <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                            <Grid3X3 size={12} className="text-sky-300" />
                            {eventMode === 'tourny_style' ? 'Categories' : 'Courts & Groups'}
                          </div>
                          <div className="mt-2 text-sm font-semibold text-white">
                            {eventMode === 'tourny_style'
                              ? `${activeCategories.length} active categor${activeCategories.length === 1 ? 'y' : 'ies'}`
                              : `${createCourtCount} court${createCourtCount === 1 ? '' : 's'}`}
                          </div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-300">
                            {eventMode === 'tourny_style'
                              ? 'Category timings, courts, groups, and rules are finalized per lane after creation.'
                              : formatUsesGroups ? `${numberOfGroups === '0' ? 'Auto' : numberOfGroups} group setup` : 'No group setup required'}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="surface-glass rounded-lg p-4">
                    <p className={sectionEyebrow}>What Happens Next</p>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      After this blueprint is saved, you’ll move into Teams for registration. Groups and Knockout stay separate and unlock when the previous stage is ready.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
                      <span className="rounded-full bg-slate-100 dark:bg-slate-700/70 px-2.5 py-1 text-slate-600 dark:text-slate-300">Teams</span>
                      <span className="rounded-full bg-slate-100 dark:bg-slate-700/70 px-2.5 py-1 text-slate-600 dark:text-slate-300">Groups</span>
                      <span className="rounded-full bg-slate-100 dark:bg-slate-700/70 px-2.5 py-1 text-slate-600 dark:text-slate-300">Knockout</span>
                      <span className="rounded-full bg-slate-100 dark:bg-slate-700/70 px-2.5 py-1 text-slate-600 dark:text-slate-300">Advanced Settings</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="surface-glass mt-6 rounded-lg p-4 sm:p-5">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <p className="text-sm text-slate-500 dark:text-slate-400">
                    Create now, then add teams and generate groups in their own focused steps.
                  </p>
                  <div className="flex flex-wrap items-center gap-3">
                    <Button onClick={handleCreate} disabled={createButtonDisabled}>Create Tournament</Button>
                    <Button variant="ghost" onClick={resetCreateFlow}>Cancel</Button>
                  </div>
                </div>
              </div>
            </div>
          </Card>
        )}

        {/* Loading skeletons */}
        {showSkeletons && (
          <div className="space-y-3 mb-6">
            <TournamentCardSkeleton />
            <TournamentCardSkeleton />
            <TournamentCardSkeleton />
          </div>
        )}

        {list.length > 0 && (
          <section className="event-library" aria-labelledby="tournament-library-title">
            <header>
              <h2 id="tournament-library-title">Tournament library</h2>
              <span role="status">{listSummary}</span>
            </header>
            <div className="event-controls">
              <label className="event-search">
                <Search size={17} aria-hidden="true" />
                <input
                  type="search"
                  aria-label="Search tournaments"
                  placeholder="Search name or venue"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </label>
              <div className="event-filters" role="group" aria-label="Filter tournaments by status">
                {statusFilters.map((f) => (
                  <button
                    key={f.key}
                    type="button"
                    aria-pressed={statusFilter === f.key}
                    onClick={() => setStatusFilter(f.key)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>
            {filtered.length ? (
              <div className="event-entries">
                {filtered.map((t) => (
                  <TournamentEntry
                    key={t.id}
                    event={t}
                    status={statusOf(t)}
                    onOpen={() => navigate('/tournament/' + t.id)}
                    onDuplicate={canCreateTournament ? () => handleDuplicate(t.id) : undefined}
                    onDelete={canDeleteTournament ? () => setDeleteId(t.id) : undefined}
                  />
                ))}
              </div>
            ) : (
              <EmptyState
                icon={Search}
                title="No tournaments found"
                description="Try another name, venue or tournament stage."
              />
            )}
          </section>
        )}

        {/* No tournaments + viewer message */}
        {list.length === 0 && !canCreateTournament && !showSkeletons && (
          <Card className="text-center py-12">
            <p className="text-sm text-slate-400 dark:text-slate-500">
              You have <span className="font-medium">{currentRoleLabel}</span> access. Ask an Admin to create a tournament.
            </p>
          </Card>
        )}
        </div>

        {/* ═══ Unified Footer: Organizer + About + Dev Signature ═══ */}
        <div className="mt-12 sm:mt-16 pt-10 border-t border-slate-200 dark:border-slate-800">
          <div className="text-center mb-8">
            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
              Shuttle Smashers Organizer
            </h3>
          </div>

          <div className="flex flex-col md:flex-row gap-8 md:gap-12 items-start">
            {/* Organizer Photo + Contact */}
            <div className="flex flex-col gap-6 md:w-2/5 w-full">
              <div className="flex items-start gap-4">
                <img
                  src={organizerManjunath}
                  alt="Manjunath K"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border border-slate-200 dark:border-slate-700 shadow-sm shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Manjunath K</p>
                  <p className="mb-1 text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400">Organizer</p>
                  <div className="flex flex-col">
                    <a href="tel:+46735162181" className="flex min-h-11 sm:min-h-10 items-center gap-2 text-sm text-slate-600 transition-colors hover:text-primary-600 dark:text-slate-400 dark:hover:text-primary-400">
                      <Phone size={14} className="shrink-0" />
                      <span>+46 73 516 2181</span>
                    </a>
                    <a href="mailto:manjunath2608@gmail.com" className="flex min-h-11 sm:min-h-10 items-center gap-2 text-sm text-slate-600 transition-colors hover:text-primary-600 dark:text-slate-400 dark:hover:text-primary-400">
                      <Mail size={14} className="shrink-0" />
                      <span className="truncate">manjunath2608@gmail.com</span>
                    </a>
                  </div>
                </div>
              </div>
            </div>

            {/* About Us */}
            <div className="md:w-3/5">
              <h4 className="text-base font-bold text-slate-900 dark:text-slate-100 mb-3">About Us</h4>
              <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed mb-2 font-medium">
                Welcome to The Elite Badminton Squad
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed italic mb-3">
                Play hard. Sweat more. Laugh the loudest. Repeat every week.
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed mb-4">
                We're a community of badminton enthusiasts who show up for the rallies and stay for the vibes. Whether you're here for sharp smashes, long defensive battles, or just a great Sunday workout — you're in the right place.
              </p>
              <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed">
                To join our group, reach out to <span className="text-slate-700 dark:text-slate-200 font-medium">Manjunath</span>.
              </p>
            </div>
          </div>

          <ClubFooter />
        </div>
      </PageContainer>

      <ConfirmDialog
        isOpen={!!deleteId}
        title="Delete Tournament"
        message="This will permanently delete the tournament and all its data including teams, matches, and results."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />
      <ToastContainer />
    </div>
  );
}

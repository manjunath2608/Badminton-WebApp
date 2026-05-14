import { useNavigate } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { getVisibleTemplates, useTemplateStore } from '../stores/templateStore';
import { useCourtStore } from '../stores/courtStore';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { Select } from '../components/common/Select';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { ToastContainer } from '../components/common/Toast';
import { NotificationBell } from '../components/NotificationBell';
import { TournamentCardSkeleton } from '../components/common/Skeleton';
import { EmptyState } from '../components/common/EmptyState';
import shuttleSmashersLogo from '../assets/shuttle-smashers-logo.jpg';
import { AppBackground } from '../components/AppBackground';
import organizerManjunath from '../assets/organizer-manjunath.png';
import organizerNadia from '../assets/organizer-nadia.jpg';
import { Plus, Trash2, Search, LayoutTemplate, Archive, LogOut, UserCircle, ShieldCheck, Copy, Crown, Code2, Phone, Mail, Layers, Trophy, Calendar, MapPin, Clock, Activity, ArrowRight, Repeat, Target, Zap, Shuffle, Settings, Grid3X3, Medal } from 'lucide-react';
import { useMemo, useState } from 'react';
import { formatDate, formatDateRange, formatTournamentStatus, formatTournamentType } from '../utils/formatters';
import { deleteTournamentCascade, reconcileChildTournaments } from '../utils/tournamentActions';
import { useToastStore } from '../stores/toastStore';
import { useAuth } from '../components/AuthContext';
import { usePermissions } from '../hooks/usePermissions';
import { APP_VERSION } from '../version';
import { TournamentStatus, TournamentTemplate, EventMode, TournamentFormat, FORMAT_META, SELECTABLE_TOURNAMENT_FORMATS, DeuceRule, KnockoutFormat, CategoryConfig } from '../types';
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
  const duplicateTournament = useTournamentStore((s) => s.duplicateTournament);
  const setTournamentStatus = useTournamentStore((s) => s.setTournamentStatus);
  const createCourts = useCourtStore((s) => s.createCourts);
  const addToast = useToastStore((s) => s.addToast);
  const templateRecord = useTemplateStore((s) => s.templates);
  const templates = useMemo(() => getVisibleTemplates(templateRecord), [templateRecord]);
  const { user, appUser, signOut, isConfigured } = useAuth();
  const { canCreateTournament, canDeleteTournament, canManageUsers, label: currentRoleLabel } = usePermissions();
  const syncStatus = useSyncStatus();
  const defaultEventDate = useMemo(() => new Date().toISOString().split('T')[0], []);

  const [showCreate, setShowCreate] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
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
  const [selectedTemplate, setSelectedTemplate] = useState<TournamentTemplate | null>(null);
  const [showLeaveHomeConfirm, setShowLeaveHomeConfirm] = useState(false);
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
  const filtered = useMemo(() => list
    .filter(t => statusFilter === 'all' || t.status === statusFilter)
    .filter(t => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return t.name.toLowerCase().includes(q) || t.venue.toLowerCase().includes(q);
    }), [list, search, statusFilter]);

  // Featured "happening now": prefer a live tournament; fallback to nearest upcoming
  const featured = useMemo(() => {
    const liveTournament = list.find(t => t.status === 'group_stage' || t.status === 'knockout');
    const nextUpcoming = list
      .filter(t => t.status === 'setup' || t.status === 'registration')
      .sort((a, b) => (a.startsAt || a.date).localeCompare(b.startsAt || b.date))[0];
    return liveTournament || nextUpcoming;
  }, [list]);
  const featuredIsLive = featured?.status === 'group_stage' || featured?.status === 'knockout';

  const resetCreateFlow = () => {
    setShowCreate(false);
    setShowTemplates(false);
    setSelectedTemplate(null);
    setShowLeaveHomeConfirm(false);
    setName('');
    setVenue('');
    setVenueLat(undefined);
    setVenueLon(undefined);
    setEventMode('shuttle_smashers');
    setFormat('pool_to_bracket');
    setPointsPerSet('21');
    setNumberOfSets('3');
    setDeuceRule('standard');
    setPairsAdvancing('1');
    setNumberOfGroups('0');
    setKillGamePoints('3');
    setKnockoutFormat('bracket');
    setCourtCount('2');
    setCourtNamesInput('');
    setCategories([]);
    setStartDate(defaultEventDate);
    setEndDate(defaultEventDate);
    setStartTime('09:00');
    setEndTime('17:00');
  };

  const goHomeView = () => {
    resetCreateFlow();
    navigate('/');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const hasInProgressHomeAction =
    showCreate ||
    showTemplates ||
    !!name.trim() ||
    !!venue.trim() ||
    selectedTemplate !== null ||
    venueLat !== undefined ||
    venueLon !== undefined ||
    eventMode !== 'shuttle_smashers' ||
    format !== 'pool_to_bracket' ||
    pointsPerSet !== '21' ||
    numberOfSets !== '3' ||
    deuceRule !== 'standard' ||
    allowMatchDraws ||
    pairsAdvancing !== '1' ||
    numberOfGroups !== '0' ||
    killGamePoints !== '3' ||
    knockoutFormat !== 'bracket' ||
    courtCount !== '2' ||
    !!courtNamesInput.trim() ||
    categories.length > 0 ||
    startDate !== defaultEventDate ||
    endDate !== defaultEventDate ||
    startTime !== '09:00' ||
    endTime !== '17:00';

  const handleHomeBrandClick = () => {
    if (hasInProgressHomeAction) {
      setShowLeaveHomeConfirm(true);
      return;
    }
    goHomeView();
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
    const resolvedKnockoutFormat = eventMode === 'shuttle_smashers'
      ? getDefaultKnockoutFormatForCourts(eventMode, parsedCourtCount)
      : knockoutFormat;
    const settings = {
      pointsPerSet: parseInt(pointsPerSet) || 21,
      numberOfSets: parseInt(numberOfSets) || 3,
      deuceRule,
      allowMatchDraws: numberOfSets === '2' ? allowMatchDraws : false,
      pairsAdvancingPerGroup: usesGroupQualifiers ? parseInt(pairsAdvancing) || 1 : 1,
      thirdPlacePlayoff: true,
      numberOfGroups: usesGroups ? parseInt(numberOfGroups) || 0 : 0,
      killGamePoints: showKillGame ? parseInt(killGamePoints) || 3 : undefined,
      knockoutFormat: format === 'pool_to_round_robin_playoff' ? 'round_robin_points' as const : usesKnockoutPicker ? resolvedKnockoutFormat : 'bracket' as const,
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

  const handleDelete = () => {
    if (!deleteId) return;
    const t = tournaments[deleteId];
    deleteTournamentCascade(deleteId);
    addToast({ type: 'success', message: `✅ "${t?.name}" deleted` });
    setDeleteId(null);
  };

  const handleDuplicate = (e: React.MouseEvent, tournamentId: string) => {
    e.stopPropagation();
    const source = tournaments[tournamentId];
    if (!source) return;
    const newId = duplicateTournament(tournamentId, `Copy of ${source.name}`);
    if (newId) {
      addToast({ type: 'success', message: `✅ Tournament duplicated! Redirecting to teams...` });
      navigate(`/tournament/${newId}/registration`);
    }
  };

  const handleUseTemplate = (template: TournamentTemplate) => {
    setSelectedTemplate(template);
    setPointsPerSet(String(template.settings.pointsPerSet));
    setNumberOfSets(String(template.settings.numberOfSets));
    setDeuceRule(template.settings.deuceRule);
    setAllowMatchDraws(!!template.settings.allowMatchDraws);
    setPairsAdvancing(String(template.settings.pairsAdvancingPerGroup || 1));
    setNumberOfGroups(String(template.settings.numberOfGroups || 0));
    setKillGamePoints(String(template.settings.killGamePoints || 3));
    setKnockoutFormat(template.settings.knockoutFormat || 'bracket');
    setCourtCount(String(template.numberOfCourts));
    setCourtNamesInput(Array.from({ length: template.numberOfCourts }, (_, index) => `Court ${index + 1}`).join(', '));
    setShowTemplates(false);
    setShowCreate(true);
  };

  const handleEventModeChange = (nextMode: EventMode) => {
    setEventMode(nextMode);
    if (nextMode === 'shuttle_smashers') {
      setKnockoutFormat(getDefaultKnockoutFormatForCourts(nextMode, Math.max(1, parseInt(courtCount) || 1)));
    }
  };

  const handleCourtCountChange = (value: string) => {
    setCourtCount(value);
    if (eventMode === 'shuttle_smashers') {
      setKnockoutFormat(getDefaultKnockoutFormatForCourts(eventMode, Math.max(1, parseInt(value) || 1)));
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  const statusEmoji: Record<string, string> = {
    all: '',
    setup: '🔧',
    registration: '📝',
    group_stage: '⚔️',
    knockout: '🏆',
    completed: '✅',
  };

  const statusFilters: { key: TournamentStatus | 'all'; label: string }[] = [
    { key: 'all', label: 'All' },
    { key: 'setup', label: `${statusEmoji.setup} Setup` },
    { key: 'registration', label: `${statusEmoji.registration} Registration` },
    { key: 'group_stage', label: `${statusEmoji.group_stage} Group Stage` },
    { key: 'knockout', label: `${statusEmoji.knockout} Knockout` },
    { key: 'completed', label: `${statusEmoji.completed} Completed` },
  ];

  const featuredType = featured?.tournamentType ? formatTournamentType(featured.tournamentType) : null;
  const listSummary = `${filtered.length} tournament${filtered.length === 1 ? '' : 's'} shown`;
  const heroActionBase = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-4 py-3 text-sm font-semibold transition-all duration-150 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 focus:ring-offset-white active:translate-y-px';
  const floatingFormCard = 'surface-glass surface-glass-strong relative overflow-hidden rounded-lg';
  const formPanel = 'surface-glass rounded-lg p-4';
  const sectionEyebrow = 'text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-700 dark:text-primary-300';
  const createInputClass = 'w-full min-w-0 rounded-lg border border-white/70 bg-white/72 px-4 py-3.5 text-[15px] text-slate-950 shadow-sm shadow-slate-900/5 outline-none backdrop-blur transition-all hover:border-primary-200 focus:border-primary-500 focus:ring-2 focus:ring-primary-200 dark:border-slate-700/70 dark:bg-slate-900/72 dark:text-slate-100 dark:hover:border-primary-700 dark:focus:ring-primary-900/40';
  const compactInfoPanel = 'surface-glass rounded-lg p-4';
  const pageShellWidth = showCreate || showTemplates ? 'max-w-6xl xl:max-w-[88rem]' : 'max-w-5xl';
  const selectedModeMeta = eventModes.find((option) => option.value === eventMode) ?? eventModes[0];
  const currentFormatMeta = FORMAT_META[format];
  const formatUsesGroups = doesFormatUseGroups(format);
  const formatUsesGroupQualifiers = doesFormatUseGroupQualifiers(format);
  const formatUsesKnockout = formatUsesKnockoutSettings(format);
  const selectedFormatUsesRoundRobinPlayoff = format === 'pool_to_round_robin_playoff';
  const createCourtCount = Math.max(1, parseInt(courtCount) || 1);
  const createCourtNames = buildCourtNames(createCourtCount, courtNamesInput);
  const createShowKillGame = numberOfSets === '2' && !allowMatchDraws;
  const startsAtDraft = `${startDate}T${startTime}:00`;
  const endsAtDraft = `${endDate}T${endTime || '17:00'}:00`;
  const draftSchedule = formatDateRange(startsAtDraft, endsAtDraft, startDate) || formatDate(startDate);
  const draftVenueLabel = venue.trim() || 'Venue not set yet';

  return (
    <div className="min-h-screen relative overflow-x-hidden">
      {/* App-wide themed background (photo + tone-down overlay) */}
      <AppBackground />

      {/* ═══ Top bar: transparent so AppBackground image shows through top-to-bottom ═══ */}
      <header className="sticky top-0 z-30 border-b border-white/60 bg-white/74 shadow-lg shadow-slate-950/10 backdrop-blur-xl safe-area-pt dark:border-slate-800/70 dark:bg-slate-950/76">
        <div className={`${pageShellWidth} mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3`}>
          <button
            onClick={handleHomeBrandClick}
            className="flex min-w-0 items-center gap-2.5 rounded-full px-1.5 py-1 text-left transition-colors hover:bg-white/70 dark:hover:bg-slate-800/70 focus:outline-none focus:ring-2 focus:ring-primary-500 focus:ring-offset-2 focus:ring-offset-white dark:focus:ring-offset-slate-900"
            title="Go to home"
          >
            <img
              src={shuttleSmashersLogo}
              alt="Shuttle Smashers"
              className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">Shuttle Smashers</h1>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">Tournament Manager</p>
            </div>
          </button>

          {isConfigured && (appUser || user) && (
            <div className="flex items-center gap-1.5">
              <NotificationBell />
              <button
                onClick={() => navigate('/profile')}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/60 dark:bg-slate-800/60 hover:bg-white/85 dark:hover:bg-slate-700 border border-white/70 dark:border-slate-700 transition-colors shadow-sm shadow-slate-950/5 backdrop-blur"
                title="Profile"
              >
                {appUser?.photoURL ? (
                  <img src={appUser.photoURL} alt="" className="w-5 h-5 rounded-full object-cover" referrerPolicy="no-referrer" />
                ) : (
                  <UserCircle size={16} className="text-slate-500 dark:text-slate-400" />
                )}
                <span className="text-[11px] font-medium text-slate-700 dark:text-slate-200 hidden sm:inline truncate max-w-[120px]">{appUser?.displayName || user?.displayName || 'Profile'}</span>
              </button>
              {canManageUsers && (
                <button
                  onClick={() => navigate('/users')}
                  className="p-1.5 rounded-full bg-white/60 dark:bg-slate-800/60 hover:bg-white/85 dark:hover:bg-slate-700 border border-white/70 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors shadow-sm shadow-slate-950/5 backdrop-blur"
                  title="Manage Users"
                >
                  <ShieldCheck size={13} />
                </button>
              )}
              <button
                onClick={handleSignOut}
                className="p-1.5 rounded-full bg-white/60 dark:bg-slate-800/60 hover:bg-white/85 dark:hover:bg-slate-700 border border-white/70 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors shadow-sm shadow-slate-950/5 backdrop-blur"
                title="Sign out"
              >
                <LogOut size={13} />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* ═══ Main content (single light flow over photo bg) ═══ */}
      <div className={`${pageShellWidth} mx-auto px-4 sm:px-6 py-6 sm:py-10 relative`}>
        {!showCreate && !showTemplates && (
          <section className="surface-glass surface-glass-strong relative mb-10 overflow-hidden rounded-lg p-5 sm:p-8">
            <div className="accent-bar absolute inset-x-0 top-0" />

            <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(300px,0.9fr)] lg:items-end">
              <div className="lg:pr-4">
                <div className="inline-flex items-center gap-2 rounded-full border border-primary-200/80 dark:border-primary-800/60 bg-primary-50/85 dark:bg-primary-900/25 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.24em] text-primary-700 dark:text-primary-300">
                  <Trophy size={12} />
                  Shuttle Smashers Club
                </div>
                <h2 className="mt-4 pb-1 text-4xl font-black leading-[0.96] tracking-tight text-slate-950 dark:text-white sm:text-5xl">
                  Tournament Manager
                </h2>
                <p className="mt-4 max-w-2xl text-sm sm:text-base leading-relaxed text-slate-600 dark:text-slate-300">
                  Run registrations, track match day momentum, and keep every tournament looking organized from first sign-up to final podium.
                </p>

                <div className="mt-6 flex flex-wrap gap-3">
                  {canCreateTournament && (
                    <>
                      <button
                        onClick={() => setShowCreate(true)}
                        className={`${heroActionBase} border border-white/25 bg-[linear-gradient(135deg,#0d9488,#0ea5e9_55%,#f59e0b)] text-white shadow-lg shadow-primary-900/20 hover:shadow-xl hover:saturate-110`}
                      >
                        <Plus size={16} /> Create Tournament
                      </button>
                      <button
                        onClick={() => setShowTemplates(true)}
                        className={`${heroActionBase} border border-white/70 dark:border-slate-700/70 bg-white/60 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 hover:bg-white/90 hover:border-primary-200 shadow-sm shadow-slate-900/5 backdrop-blur`}
                      >
                        <LayoutTemplate size={16} /> Use Template
                      </button>
                    </>
                  )}
                  <button
                    onClick={() => navigate('/leaderboard')}
                    className={`${heroActionBase} border border-amber-200/80 dark:border-amber-800/60 bg-amber-50/80 dark:bg-amber-900/25 text-amber-800 dark:text-amber-300 hover:bg-amber-100/90 dark:hover:bg-amber-900/30 shadow-sm shadow-amber-200/25 backdrop-blur`}
                  >
                    <Crown size={16} /> Hall of Fame
                  </button>
                  <button
                    onClick={() => navigate('/archives')}
                    className={`${heroActionBase} border border-white/70 dark:border-slate-700/70 bg-white/60 dark:bg-slate-800/60 text-slate-700 dark:text-slate-200 hover:bg-white/85 dark:hover:bg-slate-700/80 shadow-sm shadow-slate-900/5 backdrop-blur`}
                  >
                    <Archive size={16} /> History
                  </button>
                </div>
              </div>

              {featured ? (
                <button
                  onClick={() => navigate(`/tournament/${featured.id}`)}
                  className="w-full text-left group"
                >
                  <div className="surface-glass surface-glass-dark relative overflow-hidden rounded-lg p-5 transition-all group-hover:-translate-y-0.5 group-hover:shadow-xl">
                    <div className="accent-bar absolute inset-x-0 top-0" />
                    <div className="relative flex flex-col gap-4">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={`text-[10px] font-bold uppercase tracking-[0.24em] ${featuredIsLive ? 'text-emerald-300' : 'text-sky-300'}`}>
                            {featuredIsLive ? 'Happening now' : 'Up next'}
                          </span>
                          <Badge variant={featured.status === 'group_stage' ? 'warning' : featured.status === 'knockout' ? 'purple' : 'info'} size="sm">
                            {formatTournamentStatus(featured.status)}
                          </Badge>
                        </div>
                        <ArrowRight size={18} className="shrink-0 text-white/50 group-hover:text-white group-hover:translate-x-0.5 transition-all" />
                      </div>
                      <div>
                        <h3 className="text-xl font-bold text-white break-words">{featured.name}</h3>
                        <p className="mt-2 text-sm leading-relaxed text-slate-300">
                          {featuredIsLive ? 'The current spotlight event. Jump back in and keep the tournament moving.' : 'The next event on deck. Open it to review setup, scheduling, and registrations.'}
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {featured.venue && (
                          <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-slate-200">
                            <MapPin size={12} className="shrink-0 text-sky-300" />
                            <span className="min-w-0 break-words">{featured.venue}</span>
                          </span>
                        )}
                        <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-slate-200">
                          <Calendar size={12} className="shrink-0 text-sky-300" />
                          <span className="min-w-0 break-words">{formatDateRange(featured.startsAt, featured.endsAt, featured.date) || formatDate(featured.date)}</span>
                        </span>
                        {featuredType && (
                          <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-400/14 px-2.5 py-1 text-[11px] text-primary-100">
                            <span>{featuredType.emoji}</span>
                            <span>{featuredType.label}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </button>
              ) : (
                <div className="surface-glass rounded-lg border-dashed p-5">
                  <div className="icon-glass-muted flex h-11 w-11 items-center justify-center">
                    <Calendar size={20} />
                  </div>
                  <h3 className="mt-4 text-lg font-semibold text-slate-900 dark:text-slate-100">No spotlight tournament yet</h3>
                  <p className="mt-2 text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                    Once you create or schedule a tournament, it will be highlighted here for quick access on match day.
                  </p>
                </div>
              )}
            </div>
          </section>
        )}

        <div>
        {/* Templates picker / Create form (action buttons live up top now) */}
        {!showCreate && !showTemplates ? null : showTemplates ? (
          <Card className={`${floatingFormCard} mb-6 animate-fadeIn`} padding={false}>
            <div className="absolute inset-x-0 top-0 h-1 bg-primary-500" />
            <div className="relative p-5 sm:p-6">
              <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between mb-6">
                <div>
                  <p className={sectionEyebrow}>Quick Start</p>
                  <h2 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">Choose a Template</h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    Start from a tested tournament structure, then tweak only the details that matter for this event.
                  </p>
                </div>
                <Button variant="ghost" size="sm" onClick={resetCreateFlow}>Cancel</Button>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                {templates.map(t => (
                  <button
                    key={t.id}
                    onClick={() => handleUseTemplate(t)}
                    className={`${formPanel} text-left transition-all hover:-translate-y-0.5 hover:border-primary-300 dark:hover:border-primary-600 group`}
                  >
                    <div className="flex items-start gap-3">
                      <div className="icon-glass-muted flex h-11 w-11 shrink-0 items-center justify-center text-xl">
                        {t.icon}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900 dark:text-slate-100 group-hover:text-primary-700 dark:group-hover:text-primary-300">{t.name}</span>
                          {t.isBuiltIn && <Badge variant="default" size="sm">Built-in</Badge>}
                        </div>
                        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400 leading-relaxed">{t.description}</p>
                      </div>
                    </div>
                    <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
                      <span className="rounded-full bg-white/60 dark:bg-slate-700/70 px-2.5 py-1 text-slate-600 dark:text-slate-300">{t.settings.pointsPerSet} pts</span>
                      <span className="rounded-full bg-white/60 dark:bg-slate-700/70 px-2.5 py-1 text-slate-600 dark:text-slate-300">{t.settings.numberOfSets === 1 ? '1 set' : `Best of ${t.settings.numberOfSets}`}</span>
                      <span className="rounded-full bg-white/60 dark:bg-slate-700/70 px-2.5 py-1 text-slate-600 dark:text-slate-300">{t.numberOfCourts} courts</span>
                      <span className="rounded-full bg-white/60 dark:bg-slate-700/70 px-2.5 py-1 text-slate-600 dark:text-slate-300">{t.settings.numberOfGroups} groups</span>
                    </div>
                  </button>
                ))}
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/70 dark:border-slate-700/60 pt-4">
                <p className="text-sm text-slate-500 dark:text-slate-400">Prefer full control? Start blank and shape the event from scratch.</p>
                <Button variant="ghost" onClick={() => { setShowTemplates(false); setShowCreate(true); }}>
                  Or create from scratch →
                </Button>
              </div>
            </div>
          </Card>
        ) : (
          <Card className={`${floatingFormCard} mb-6 animate-fadeIn`} padding={false}>
            <div className="absolute inset-x-0 top-0 h-1 bg-primary-500" />
            <div className="relative p-5 sm:p-6 xl:p-8">
              <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between xl:mb-8">
                <div className="max-w-3xl">
                  <p className={sectionEyebrow}>Create Tournament</p>
                  <h2 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">Create an event</h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                    {selectedTemplate ? `Starting from ${selectedTemplate.name}. You can still adjust every blueprint option before saving.` : 'Set format, scoring, courts, categories, timing, and venue before registration starts.'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {selectedTemplate && (
                    <>
                      <span className="inline-flex items-center rounded-full border border-primary-200/80 dark:border-primary-800/60 bg-primary-50/85 dark:bg-primary-900/24 px-3 py-1 text-[11px] font-semibold text-primary-700 dark:text-primary-200">
                        Template · {selectedTemplate.name}
                      </span>
                      <Button variant="ghost" size="sm" onClick={() => setSelectedTemplate(null)}>Clear template</Button>
                    </>
                  )}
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
                            <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} className={`${createInputClass} min-w-[9rem]`} />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-medium uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">Time</label>
                            <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} className={`${createInputClass} min-w-[7.25rem]`} />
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
                            <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} className={`${createInputClass} min-w-[9rem]`} />
                          </div>
                          <div>
                            <label className="mb-1.5 block text-xs font-medium uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">Time</label>
                            <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} className={`${createInputClass} min-w-[7.25rem]`} />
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
                      <span className="inline-flex items-center rounded-full bg-white/60 dark:bg-slate-700/70 px-2.5 py-1 text-slate-600 dark:text-slate-300">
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
                                : 'border-white/70 dark:border-slate-700/70 bg-white/55 dark:bg-slate-800/60 hover:border-primary-200 dark:hover:border-primary-700 hover:-translate-y-0.5'
                            }`}
                          >
                            <div className={`absolute inset-x-0 top-0 h-1 ${selected ? 'accent-bar' : 'bg-white/60 dark:bg-slate-700'}`} />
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
                                ? 'cursor-not-allowed border-slate-200 bg-white/45 opacity-70 dark:border-slate-700 dark:bg-slate-800/50'
                                : selected
                                ? 'border-primary-400 bg-primary-50/75 shadow-lg shadow-primary-900/10 dark:border-primary-400 dark:bg-primary-900/22'
                                : 'border-white/70 bg-white/55 hover:-translate-y-0.5 hover:border-primary-200 dark:border-slate-700/70 dark:bg-slate-800/60 dark:hover:border-primary-700'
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
                        <Select label="Knockout Format" value={knockoutFormat} onChange={(e) => setKnockoutFormat(e.target.value as KnockoutFormat)}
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
                      <span className="inline-flex items-center gap-1 rounded-full bg-white/60 px-3 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-700/70 dark:text-slate-300">
                        <Grid3X3 size={12} /> {createCourtCount} court{createCourtCount === 1 ? '' : 's'}
                      </span>
                    </div>
                    <div className="mt-4 grid gap-4 md:grid-cols-[180px_minmax(0,1fr)]">
                      <div>
                        <label className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Number of Courts</label>
                        <input
                          type="number"
                          min="1"
                          max="12"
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
                          <h3 className="mt-3 text-sm font-semibold text-slate-800 dark:text-slate-100">Create category lanes now</h3>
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
                        <CategoryEditor categories={categories} onChange={setCategories} />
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
                            Courts & Categories
                          </div>
                          <div className="mt-2 text-sm font-semibold text-white">{createCourtCount} court{createCourtCount === 1 ? '' : 's'}</div>
                          <p className="mt-1 text-xs leading-relaxed text-slate-300">
                            {eventMode === 'tourny_style'
                              ? `${activeCategories.length} active categor${activeCategories.length === 1 ? 'y' : 'ies'}`
                              : formatUsesGroups ? `${numberOfGroups === '0' ? 'Auto' : numberOfGroups} group setup` : 'No group setup required'}
                          </p>
                        </div>

                        {selectedTemplate && (
                          <div className="rounded-lg bg-primary-400/12 px-4 py-3">
                            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.2em] text-primary-200">
                              <LayoutTemplate size={12} />
                              Template
                            </div>
                            <div className="mt-2 text-sm font-semibold text-white">{selectedTemplate.name}</div>
                            <div className="mt-2 flex flex-wrap gap-2 text-[11px]">
                              <span className="rounded-full bg-white/12 px-2.5 py-1 text-slate-100">{selectedTemplate.numberOfCourts} courts</span>
                              <span className="rounded-full bg-white/12 px-2.5 py-1 text-slate-100">{selectedTemplate.settings.pointsPerSet} pts</span>
                              <span className="rounded-full bg-white/12 px-2.5 py-1 text-slate-100">{selectedTemplate.settings.numberOfSets === 1 ? '1 set' : `Best of ${selectedTemplate.settings.numberOfSets}`}</span>
                            </div>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="surface-glass rounded-lg p-4">
                    <p className={sectionEyebrow}>What Happens Next</p>
                    <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      After this blueprint is saved, you’ll move into Teams for registration. Groups and Knockout stay separate and unlock when the previous stage is ready.
                    </p>
                    <div className="mt-4 flex flex-wrap gap-2 text-[11px]">
                      <span className="rounded-full bg-white/60 dark:bg-slate-700/70 px-2.5 py-1 text-slate-600 dark:text-slate-300">Teams</span>
                      <span className="rounded-full bg-white/60 dark:bg-slate-700/70 px-2.5 py-1 text-slate-600 dark:text-slate-300">Groups</span>
                      <span className="rounded-full bg-white/60 dark:bg-slate-700/70 px-2.5 py-1 text-slate-600 dark:text-slate-300">Knockout</span>
                      <span className="rounded-full bg-white/60 dark:bg-slate-700/70 px-2.5 py-1 text-slate-600 dark:text-slate-300">Advanced Settings</span>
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
          <section className="surface-glass surface-glass-strong rounded-lg p-4 sm:p-6">
            <div className="flex flex-col gap-4 mb-5">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400 dark:text-slate-500">Tournament Library</p>
                  <h2 className="mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">Your Tournaments</h2>
                  <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{listSummary}</p>
                </div>
              </div>
              <div className="surface-glass rounded-lg p-3">
                <div className="flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                    <input
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search tournaments..."
                      className="w-full rounded-lg border border-white/70 bg-white/72 py-2.5 pl-9 pr-3 text-sm outline-none backdrop-blur transition-all focus:border-primary-500 focus:ring-2 focus:ring-primary-200 dark:border-slate-700/70 dark:bg-slate-900/72 dark:text-slate-100"
                    />
                  </div>
                  <div className="flex gap-1.5 overflow-x-auto">
                    {statusFilters.map(f => (
                      <button
                        key={f.key}
                        onClick={() => setStatusFilter(f.key)}
                        className={`rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition-all ${
                          statusFilter === f.key
                            ? 'bg-[linear-gradient(135deg,#0d9488,#0ea5e9_58%,#f59e0b)] text-white shadow-sm'
                            : 'bg-white/60 text-slate-600 hover:bg-white/85 dark:bg-slate-700/70 dark:text-slate-300 dark:hover:bg-slate-600/90'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3 animate-stagger">
              {filtered.length === 0 ? (
                <EmptyState icon={Search} title="No tournaments found" description="Try adjusting your search or filter criteria." />
              ) : filtered.map((t) => (
                <Card key={t.id} className="group cursor-pointer transition-all hover:-translate-y-0.5 hover:border-primary-300 hover:shadow-xl dark:hover:border-primary-700" padding={false}>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={`Open tournament ${t.name}`}
                    className="rounded-lg p-4 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                    onClick={() => navigate(`/tournament/${t.id}`)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        navigate(`/tournament/${t.id}`);
                      }
                    }}
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 flex flex-1 items-start gap-3">
                        <div className={`mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center ${
                          t.status === 'completed'
                            ? 'icon-glass-success'
                            : t.status === 'group_stage' || t.status === 'knockout'
                              ? 'icon-glass-purple'
                              : 'icon-glass-warning'
                        }`}>
                          {t.status === 'completed' ? <Trophy size={18} /> : t.status === 'group_stage' || t.status === 'knockout' ? <Activity size={18} /> : <Calendar size={18} />}
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <Badge variant={t.status === 'completed' ? 'success' : t.status === 'group_stage' ? 'warning' : t.status === 'knockout' ? 'purple' : 'info'}>
                              {statusEmoji[t.status] || ''} {formatTournamentStatus(t.status)}
                            </Badge>
                            {t.tournyStyleEnabled && (
                              <Badge variant="purple">
                                🏸 {t.tournyStyleCategories?.filter(c => c.isActive).length || 0} Categories
                              </Badge>
                            )}
                          </div>

                          <h3 className="mt-2 font-semibold text-slate-900 dark:text-slate-100 break-words sm:truncate">{t.name}</h3>

                          <div className="mt-3 flex flex-wrap gap-2">
                            {t.venue && (
                              <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/60 dark:bg-slate-700/70 px-2.5 py-1 text-[11px] text-slate-600 dark:text-slate-300">
                                <MapPin size={12} className="shrink-0 text-primary-500" />
                                <span className="min-w-0 break-words">{t.venue}</span>
                              </span>
                            )}
                            <span className="inline-flex max-w-full items-center gap-1.5 rounded-full bg-white/60 dark:bg-slate-700/70 px-2.5 py-1 text-[11px] text-slate-600 dark:text-slate-300">
                              <Calendar size={12} className="shrink-0 text-primary-500" />
                              <span className="min-w-0 break-words">{formatDateRange(t.startsAt, t.endsAt, t.date) || formatDate(t.date)}</span>
                            </span>
                            {t.tournamentType && (() => {
                              const tt = formatTournamentType(t.tournamentType);
                              return (
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-primary-50 dark:bg-primary-900/20 px-2.5 py-1 text-[11px] text-primary-700 dark:text-primary-300">
                                  <span>{tt.emoji}</span>
                                  <span>{tt.label}</span>
                                </span>
                              );
                            })()}
                          </div>
                        </div>
                      </div>

                      {(canCreateTournament || canDeleteTournament) && (
                        <div className="flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-700/70 pt-3 sm:border-0 sm:pt-0 sm:pl-3 shrink-0">
                          {canCreateTournament && (
                            <button onClick={(e) => handleDuplicate(e, t.id)}
                              className="p-1.5 text-slate-400 hover:text-primary-500 hover:bg-primary-50 dark:text-slate-500 dark:hover:text-primary-400 dark:hover:bg-primary-900/20 rounded-lg transition-colors"
                              title="Duplicate tournament">
                              <Copy size={16} />
                            </button>
                          )}
                          {canDeleteTournament && (
                            <button onClick={(e) => { e.stopPropagation(); setDeleteId(t.id); }}
                              className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:text-slate-500 dark:hover:text-red-400 dark:hover:bg-red-900/20 rounded-lg transition-colors">
                              <Trash2 size={16} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </section>
        )}

        {/* No tournaments + viewer message */}
        {list.length === 0 && !canCreateTournament && !showSkeletons && (
          <Card className="text-center py-12">
            <p className="text-lg text-slate-500 dark:text-slate-400 mb-2">No tournaments yet</p>
            <p className="text-sm text-slate-400 dark:text-slate-500">
              You have <span className="font-medium">{currentRoleLabel}</span> access. Ask an Admin to create a tournament.
            </p>
          </Card>
        )}
        </div>

        {/* ═══ Unified Footer: Organizers + About + Dev Signature ═══ */}
        <div className="mt-12 sm:mt-16 pt-10 border-t border-slate-200 dark:border-slate-800">
          <div className="text-center mb-8">
            <h3 className="text-xs font-bold uppercase tracking-widest text-slate-400 dark:text-slate-500">
              Shuttle Smashers Organizers
            </h3>
          </div>

          <div className="flex flex-col md:flex-row gap-8 md:gap-12 items-start">
            {/* Organizer Photos + Contact */}
            <div className="flex flex-col gap-6 md:w-2/5 w-full">
              <div className="flex items-start gap-4">
                <img
                  src={organizerManjunath}
                  alt="Manjunath K"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border border-slate-200 dark:border-slate-700 shadow-sm shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Manjunath K</p>
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 mb-2 uppercase tracking-wider">Organizer</p>
                  <div className="flex flex-col gap-1">
                    <a href="tel:+46735162181" className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors">
                      <Phone size={11} className="shrink-0" />
                      <span>+46 73 516 2181</span>
                    </a>
                    <a href="mailto:manjunath2608@gmail.com" className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors">
                      <Mail size={11} className="shrink-0" />
                      <span className="truncate">manjunath2608@gmail.com</span>
                    </a>
                  </div>
                </div>
              </div>

              <div className="flex items-start gap-4">
                <img
                  src={organizerNadia}
                  alt="Nadia D"
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border border-slate-200 dark:border-slate-700 shadow-sm shrink-0"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Nadia D</p>
                  <p className="text-[10px] text-slate-400 dark:text-slate-500 mb-2 uppercase tracking-wider">Organizer</p>
                  <div className="flex flex-col gap-1">
                    <a href="tel:+46707714692" className="flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-primary-600 dark:hover:text-primary-400 transition-colors">
                      <Phone size={11} className="shrink-0" />
                      <span>+46 70 771 4692</span>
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
                To join our group, reach out to <span className="text-slate-700 dark:text-slate-200 font-medium">Nadia or Manjunath</span>.
              </p>
            </div>
          </div>

          {/* Developer Signature + Version */}
          <div className="mt-10 pt-6 border-t border-slate-200 dark:border-slate-800 text-center space-y-1.5">
            <div className="flex items-center justify-center gap-2 text-xs text-slate-400 dark:text-slate-500">
              <Code2 size={12} />
              <span>Designed & Developed by <span className="font-semibold text-slate-600 dark:text-slate-300">Manjunath K</span></span>
            </div>
            <p className="text-[11px] text-slate-400 dark:text-slate-500">
              Shuttle Smashers Tournament v{APP_VERSION}
            </p>
          </div>
        </div>
      </div>

      <ConfirmDialog
        isOpen={!!deleteId}
        title="Delete Tournament"
        message="This will permanently delete the tournament and all its data including teams, matches, and results."
        confirmLabel="Delete"
        variant="danger"
        onConfirm={handleDelete}
        onCancel={() => setDeleteId(null)}
      />
      <ConfirmDialog
        isOpen={showLeaveHomeConfirm}
        title="Leave this draft?"
        message="You have a tournament creation draft in progress. Going home will discard these unsaved changes."
        confirmLabel="Go Home"
        variant="warning"
        onConfirm={goHomeView}
        onCancel={() => setShowLeaveHomeConfirm(false)}
      />
      <ToastContainer />
    </div>
  );
}

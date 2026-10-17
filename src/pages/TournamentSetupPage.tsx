import { useParams, useNavigate } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useCourtStore } from '../stores/courtStore';
import { useMatchStore } from '../stores/matchStore';
import { useTemplateStore } from '../stores/templateStore';
import { useToastStore } from '../stores/toastStore';
import { Card, CardHeader } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { Select } from '../components/common/Select';
import { Modal } from '../components/common/Modal';
import { BookmarkPlus, ShieldAlert, Layers, Trophy, Pencil, Calendar, Clock, MapPin, Medal } from 'lucide-react';
import { useState, useEffect } from 'react';
import { KnockoutFormat, TOURNAMENT_TYPES, CategoryConfig, EventMode, TournamentFormat, FORMAT_META, getEventMode, isSelectableTournamentFormat, DeuceRule, TournamentSettings } from '../types';
import { usePermissions } from '../hooks/usePermissions';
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

export function TournamentSetupPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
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

  useEffect(() => {
    if (!tournament) return;

    const syncFromTournament = () => {
      setName(tournament.name); setDate(tournament.date); setVenue(tournament.venue);
      setVenueLat(tournament.venueLat);
      setVenueLon(tournament.venueLon);
      // Date+time fields (derive from startsAt/endsAt or fall back to legacy `date`)
      if (tournament.startsAt) {
        const [d, t] = tournament.startsAt.split('T');
        setStartDate(d || tournament.date);
        setStartTime((t || '09:00:00').slice(0, 5));
      } else {
        setStartDate(tournament.date);
        setStartTime('09:00');
      }
      if (tournament.endsAt) {
        const [d, t] = tournament.endsAt.split('T');
        setEndDate(d || tournament.date);
        setEndTime((t || '17:00:00').slice(0, 5));
      } else {
        setEndDate(tournament.date);
        setEndTime('17:00');
      }
      setCourts(String(tournament.numberOfCourts)); setPts(String(tournament.settings.pointsPerSet));
      setNumSets(String(tournament.settings.numberOfSets)); setDeuce(tournament.settings.deuceRule);
      setAllowMatchDraws(!!tournament.settings.allowMatchDraws);
      setNumGroups(String(tournament.settings.numberOfGroups || 0));
      setPairsAdvancing(String(tournament.settings.pairsAdvancingPerGroup || 1));
      setKillGamePts(String(tournament.settings.killGamePoints || 3));
      setKnockoutFormat(tournament.settings.knockoutFormat || 'bracket');
      setKnockoutPts(String(tournament.settings.knockoutSettings?.pointsPerSet || tournament.settings.pointsPerSet || 21));
      setKnockoutNumSets(String(tournament.settings.knockoutSettings?.numberOfSets || 1));
      setKnockoutDeuce(tournament.settings.knockoutSettings?.deuceRule || 'standard');
      setKnockoutKillGamePts(String(tournament.settings.knockoutSettings?.killGamePoints || 3));
      setPlateForm(plateFormFromKnockout(tournament.settings.knockoutSettings));
      // Tournament type
      const tt = tournament.tournamentType || '';
      const isBuiltIn = TOURNAMENT_TYPES.some(t => t.value === tt);
      if (isBuiltIn || !tt) {
        setTournamentType(tt);
        setCustomType('');
      } else {
        setTournamentType('custom');
        setCustomType(tt);
      }
      const existingCourts = getCourtsByTournament(tournament.id);
      if (existingCourts.length > 0) {
        setCourtNamesInput(existingCourts.map((c) => c.name).join(', '));
      } else {
        setCourtNamesInput(
          Array.from({ length: tournament.numberOfCourts }, (_, i) => `Court ${i + 1}`).join(', ')
        );
      }
      // Event mode + format
      setEventMode(getEventMode(tournament));
      const normalizedFormat = normalizeFormatForSetup(tournament.format, tournament.settings.knockoutFormat);
      setFormat(normalizedFormat.format);
      setKnockoutFormat(normalizedFormat.knockoutFormat);
      // Categories — preserve user-named ones; legacy ones flow through unchanged
      if (tournament.tournyStyleCategories?.length) {
        setCategories(tournament.tournyStyleCategories);
      } else {
        setCategories([]);
      }
    };

    syncFromTournament();
  }, [tournament, getCourtsByTournament]);

  if (!tournament || !id) return null;

  // Owners and admins can access tournament settings.
  if (!canEditSettings) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <ShieldAlert size={48} className="text-slate-300 dark:text-slate-600 mb-4" />
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-200 mb-2">Access Denied</h2>
        <p className="text-slate-500 dark:text-slate-400 mb-4">Only owners and admins can modify tournament settings.</p>
        <Button onClick={() => navigate(`/tournament/${id}`)}>Go to Dashboard</Button>
      </div>
    );
  }

  const showKillGame = numSets === '2' && !allowMatchDraws;
  const showKnockoutKillGame = knockoutNumSets === '2';
  const surfaceCard = 'border-slate-200 bg-white dark:border-slate-700/70 dark:bg-slate-900/88';
  const insetPanel = 'rounded-lg border border-slate-200/80 bg-slate-50/88 p-4 shadow-sm shadow-slate-900/5 dark:border-slate-700/70 dark:bg-slate-900/40';
  const sectionEyebrow = 'text-[11px] font-semibold uppercase tracking-[0.14em] text-primary-700 dark:text-primary-300';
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
    addToast({ type: 'success', message: `📋 Template "${templateName.trim()}" saved` });
    setShowSaveTemplate(false);
    setTemplateName('');
    setTemplateDesc('');
  };

  return (
    <div className="space-y-6 pb-8">
      <section className="surface-glass surface-glass-strong relative overflow-hidden rounded-xl p-4 sm:p-6">
        <div className="absolute inset-x-0 top-0 h-1 bg-primary-500" />

        <div className="relative">
          <div className="max-w-4xl">
            <p className={sectionEyebrow}>Advanced Settings</p>
            <h2 className="mt-1.5 line-clamp-2 break-words text-xl font-black leading-tight tracking-tight text-slate-900 dark:text-slate-100 sm:mt-2 sm:text-3xl">
              {name || tournament.name}
            </h2>
            <p className="mt-1.5 max-w-3xl text-sm leading-relaxed text-slate-600 dark:text-slate-300 sm:mt-2 sm:text-base">
              Fine-tune event details, rules, categories, and knockout flow before match day so registration and scoring stay smooth later.
            </p>
          </div>

          <div className="mt-4 flex flex-wrap gap-2">
            <span className="inline-flex min-h-7 items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 dark:bg-slate-950/35 dark:text-slate-200">
              Mode · {eventMode === 'tourny_style' ? 'Tourny Style' : 'Shuttle Smashers'}
            </span>
            <span className="inline-flex min-h-7 items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 dark:bg-slate-950/35 dark:text-slate-200">
              Format · {currentFormatMeta?.label || 'Pool Play'}
            </span>
            <span className="inline-flex min-h-7 items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 dark:bg-slate-950/35 dark:text-slate-200">
              {eventMode === 'tourny_style' ? `${activeCategoryCount} active categories` : `${courts} courts`}
            </span>
            <span className="inline-flex min-h-7 max-w-full items-center rounded-full bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-700 dark:bg-slate-950/35 dark:text-slate-200">
              <span className="truncate">{venue || 'Venue not set'}</span>
            </span>
          </div>
        </div>
      </section>

      {/* ═══ Event Mode ═══ */}
      <Card className={surfaceCard}>
        <CardHeader title="Event Mode" subtitle="Switching mode changes which sections appear below" />
        <div className="grid sm:grid-cols-2 gap-3">
          {([
            { value: 'shuttle_smashers' as const, label: 'Shuttle Smashers', icon: Trophy, desc: 'One bracket — quick weekly game' },
            { value: 'tourny_style' as const, label: 'Tourny Style', icon: Layers, desc: 'Multi-category event with skill tiers' },
          ]).map(opt => {
            const selected = eventMode === opt.value;
            const switchingFromTourny = !selected && eventMode === 'tourny_style' && (tournament.childTournamentIds?.length || 0) > 0;
            return (
              <button
                key={opt.value}
                type="button"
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
                className={`rounded-lg border-2 p-4 text-left transition-all ${
                  selected
                    ? 'border-primary-500 dark:border-primary-400 bg-primary-50 dark:bg-primary-900/20 shadow-sm shadow-primary-200/40'
                    : 'border-slate-200 dark:border-slate-700 bg-white/85 dark:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <div className="flex items-center gap-2.5 mb-1">
                  <span className={`flex h-10 w-10 items-center justify-center rounded-lg ${selected ? 'bg-primary-600 text-white' : 'bg-slate-100 text-slate-500 dark:bg-slate-700 dark:text-slate-400'}`}>
                    <opt.icon size={18} />
                  </span>
                  <span className={`font-semibold text-sm ${selected ? 'text-primary-700 dark:text-primary-300' : 'text-slate-800 dark:text-slate-200'}`}>{opt.label}</span>
                  {selected && <span className="ml-auto text-xs font-medium text-primary-600 dark:text-primary-400">Current</span>}
                </div>
                <p className="text-xs text-slate-500 dark:text-slate-400 ml-12">{opt.desc}</p>
              </button>
            );
          })}
        </div>
      </Card>

      <Card className={surfaceCard}>
        <CardHeader title="General Information" />
        <div className="grid gap-4">
          <div className={`${insetPanel} p-4 sm:p-5`}>
            <div className="grid items-start gap-5 xl:grid-cols-[minmax(320px,0.9fr)_minmax(0,1.1fr)]">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className={sectionEyebrow}>Event Details</p>
                  <span className="inline-flex min-h-7 items-center rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-500 dark:border-slate-700 dark:bg-slate-950/45 dark:text-slate-300">
                    {eventMode === 'tourny_style' ? `${activeCategoryCount} active categories` : `${courts} courts`}
                  </span>
                </div>
                <div className="mt-3">
                  <Input label="Tournament Name" value={name} onChange={(e) => setName(e.target.value)} required />
                </div>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  <div className="min-h-16 rounded-lg border border-white/80 bg-white/76 p-3 dark:border-slate-700/70 dark:bg-slate-950/35">
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">Mode</p>
                    <p className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-slate-100">{eventMode === 'tourny_style' ? 'Tourny Style' : 'Shuttle Smashers'}</p>
                  </div>
                  <div className="min-h-16 rounded-lg border border-white/80 bg-white/76 p-3 dark:border-slate-700/70 dark:bg-slate-950/35">
                    <p className="text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400 dark:text-slate-500">Format</p>
                    <p className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-slate-100">{currentFormatMeta?.label || 'Pool Play'}</p>
                  </div>
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className={sectionEyebrow}>Schedule & Venue</p>
                  <span className="inline-flex min-h-7 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-bold text-slate-500 dark:border-slate-700 dark:bg-slate-950/45 dark:text-slate-300">
                    <MapPin size={12} />
                    {venueLat !== undefined && venueLon !== undefined ? 'Mapped' : 'Venue'}
                  </span>
                </div>
                <div className="mt-3 grid gap-3 lg:grid-cols-2">
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"><Calendar size={12} className="inline mr-1" /> Starts</label>
                    <div className="grid gap-2 sm:grid-cols-[minmax(9rem,1fr)_minmax(7.25rem,0.7fr)]">
                      <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
                        className="w-full min-h-11 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition-all focus:border-primary-500 focus:ring-2 focus:ring-primary-200 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" />
                      <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)}
                        className="w-full min-h-11 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition-all focus:border-primary-500 focus:ring-2 focus:ring-primary-200 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" />
                    </div>
                  </div>
                  <div>
                    <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"><Clock size={12} className="inline mr-1" /> Ends</label>
                    <div className="grid gap-2 sm:grid-cols-[minmax(9rem,1fr)_minmax(7.25rem,0.7fr)]">
                      <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
                        className="w-full min-h-11 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition-all focus:border-primary-500 focus:ring-2 focus:ring-primary-200 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" />
                      <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)}
                        className="w-full min-h-11 rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm outline-none transition-all focus:border-primary-500 focus:ring-2 focus:ring-primary-200 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100" />
                    </div>
                  </div>
                </div>
                <div className="mt-3">
                  <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"><MapPin size={12} className="inline mr-1" /> Venue</label>
                  <VenueSearch
                    value={venue}
                    onChange={(v) => { setVenue(v); setVenueLat(undefined); setVenueLon(undefined); }}
                    onSelect={(s) => { setVenue(s.name); setVenueLat(s.lat); setVenueLon(s.lon); }}
                    placeholder="e.g. City Sports Hall"
                  />
                </div>
              </div>
            </div>

            {venueLat !== undefined && venueLon !== undefined && (
              <div className="mt-4 border-t border-slate-200/80 pt-4 dark:border-slate-700/70">
                <VenueMap lat={venueLat} lon={venueLon} name={venue} className="bg-white/80 dark:bg-slate-950/35" />
              </div>
            )}
          </div>

          <div className={`${insetPanel} p-4 sm:p-5`} id="registration-settings">
            <p className={sectionEyebrow}>Registration</p>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              When public registration opens and closes (Stockholm time), whether new sign-ups are added
              automatically, and the text visitors see on the registration page. These save on their own
              buttons, separate from the page Save.
            </p>
            <div className="mt-3 space-y-3">
              <RegistrationWindowEditor tournamentId={tournament.parentTournamentId || tournament.id} />
              <details className="rounded-lg border border-slate-200 bg-white">
                <summary className="cursor-pointer select-none px-4 py-3 text-sm font-semibold text-slate-800">
                  Registration page content (welcome text, fees, payment, rules)
                </summary>
                <div className="border-t border-slate-200 p-4">
                  <RegistrationContentEditor tournamentId={tournament.parentTournamentId || tournament.id} />
                </div>
              </details>
            </div>
          </div>

          <div className={insetPanel}>
            <p className={sectionEyebrow}>Operations</p>
            {eventMode === 'tourny_style' ? (
              <div className="mt-3">
                <div className="flex flex-col gap-2 rounded-lg border border-primary-100 bg-primary-50/55 p-3 text-sm text-primary-950 dark:border-primary-800/50 dark:bg-primary-900/15 dark:text-primary-100 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-semibold">Category-specific operations</p>
                    <p className="mt-0.5 text-xs text-primary-900/70 dark:text-primary-100/70">Courts, groups, and court names are managed inside each category lane.</p>
                  </div>
                  <span className="inline-flex w-fit items-center rounded-full border border-primary-200 bg-white px-3 py-1 text-xs font-semibold text-primary-700 dark:border-primary-700 dark:bg-primary-950/50 dark:text-primary-200">
                    {activeCategoryCount} active
                  </span>
                </div>

                {activeCategories.length > 0 ? (
                  <div className="mt-3 grid gap-3 md:grid-cols-3">
                    {activeCategories.map((category) => {
                      const categoryName = (category.name ?? category.label ?? 'Category').trim() || 'Category';
                      const courtNames = categoryCourtNamesPreview(category);
                      return (
                        <div key={category.id} className="rounded-lg border border-white/80 bg-white/82 p-3 shadow-sm shadow-slate-900/5 dark:border-slate-700/70 dark:bg-slate-950/38">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate text-sm font-bold text-slate-950 dark:text-slate-100">{categoryName}</p>
                              <p className="mt-1 text-xs font-semibold text-slate-500 dark:text-slate-400">
                                {courtNames.length} court{courtNames.length === 1 ? '' : 's'} · {categoryGroupsLabel(category)}
                              </p>
                            </div>
                            <span className="shrink-0 rounded-full bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-500 dark:bg-slate-800 dark:text-slate-300">
                              {category.format ? FORMAT_META[category.format]?.label || 'Custom' : currentFormatMeta?.label || 'Pool Play'}
                            </span>
                          </div>
                          <p className="mt-2 truncate text-xs text-slate-500 dark:text-slate-400" title={courtNames.join(', ')}>
                            {courtNames.join(', ')}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="mt-3 rounded-lg border border-dashed border-slate-300 bg-white/70 p-4 text-sm font-medium text-slate-500 dark:border-slate-700 dark:bg-slate-950/25 dark:text-slate-400">
                    Add active categories below to configure category courts and groups.
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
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
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">More groups = fewer matches per team. Auto works best for most tournaments.</p>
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
          </div>

          <div className={insetPanel}>
            <p className={sectionEyebrow}>Tournament Type</p>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2">
              {TOURNAMENT_TYPES.map(tt => (
                <button
                  key={tt.value}
                  type="button"
                  onClick={() => { setTournamentType(tt.value); setCustomType(''); }}
                  className={`flex flex-col items-center gap-1 rounded-lg border-2 p-3 text-center transition-all ${
                    tournamentType === tt.value
                      ? 'border-primary-400 dark:border-primary-500 bg-primary-50 dark:bg-primary-900/30 ring-2 ring-primary-200 dark:ring-primary-800'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{tt.label}</span>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight">{tt.description}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setTournamentType('custom')}
                className={`flex flex-col items-center gap-1 rounded-lg border-2 p-3 text-center transition-all ${
                  tournamentType === 'custom'
                    ? 'border-primary-400 dark:border-primary-500 bg-primary-50 dark:bg-primary-900/30 ring-2 ring-primary-200 dark:ring-primary-800'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
                }`}
              >
                <span className="text-xl">✏️</span>
                <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">Custom</span>
                <span className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight">Define your own type</span>
              </button>
            </div>
            {tournamentType === 'custom' && (
              <div className="mt-3">
                <Input
                  label="Custom Tournament Type"
                  value={customType}
                  onChange={(e) => setCustomType(e.target.value)}
                  placeholder="e.g. Mixed Doubles, Ladies Only"
                />
              </div>
            )}
          </div>
        </div>
      </Card>

      {/* ═══ Tourny Style: Categories editor (Tourny Style mode only) ═══ */}
      {eventMode === 'tourny_style' && (
        <Card className={`${surfaceCard} overflow-hidden`} padding={false}>
          <div className="border-b border-slate-200/70 bg-slate-50/80 p-5 dark:border-slate-700/70 dark:bg-slate-900/35 sm:p-6">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex items-start gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-primary-100 text-primary-700 dark:bg-primary-900/35 dark:text-primary-300">
                  <Layers size={20} />
                </span>
                <div>
                  <p className={sectionEyebrow}>Tourny Style</p>
                  <h3 className="mt-1 text-xl font-bold text-slate-950 dark:text-slate-100">Category Builder</h3>
                  <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-500 dark:text-slate-400">
                    Create clean lanes for registration, group play, and knockout management.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <span className="inline-flex items-center rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  {categories.length} total
                </span>
                <span className="inline-flex items-center rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:border-emerald-800/60 dark:bg-emerald-900/25 dark:text-emerald-300">
                  {activeCategoryCount} active
                </span>
              </div>
            </div>
          </div>
          <div className="p-4 sm:p-6">
            <CategoryEditor
              categories={categories}
              onChange={setCategories}
              defaultFormat={format}
              defaultSettings={categoryDefaultSettings}
              defaultCourtCount={setupCourtCount}
              defaultCourtNames={setupCourtNames}
              teamCounts={categoryTeamCounts}
            />
          </div>
        </Card>
      )}

      {eventMode !== 'tourny_style' && (
        <>
          {/* ═══ Format ═══ */}
          <Card className={surfaceCard}>
            <CardHeader title="Format" subtitle="How teams will play each other" />
            <button
              type="button"
              onClick={() => setShowFormatPicker(true)}
              className="group w-full rounded-lg border-2 border-slate-200 bg-slate-50 p-4 text-left transition-colors hover:border-primary-300 hover:bg-primary-50/30 dark:border-slate-700 dark:bg-slate-800/50 dark:hover:border-primary-600 dark:hover:bg-primary-900/10"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-xs uppercase tracking-wider text-slate-500 dark:text-slate-400 font-medium mb-0.5 flex items-center gap-1.5">
                    Selected format
                  </div>
                  <div className="text-base font-semibold text-slate-900 dark:text-slate-100">{FORMAT_META[format]?.label || 'Pool Play → Bracket'}</div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 line-clamp-2">{FORMAT_META[format]?.description}</p>
                  {(!FORMAT_META[format]?.available || !isSelectableTournamentFormat(format)) && (
                    <p className="mt-2 inline-flex rounded-full bg-slate-200 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                      Not event-ready - choose a supported format before saving
                    </p>
                  )}
                </div>
                <div className="shrink-0 inline-flex items-center gap-1 text-xs text-primary-600 dark:text-primary-400 font-medium">
                  <Pencil size={13} /> Change
                </div>
              </div>
            </button>
          </Card>

          <Card className={surfaceCard}>
            <CardHeader title="Match Rules" subtitle="Configure scoring and game format" />
            <div className={insetPanel}>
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
                <div className="mt-4 rounded-lg border border-orange-200 bg-orange-50/70 p-4 dark:border-orange-800/40 dark:bg-orange-900/15">
                  <div className="flex items-center gap-2 mb-3">
                    <span className="text-lg">🔥</span>
                    <h4 className="font-semibold text-slate-800 dark:text-slate-200">Tiebreaker Game (3rd Set Decider)</h4>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
                    When both teams win one set each, a short tiebreaker game decides the match. First team to reach the selected points wins — no deuce.
                  </p>
                  <div className="w-40">
                    <Select label="Tiebreaker Points" value={killGamePts} onChange={(e) => setKillGamePts(e.target.value)}
                      options={[{value:'3',label:'3 points (fastest)'},{value:'5',label:'5 points'},{value:'7',label:'7 points'},{value:'11',label:'11 points'}]} />
                  </div>
                </div>
              )}

              <div className="mt-4 flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50/70 p-3 text-sm text-amber-900 dark:border-amber-800/50 dark:bg-amber-900/15 dark:text-amber-100">
                <Medal size={18} className="mt-0.5 shrink-0 text-amber-600 dark:text-amber-300" />
                <div>
                  <div className="font-semibold">3rd place is always awarded</div>
                  <p className="mt-0.5 text-xs text-amber-800/80 dark:text-amber-100/75">
                    Bracket formats include the required 3rd-place resolution. Round-robin formats award the podium from final standings.
                  </p>
                </div>
              </div>
            </div>
          </Card>

          {showKnockoutSettings && (
            <Card className={surfaceCard}>
              <CardHeader title="Knockout Format" subtitle="How the knockout stage is played" />
              <div className={insetPanel}>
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
                    <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5">More teams advancing = more knockout matches and a longer tournament.</p>
                  </div>
                  {selectedFormatUsesRoundRobinPlayoff ? (
                    <div className="rounded-lg border border-primary-100 bg-primary-50/60 p-3 text-sm text-primary-900 dark:border-primary-800/50 dark:bg-primary-900/15 dark:text-primary-100">
                      <div className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-500 dark:text-primary-300">Playoff format</div>
                      <div className="mt-1 font-semibold">Round-Robin Playoffs</div>
                      <p className="mt-1 text-xs text-primary-800/75 dark:text-primary-100/70">All qualified teams play one final pool.</p>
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
                <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs text-slate-500 dark:bg-slate-700/50 dark:text-slate-400">
                  {selectedFormatUsesRoundRobinPlayoff ? (
                    <span>🎯 <strong>Round-Robin Playoffs:</strong> Every qualified team plays every other qualified team once. Final standings award 1st, 2nd, and 3rd place.</span>
                  ) : pairsAdvancing === '2' ? (
                    <span>🏆 <strong>Super 8 format:</strong> Top 2 from each group advance. Quarter-finals → Semi-finals → Final. Group winners face runners-up from different groups.</span>
                  ) : knockoutFormat === 'bracket' ? (
                    <span>⚔️ <strong>Bracket mode:</strong> Group winners play in a bracket (semis → final). With 4 groups: Court A vs Court C, Court B vs Court D.</span>
                  ) : (
                    <span>🎯 <strong>Round-Robin mode:</strong> All group winners play each other once. Team with the highest total points scored wins the tournament!</span>
                  )}
                </div>

                <div className="mt-4 rounded-lg border border-primary-100 bg-primary-50/55 p-4 dark:border-primary-800/50 dark:bg-primary-900/15">
                  <div className="mb-3">
                    <div className="text-xs font-semibold uppercase tracking-[0.16em] text-primary-600 dark:text-primary-300">Finals scoring</div>
                    <p className="mt-1 text-xs text-primary-900/75 dark:text-primary-100/70">
                      Use this when group play allows draws but semifinals/finals must produce a winner with different rules.
                    </p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-3">
                    <Select label="Finals Points" value={knockoutPts} onChange={(e) => setKnockoutPts(e.target.value)}
                      options={[{value:'11',label:'11 points'},{value:'15',label:'15 points'},{value:'21',label:'21 points'}]} />
                    <Select label="Finals Sets" value={knockoutNumSets} onChange={(e) => setKnockoutNumSets(e.target.value)}
                      options={[
                        { value: '1', label: 'Single set' },
                        { value: '2', label: 'Best of 2 + tiebreaker' },
                        { value: '3', label: 'Best of 3' },
                        { value: '5', label: 'Best of 5' },
                      ]} />
                    <Select label="Finals Deuce" value={knockoutDeuce} onChange={(e) => setKnockoutDeuce(e.target.value as DeuceRule)}
                      options={[{value:'standard',label:'Standard (2pt lead, cap 30)'},{value:'no_deuce',label:'No deuce'}]} />
                    {showKnockoutKillGame && (
                      <Select label="Finals Tiebreaker" value={knockoutKillGamePts} onChange={(e) => setKnockoutKillGamePts(e.target.value)}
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
                  <p className="mt-2 text-xs text-amber-800">The knockout bracket already exists. Plate changes apply the next time it is generated (use Reset Finals on the Knockout page).</p>
                )}
              </div>
            </Card>
          )}
        </>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-700/70 dark:bg-slate-900/76">
        <div className="flex items-center gap-4 flex-wrap">
          <Button onClick={handleSave}>Save Settings</Button>
          <Button variant="secondary" onClick={handleSaveAndGoToRegistration}>Go to Registration →</Button>
          <Button variant="ghost" onClick={() => setShowSaveTemplate(true)}>
            <BookmarkPlus size={16} /> Save as Template
          </Button>
        </div>
      </div>

      <Modal isOpen={showSaveTemplate} onClose={() => setShowSaveTemplate(false)} title="📋 Save as Template" size="sm">
        <div className="space-y-4">
          <Input label="Template Name" value={templateName} onChange={(e) => setTemplateName(e.target.value)} placeholder="e.g. My Custom Format" required autoFocus />
          <Input label="Description (optional)" value={templateDesc} onChange={(e) => setTemplateDesc(e.target.value)} placeholder="Brief description of the format" />
          <div className="text-xs text-slate-500 dark:text-slate-400 p-3 bg-slate-50 dark:bg-slate-700/50 rounded-lg">
            Settings: {pts}pts · {numSets === '1' ? '1 set' : numSets === '2' && allowMatchDraws ? '2 games, draws allowed' : `Best of ${numSets}`} · {deuce === 'standard' ? 'Standard deuce' : 'No deuce'} · {courts} courts · {numGroups === '0' ? 'Auto groups' : `${numGroups} groups`}
            {showKillGame && ` · Tiebreaker ${killGamePts}pts`}
            {showKnockoutSettings && ` · Finals ${knockoutPts}pts ${knockoutDeuce === 'standard' ? 'with deuce' : 'no deuce'}`}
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
    </div>
  );
}

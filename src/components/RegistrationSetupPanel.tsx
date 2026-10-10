import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarClock, CheckCircle, CircleAlert, Grid3X3, Settings, Swords, Trophy, Users } from 'lucide-react';
import { Card, CardHeader } from './common/Card';
import { Button } from './common/Button';
import { Select } from './common/Select';
import { Badge } from './common/Badge';
import { Tournament, TournamentFormat, KnockoutFormat, DeuceRule, FORMAT_META } from '../types';
import { formatDateRange } from '../utils/formatters';
import { useTournamentStore } from '../stores/tournamentStore';
import { useCourtStore } from '../stores/courtStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { useToastStore } from '../stores/toastStore';
import { usePermissions } from '../hooks/usePermissions';
import { reconcileChildTournaments } from '../utils/tournamentActions';
import { RegistrationWindowEditor } from './RegistrationWindowEditor';
import { RegistrationContentEditor } from './RegistrationContentEditor';

interface RegistrationSetupPanelProps {
  tournament: Tournament;
  totalPairs: number;
  checkedInCount?: number;
  categoryCount?: number;
  readyCategoryCount?: number;
}

const formatOptions = (Object.keys(FORMAT_META) as TournamentFormat[]).map((format) => ({
  value: format,
  label: FORMAT_META[format].label,
}));

const pointOptions = [
  { value: '11', label: '11 points' },
  { value: '15', label: '15 points' },
  { value: '21', label: '21 points' },
];

const setOptions = [
  { value: '1', label: 'Single set' },
  { value: '2', label: 'Best of 2 games + tiebreaker' },
  { value: '3', label: 'Best of 3' },
  { value: '5', label: 'Best of 5' },
];

const deuceOptions = [
  { value: 'standard', label: 'Standard deuce' },
  { value: 'no_deuce', label: 'No deuce' },
];

const groupOptions = [
  { value: '0', label: 'Auto groups' },
  { value: '1', label: '1 group' },
  { value: '2', label: '2 groups' },
  { value: '3', label: '3 groups' },
  { value: '4', label: '4 groups' },
  { value: '5', label: '5 groups' },
  { value: '6', label: '6 groups' },
];

const advancerOptions = [
  { value: '1', label: '1 team per group' },
  { value: '2', label: '2 teams per group' },
];

const knockoutOptions = [
  { value: 'bracket', label: 'Bracket' },
  { value: 'round_robin_points', label: 'Round-robin playoff' },
];

const courtOptions = Array.from({ length: 12 }, (_, index) => ({
  value: String(index + 1),
  label: `${index + 1} court${index === 0 ? '' : 's'}`,
}));

function usesGroupToKnockout(format: TournamentFormat): boolean {
  return format !== 'round_robin' && format !== 'single_elimination' && format !== 'swiss_ladder';
}

function setupCanBeEdited(tournament: Tournament, relatedGroupCount: number, relatedMatchCount: number): boolean {
  return (tournament.status === 'setup' || tournament.status === 'registration')
    && relatedGroupCount === 0
    && relatedMatchCount === 0;
}

export function RegistrationSetupPanel({
  tournament,
  totalPairs,
  checkedInCount = 0,
  categoryCount,
  readyCategoryCount,
}: RegistrationSetupPanelProps) {
  const navigate = useNavigate();
  const updateTournament = useTournamentStore((s) => s.updateTournament);
  const getChildTournaments = useTournamentStore((s) => s.getChildTournaments);
  const { getCourtsByTournament, createCourts, deleteCourtsByTournament, updateCourtName } = useCourtStore();
  const groups = useGroupStore((s) => s.groups);
  const matches = useMatchStore((s) => s.matches);
  const addToast = useToastStore((s) => s.addToast);
  const { canEditSettings } = usePermissions();

  const children = tournament.tournyStyleEnabled ? getChildTournaments(tournament.id) : [];
  const relatedTournamentIds = new Set([tournament.id, ...children.map((child) => child.id)]);
  const relatedGroupCount = Object.values(groups).filter((group) => relatedTournamentIds.has(group.tournamentId)).length;
  const relatedMatchCount = Object.values(matches).filter((match) => relatedTournamentIds.has(match.tournamentId)).length;
  const editable = canEditSettings && setupCanBeEdited(tournament, relatedGroupCount, relatedMatchCount);
  const courts = getCourtsByTournament(tournament.id);
  const existingCourtCount = Math.max(1, tournament.numberOfCourts || courts.length || 1);

  const [editing, setEditing] = useState(false);
  const [format, setFormat] = useState<TournamentFormat>(tournament.format || 'pool_to_bracket');
  const [pointsPerSet, setPointsPerSet] = useState(String(tournament.settings.pointsPerSet));
  const [numberOfSets, setNumberOfSets] = useState(String(tournament.settings.numberOfSets));
  const [deuceRule, setDeuceRule] = useState<DeuceRule>(tournament.settings.deuceRule);
  const [courtCount, setCourtCount] = useState(String(existingCourtCount));
  const [groupCount, setGroupCount] = useState(String(tournament.settings.numberOfGroups || 0));
  const [advancers, setAdvancers] = useState(String(tournament.settings.pairsAdvancingPerGroup || 1));
  const [knockoutFormat, setKnockoutFormat] = useState<KnockoutFormat>(tournament.settings.knockoutFormat || 'bracket');

  const resetDraftFromTournament = () => {
    setFormat(tournament.format || 'pool_to_bracket');
    setPointsPerSet(String(tournament.settings.pointsPerSet));
    setNumberOfSets(String(tournament.settings.numberOfSets));
    setDeuceRule(tournament.settings.deuceRule);
    setCourtCount(String(existingCourtCount));
    setGroupCount(String(tournament.settings.numberOfGroups || 0));
    setAdvancers(String(tournament.settings.pairsAdvancingPerGroup || 1));
    setKnockoutFormat(tournament.settings.knockoutFormat || 'bracket');
  };

  const handleStartEditing = () => {
    resetDraftFromTournament();
    setEditing(true);
  };

  const handleCancelEditing = () => {
    resetDraftFromTournament();
    setEditing(false);
  };

  const selectedFormatMeta = FORMAT_META[format];
  const savedFormatMeta = FORMAT_META[tournament.format || 'pool_to_bracket'];
  const scheduleLabel = formatDateRange(tournament.startsAt, tournament.endsAt, tournament.date) || tournament.date;
  const teamReadinessTarget = tournament.format === 'single_elimination' ? 2 : 4;
  const teamsReady = categoryCount ? (readyCategoryCount || 0) > 0 : totalPairs >= teamReadinessTarget;
  const showQualifierSettings = usesGroupToKnockout(format);

  const buildCourtNames = (count: number): string[] => {
    const current = getCourtsByTournament(tournament.id);
    return Array.from({ length: count }, (_, index) => current[index]?.name || `Court ${index + 1}`);
  };

  const syncCourts = (count: number, names: string[]) => {
    const current = getCourtsByTournament(tournament.id);
    if (current.length !== count) {
      deleteCourtsByTournament(tournament.id);
      createCourts(tournament.id, count, names);
      return;
    }

    current.forEach((court, index) => {
      const nextName = names[index];
      if (nextName && court.name !== nextName) {
        updateCourtName(court.id, nextName);
      }
    });
  };

  const handleSave = () => {
    const parsedCourtCount = Math.max(1, parseInt(courtCount) || existingCourtCount);
    const courtNames = buildCourtNames(parsedCourtCount);
    const nextSettings = {
      ...tournament.settings,
      pointsPerSet: parseInt(pointsPerSet) || tournament.settings.pointsPerSet,
      numberOfSets: parseInt(numberOfSets) || tournament.settings.numberOfSets,
      deuceRule,
      pairsAdvancingPerGroup: parseInt(advancers) || 1,
      numberOfGroups: parseInt(groupCount) || 0,
      knockoutFormat,
      thirdPlacePlayoff: true,
      killGamePoints: numberOfSets === '2' ? (tournament.settings.killGamePoints || 3) : undefined,
    };

    updateTournament(tournament.id, {
      format,
      numberOfCourts: parsedCourtCount,
      settings: nextSettings,
    });

    syncCourts(parsedCourtCount, courtNames);

    if (tournament.tournyStyleEnabled && tournament.tournyStyleCategories?.length) {
      reconcileChildTournaments(tournament.id, tournament.tournyStyleCategories, courtNames);
    }

    addToast({ type: 'success', message: 'Setup updated' });
    setEditing(false);
  };

  const readinessItems = [
    {
      label: 'Format',
      value: savedFormatMeta?.label || 'Pool Play -> Bracket',
      detail: `${tournament.settings.pointsPerSet} pts, ${tournament.settings.numberOfSets === 1 ? '1 set' : `best of ${tournament.settings.numberOfSets}`}`,
      icon: Trophy,
      ready: true,
    },
    {
      label: 'Courts',
      value: `${existingCourtCount} court${existingCourtCount === 1 ? '' : 's'}`,
      detail: scheduleLabel,
      icon: CalendarClock,
      ready: true,
    },
    {
      label: categoryCount ? 'Categories' : 'Teams',
      value: categoryCount ? `${categoryCount} categor${categoryCount === 1 ? 'y' : 'ies'}` : `${totalPairs} team${totalPairs === 1 ? '' : 's'}`,
      detail: categoryCount
        ? `${readyCategoryCount || 0}/${categoryCount} ready for groups`
        : `${checkedInCount}/${totalPairs} checked in`,
      icon: Users,
      ready: teamsReady,
    },
    {
      label: 'Next step',
      value: relatedGroupCount > 0 ? 'Groups generated' : 'Generate groups',
      detail: relatedGroupCount > 0 ? `${relatedGroupCount} group${relatedGroupCount === 1 ? '' : 's'} active` : 'Available after teams are ready',
      icon: Grid3X3,
      ready: relatedGroupCount > 0,
    },
  ];

  return (
    <Card className="border-primary-100/80 bg-white/84 dark:border-primary-900/30 dark:bg-slate-900/78">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
        <CardHeader
          title="Setup & Teams"
          subtitle="Review the tournament structure while registering teams so the format, rules, and readiness stay visible from the start."
        />
        <div className="flex flex-wrap gap-2">
          {editable && !editing && (
            <Button variant="secondary" size="sm" onClick={handleStartEditing}>
              <Settings size={14} /> Edit setup
            </Button>
          )}
          {canEditSettings && (
            <Button variant="ghost" size="sm" onClick={() => navigate(`/tournament/${tournament.id}/setup`)}>
              Full settings
            </Button>
          )}
        </div>
      </div>

      <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {readinessItems.map((item) => (
          <div key={item.label} className="rounded-2xl border border-slate-100 bg-slate-50/75 p-3 dark:border-slate-700 dark:bg-slate-800/45">
            <div className="flex items-start gap-3">
              <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${item.ready ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/35 dark:text-primary-300' : 'bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300'}`}>
                <item.icon size={16} />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">{item.label}</p>
                  {item.ready ? <CheckCircle size={12} className="text-emerald-500" /> : <CircleAlert size={12} className="text-amber-500" />}
                </div>
                <p className="mt-1 truncate text-sm font-bold text-slate-900 dark:text-slate-100">{item.value}</p>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{item.detail}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {canEditSettings && (
        <div className="mt-4">
          <RegistrationWindowEditor tournamentId={tournament.parentTournamentId || tournament.id} />
          <div className="mt-4">
            <RegistrationContentEditor tournamentId={tournament.parentTournamentId || tournament.id} />
          </div>
        </div>
      )}

      {!editable && (
        <div className="mt-4 rounded-2xl border border-slate-100 bg-slate-50/75 p-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800/45 dark:text-slate-300">
          {canEditSettings
            ? 'Setup edits lock once groups or matches exist. Use Full settings for deeper review or admin maintenance.'
            : 'Setup is read-only for your role. Owners and admins can adjust tournament settings before groups are generated.'}
        </div>
      )}

      {editing && (
        <div className="mt-5 rounded-2xl border border-primary-100 bg-primary-50/45 p-4 dark:border-primary-900/35 dark:bg-primary-900/12">
          <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">Core setup</h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">These settings are safe to change before groups or matches have been generated.</p>
            </div>
            <Badge variant="info">3rd place always awarded</Badge>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Select label="Tournament Format" value={format} onChange={(e) => setFormat(e.target.value as TournamentFormat)} options={formatOptions} />
            <Select label="Courts" value={courtCount} onChange={(e) => setCourtCount(e.target.value)} options={courtOptions} />
            <Select label="Points per Set" value={pointsPerSet} onChange={(e) => setPointsPerSet(e.target.value)} options={pointOptions} />
            <Select label="Sets per Match" value={numberOfSets} onChange={(e) => setNumberOfSets(e.target.value)} options={setOptions} />
            <Select label="Deuce Rule" value={deuceRule} onChange={(e) => setDeuceRule(e.target.value as DeuceRule)} options={deuceOptions} />
            {showQualifierSettings ? (
              <>
                <Select label="Groups" value={groupCount} onChange={(e) => setGroupCount(e.target.value)} options={groupOptions} />
                <Select label="Teams Advancing" value={advancers} onChange={(e) => setAdvancers(e.target.value)} options={advancerOptions} />
                <Select label="Playoff Format" value={knockoutFormat} onChange={(e) => setKnockoutFormat(e.target.value as KnockoutFormat)} options={knockoutOptions} />
              </>
            ) : (
              <div className="rounded-xl border border-slate-200 bg-white/75 p-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300 lg:col-span-1">
                <div className="flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-100">
                  <Swords size={15} className="text-primary-600 dark:text-primary-300" />
                  {selectedFormatMeta.label}
                </div>
                <p className="mt-1 text-xs leading-relaxed text-slate-500 dark:text-slate-400">{selectedFormatMeta.description}</p>
              </div>
            )}
          </div>

          {tournament.tournyStyleEnabled && (
            <div className="mt-4 rounded-xl border border-slate-200 bg-white/75 p-3 text-sm text-slate-600 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300">
              Categories are managed in Full settings so existing category lanes and registrations stay consistent.
            </div>
          )}

          <div className="mt-5 flex flex-wrap gap-3">
            <Button onClick={handleSave}>Save setup</Button>
            <Button variant="ghost" onClick={handleCancelEditing}>Cancel</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

import { useParams, useNavigate } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { useCourtStore } from '../stores/courtStore';
import { useTemplateStore } from '../stores/templateStore';
import { useToastStore } from '../stores/toastStore';
import { Card, CardHeader } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { Select } from '../components/common/Select';
import { Modal } from '../components/common/Modal';
import { BookmarkPlus, ShieldAlert } from 'lucide-react';
import { useState, useEffect } from 'react';
import { KnockoutFormat, TOURNAMENT_TYPES, CategoryConfig, ALL_CATEGORIES, buildDefaultCategories } from '../types';
import { usePermissions } from '../hooks/usePermissions';
import { ConfirmDialog } from '../components/common/ConfirmDialog';

export function TournamentSetupPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { canEditSettings } = usePermissions();
  const tournament = useTournamentStore((s) => id ? s.tournaments[id] : undefined);
  const updateTournament = useTournamentStore((s) => s.updateTournament);
  const setStatus = useTournamentStore((s) => s.setTournamentStatus);
  const createChildTournaments = useTournamentStore((s) => s.createChildTournaments);
  const deleteChildTournaments = useTournamentStore((s) => s.deleteChildTournaments);
  const syncChildSettings = useTournamentStore((s) => s.syncChildSettings);
  const { createCourts, getCourtsByTournament, deleteCourtsByTournament, updateCourtName } = useCourtStore();
  const { addTemplate } = useTemplateStore();
  const addToast = useToastStore((s) => s.addToast);

  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [venue, setVenue] = useState('');
  const [courts, setCourts] = useState('2');
  const [pts, setPts] = useState('21');
  const [numSets, setNumSets] = useState('3');
  const [deuce, setDeuce] = useState('standard');
  const [thirdPlace, setThirdPlace] = useState(true);
  const [numGroups, setNumGroups] = useState('0');
  const [courtNamesInput, setCourtNamesInput] = useState('');
  const [pairsAdvancing, setPairsAdvancing] = useState('1');
  const [killGamePts, setKillGamePts] = useState('3');
  const [knockoutFormat, setKnockoutFormat] = useState<KnockoutFormat>('bracket');
  const [tournamentType, setTournamentType] = useState('');
  const [customType, setCustomType] = useState('');
  const [showSaveTemplate, setShowSaveTemplate] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [templateDesc, setTemplateDesc] = useState('');

  // ── Tourny Style state ──
  const [tournyStyleEnabled, setTournyStyleEnabled] = useState(false);
  const [categories, setCategories] = useState<CategoryConfig[]>(buildDefaultCategories());
  const [showDisableTournyConfirm, setShowDisableTournyConfirm] = useState(false);

  useEffect(() => {
    if (!tournament) return;
    setName(tournament.name); setDate(tournament.date); setVenue(tournament.venue);
    setCourts(String(tournament.numberOfCourts)); setPts(String(tournament.settings.pointsPerSet));
    setNumSets(String(tournament.settings.numberOfSets)); setDeuce(tournament.settings.deuceRule);
    setThirdPlace(tournament.settings.thirdPlacePlayoff);
    setNumGroups(String(tournament.settings.numberOfGroups || 0));
    setPairsAdvancing(String(tournament.settings.pairsAdvancingPerGroup || 1));
    setKillGamePts(String(tournament.settings.killGamePoints || 3));
    setKnockoutFormat(tournament.settings.knockoutFormat || 'bracket');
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
    // Tourny Style
    setTournyStyleEnabled(!!tournament.tournyStyleEnabled);
    if (tournament.tournyStyleCategories?.length) {
      setCategories(tournament.tournyStyleCategories);
    }
  }, [tournament, getCourtsByTournament]);

  if (!tournament || !id) return null;

  // Only admins can access tournament settings
  if (!canEditSettings) {
    return (
      <div className="flex flex-col items-center justify-center py-20 text-center">
        <ShieldAlert size={48} className="text-slate-300 dark:text-slate-600 mb-4" />
        <h2 className="text-xl font-bold text-slate-800 dark:text-slate-200 mb-2">Access Denied</h2>
        <p className="text-slate-500 dark:text-slate-400 mb-4">Only admins can modify tournament settings.</p>
        <Button onClick={() => navigate(`/tournament/${id}`)}>Go to Dashboard</Button>
      </div>
    );
  }

  const showKillGame = numSets === '2';

  const buildCourtNames = (count: number) => {
    const parsed = courtNamesInput
      .split(/[\n,]/)
      .map((x) => x.trim())
      .filter(Boolean);
    return Array.from({ length: count }, (_, i) => parsed[i] || `Court ${i + 1}`);
  };

  const handleSave = () => {
    const killGamePoints = showKillGame ? parseInt(killGamePts) || 3 : undefined;
    const courtCount = Math.max(1, parseInt(courts) || 1);
    const targetCourtNames = buildCourtNames(courtCount);
    const resolvedType = tournamentType === 'custom' ? customType.trim() : tournamentType;
    updateTournament(id, { name, date, venue, numberOfCourts: courtCount, tournamentType: resolvedType || undefined,
      settings: {
        pointsPerSet: parseInt(pts),
        numberOfSets: parseInt(numSets),
        deuceRule: deuce as any,
        pairsAdvancingPerGroup: parseInt(pairsAdvancing) || 1,
        thirdPlacePlayoff: thirdPlace,
        numberOfGroups: parseInt(numGroups) || 0,
        killGamePoints,
        knockoutFormat,
      } });
    const ex = getCourtsByTournament(id);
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
    if (tournament.status === 'setup') setStatus(id, 'registration');

    // ── Tourny Style: create/sync children ──
    if (tournyStyleEnabled) {
      const activeCount = categories.filter(c => c.isActive).length;
      if (activeCount > 0) {
        if (tournament.childTournamentIds?.length) {
          // Children exist — sync settings and update parent categories
          updateTournament(id, { tournyStyleEnabled: true, tournyStyleCategories: categories });
          syncChildSettings(id);
        } else {
          // First time — create child tournaments
          updateTournament(id, { tournyStyleEnabled: true, tournyStyleCategories: categories });
          const courtNames = buildCourtNames(courtCount);
          const childIds = createChildTournaments(id, categories);
          // Copy courts to each child
          for (const childId of childIds) {
            createCourts(childId, courtCount, courtNames);
          }
        }
      }
    } else if (!tournyStyleEnabled && tournament.tournyStyleEnabled) {
      // Tourny Style was just disabled — handled by the confirm dialog
    }

    addToast({ type: 'success', message: '✅ Tournament settings saved' });
  };

  const handleSaveTemplate = () => {
    if (!templateName.trim()) return;
    const killGamePoints = showKillGame ? parseInt(killGamePts) || 3 : undefined;
    addTemplate({
      id: `custom-${Date.now()}`,
      name: templateName.trim(),
      description: templateDesc.trim() || `${pts}pts, ${numSets === '1' ? '1 set' : `Best of ${numSets}`}, ${courts} courts`,
      isBuiltIn: false,
      icon: '📋',
      settings: {
        pointsPerSet: parseInt(pts),
        numberOfSets: parseInt(numSets),
        deuceRule: deuce as any,
        pairsAdvancingPerGroup: parseInt(pairsAdvancing) || 1,
        thirdPlacePlayoff: thirdPlace,
        numberOfGroups: parseInt(numGroups) || 0,
        killGamePoints,
        knockoutFormat,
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
    <div className="space-y-6">
      <div><h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">⚙️ Tournament Settings</h2>
        <p className="text-slate-500 dark:text-slate-400 mt-1">Configure your tournament details and rules</p></div>
      <Card>
        <CardHeader title="General Information" />
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2"><Input label="Tournament Name" value={name} onChange={(e) => setName(e.target.value)} required /></div>
          <Input label="Date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          <Input label="Venue" value={venue} onChange={(e) => setVenue(e.target.value)} placeholder="e.g. City Sports Hall" />
          <Input label="Number of Courts" type="number" min="1" max="10" value={courts} onChange={(e) => setCourts(e.target.value)} />
          <div className="sm:col-span-2">
            <Input
              label="Court Names (comma separated)"
              value={courtNamesInput}
              onChange={(e) => setCourtNamesInput(e.target.value)}
              placeholder="e.g. Court 7, Court 8, Center Court"
            />
          </div>
          <Select label="Number of Groups" value={numGroups} onChange={(e) => setNumGroups(e.target.value)}
            options={[
              {value:'0',label:'Auto (recommended)'},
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
          <div className="sm:col-span-2">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Tournament Type</label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {TOURNAMENT_TYPES.map(tt => (
                <button
                  key={tt.value}
                  type="button"
                  onClick={() => { setTournamentType(tt.value); setCustomType(''); }}
                  className={`flex flex-col items-center gap-1 p-3 rounded-xl border-2 transition-all text-center ${
                    tournamentType === tt.value
                      ? 'border-primary-400 dark:border-primary-500 bg-primary-50 dark:bg-primary-900/30 ring-2 ring-primary-200 dark:ring-primary-800'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
                  }`}
                >
                  <span className="text-xl">{tt.emoji}</span>
                  <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">{tt.label}</span>
                  <span className="text-[10px] text-slate-400 dark:text-slate-500 leading-tight">{tt.description}</span>
                </button>
              ))}
              <button
                type="button"
                onClick={() => setTournamentType('custom')}
                className={`flex flex-col items-center gap-1 p-3 rounded-xl border-2 transition-all text-center ${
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

      {/* ═══ Tourny Style (Categories) ═══ */}
      <Card>
        <CardHeader title="🏸 Tourny Style" subtitle="Run multiple categories (e.g. Starter Men's, Beginner+ Mixed, Intermediate)" />
        <label className="flex items-center gap-2.5 cursor-pointer mb-4">
          <input
            type="checkbox"
            checked={tournyStyleEnabled}
            onChange={(e) => {
              if (!e.target.checked && tournament.childTournamentIds?.length) {
                setShowDisableTournyConfirm(true);
              } else {
                setTournyStyleEnabled(e.target.checked);
              }
            }}
            className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-primary-600 focus:ring-primary-500 dark:bg-slate-700"
          />
          <span className="text-sm font-medium text-slate-700 dark:text-slate-300">Enable Tourny Style</span>
          {tournyStyleEnabled && (
            <span className="text-xs text-primary-500 dark:text-primary-400 font-semibold">
              {categories.filter(c => c.isActive).length} of {categories.length} categories active
            </span>
          )}
        </label>

        {tournyStyleEnabled && (
          <div className="space-y-4">
            {/* Starter Row */}
            <div>
              <h4 className="text-sm font-semibold text-green-600 dark:text-green-400 mb-2">🟢 Starter</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {categories.filter(c => c.skillTier === 'starter').map(cat => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategories(prev => prev.map(c => c.id === cat.id ? { ...c, isActive: !c.isActive } : c))}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border-2 transition-all text-left ${
                      cat.isActive
                        ? 'border-green-400 dark:border-green-600 bg-green-50 dark:bg-green-900/20 ring-1 ring-green-200 dark:ring-green-800'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 opacity-60'
                    }`}
                  >
                    <span className="text-lg">{cat.emoji}</span>
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 block truncate">
                        {cat.eventType === 'mens_doubles' ? "Men's Doubles" : cat.eventType === 'mixed_doubles' ? "Mixed Doubles" : "Women's Doubles"}
                      </span>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500">{cat.isActive ? '✓ Active' : 'Tap to enable'}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Beginner Plus Row */}
            <div>
              <h4 className="text-sm font-semibold text-blue-600 dark:text-blue-400 mb-2">🔵 Beginner+</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {categories.filter(c => c.skillTier === 'beginner_plus').map(cat => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategories(prev => prev.map(c => c.id === cat.id ? { ...c, isActive: !c.isActive } : c))}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border-2 transition-all text-left ${
                      cat.isActive
                        ? 'border-blue-400 dark:border-blue-600 bg-blue-50 dark:bg-blue-900/20 ring-1 ring-blue-200 dark:ring-blue-800'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 opacity-60'
                    }`}
                  >
                    <span className="text-lg">{cat.emoji}</span>
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 block truncate">
                        {cat.eventType === 'mens_doubles' ? "Men's Doubles" : cat.eventType === 'mixed_doubles' ? "Mixed Doubles" : "Women's Doubles"}
                      </span>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500">{cat.isActive ? '✓ Active' : 'Tap to enable'}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {/* Intermediate Row */}
            <div>
              <h4 className="text-sm font-semibold text-amber-600 dark:text-amber-400 mb-2">🟡 Intermediate</h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {categories.filter(c => c.skillTier === 'intermediate').map(cat => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setCategories(prev => prev.map(c => c.id === cat.id ? { ...c, isActive: !c.isActive } : c))}
                    className={`flex items-center gap-2.5 p-3 rounded-xl border-2 transition-all text-left ${
                      cat.isActive
                        ? 'border-amber-400 dark:border-amber-600 bg-amber-50 dark:bg-amber-900/20 ring-1 ring-amber-200 dark:ring-amber-800'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600 opacity-60'
                    }`}
                  >
                    <span className="text-lg">{cat.emoji}</span>
                    <div className="min-w-0">
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200 block truncate">
                        {cat.eventType === 'mens_doubles' ? "Men's Doubles" : cat.eventType === 'mixed_doubles' ? "Mixed Doubles" : "Women's Doubles"}
                      </span>
                      <span className="text-[10px] text-slate-400 dark:text-slate-500">{cat.isActive ? '✓ Active' : 'Tap to enable'}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>

            {categories.filter(c => c.isActive).length === 0 && (
              <p className="text-xs text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-900/20 p-2.5 rounded-lg">
                Select at least one category to use Tourny Style.
              </p>
            )}

            <div className="text-xs text-slate-400 dark:text-slate-500 p-2.5 bg-slate-50 dark:bg-slate-700/50 rounded-lg">
              Each active category runs its own complete tournament: registration → groups → knockout → winner. All categories share the same match rules and courts.
            </div>
          </div>
        )}
      </Card>

      <Card>
        <CardHeader title="🏸 Match Rules" subtitle="Configure scoring and game format" />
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
          <Select label="Deuce Rule" value={deuce} onChange={(e) => setDeuce(e.target.value)}
            options={[{value:'standard',label:'Standard (2pt lead, cap 30)'},{value:'no_deuce',label:'No deuce'}]} />
        </div>

        {/* Kill Game Settings */}
        {showKillGame && (
          <div className="mt-4 p-4 rounded-xl border-2 border-orange-200 dark:border-orange-800/50 bg-gradient-to-r from-orange-50 dark:from-orange-900/20 to-red-50 dark:to-red-900/10">
            <div className="flex items-center gap-2 mb-3">
              <span className="text-lg">🔥</span>
              <h4 className="font-semibold text-slate-800 dark:text-slate-200">Kill Game (3rd Set Tiebreaker)</h4>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-3">
              When sets are tied 1-1, a kill game decides the winner. First team to reach the kill game points wins!
            </p>
            <div className="w-40">
              <Select label="Kill Game Points" value={killGamePts} onChange={(e) => setKillGamePts(e.target.value)}
                options={[{value:'3',label:'3 points'},{value:'5',label:'5 points'},{value:'7',label:'7 points'},{value:'11',label:'11 points'}]} />
            </div>
          </div>
        )}

        <label className="flex items-center gap-2.5 mt-4 cursor-pointer">
          <input type="checkbox" checked={thirdPlace} onChange={(e) => setThirdPlace(e.target.checked)}
            className="w-4 h-4 rounded border-slate-300 dark:border-slate-600 text-primary-600 focus:ring-primary-500 dark:bg-slate-700" />
          <span className="text-sm text-slate-700 dark:text-slate-300">Include 3rd place playoff</span>
        </label>
      </Card>

      <Card>
        <CardHeader title="🏆 Knockout Format" subtitle="How the knockout stage is played" />
        <div className="grid gap-4 sm:grid-cols-2">
          <Select label="Teams Advancing Per Group" value={pairsAdvancing} onChange={(e) => {
            const val = e.target.value;
            setPairsAdvancing(val);
            if (val === '2') setKnockoutFormat('bracket');
          }}
            options={[
              {value:'1',label:'1 team (group winner only)'},
              {value:'2',label:'2 teams (Top 2 per group)'},
            ]} />
          <Select label="Knockout Format" value={knockoutFormat} onChange={(e) => setKnockoutFormat(e.target.value as KnockoutFormat)}
            disabled={pairsAdvancing === '2'}
            options={[
              {value:'bracket',label: pairsAdvancing === '2' ? 'Super 8 Bracket (QF → SF → Final)' : 'Bracket (Semis + Final)'},
              {value:'round_robin_points',label:'Round-Robin (Total Points)'},
            ]} />
        </div>
        <div className="mt-3 p-3 rounded-lg bg-slate-50 dark:bg-slate-700/50 text-xs text-slate-500 dark:text-slate-400">
          {pairsAdvancing === '2' ? (
            <span>🏆 <strong>Super 8 format:</strong> Top 2 from each group advance. Quarter-finals → Semi-finals → Final. Group winners face runners-up from different groups.</span>
          ) : knockoutFormat === 'bracket' ? (
            <span>⚔️ <strong>Bracket mode:</strong> Group winners play in a bracket (semis → final). With 4 groups: Court A vs Court C, Court B vs Court D.</span>
          ) : (
            <span>🎯 <strong>Round-Robin mode:</strong> All group winners play each other once. Team with the highest total points scored wins the tournament!</span>
          )}
        </div>
      </Card>

      <div className="flex items-center gap-4 flex-wrap">
        <Button onClick={handleSave}>Save Settings</Button>
        <Button variant="secondary" onClick={() => navigate(`/tournament/${id}/registration`)}>Go to Registration →</Button>
        <Button variant="ghost" onClick={() => setShowSaveTemplate(true)}>
          <BookmarkPlus size={16} /> Save as Template
        </Button>
      </div>

      <Modal isOpen={showSaveTemplate} onClose={() => setShowSaveTemplate(false)} title="📋 Save as Template" size="sm">
        <div className="space-y-4">
          <Input label="Template Name" value={templateName} onChange={(e) => setTemplateName(e.target.value)} placeholder="e.g. My Custom Format" required autoFocus />
          <Input label="Description (optional)" value={templateDesc} onChange={(e) => setTemplateDesc(e.target.value)} placeholder="Brief description of the format" />
          <div className="text-xs text-slate-500 dark:text-slate-400 p-3 bg-slate-50 dark:bg-slate-700/50 rounded-lg">
            Settings: {pts}pts · {numSets === '1' ? '1 set' : `Best of ${numSets}`} · {deuce === 'standard' ? 'Standard deuce' : 'No deuce'} · {courts} courts · {numGroups === '0' ? 'Auto groups' : `${numGroups} groups`}
            {showKillGame && ` · Kill game ${killGamePts}pts`}
          </div>
          <div className="flex gap-3">
            <Button onClick={handleSaveTemplate} disabled={!templateName.trim()}>Save Template</Button>
            <Button variant="ghost" onClick={() => setShowSaveTemplate(false)}>Cancel</Button>
          </div>
        </div>
      </Modal>

      <ConfirmDialog
        isOpen={showDisableTournyConfirm}
        title="Disable Tourny Style?"
        message="This will delete all category sub-tournaments and their registered pairs, groups, and matches. This cannot be undone."
        confirmLabel="Disable & Delete"
        variant="danger"
        onConfirm={() => {
          deleteChildTournaments(id);
          setTournyStyleEnabled(false);
          setCategories(buildDefaultCategories());
          setShowDisableTournyConfirm(false);
          addToast({ type: 'success', message: 'Tourny Style disabled — categories removed' });
        }}
        onCancel={() => setShowDisableTournyConfirm(false)}
      />
    </div>
  );
}

import { useNavigate } from 'react-router-dom';
import { useTournamentStore } from '../stores/tournamentStore';
import { usePairStore } from '../stores/pairStore';
import { useTemplateStore } from '../stores/templateStore';
import { Button } from '../components/common/Button';
import { Card } from '../components/common/Card';
import { Badge } from '../components/common/Badge';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { ToastContainer } from '../components/common/Toast';
import { FloatingThemeToggle } from '../components/common/FloatingThemeToggle';
import { NotificationBell } from '../components/NotificationBell';
import { TournamentCardSkeleton } from '../components/common/Skeleton';
import { EmptyState } from '../components/common/EmptyState';
import shuttleSmashersLogo from '../assets/shuttle-smashers-logo.jpg';
import badmintonBg from '../assets/badminton-bg.jpg';
import organizerManjunath from '../assets/organizer-manjunath.png';
import organizerNadia from '../assets/organizer-nadia.jpg';
import { Plus, Trash2, Search, LayoutTemplate, Archive, LogOut, UserCircle, ShieldCheck, Copy, Crown, Code2, Phone, Mail, Layers, Trophy, Calendar, MapPin, Clock, Activity, Users, Sparkles, ArrowRight } from 'lucide-react';
import { useState, useRef } from 'react';
import { formatDate, formatDateRange, formatTournamentStatus, formatTournamentType } from '../utils/formatters';
import { deleteTournamentCascade } from '../utils/tournamentActions';
import { useToastStore } from '../stores/toastStore';
import { useAuth } from '../components/AuthProvider';
import { usePermissions } from '../hooks/usePermissions';
import { ROLE_PERMISSIONS } from '../types/auth';
import { APP_VERSION } from '../version';
import { TournamentStatus, TournamentTemplate, EventMode } from '../types';
import { useSyncStatus } from '../components/FirebaseSyncProvider';
import { VenueSearch } from '../components/VenueSearch';

export function HomePage() {
  const navigate = useNavigate();
  const { tournaments, createTournament, duplicateTournament } = useTournamentStore();
  const addToast = useToastStore((s) => s.addToast);
  const { getTemplates } = useTemplateStore();
  const templates = getTemplates();
  const { user, appUser, signOut, isConfigured } = useAuth();
  const { canCreateTournament, canDeleteTournament, canManageUsers } = usePermissions();
  const syncStatus = useSyncStatus();

  const [showCreate, setShowCreate] = useState(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [name, setName] = useState('');
  const [eventMode, setEventMode] = useState<EventMode>('shuttle_smashers');
  // Split date/time fields for the Tourny-style picker
  const today = new Date().toISOString().split('T')[0];
  const [startDate, setStartDate] = useState(today);
  const [startTime, setStartTime] = useState('09:00');
  const [endDate, setEndDate] = useState(today);
  const [endTime, setEndTime] = useState('17:00');
  const [venue, setVenue] = useState('');
  const [venueLat, setVenueLat] = useState<number | undefined>(undefined);
  const [venueLon, setVenueLon] = useState<number | undefined>(undefined);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<TournamentStatus | 'all'>('all');
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [selectedTemplate, setSelectedTemplate] = useState<TournamentTemplate | null>(null);

  // Track if we've ever had data (for skeleton display)
  const hasLoadedData = useRef(Object.keys(tournaments).length > 0);
  if (Object.keys(tournaments).length > 0) hasLoadedData.current = true;
  const showSkeletons = !hasLoadedData.current && syncStatus === 'syncing';

  const list = Object.values(tournaments)
    .filter(t => !t.parentTournamentId) // Hide child sub-tournaments (Tourny Style)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const filtered = list
    .filter(t => statusFilter === 'all' || t.status === statusFilter)
    .filter(t => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return t.name.toLowerCase().includes(q) || t.venue.toLowerCase().includes(q);
    });

  // ── At-a-glance stats ──
  const activeCount = list.filter(t => t.status === 'group_stage' || t.status === 'knockout').length;
  const upcomingCount = list.filter(t => t.status === 'setup' || t.status === 'registration').length;
  const completedCount = list.filter(t => t.status === 'completed').length;
  const allPairs = usePairStore((s) => s.pairs);
  const totalPlayers = Object.values(allPairs).length * 2;

  // Featured "happening now": prefer a live tournament; fallback to nearest upcoming
  const liveTournament = list.find(t => t.status === 'group_stage' || t.status === 'knockout');
  const nextUpcoming = list
    .filter(t => t.status === 'setup' || t.status === 'registration')
    .sort((a, b) => (a.startsAt || a.date).localeCompare(b.startsAt || b.date))[0];
  const featured = liveTournament || nextUpcoming;

  const handleCreate = () => {
    if (!name.trim()) return;
    const settings = selectedTemplate
      ? { ...selectedTemplate.settings }
      : { pointsPerSet: 21, numberOfSets: 3, deuceRule: 'standard' as const, pairsAdvancingPerGroup: 1, thirdPlacePlayoff: true };
    const numberOfCourts = selectedTemplate?.numberOfCourts || 2;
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
      numberOfCourts,
      settings,
      eventMode,
      format: eventMode === 'tourny_style' ? 'pool_to_bracket' : undefined,
    });
    addToast({ type: 'success', message: `Tournament "${name.trim()}" created` });
    // Reset
    setName(''); setVenue(''); setVenueLat(undefined); setVenueLon(undefined); setEventMode('shuttle_smashers');
    setStartDate(today); setEndDate(today); setStartTime('09:00'); setEndTime('17:00');
    navigate(`/tournament/${id}/setup`);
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
      addToast({ type: 'success', message: `✅ Tournament duplicated! Redirecting to setup...` });
      navigate(`/tournament/${newId}/setup`);
    }
  };

  const handleUseTemplate = (template: TournamentTemplate) => {
    setSelectedTemplate(template);
    setShowTemplates(false);
    setShowCreate(true);
  };

  const handleSignOut = async () => {
    await signOut();
    navigate('/login');
  };

  const roleInfo = appUser ? ROLE_PERMISSIONS[appUser.role] : null;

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

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 relative overflow-x-hidden">
      {/* ═══ Hero background — badminton photo, only top portion ═══ */}
      <div className="absolute inset-x-0 top-0 h-[520px] pointer-events-none overflow-hidden" aria-hidden>
        {/* Photo */}
        <img src={badmintonBg} alt="" className="absolute inset-0 h-full w-full object-cover" />
        {/* Light-mode overlay: bright wash so content reads dark text on light bg
            Dark-mode overlay: deep slate so the photo recedes and content reads */}
        <div className="absolute inset-0 bg-white/82 dark:bg-slate-950/78" />
        {/* Soft fade at the bottom into page background to blend hero into content */}
        <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-slate-50 dark:to-slate-950" />
        {/* Subtle dot-grid texture for tactile detail (very faint over the photo) */}
        <div
          className="absolute inset-0 opacity-[0.04] dark:opacity-[0.06]"
          style={{
            backgroundImage: 'radial-gradient(circle, currentColor 1px, transparent 1px)',
            backgroundSize: '24px 24px',
            color: 'rgb(15 23 42)',
          }}
        />
      </div>

      {/* ═══ Top bar: brand + user controls ═══ */}
      <header className="sticky top-0 z-30 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md border-b border-slate-200/60 dark:border-slate-800/80 safe-area-pt">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src={shuttleSmashersLogo}
              alt="Shuttle Smashers"
              className="w-10 h-10 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div className="min-w-0">
              <h1 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-tight truncate">Shuttle Smashers</h1>
              <p className="text-[10px] text-slate-500 dark:text-slate-400">Tournament Manager</p>
            </div>
          </div>

          {isConfigured && (appUser || user) && (
            <div className="flex items-center gap-1.5">
              <NotificationBell />
              <button
                onClick={() => navigate('/profile')}
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-white/70 dark:bg-slate-800/70 hover:bg-white dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors"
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
                  className="p-1.5 rounded-full bg-white/70 dark:bg-slate-800/70 hover:bg-white dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                  title="Manage Users"
                >
                  <ShieldCheck size={13} />
                </button>
              )}
              <button
                onClick={handleSignOut}
                className="p-1.5 rounded-full bg-white/70 dark:bg-slate-800/70 hover:bg-white dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                title="Sign out"
              >
                <LogOut size={13} />
              </button>
            </div>
          )}
        </div>
      </header>

      {/* ═══ Main content (single light flow with subtle hero gradient) ═══ */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10 relative">
        {/* Hero block — title + at-a-glance stats */}
        <div className="mb-6">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary-100/80 dark:bg-primary-900/30 text-primary-700 dark:text-primary-400 text-xs font-semibold mb-3 backdrop-blur-sm">
            <Sparkles size={12} /> Shuttle Smashers · Spring 2026
          </div>
          <h2 className="text-3xl sm:text-4xl font-black text-slate-900 dark:text-slate-100 tracking-tight">
            Shuttle Smashers Tournament
          </h2>
        </div>

        {/* Stats row */}
        {list.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
            <StatCard icon={Activity} label="Live now"     value={activeCount}   accent="emerald" />
            <StatCard icon={Calendar} label="Upcoming"     value={upcomingCount} accent="primary" />
            <StatCard icon={Trophy}   label="Completed"    value={completedCount} accent="amber" />
            <StatCard icon={Users}    label="Players"      value={totalPlayers}  accent="purple" />
          </div>
        )}

        {/* Featured tournament card */}
        {featured && !showCreate && !showTemplates && (
          <button
            onClick={() => navigate(`/tournament/${featured.id}`)}
            className="w-full text-left mb-8 group"
          >
            <div className="relative overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:border-primary-300 dark:hover:border-primary-600 hover:shadow-md transition-all p-5">
              <div className="flex items-start gap-4">
                <div className={`shrink-0 w-12 h-12 rounded-xl flex items-center justify-center ${liveTournament ? 'bg-emerald-100 text-emerald-600 dark:bg-emerald-900/40 dark:text-emerald-400' : 'bg-primary-100 text-primary-600 dark:bg-primary-900/40 dark:text-primary-400'}`}>
                  {liveTournament ? <Activity size={22} /> : <Calendar size={22} />}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap mb-1">
                    <span className={`text-[10px] font-bold uppercase tracking-wider ${liveTournament ? 'text-emerald-600 dark:text-emerald-400' : 'text-primary-600 dark:text-primary-400'}`}>
                      {liveTournament ? 'Happening now' : 'Up next'}
                    </span>
                    <Badge variant={featured.status === 'group_stage' ? 'warning' : featured.status === 'knockout' ? 'purple' : 'info'} size="sm">
                      {formatTournamentStatus(featured.status)}
                    </Badge>
                  </div>
                  <h3 className="font-bold text-base text-slate-900 dark:text-slate-100 truncate">{featured.name}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
                    {featured.venue ? `${featured.venue} · ` : ''}{formatDateRange(featured.startsAt, featured.endsAt, featured.date) || formatDate(featured.date)}
                  </p>
                </div>
                <ArrowRight size={18} className="shrink-0 text-slate-400 group-hover:text-primary-500 group-hover:translate-x-0.5 transition-all" />
              </div>
            </div>
          </button>
        )}

        <div>
        {/* Action Buttons */}
        {!showCreate && !showTemplates ? (
          <div className="flex flex-wrap justify-center gap-3 mb-6">
            {canCreateTournament && (
              <>
                <Button onClick={() => setShowCreate(true)} size="lg"><Plus size={20} /> Create Tournament</Button>
                <Button variant="secondary" onClick={() => setShowTemplates(true)} size="lg"><LayoutTemplate size={18} /> Use Template</Button>
              </>
            )}
            <button
              onClick={() => navigate('/leaderboard')}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-semibold text-sm shadow-sm transition-colors active:scale-[0.97]"
            >
              <Crown size={18} /> Hall of Fame
            </button>
            <Button variant="ghost" onClick={() => navigate('/archives')} size="lg"><Archive size={18} /> History</Button>
          </div>
        ) : showTemplates ? (
          <Card className="mb-6 animate-fadeIn">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">📋 Choose a Template</h2>
              <Button variant="ghost" size="sm" onClick={() => setShowTemplates(false)}>Cancel</Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              {templates.map(t => (
                <button key={t.id} onClick={() => handleUseTemplate(t)}
                  className="text-left p-4 rounded-xl border-2 border-slate-200 dark:border-slate-700 hover:border-primary-300 dark:hover:border-primary-600 bg-white dark:bg-slate-800 hover:bg-primary-50/50 dark:hover:bg-primary-900/20 transition-all group">
                  <div className="flex items-center gap-2 mb-1.5">
                    <span className="text-xl">{t.icon}</span>
                    <span className="font-semibold text-slate-900 dark:text-slate-100 group-hover:text-primary-700 dark:group-hover:text-primary-400">{t.name}</span>
                    {t.isBuiltIn && <Badge variant="default" size="sm">Built-in</Badge>}
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{t.description}</p>
                  <div className="mt-2 flex gap-2 text-xs text-slate-400 dark:text-slate-500">
                    <span>{t.settings.pointsPerSet}pts</span>
                    <span>·</span>
                    <span>{t.settings.numberOfSets === 1 ? '1 set' : `Best of ${t.settings.numberOfSets}`}</span>
                    <span>·</span>
                    <span>{t.numberOfCourts} courts</span>
                    <span>·</span>
                    <span>{t.settings.numberOfGroups} groups</span>
                  </div>
                </button>
              ))}
            </div>
            <div className="mt-4 text-center">
              <Button variant="ghost" onClick={() => { setShowTemplates(false); setShowCreate(true); }}>
                Or create from scratch →
              </Button>
            </div>
          </Card>
        ) : (
          <Card className="mb-6 animate-fadeIn">
            <div className="flex items-center justify-between mb-5">
              <div>
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">Create an event</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  {selectedTemplate ? `From template: ${selectedTemplate.name}` : "Configure once, run smoothly"}
                </p>
              </div>
              {selectedTemplate && (
                <Button variant="ghost" size="sm" onClick={() => setSelectedTemplate(null)}>Clear template</Button>
              )}
            </div>

            {/* Event name */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">What's the name of your event?</label>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Spring Championship 2026"
                className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 text-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-200 outline-none bg-white dark:bg-slate-900 dark:text-slate-100" autoFocus />
            </div>

            {/* Event mode picker */}
            <div className="mb-5">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">What type of event?</label>
              <div className="grid sm:grid-cols-2 gap-3">
                {([
                  { value: 'shuttle_smashers' as const, label: 'Shuttle Smashers', icon: Trophy, desc: 'One bracket — quick weekly game' },
                  { value: 'tourny_style' as const, label: 'Tourny Style', icon: Layers, desc: 'Multi-category event with skill tiers' },
                ]).map(opt => {
                  const selected = eventMode === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setEventMode(opt.value)}
                      className={`text-left p-4 rounded-xl border-2 transition-all ${
                        selected
                          ? 'border-primary-500 dark:border-primary-400 bg-primary-50 dark:bg-primary-900/20'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300 dark:hover:border-slate-600'
                      }`}
                    >
                      <div className="flex items-center gap-2.5 mb-1">
                        <span className={`flex items-center justify-center w-9 h-9 rounded-lg ${selected ? 'bg-primary-600 text-white' : 'bg-slate-100 dark:bg-slate-700 text-slate-500 dark:text-slate-400'}`}>
                          <opt.icon size={18} />
                        </span>
                        <span className={`font-semibold text-sm ${selected ? 'text-primary-700 dark:text-primary-300' : 'text-slate-800 dark:text-slate-200'}`}>{opt.label}</span>
                        {selected && <span className="ml-auto text-xs font-medium text-primary-600 dark:text-primary-400">Selected</span>}
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400 ml-11">{opt.desc}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Sport (locked for now) */}
            <div className="mb-4">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5">What sport will be played?</label>
              <div className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900/60 text-sm text-slate-700 dark:text-slate-300 flex items-center gap-2">
                <span>🏸</span> Badminton
                <span className="ml-auto text-[10px] text-slate-400">More sports coming soon</span>
              </div>
            </div>

            {/* Start date + time */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-3">
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"><Calendar size={12} className="inline mr-1" /> Starts</label>
                <div className="grid grid-cols-2 gap-2">
                  <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)}
                    className="px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 text-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-200 outline-none bg-white dark:bg-slate-900 dark:text-slate-100" />
                  <input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)}
                    className="px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 text-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-200 outline-none bg-white dark:bg-slate-900 dark:text-slate-100" />
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"><Clock size={12} className="inline mr-1" /> Ends</label>
                <div className="grid grid-cols-2 gap-2">
                  <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)}
                    className="px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 text-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-200 outline-none bg-white dark:bg-slate-900 dark:text-slate-100" />
                  <input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)}
                    className="px-3 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 text-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-200 outline-none bg-white dark:bg-slate-900 dark:text-slate-100" />
                </div>
              </div>
            </div>

            {/* Venue (with OSM autocomplete) */}
            <div className="mb-5">
              <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1.5"><MapPin size={12} className="inline mr-1" /> Venue</label>
              <VenueSearch
                value={venue}
                onChange={(v) => { setVenue(v); setVenueLat(undefined); setVenueLon(undefined); }}
                onSelect={(s) => { setVenue(s.name); setVenueLat(s.lat); setVenueLon(s.lon); }}
                placeholder="Type to search a venue (or just type freely)"
              />
              {venueLat !== undefined && venueLon !== undefined && (
                <p className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">
                  Pinned · {venueLat.toFixed(4)}, {venueLon.toFixed(4)}
                </p>
              )}
            </div>

            <div className="flex gap-3">
              <Button onClick={handleCreate} disabled={!name.trim()}>Create</Button>
              <Button variant="ghost" onClick={() => { setShowCreate(false); setSelectedTemplate(null); }}>Cancel</Button>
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
          <div>
            <h2 className="text-lg font-semibold text-slate-800 dark:text-slate-200 mb-4">Your Tournaments</h2>

            {/* Search & Filter */}
            <div className="flex flex-col sm:flex-row gap-3 mb-4">
              <div className="relative flex-1">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 dark:text-slate-500" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search tournaments..."
                  className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-sm focus:border-primary-500 focus:ring-2 focus:ring-primary-200 outline-none bg-white dark:bg-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="flex gap-1.5 overflow-x-auto">
                {statusFilters.map(f => (
                  <button
                    key={f.key}
                    onClick={() => setStatusFilter(f.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                      statusFilter === f.key ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-400' : 'bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-400 dark:hover:bg-slate-600'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-3 animate-stagger">
              {filtered.length === 0 ? (
                <EmptyState icon={Search} title="No tournaments found" description="Try adjusting your search or filter criteria." />
              ) : filtered.map((t) => (
                <Card key={t.id} className="hover:border-primary-200 dark:hover:border-primary-700 transition-colors cursor-pointer" padding={false}>
                  <div className="flex items-center justify-between p-4" onClick={() => navigate(`/tournament/${t.id}`)}>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-slate-900 dark:text-slate-100 truncate">{t.name}</h3>
                      <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                        {t.venue ? `${t.venue} \u00b7 ` : ''}{formatDateRange(t.startsAt, t.endsAt, t.date) || formatDate(t.date)}
                        {t.tournamentType && (() => { const tt = formatTournamentType(t.tournamentType); return <span className="ml-1.5 text-xs text-primary-500 dark:text-primary-400">{tt.emoji} {tt.label}</span>; })()}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {t.tournyStyleEnabled && (
                        <Badge variant="purple">
                          🏸 {t.tournyStyleCategories?.filter(c => c.isActive).length || 0} Categories
                        </Badge>
                      )}
                      <Badge variant={t.status === 'completed' ? 'success' : t.status === 'group_stage' ? 'warning' : t.status === 'knockout' ? 'purple' : 'info'}>
                        {statusEmoji[t.status] || ''} {formatTournamentStatus(t.status)}
                      </Badge>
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
                  </div>
                </Card>
              ))}
            </div>
          </div>
        )}

        {/* No tournaments + viewer message */}
        {list.length === 0 && !canCreateTournament && !showSkeletons && (
          <Card className="text-center py-12">
            <p className="text-lg text-slate-500 dark:text-slate-400 mb-2">No tournaments yet</p>
            <p className="text-sm text-slate-400 dark:text-slate-500">
              You have <span className="font-medium">Viewer</span> access. Ask an Admin to create a tournament.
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
      <FloatingThemeToggle />
      <ToastContainer />
    </div>
  );
}

// ── Small at-a-glance stat card used in the hero row ──
type StatAccent = 'primary' | 'emerald' | 'amber' | 'purple';
const ACCENT_TOKENS: Record<StatAccent, { bg: string; text: string }> = {
  primary: { bg: 'bg-primary-50 dark:bg-primary-900/30', text: 'text-primary-600 dark:text-primary-400' },
  emerald: { bg: 'bg-emerald-50 dark:bg-emerald-900/30', text: 'text-emerald-600 dark:text-emerald-400' },
  amber:   { bg: 'bg-amber-50 dark:bg-amber-900/30',     text: 'text-amber-600 dark:text-amber-400' },
  purple:  { bg: 'bg-purple-50 dark:bg-purple-900/30',   text: 'text-purple-600 dark:text-purple-400' },
};

function StatCard({ icon: Icon, label, value, accent }: { icon: React.ComponentType<{ size?: number; className?: string }>; label: string; value: number | string; accent: StatAccent }) {
  const tokens = ACCENT_TOKENS[accent];
  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/70 backdrop-blur-sm p-3 sm:p-4 transition-colors">
      <div className="flex items-center gap-2.5">
        <div className={`shrink-0 w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center ${tokens.bg} ${tokens.text}`}>
          <Icon size={18} />
        </div>
        <div className="min-w-0">
          <div className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-slate-100 leading-none">{value}</div>
          <div className="text-[10px] sm:text-[11px] uppercase tracking-wider text-slate-500 dark:text-slate-400 font-semibold mt-1">{label}</div>
        </div>
      </div>
    </div>
  );
}

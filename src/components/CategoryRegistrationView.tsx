import { useMemo, useState } from 'react';
import { usePairStore } from '../stores/pairStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { Button } from './common/Button';
import { Input } from './common/Input';
import { Modal } from './common/Modal';
import { Select } from './common/Select';
import { HorizontalScroller } from './common/HorizontalScroller';
import { EmptyState } from './common/EmptyState';
import { ConfirmDialog } from './common/ConfirmDialog';
import { Users, Check, X, Trophy } from 'lucide-react';
import { useToastStore } from '../stores/toastStore';
import { Tournament, Pair, SkillLevel } from '../types';
import { formatSkillTier } from '../types/category';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { usePermissions } from '../hooks/usePermissions';
import { comparePairsForRegistration, hasDuplicatePlayerInPairs, normalizePlayerName } from '../utils/pairs';
import { getMinimumTeamsForFormat } from '../utils/tournamentFormats';
import { WithdrawalForfeitWizard } from './WithdrawalForfeitWizard';
import { RegistrationRequestsPanel } from './RegistrationRequestsPanel';
import { unpairedCountsByCategory, unpairedSolosIn } from '../utils/partnerPairing';
import { useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { PaymentsSection } from './PaymentsSummary';
import { countUnpaid, pairPaymentState } from '../utils/payment';
import { canMovePair, movePairPatch } from '../utils/pairMove';
import { validateEmail } from '../utils/email';
import { normalizeSwedishMobile } from '../utils/swedishPhone';
import { PageContainer } from './layout/PageContainer';
import { SectionCard } from './layout/SectionCard';
import { SegmentedTabs } from './layout/SegmentedTabs';
import { StickyActionBar } from './layout/StickyActionBar';
import { RegistrationStatusStrip } from './summary/RegistrationStatusStrip';
import { usePhase } from '../navigation/phase';
import { TeamRow } from './teams/TeamRow';
import { TeamsHeader } from './teams/TeamsHeader';
import { TeamsListCard } from './teams/TeamsListCard';
import { ContactsExportModal } from './teams/ContactsExportModal';
import { countPendingRequests } from './teams/requestCounts';
import { useTeamsRouteState } from './teams/useTeamsRouteState';

interface Props {
  tournament: Tournament; // The PARENT tournament
}

export function CategoryRegistrationView({ tournament }: Props) {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const presetCategoryId = searchParams.get('category') || '';
  const pairsRecord = usePairStore((s) => s.pairs);
  const addPair = usePairStore((s) => s.addPair);
  const updatePair = usePairStore((s) => s.updatePair);
  const deletePair = usePairStore((s) => s.deletePair);
  const setPairCheckIn = usePairStore((s) => s.setPairCheckIn);
  const bulkSetCheckIn = usePairStore((s) => s.bulkSetCheckIn);
  const tournamentRecord = useTournamentStore((s) => s.tournaments);
  const setStatus = useTournamentStore((s) => s.setTournamentStatus);
  const groupsRecord = useGroupStore((s) => s.groups);
  const matchesRecord = useMatchStore((s) => s.matches);
  const addToast = useToastStore((s) => s.addToast);
  const requestsRecord = useRegistrationRequestStore((s) => s.requests);
  const { canManageTeams, canManageGroups, canManageKnockout, canManagePayments } = usePermissions();

  const children = useMemo(
    () => Object.values(tournamentRecord)
      .filter((child) => child.parentTournamentId === tournament.id)
      .sort((a, b) => (a.categoryLabel || '').localeCompare(b.categoryLabel || '')),
    [tournamentRecord, tournament.id]
  );
  // Players who registered without a partner, per category (organizer-only badge).
  const unpairedByCategory = useMemo(() => unpairedCountsByCategory(requestsRecord), [requestsRecord]);
  const activeCategories = tournament.tournyStyleCategories?.filter(c => c.isActive) || [];

  // Category selected (pre-select via ?category=<categoryId> or, from a notification, ?cat=<category tournament id>)
  const presetChild = presetCategoryId ? children.find(c => c.categoryId === presetCategoryId) : undefined;
  const [activeTab, setActiveTab] = useState<string>(presetChild?.id || children[0]?.id || '');
  const activeChild = children.find(c => c.id === activeTab) || children[0];
  const linkedCategory = searchParams.get('cat') || '';
  const linkedChildId = children.some((child) => child.id === linkedCategory) ? linkedCategory : (presetChild?.id || '');
  const [appliedLink, setAppliedLink] = useState('');
  if (linkedChildId && linkedChildId !== appliedLink) {
    setAppliedLink(linkedChildId);
    setActiveTab(linkedChildId);
  }
  // Picking a category writes `?cat=` so the shell's category switcher (phones/tablets) and this page agree.
  const selectCategory = (childId: string) => {
    setActiveTab(childId);
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      next.set('cat', childId);
      next.delete('category');
      return next;
    }, { replace: true });
  };
  // Teams | Inbox tab and "Unpaid only" can be preset by ?view= and ?filter=unpaid.
  const { tab, setTab, inboxView, unpaidOnly, setUnpaidOnly, unpaidPreset } = useTeamsRouteState(canManageTeams);
  const phase = usePhase(tournament.id);
  const [contactsOpen, setContactsOpen] = useState(false);

  // Add form state
  const [showForm, setShowForm] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [p1, setP1] = useState(''); const [p2, setP2] = useState('');
  const [ph1, setPh1] = useState(''); const [ph2, setPh2] = useState('');
  const [em1, setEm1] = useState(''); const [em2, setEm2] = useState('');
  const [skillLevel, setSkillLevel] = useState<SkillLevel | ''>('');
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Edit state
  const [editingPairId, setEditingPairId] = useState<string | null>(null);
  const [editTeamName, setEditTeamName] = useState('');
  const [editP1, setEditP1] = useState(''); const [editP2, setEditP2] = useState('');
  const [editPh1, setEditPh1] = useState(''); const [editPh2, setEditPh2] = useState('');
  const [editEm1, setEditEm1] = useState(''); const [editEm2, setEditEm2] = useState('');
  const [editSkillLevel, setEditSkillLevel] = useState<SkillLevel | ''>('');
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});

  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [withdrawPairId, setWithdrawPairId] = useState<string | null>(null);
  const [movePairId, setMovePairId] = useState<string | null>(null);
  const [moveTargetId, setMoveTargetId] = useState('');

  const childPairMap = useMemo(() => {
    const childIds = new Set(children.map((child) => child.id));
    const byChild = new Map<string, Pair[]>();
    children.forEach((child) => byChild.set(child.id, []));

    Object.values(pairsRecord).forEach((pair) => {
      if (pair.isActive && childIds.has(pair.tournamentId)) {
        byChild.get(pair.tournamentId)?.push(pair);
      }
    });

    byChild.forEach((childPairs) => childPairs.sort(comparePairsForRegistration));
    return byChild;
  }, [children, pairsRecord]);

  const getChildPairs = (childId: string) => childPairMap.get(childId) || [];
  const pairs = activeChild ? getChildPairs(activeChild.id) : [];
  const activeMinimumTeams = getMinimumTeamsForFormat(activeChild?.format);

  // Total pairs across all children
  const totalPairs = children.reduce((sum, child) => sum + getChildPairs(child.id).length, 0);
  const totalUnpaid = children.reduce((sum, child) => sum + countUnpaid(getChildPairs(child.id)), 0);
  const visiblePairs = canManagePayments && unpaidOnly ? pairs.filter((pair) => pairPaymentState(pair) === 'unpaid') : pairs;
  const totalCheckedIn = children.reduce((sum, child) => sum + getChildPairs(child.id).filter(pair => pair.checkedIn).length, 0);

  /** Phone as stored: E.164 when it is a valid Swedish mobile, otherwise what the organizer typed. */
  const storedPhone = (value: string) => {
    const typed = value.trim();
    if (!typed) return undefined;
    const normalized = normalizeSwedishMobile(typed);
    return normalized.ok ? normalized.e164 : typed;
  };
  const storedEmail = (value: string) => {
    const typed = value.trim();
    return typed ? validateEmail(typed).ok ? typed.toLowerCase() : typed : undefined;
  };
  const emailError = (value: string) => (value.trim() && !validateEmail(value).ok ? 'Enter a valid email address' : undefined);

  const categoryLabelOf = (tournamentId: string) => {
    const child = children.find((candidate) => candidate.id === tournamentId);
    return child?.categoryLabel || child?.name || '';
  };
  const allPairs = children.flatMap((child) => getChildPairs(child.id));
  const allSolos = unpairedSolosIn(requestsRecord, new Set(children.map((child) => child.id)));

  const handleAdd = () => {
    const errors: Record<string, string> = {};
    if (!teamName.trim()) errors.teamName = 'Team name is required';
    if (!p1.trim()) errors.p1 = 'Player 1 name is required';
    if (!p2.trim()) errors.p2 = 'Player 2 name is required';
    if (p1.trim() && p2.trim() && normalizePlayerName(p1) === normalizePlayerName(p2)) {
      errors.p2 = 'Player 2 must be a different player';
    }
    if (selectedCategoryIds.length === 0) errors.categories = 'Select at least one category';
    if (emailError(em1)) errors.em1 = emailError(em1)!;
    if (emailError(em2)) errors.em2 = emailError(em2)!;

    // Check for duplicate team name within each selected category's child tournament
    for (const childId of selectedCategoryIds) {
      const childPairs = getChildPairs(childId);
      if (teamName.trim() && childPairs.some(p => p.teamName.toLowerCase() === teamName.trim().toLowerCase())) {
        const child = children.find(c => c.id === childId);
        errors.teamName = `Team name already exists in ${child?.categoryLabel || 'a category'}`;
        break;
      }
      if (p1.trim() && hasDuplicatePlayerInPairs(childPairs, p1)) {
        const child = children.find(c => c.id === childId);
        errors.p1 = `Player 1 is already registered in ${child?.categoryLabel || 'a category'}`;
        break;
      }
      if (p2.trim() && hasDuplicatePlayerInPairs(childPairs, p2)) {
        const child = children.find(c => c.id === childId);
        errors.p2 = `Player 2 is already registered in ${child?.categoryLabel || 'a category'}`;
        break;
      }
    }

    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }
    setFormErrors({});

    // Create a pair in each selected category's child tournament
    for (const childId of selectedCategoryIds) {
      addPair({
        teamName: teamName.trim(),
        player1: { name: p1.trim(), phone: storedPhone(ph1), email: storedEmail(em1) },
        player2: { name: p2.trim(), phone: storedPhone(ph2), email: storedEmail(em2) },
        tournamentId: childId,
        ...(skillLevel ? { skillLevel } : {}),
      });
    }

    addToast({ type: 'success', message: `"${teamName.trim()}" registered in ${selectedCategoryIds.length} categor${selectedCategoryIds.length === 1 ? 'y' : 'ies'}` });
    setTeamName(''); setP1(''); setP2(''); setPh1(''); setPh2(''); setEm1(''); setEm2(''); setSkillLevel('');
    setSelectedCategoryIds([]); setShowForm(false);
  };

  const handleStartEdit = (pair: Pair) => {
    setEditingPairId(pair.id);
    setEditTeamName(pair.teamName);
    setEditP1(pair.player1.name); setEditP2(pair.player2.name);
    setEditPh1(pair.player1.phone || ''); setEditPh2(pair.player2.phone || '');
    setEditEm1(pair.player1.email || ''); setEditEm2(pair.player2.email || '');
    setEditSkillLevel(pair.skillLevel || '');
    setEditErrors({});
  };

  const handleSaveEdit = () => {
    if (!editingPairId || !activeChild) return;
    const pair = pairs.find(p => p.id === editingPairId);
    if (!pair) return;

    const errors: Record<string, string> = {};
    if (!editTeamName.trim()) errors.editTeamName = 'Team name is required';
    if (!editP1.trim()) errors.editP1 = 'Player 1 name is required';
    if (!editP2.trim()) errors.editP2 = 'Player 2 name is required';
    if (editP1.trim() && editP2.trim() && normalizePlayerName(editP1) === normalizePlayerName(editP2)) {
      errors.editP2 = 'Player 2 must be a different player';
    }
    if (editTeamName.trim() && pairs.some(p => p.id !== editingPairId && p.teamName.toLowerCase() === editTeamName.trim().toLowerCase())) {
      errors.editTeamName = 'A team with this name already exists';
    }
    if (editP1.trim() && hasDuplicatePlayerInPairs(pairs, editP1, editingPairId)) {
      errors.editP1 = 'This player is already registered in another pair';
    }
    if (editP2.trim() && hasDuplicatePlayerInPairs(pairs, editP2, editingPairId)) {
      errors.editP2 = 'This player is already registered in another pair';
    }
    if (emailError(editEm1)) errors.editEm1 = emailError(editEm1)!;
    if (emailError(editEm2)) errors.editEm2 = emailError(editEm2)!;
    if (Object.keys(errors).length > 0) { setEditErrors(errors); return; }

    updatePair(editingPairId, {
      teamName: editTeamName.trim(),
      player1: { ...pair.player1, name: editP1.trim(), phone: storedPhone(editPh1), email: storedEmail(editEm1) },
      player2: { ...pair.player2, name: editP2.trim(), phone: storedPhone(editPh2), email: storedEmail(editEm2) },
      ...(editSkillLevel ? { skillLevel: editSkillLevel } : { skillLevel: undefined }),
    });
    addToast({ type: 'success', message: `"${editTeamName.trim()}" updated` });
    setEditingPairId(null); setEditErrors({});
  };

  const movingPair = movePairId ? pairsRecord[movePairId] : undefined;
  const moveSource = movingPair ? tournamentRecord[movingPair.tournamentId] : undefined;
  const moveDestinations = movingPair ? children.filter((child) => child.id !== movingPair.tournamentId) : [];
  const moveTarget = moveTargetId ? tournamentRecord[moveTargetId] : undefined;
  const moveCheck = movingPair && moveTarget
    ? canMovePair({ pair: movingPair, source: moveSource, destination: moveTarget, groups: groupsRecord, matches: matchesRecord, pairs: pairsRecord })
    : null;
  const closeMove = () => { setMovePairId(null); setMoveTargetId(''); };
  const confirmMove = () => {
    if (!canManageTeams || !movingPair || !moveTarget || !moveCheck?.ok) return;
    updatePair(movingPair.id, movePairPatch(movingPair, moveTarget));
    addToast({ type: 'success', message: `"${movingPair.teamName}" moved to ${moveTarget.categoryLabel || moveTarget.name}` });
    setActiveTab(moveTarget.id);
    closeMove();
  };

  const handleProceed = (childId: string) => {
    const child = children.find(c => c.id === childId);
    if (child && (child.status === 'registration' || child.status === 'setup')) {
      setStatus(childId, child.format === 'single_elimination' ? 'knockout' : 'group_stage');
    }
    navigate(`/tournament/${childId}/${child?.format === 'single_elimination' ? 'knockout' : 'groups'}`);
  };

  const toggleCategory = (childId: string) => {
    setSelectedCategoryIds(prev =>
      prev.includes(childId) ? prev.filter(id => id !== childId) : [...prev, childId]
    );
  };

  if (children.length === 0) {
    return (
      <PageContainer>
        <EmptyState
          icon={Users}
          title="No categories configured"
          description="Go to Setup and enable Tourny Style with at least one active category, then save settings."
          action={<Button onClick={() => navigate(`/tournament/${tournament.id}/setup`)}>Go to Setup</Button>}
        />
      </PageContainer>
    );
  }

  const activeCanProceed = activeChild?.format === 'single_elimination' ? canManageKnockout : canManageGroups;
  const pairIsLocked = (pairId: string) => {
    const pair = pairs.find(candidate => candidate.id === pairId);
    if (!pair) return false;
    return Object.values(groupsRecord).some((group) => group.tournamentId === pair.tournamentId && group.pairIds.includes(pairId))
      || Object.values(matchesRecord).some((match) => (
        match.tournamentId === pair.tournamentId && (match.pair1Id === pairId || match.pair2Id === pairId)
      ));
  };
  const deleteCandidate = deleteConfirmId ? pairs.find((pair) => pair.id === deleteConfirmId) : undefined;
  const deleteCandidateLocked = deleteCandidate ? pairIsLocked(deleteCandidate.id) : false;

  const pendingCount = countPendingRequests(requestsRecord, new Set(children.map((child) => child.id)));
  const activeCheckedIn = pairs.filter((pair) => pair.checkedIn).length;
  const readyToProceed = !!activeChild && pairs.length >= activeMinimumTeams && activeCanProceed;
  const unpaidFilter = canManagePayments
    ? { count: countUnpaid(pairs), active: unpaidOnly, onToggle: () => setUnpaidOnly((value) => !value) }
    : undefined;
  const openAddForm = () => {
    setTab('teams');
    if (activeChild) setSelectedCategoryIds([activeChild.id]);
    setShowForm(true);
  };
  const skillOptions = [
    { value: '', label: 'Not set (optional)' },
    { value: 'beginner', label: 'Beginner' },
    { value: 'intermediate', label: 'Intermediate' },
    { value: 'advanced', label: 'Advanced' },
  ];
  const activeSummary = activeChild
    ? [
      activeChild.categoryLabel,
      `${pairs.length} pair${pairs.length !== 1 ? 's' : ''}`,
      pairs.length > 0 ? `${activeCheckedIn}/${pairs.length} checked in` : '',
      pairs.length >= activeMinimumTeams
        ? `Ready for ${activeChild.format === 'single_elimination' ? 'knockout' : 'groups'}`
        : pairs.length > 0 ? `${activeMinimumTeams - pairs.length} more for minimum` : '',
    ].filter(Boolean).join(' · ')
    : '';

  return (
    <PageContainer>
      <TeamsHeader
        pairCount={totalPairs}
        checkedInCount={totalCheckedIn}
        unpaidCount={canManagePayments ? totalUnpaid : undefined}
        canManageTeams={canManageTeams}
        onAddPair={openAddForm}
        onCheckInAll={() => { if (activeChild) bulkSetCheckIn(activeChild.id, true); }}
        contactsAvailable={totalPairs > 0}
        onOpenContacts={() => setContactsOpen(true)}
      />

      <RegistrationStatusStrip tournamentId={tournament.id} showCopyLink />

      {canManageTeams && (
        <SegmentedTabs
          label="Teams view"
          value={tab}
          onChange={setTab}
          items={[
            { key: 'teams', label: 'Teams' },
            { key: 'inbox', label: 'Inbox', count: pendingCount > 0 ? pendingCount : undefined },
          ]}
        />
      )}

      {tab === 'teams' && (
        <>
          {/* ═══ Add Pair Form (multi-category) ═══ */}
          {canManageTeams && showForm && (
            <SectionCard id="add-pair" title="Register New Pair" description="Select which categories to enter" className="animate-fadeIn">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <Input label="Team Name" value={teamName} onChange={(e) => { setTeamName(e.target.value); setFormErrors(prev => { const { teamName: _, ...rest } = prev; return rest; }); }} placeholder="e.g. Smash Bros" required autoFocus error={formErrors.teamName} />
                </div>
                <Input label="Player 1 Name" value={p1} onChange={(e) => { setP1(e.target.value); setFormErrors(prev => { const { p1: _, ...rest } = prev; return rest; }); }} required error={formErrors.p1} />
                <Input label="Player 1 WhatsApp" value={ph1} onChange={(e) => setPh1(e.target.value)} placeholder="Optional, e.g. 070 123 45 67" />
                <Input label="Player 1 Email" type="email" value={em1} onChange={(e) => { setEm1(e.target.value); setFormErrors(prev => { const { em1: _, ...rest } = prev; return rest; }); }} placeholder="Optional" error={formErrors.em1} />
                <Input label="Player 2 Name" value={p2} onChange={(e) => { setP2(e.target.value); setFormErrors(prev => { const { p2: _, ...rest } = prev; return rest; }); }} required error={formErrors.p2} />
                <Input label="Player 2 WhatsApp" value={ph2} onChange={(e) => setPh2(e.target.value)} placeholder="Optional, e.g. 070 123 45 67" />
                <Input label="Player 2 Email" type="email" value={em2} onChange={(e) => { setEm2(e.target.value); setFormErrors(prev => { const { em2: _, ...rest } = prev; return rest; }); }} placeholder="Optional" error={formErrors.em2} />
                <Select label="Skill Level" value={skillLevel} onChange={(e) => setSkillLevel(e.target.value as SkillLevel | '')} options={skillOptions} />
              </div>

              {/* Category selection */}
              <div className="mt-4">
                <label className="mb-2 block text-sm font-medium text-slate-700">
                  Register in categories *
                </label>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {children.map(child => {
                    const isSelected = selectedCategoryIds.includes(child.id);
                    return (
                      <button
                        key={child.id}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => toggleCategory(child.id)}
                        className={`flex min-h-11 items-center gap-2 rounded-lg border-2 p-2.5 text-left text-sm transition-all ${
                          isSelected
                            ? 'border-primary-400 bg-primary-50'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <span className="min-w-0 flex-1 truncate font-medium text-slate-800">{child.categoryLabel}</span>
                        {isSelected && <Check size={16} className="shrink-0 text-primary-500" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
                {formErrors.categories && (
                  <p className="mt-1 text-xs text-red-500">{formErrors.categories}</p>
                )}
              </div>

              <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:gap-3">
                <Button variant="ghost" onClick={() => { setShowForm(false); setFormErrors({}); setSelectedCategoryIds([]); }}>Cancel</Button>
                <Button onClick={handleAdd} disabled={!teamName.trim() || !p1.trim() || !p2.trim() || selectedCategoryIds.length === 0}>
                  Register Pair
                </Button>
              </div>
            </SectionCard>
          )}

          <PaymentsSection tournamentIds={children.map((child) => child.id)} defaultOpen={phase === 'prep' || unpaidPreset} />

          {/* ═══ Category selector ═══ Below lg the shell's CategorySwitcher (under the top bar) is the one switcher. */}
          <div className="hidden lg:block">
          <HorizontalScroller label="Categories" innerClassName="flex gap-2 pb-1 sm:grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" fadeFrom="from-slate-50">
            {children.map(child => {
              const cat = activeCategories.find(c => c.id === child.categoryId);
              const childPairCount = getChildPairs(child.id).length;
              const isActive = activeChild?.id === child.id;
              const ready = childPairCount >= getMinimumTeamsForFormat(child.format);
              const waiting = unpairedByCategory.get(child.id) || 0;
              return (
                <button
                  key={child.id}
                  type="button"
                  onClick={() => selectCategory(child.id)}
                  aria-pressed={isActive}
                  className={`flex min-h-14 w-[72%] shrink-0 flex-col justify-center gap-1 rounded-lg border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 sm:w-auto ${
                    isActive
                      ? 'border-primary-500 bg-primary-50 ring-1 ring-primary-500'
                      : 'border-slate-200 bg-white hover:border-slate-300'
                  }`}
                >
                  <span title={child.categoryLabel} className="line-clamp-2 break-words text-sm font-semibold leading-snug text-slate-900">
                    {child.categoryLabel}
                  </span>
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="type-caption tabular-nums">{childPairCount} pair{childPairCount !== 1 ? 's' : ''}</span>
                    {ready && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold leading-none text-emerald-800">
                        <Check size={12} aria-hidden="true" /> Ready
                      </span>
                    )}
                    {cat?.skillTier && (
                      <span className="inline-flex items-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold leading-none text-slate-700">{formatSkillTier(cat.skillTier)}</span>
                    )}
                    {canManageTeams && waiting > 0 && (
                      <span
                        className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold leading-none text-amber-800"
                        title="Players looking for a partner"
                        data-testid="category-unpaired-badge"
                      >
                        {waiting} need{waiting === 1 ? 's' : ''} a partner
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </HorizontalScroller>
          </div>

          {/* ═══ Pairs for the active category ═══ */}
          {activeChild && (pairs.length === 0 ? (
            <EmptyState
              icon={Users}
              title={`No pairs in ${activeChild.categoryLabel}`}
              description="Add pairs using the button above and select this category"
            />
          ) : (
            <TeamsListCard description={activeSummary} unpaidFilter={unpaidFilter}>
              {visiblePairs.length === 0 && (
                <p className="type-caption py-2">No teams match this filter.</p>
              )}
              {visiblePairs.map((pair, i) => (
                canManageTeams && editingPairId === pair.id ? (
                  <div key={pair.id} className="animate-fadeIn rounded-lg border-2 border-primary-300 bg-primary-50/50 p-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="sm:col-span-2">
                        <Input label="Team Name" value={editTeamName} onChange={(e) => { setEditTeamName(e.target.value); setEditErrors(prev => { const { editTeamName: _, ...rest } = prev; return rest; }); }} required autoFocus error={editErrors.editTeamName} />
                      </div>
                      <Input label="Player 1 Name" value={editP1} onChange={(e) => { setEditP1(e.target.value); setEditErrors(prev => { const { editP1: _, ...rest } = prev; return rest; }); }} required error={editErrors.editP1} />
                      <Input label="Player 1 WhatsApp" value={editPh1} onChange={(e) => setEditPh1(e.target.value)} placeholder="Optional" />
                      <Input label="Player 1 Email" type="email" value={editEm1} onChange={(e) => { setEditEm1(e.target.value); setEditErrors(prev => { const { editEm1: _, ...rest } = prev; return rest; }); }} placeholder="Optional" error={editErrors.editEm1} />
                      <Input label="Player 2 Name" value={editP2} onChange={(e) => { setEditP2(e.target.value); setEditErrors(prev => { const { editP2: _, ...rest } = prev; return rest; }); }} required error={editErrors.editP2} />
                      <Input label="Player 2 WhatsApp" value={editPh2} onChange={(e) => setEditPh2(e.target.value)} placeholder="Optional" />
                      <Input label="Player 2 Email" type="email" value={editEm2} onChange={(e) => { setEditEm2(e.target.value); setEditErrors(prev => { const { editEm2: _, ...rest } = prev; return rest; }); }} placeholder="Optional" error={editErrors.editEm2} />
                      <Select label="Skill Level" value={editSkillLevel} onChange={(e) => setEditSkillLevel(e.target.value as SkillLevel | '')} options={skillOptions} />
                    </div>
                    <div className="mt-4 grid grid-cols-2 gap-2 sm:flex">
                      <Button onClick={handleSaveEdit}><Check size={16} /> Save</Button>
                      <Button variant="ghost" onClick={() => setEditingPairId(null)}><X size={16} /> Cancel</Button>
                    </div>
                  </div>
                ) : (
                  <TeamRow
                    key={pair.id}
                    pair={pair}
                    position={i + 1}
                    eventName={tournament.name}
                    canManage={canManageTeams}
                    onToggleCheckIn={() => setPairCheckIn(pair.id, !pair.checkedIn)}
                    onEdit={() => handleStartEdit(pair)}
                    onWithdraw={() => setWithdrawPairId(pair.id)}
                    onRemove={() => setDeleteConfirmId(pair.id)}
                    onMove={children.length > 1 ? () => { setMovePairId(pair.id); setMoveTargetId(''); } : undefined}
                  />
                )
              ))}
            </TeamsListCard>
          ))}

          <StickyActionBar visible={readyToProceed} note={activeChild ? `${pairs.length} pairs registered in ${activeChild.categoryLabel}` : undefined}>
            {activeChild && (
              <Button size="lg" onClick={() => handleProceed(activeChild.id)}>
                <Trophy size={16} aria-hidden="true" /> Proceed to {activeChild.format === 'single_elimination' ? 'Knockout' : 'Groups'}
              </Button>
            )}
          </StickyActionBar>
        </>
      )}

      {/* Mounted even on the Teams tab: the panel loads live requests, and the Inbox count needs them. */}
      {activeChild && (
        <div hidden={tab !== 'inbox'}>
          <RegistrationRequestsPanel
            tournamentId={activeChild.id}
            pairs={pairs}
            categories={children.map((child) => ({ id: child.id, label: child.categoryLabel || child.name }))}
            canManageTeams={canManageTeams}
            initialView={inboxView}
          />
        </div>
      )}

      {canManageTeams && (
        <ContactsExportModal
          isOpen={contactsOpen}
          onClose={() => setContactsOpen(false)}
          groups={[
            {
              key: 'tournament',
              heading: 'All categories',
              detail: `All ${allPairs.length} team${allPairs.length === 1 ? '' : 's'} in ${tournament.name}`,
              pairs: allPairs,
              categoryLabelOf,
              scopeLabel: 'tournament',
              eventName: tournament.name,
              soloRequests: allSolos,
            },
            ...(activeChild ? [{
              key: 'category',
              heading: activeChild.categoryLabel || activeChild.name,
              detail: `${pairs.length} team${pairs.length === 1 ? '' : 's'} in this category`,
              pairs,
              categoryLabelOf,
              scopeLabel: 'category',
              eventName: `${tournament.name} ${activeChild.categoryLabel || ''}`,
              soloRequests: unpairedSolosIn(requestsRecord, new Set([activeChild.id])),
            }] : []),
          ]}
        />
      )}

      <ConfirmDialog
        isOpen={!!deleteConfirmId}
        title="Remove Pair"
        message={deleteCandidateLocked
          ? 'This pair is already used in generated groups or matches. Keep the record for standings integrity and mark remaining matches as forfeits if they withdraw.'
          : 'Are you sure you want to remove this pair from this category?'}
        confirmLabel={deleteCandidateLocked ? 'Keep Pair' : 'Remove'}
        variant={deleteCandidateLocked ? 'warning' : 'danger'}
        onConfirm={() => {
          if (deleteConfirmId) {
            const pair = pairs.find(p => p.id === deleteConfirmId);
            if (deleteCandidateLocked) {
              addToast({ type: 'error', message: 'Cannot remove a team after groups or matches are generated' });
            } else {
              deletePair(deleteConfirmId);
              addToast({ type: 'success', message: `"${pair?.teamName}" removed` });
            }
          }
          setDeleteConfirmId(null);
        }}
        onCancel={() => setDeleteConfirmId(null)}
      />
      <Modal
        isOpen={!!movingPair}
        onClose={closeMove}
        title="Move to category"
        size="sm"
        footer={(
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Button onClick={confirmMove} disabled={!moveCheck?.ok}>Move team</Button>
            <Button variant="ghost" onClick={closeMove}>Cancel</Button>
          </div>
        )}
      >
        {movingPair && (
          <div className="space-y-4">
            <p className="text-sm text-slate-600">
              Move <span className="font-semibold text-slate-900">{movingPair.teamName}</span> from{' '}
              <span className="font-semibold text-slate-900">{moveSource?.categoryLabel || moveSource?.name}</span> to another category of this event.
            </p>
            <Select
              label="New category"
              aria-label="New category"
              value={moveTargetId}
              onChange={(event) => setMoveTargetId(event.target.value)}
              options={[
                { value: '', label: 'Choose a category' },
                ...moveDestinations.map((child) => ({ value: child.id, label: child.categoryLabel || child.name })),
              ]}
            />
            {moveCheck && !moveCheck.ok && (
              <p role="alert" className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">{moveCheck.reason}</p>
            )}
          </div>
        )}
      </Modal>
      <WithdrawalForfeitWizard
        pair={withdrawPairId ? pairs.find((pair) => pair.id === withdrawPairId) || null : null}
        isOpen={!!withdrawPairId}
        onClose={() => setWithdrawPairId(null)}
      />
    </PageContainer>
  );
}

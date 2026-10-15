import { useMemo, useState } from 'react';
import { usePairStore } from '../stores/pairStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { Card, CardHeader } from './common/Card';
import { Button } from './common/Button';
import { Input } from './common/Input';
import { Modal } from './common/Modal';
import { Select } from './common/Select';
import { Badge } from './common/Badge';
import { IconButton } from './common/IconButton';
import { HorizontalScroller } from './common/HorizontalScroller';
import { EmptyState } from './common/EmptyState';
import { ConfirmDialog } from './common/ConfirmDialog';
import { HeaderChip, PageHeader } from './common/PageHeader';
import { ActionRow } from './common/ActionRow';
import { Users, Plus, Trash2, Pencil, Check, X, Trophy, Sparkles, ArrowRight, UserX, FolderInput } from 'lucide-react';
import { useToastStore } from '../stores/toastStore';
import { Tournament, Pair, SkillLevel } from '../types';
import { formatSkillLevel, skillLevelEmoji } from '../utils/formatters';
import { formatSkillTier } from '../types/category';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { usePermissions } from '../hooks/usePermissions';
import { comparePairsForRegistration, hasDuplicatePlayerInPairs, normalizePlayerName } from '../utils/pairs';
import { getMinimumTeamsForFormat } from '../utils/tournamentFormats';
import { WithdrawalForfeitWizard } from './WithdrawalForfeitWizard';
import { RegistrationRequestsPanel } from './RegistrationRequestsPanel';
import { unpairedCountsByCategory, unpairedSolosIn } from '../utils/partnerPairing';
import { useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { PairPaymentControl } from './PairPayment';
import { PaymentsSummary } from './PaymentsSummary';
import { countUnpaid, pairPaymentState } from '../utils/payment';
import { ContactAllActions, TeamContacts } from './TeamContacts';
import { canMovePair, movePairPatch } from '../utils/pairMove';
import { validateEmail } from '../utils/email';
import { normalizeSwedishMobile } from '../utils/swedishPhone';

interface Props {
  tournament: Tournament; // The PARENT tournament
}

export function CategoryRegistrationView({ tournament }: Props) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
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

  // Tab state — which category is selected (pre-select via ?category= query param if provided)
  const presetChild = presetCategoryId ? children.find(c => c.categoryId === presetCategoryId) : undefined;
  const [activeTab, setActiveTab] = useState<string>(presetChild?.id || children[0]?.id || '');
  const activeChild = children.find(c => c.id === activeTab) || children[0];
  // Deep link from a registration notification: ?cat=<category tournament id>&view=partners
  const linkedCategory = searchParams.get('cat') || '';
  const linkedView = searchParams.get('view') === 'partners' ? 'partners' : searchParams.get('view') === 'requests' ? 'requests' : undefined;
  const [appliedLink, setAppliedLink] = useState('');
  if (linkedCategory && linkedCategory !== appliedLink && children.some((child) => child.id === linkedCategory)) {
    setAppliedLink(linkedCategory);
    setActiveTab(linkedCategory);
  }

  // Add form state
  const [showForm, setShowForm] = useState(false);
  const [unpaidOnly, setUnpaidOnly] = useState(false);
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

  /** Look up the parent category record for a given child's categoryId */
  const findCategory = (categoryId?: string) => activeCategories.find(c => c.id === categoryId);

  /** Map skill tier (or legacy category-id prefix) to a color theme */
  const tierTheme = (categoryId?: string) => {
    const cat = findCategory(categoryId);
    const tier = cat?.skillTier
      // Back-compat: old categoryIds were prefixed with their tier
      || (categoryId?.startsWith('starter') ? 'starter'
          : categoryId?.startsWith('beginner_plus') ? 'beginner_plus'
          : categoryId?.startsWith('intermediate') ? 'intermediate' : undefined);
    if (tier === 'starter') return { grad: 'from-emerald-400 to-green-600', ring: 'ring-emerald-400/50', chip: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300', border: 'border-emerald-200 dark:border-emerald-800', soft: 'bg-emerald-50/70 dark:bg-emerald-900/10' };
    if (tier === 'beginner_plus') return { grad: 'from-sky-400 to-blue-600', ring: 'ring-sky-400/50', chip: 'bg-sky-100 text-sky-800 dark:bg-sky-900/40 dark:text-sky-300', border: 'border-sky-200 dark:border-sky-800', soft: 'bg-sky-50/70 dark:bg-sky-900/10' };
    if (tier === 'intermediate') return { grad: 'from-amber-400 to-orange-500', ring: 'ring-amber-400/50', chip: 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300', border: 'border-amber-200 dark:border-amber-800', soft: 'bg-amber-50/70 dark:bg-amber-900/10' };
    if (tier === 'open') return { grad: 'from-purple-400 to-violet-600', ring: 'ring-purple-400/50', chip: 'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300', border: 'border-purple-200 dark:border-purple-800', soft: 'bg-purple-50/70 dark:bg-purple-900/10' };
    return { grad: 'from-slate-400 to-slate-500', ring: 'ring-slate-300 dark:ring-slate-600', chip: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200', border: 'border-slate-200 dark:border-slate-700', soft: 'bg-slate-50 dark:bg-slate-800/50' };
  };

  const getInitials = (name: string) => name.split(' ').map(n => n[0]).filter(Boolean).slice(0, 2).join('').toUpperCase() || '?';

  if (children.length === 0) {
    return (
      <div className="space-y-6">
        <EmptyState
          icon={Users}
          title="No categories configured"
          description="Go to Setup and enable Tourny Style with at least one active category, then save settings."
          action={<Button onClick={() => navigate(`/tournament/${tournament.id}/setup`)}>Go to Setup</Button>}
        />
      </div>
    );
  }

  const readyCategories = children.filter(c => getChildPairs(c.id).length >= getMinimumTeamsForFormat(c.format)).length;
  const activeTheme = tierTheme(activeChild?.categoryId);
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

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Teams"
        title={`${totalPairs} Pair${totalPairs !== 1 ? 's' : ''} Registered`}
        description={`Manage team entries across ${children.length} categor${children.length === 1 ? 'y' : 'ies'} without losing the active category context.`}
        icon={Sparkles}
        meta={
          <>
            <HeaderChip>{children.length} categor{children.length === 1 ? 'y' : 'ies'}</HeaderChip>
            {totalPairs > 0 && <HeaderChip>{totalCheckedIn}/{totalPairs} checked in</HeaderChip>}
            {canManagePayments && totalPairs > 0 && <HeaderChip>{totalUnpaid} unpaid</HeaderChip>}
            {readyCategories > 0 && <HeaderChip><Trophy size={13} /> {readyCategories} ready for groups</HeaderChip>}
          </>
        }
        actions={canManageTeams ? (
          <ActionRow align="end">
            {activeChild && pairs.length > 0 && (
              <Button variant="secondary" onClick={() => bulkSetCheckIn(activeChild.id, true)}>
                <Check size={16} /> Check in all
              </Button>
            )}
            <Button onClick={() => { if (activeChild) setSelectedCategoryIds([activeChild.id]); setShowForm(true); }}>
              <Plus size={16} /> Add Pair
            </Button>
          </ActionRow>
        ) : undefined}
      />

      {canManageTeams && totalPairs > 0 && (
        <Card>
          <CardHeader title="Contact everyone" subtitle={`All ${allPairs.length} team${allPairs.length === 1 ? '' : 's'} in ${tournament.name}`} />
          <ContactAllActions
            pairs={allPairs}
            categoryLabelOf={categoryLabelOf}
            scopeLabel="tournament"
            eventName={tournament.name}
            soloRequests={allSolos}
          />
        </Card>
      )}

      <PaymentsSummary tournamentIds={children.map((child) => child.id)} />

      {activeChild && (
        <RegistrationRequestsPanel
          tournamentId={activeChild.id}
          pairs={pairs}
          categories={children.map((child) => ({ id: child.id, label: child.categoryLabel || child.name }))}
          canManageTeams={canManageTeams}
          title="Registration Requests"
          publicRegistrationTournamentId={tournament.id}
          initialView={linkedView}
        />
      )}

      {/* ═══ Add Pair Form (multi-category) ═══ */}
      {showForm && (
        <Card className="animate-fadeIn">
          <CardHeader title="Register New Pair" subtitle="Select which categories to enter" />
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
            <Select label="Skill Level" value={skillLevel} onChange={(e) => setSkillLevel(e.target.value as SkillLevel | '')}
              options={[
                { value: '', label: 'Not set (optional)' },
                { value: 'beginner', label: '🟢 Beginner' },
                { value: 'intermediate', label: '🟡 Intermediate' },
                { value: 'advanced', label: '🔴 Advanced' },
              ]} />
          </div>

          {/* Category selection */}
          <div className="mt-4">
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">
              Register in categories *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {children.map(child => {
                const cat = activeCategories.find(c => c.id === child.categoryId);
                const isSelected = selectedCategoryIds.includes(child.id);
                return (
                  <button
                    key={child.id}
                    type="button"
                    onClick={() => toggleCategory(child.id)}
                    className={`flex min-h-11 items-center gap-2 p-2.5 rounded-lg border-2 transition-all text-left text-sm ${
                      isSelected
                        ? 'border-primary-400 dark:border-primary-600 bg-primary-50 dark:bg-primary-900/20'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:border-slate-300'
                    }`}
                  >
                    <span className="text-base">{cat?.emoji || '🏸'}</span>
                    <span className="flex-1 font-medium text-slate-800 dark:text-slate-200 truncate">{child.categoryLabel}</span>
                    {isSelected && <Check size={16} className="text-primary-500 shrink-0" />}
                  </button>
                );
              })}
            </div>
            {formErrors.categories && (
              <p className="text-xs text-red-500 mt-1">{formErrors.categories}</p>
            )}
          </div>

          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:gap-3">
            <Button onClick={handleAdd} disabled={!teamName.trim() || !p1.trim() || !p2.trim() || selectedCategoryIds.length === 0}>
              Register Pair
            </Button>
            <Button variant="ghost" onClick={() => { setShowForm(false); setFormErrors({}); setSelectedCategoryIds([]); }}>Cancel</Button>
          </div>
        </Card>
      )}

      {/* ═══ Category cards ═══ */}
      <HorizontalScroller label="Categories" innerClassName="flex gap-3 pb-1 sm:grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4" fadeFrom="from-slate-50">
        {children.map(child => {
          const cat = activeCategories.find(c => c.id === child.categoryId);
          const childPairCount = getChildPairs(child.id).length;
          const isActive = activeChild?.id === child.id;
          const theme = tierTheme(child.categoryId);
          const ready = childPairCount >= getMinimumTeamsForFormat(child.format);
          return (
            <button
              key={child.id}
              onClick={() => setActiveTab(child.id)}
              aria-pressed={isActive}
              className={`group relative w-[72%] shrink-0 overflow-hidden rounded-lg border p-4 text-left transition-all sm:w-auto ${
                isActive
                  ? `${theme.border} bg-white shadow-md shadow-slate-950/10 ring-2 ring-primary-100 dark:bg-slate-800 dark:ring-primary-900/30`
                  : 'border-slate-200 bg-white/78 hover:border-slate-300 hover:bg-white dark:border-slate-700 dark:bg-slate-800/70 dark:hover:border-slate-600'
              }`}
            >
              {isActive && (
                <div className="absolute inset-x-0 top-0 h-1 bg-primary-500" />
              )}
              <div className="mb-3 flex items-start justify-between gap-3">
                <div className={`flex h-11 w-11 items-center justify-center rounded-lg border ${theme.border} ${theme.soft} text-primary-700 dark:text-primary-300`}>
                  <Users size={19} />
                </div>
                {ready && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-1 text-[11px] font-semibold leading-none text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400">
                    <Check size={12} /> Ready
                  </span>
                )}
              </div>
              <div title={child.categoryLabel} className={`mb-1 line-clamp-2 text-sm font-semibold ${isActive ? 'text-slate-900 dark:text-slate-100' : 'text-slate-700 dark:text-slate-300'}`}>
                {child.categoryLabel}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
                <div className="flex items-baseline gap-1.5">
                  <span className={`text-2xl font-bold ${isActive ? 'text-slate-900 dark:text-slate-100' : 'text-slate-600 dark:text-slate-400'}`}>{childPairCount}</span>
                  <span className="text-xs text-slate-500 dark:text-slate-400">pair{childPairCount !== 1 ? 's' : ''}</span>
                </div>
                {canManageTeams && (unpairedByCategory.get(child.id) || 0) > 0 && (
                  <span
                    className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold leading-none text-amber-800"
                    title="Players looking for a partner"
                    data-testid="category-unpaired-badge"
                  >
                    {unpairedByCategory.get(child.id)} need{(unpairedByCategory.get(child.id) || 0) === 1 ? 's' : ''} a partner
                  </span>
                )}
                {cat?.skillTier && <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold leading-none ${theme.chip}`}>{formatSkillTier(cat.skillTier)}</span>}
              </div>
            </button>
          );
        })}
      </HorizontalScroller>

      {/* ═══ Pairs for active category ═══ */}
      {activeChild && (
        <div className="space-y-4">
          {/* Section header with category banner */}
          <div className={`flex items-center gap-3 rounded-lg border ${activeTheme.border} ${activeTheme.soft} p-4 shadow-sm`}>
            <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border ${activeTheme.border} bg-white text-primary-700 shadow-sm dark:bg-slate-800 dark:text-primary-300`}>
              <Users size={21} />
            </div>
            <div className="flex-1 min-w-0">
              <div title={activeChild.categoryLabel} className="line-clamp-2 break-words text-lg font-bold leading-snug text-slate-900 dark:text-slate-100">{activeChild.categoryLabel}</div>
              <div className="text-xs text-slate-600 dark:text-slate-400">
                {pairs.length} pair{pairs.length !== 1 ? 's' : ''} registered
                {pairs.length > 0 ? ` · ${pairs.filter(pair => pair.checkedIn).length}/${pairs.length} checked in` : ''}
                {pairs.length >= activeMinimumTeams ? ` · Ready for ${activeChild.format === 'single_elimination' ? 'knockout' : 'groups'}` : pairs.length > 0 ? ` · ${activeMinimumTeams - pairs.length} more for minimum` : ''}
              </div>
            </div>
          </div>

          {canManageTeams && pairs.length > 0 && (
            <div className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
              <span className="text-sm font-semibold text-slate-700">Contact {activeChild.categoryLabel}</span>
              <ContactAllActions
                pairs={pairs}
                categoryLabelOf={categoryLabelOf}
                scopeLabel="category"
                soloRequests={activeChild ? unpairedSolosIn(requestsRecord, new Set([activeChild.id])) : []}
                eventName={`${tournament.name} ${activeChild.categoryLabel || ''}`}
              />
            </div>
          )}

          {pairs.length === 0 ? (
            <EmptyState
              icon={Users}
              title={`No pairs in ${activeChild.categoryLabel}`}
              description="Add pairs using the button above and select this category"
            />
          ) : (
            <>
              {canManagePayments && (
                <div className="flex sm:justify-end">
                  <Button variant={unpaidOnly ? 'danger' : 'secondary'} className={`w-full sm:w-auto ${unpaidOnly ? '' : 'border-red-200 text-red-800 hover:border-red-300 hover:bg-red-50'}`} aria-pressed={unpaidOnly} onClick={() => setUnpaidOnly((value) => !value)}>
                    Unpaid only ({countUnpaid(pairs)})
                  </Button>
                </div>
              )}
              <div className="grid gap-3 grid-cols-1 xl:grid-cols-2">
                {visiblePairs.map((pair, i) => (
                  editingPairId === pair.id ? (
                    <div key={pair.id} className={`xl:col-span-2 rounded-lg border-2 p-4 sm:p-5 ${activeTheme.border} ${activeTheme.soft} animate-fadeIn`}>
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
                        <Select label="Skill Level" value={editSkillLevel} onChange={(e) => setEditSkillLevel(e.target.value as SkillLevel | '')}
                          options={[
                            { value: '', label: 'Not set (optional)' },
                            { value: 'beginner', label: '🟢 Beginner' },
                            { value: 'intermediate', label: '🟡 Intermediate' },
                            { value: 'advanced', label: '🔴 Advanced' },
                          ]} />
                      </div>
                      <div className="mt-4 grid grid-cols-2 gap-2 sm:flex">
                        <Button onClick={handleSaveEdit}><Check size={16} /> Save</Button>
                        <Button variant="ghost" onClick={() => setEditingPairId(null)}><X size={16} /> Cancel</Button>
                      </div>
                    </div>
                  ) : (
                    <div
                      key={pair.id}
                      className={`group relative overflow-hidden rounded-lg border ${activeTheme.border} bg-white p-4 transition-all hover:-translate-y-0.5 hover:shadow-lg sm:p-5 dark:bg-slate-800`}
                    >
                      <div className={`absolute inset-x-0 top-0 h-1 bg-gradient-to-r ${activeTheme.grad}`} />
                      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-4">
                        <div className="min-w-0 flex-1 space-y-3">
                          <div className="flex items-start gap-3">
                            <div className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br ${activeTheme.grad} text-base font-bold text-white shadow-md sm:h-12 sm:w-12 sm:text-lg`}>
                              #{pair.seeding || i + 1}
                            </div>
                            <div className="min-w-0 flex-1">
                              <h3 title={pair.teamName} className="line-clamp-2 break-words text-base font-bold leading-snug text-slate-900 sm:text-lg dark:text-slate-100">{pair.teamName}</h3>
                              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                                {pair.skillLevel && (
                                  <Badge variant={pair.skillLevel === 'advanced' ? 'danger' : pair.skillLevel === 'intermediate' ? 'warning' : 'success'} size="sm">
                                    {skillLevelEmoji(pair.skillLevel)} {formatSkillLevel(pair.skillLevel)}
                                  </Badge>
                                )}
                                <Badge variant={pair.checkedIn ? 'success' : 'default'} size="sm">
                                  {pair.checkedIn ? 'Checked in' : 'Not checked in'}
                                </Badge>
                                {pair.withdrawnAt && <Badge variant="danger" size="sm">Withdrawn</Badge>}
                              </div>
                            </div>
                          </div>

                          <PairPaymentControl pair={pair} />

                          {/* Players */}
                          {canManageTeams ? (
                            <TeamContacts pair={pair} eventName={tournament.name} />
                          ) : (
                            <div className="space-y-1.5">
                              {[pair.player1, pair.player2].map((player, idx) => (
                                <div key={idx} className="flex items-center gap-2.5">
                                  <div className={`flex items-center justify-center w-7 h-7 rounded-full bg-gradient-to-br ${activeTheme.grad} text-white text-[11px] font-bold shrink-0 shadow-sm`}>
                                    {getInitials(player.name)}
                                  </div>
                                  <span title={player.name} className="truncate text-sm font-medium text-slate-800 dark:text-slate-200">{player.name}</span>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>

                        {canManageTeams && (
                          <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-slate-100 pt-3 transition-opacity sm:flex-col sm:items-stretch sm:gap-1 sm:border-0 sm:pt-0 lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 dark:border-slate-700">
                            {!pair.withdrawnAt && (
                              <IconButton size="sm" variant="outline" onClick={() => setPairCheckIn(pair.id, !pair.checkedIn)} className="hover:text-green-700 sm:border-transparent sm:bg-transparent" title={pair.checkedIn ? 'Undo check-in' : 'Check in pair'} aria-label={pair.checkedIn ? 'Undo check-in' : 'Check in pair'}>
                                <Check size={18} aria-hidden="true" />
                              </IconButton>
                            )}
                            <IconButton size="sm" variant="outline" onClick={() => handleStartEdit(pair)} className="hover:text-primary-700 sm:border-transparent sm:bg-transparent" title="Edit pair" aria-label="Edit pair">
                              <Pencil size={18} aria-hidden="true" />
                            </IconButton>
                            {children.length > 1 && (
                              <IconButton size="sm" variant="outline" onClick={() => { setMovePairId(pair.id); setMoveTargetId(''); }} className="hover:text-primary-700 sm:border-transparent sm:bg-transparent" title="Move to category…" aria-label={`Move ${pair.teamName} to category…`}>
                                <FolderInput size={18} aria-hidden="true" />
                              </IconButton>
                            )}
                            {!pair.withdrawnAt && (
                              <IconButton size="sm" variant="outline" onClick={() => setWithdrawPairId(pair.id)} className="hover:text-amber-700 sm:border-transparent sm:bg-transparent" title="Withdraw pair" aria-label="Withdraw pair">
                                <UserX size={18} aria-hidden="true" />
                              </IconButton>
                            )}
                            <IconButton size="sm" variant="outline" onClick={() => setDeleteConfirmId(pair.id)} className="hover:border-red-200 hover:bg-red-50 hover:text-red-700 sm:border-transparent sm:bg-transparent" title="Remove pair" aria-label="Remove pair">
                              <Trash2 size={18} aria-hidden="true" />
                            </IconButton>
                          </div>
                        )}
                      </div>
                    </div>
                  )
                ))}
              </div>
              {pairs.length >= activeMinimumTeams && activeCanProceed && (
                <div className={`flex flex-col gap-3 rounded-lg bg-gradient-to-r p-4 text-white shadow-lg sm:flex-row sm:items-center ${activeTheme.grad}`}>
                  <div className="flex-1">
                    <div className="text-xs uppercase tracking-wider opacity-80 font-semibold">Ready to start</div>
                    <div className="text-lg font-bold">{pairs.length} pairs registered in {activeChild.categoryLabel}</div>
                  </div>
                  <button onClick={() => handleProceed(activeChild.id)} className="flex min-h-12 items-center justify-center gap-2 rounded-lg bg-white px-5 py-3 text-center font-semibold text-slate-900 shadow-md transition-all hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-slate-700 sm:whitespace-nowrap">
                    Proceed to {activeChild.format === 'single_elimination' ? 'Knockout' : 'Groups'} <ArrowRight size={16} />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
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
    </div>
  );
}

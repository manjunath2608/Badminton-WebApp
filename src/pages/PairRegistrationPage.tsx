import { useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';
import { usePairStore } from '../stores/pairStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { useGroupStore } from '../stores/groupStore';
import { useMatchStore } from '../stores/matchStore';
import { Card, CardHeader } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { EmptyState } from '../components/common/EmptyState';
import { Badge } from '../components/common/Badge';
import { Select } from '../components/common/Select';
import { HeaderChip, PageHeader } from '../components/common/PageHeader';
import { Users, Plus, Trash2, ArrowUpDown, Pencil, Check, X, UserX } from 'lucide-react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { useToastStore } from '../stores/toastStore';
import { Pair, SkillLevel } from '../types';
import { formatSkillLevel, skillLevelEmoji } from '../utils/formatters';
import { CategoryRegistrationView } from '../components/CategoryRegistrationView';
import { getActivePairsForTournament, hasDuplicatePlayerInPairs, normalizePlayerName } from '../utils/pairs';
import { getMinimumTeamsForFormat } from '../utils/tournamentFormats';
import { usePermissions } from '../hooks/usePermissions';
import { WithdrawalForfeitWizard } from '../components/WithdrawalForfeitWizard';
import { RegistrationRequestsPanel } from '../components/RegistrationRequestsPanel';
import { PairPaymentControl } from '../components/PairPayment';
import { PaymentsSummary } from '../components/PaymentsSummary';
import { useRegistrationRequestStore } from '../stores/registrationRequestStore';
import { unpairedSolosIn } from '../utils/partnerPairing';
import { countUnpaid, pairPaymentState } from '../utils/payment';
import { ContactAllActions, TeamContacts } from '../components/TeamContacts';
import { validateEmail } from '../utils/email';
import { normalizeSwedishMobile } from '../utils/swedishPhone';

export function PairRegistrationPage() {
  const { id: tid } = useParams<{ id: string }>();
  const [searchParams] = useSearchParams();
  const linkedView = searchParams.get('view') === 'partners' ? 'partners' : searchParams.get('view') === 'requests' ? 'requests' : undefined;
  const navigate = useNavigate();
  const pairsRecord = usePairStore((s) => s.pairs);
  const addPair = usePairStore((s) => s.addPair);
  const updatePair = usePairStore((s) => s.updatePair);
  const deletePair = usePairStore((s) => s.deletePair);
  const bulkSetSeeding = usePairStore((s) => s.bulkSetSeeding);
  const setPairCheckIn = usePairStore((s) => s.setPairCheckIn);
  const bulkSetCheckIn = usePairStore((s) => s.bulkSetCheckIn);
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const setStatus = useTournamentStore((s) => s.setTournamentStatus);
  const groupsRecord = useGroupStore((s) => s.groups);
  const matchesRecord = useMatchStore((s) => s.matches);
  const pairs = useMemo(() => getActivePairsForTournament(pairsRecord, tid || ''), [pairsRecord, tid]);
  const requestsRecord = useRegistrationRequestStore((s) => s.requests);
  const waitingSolos = useMemo(() => unpairedSolosIn(requestsRecord, new Set([tid || ''])), [requestsRecord, tid]);
  const addToast = useToastStore((s) => s.addToast);
  const { canManageTeams, canManageGroups, canManageKnockout, canEditSettings } = usePermissions();
  const [showForm, setShowForm] = useState(false);
  const [unpaidOnly, setUnpaidOnly] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [p1, setP1] = useState(''); const [p2, setP2] = useState('');
  const [ph1, setPh1] = useState(''); const [ph2, setPh2] = useState('');
  const [em1, setEm1] = useState(''); const [em2, setEm2] = useState('');
  const [skillLevel, setSkillLevel] = useState<SkillLevel | ''>('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [withdrawPairId, setWithdrawPairId] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // ── Edit state ──
  const [editingPairId, setEditingPairId] = useState<string | null>(null);
  const [editTeamName, setEditTeamName] = useState('');
  const [editP1, setEditP1] = useState(''); const [editP2, setEditP2] = useState('');
  const [editPh1, setEditPh1] = useState(''); const [editPh2, setEditPh2] = useState('');
  const [editEm1, setEditEm1] = useState(''); const [editEm2, setEditEm2] = useState('');
  const [editSkillLevel, setEditSkillLevel] = useState<SkillLevel | ''>('');
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});

  // ── Tourny Style: child tournament registration must happen at the parent,
  // so redirect up to the parent's registration page (which shows all categories) ──
  useEffect(() => {
    if (tournament?.parentTournamentId) {
      navigate(`/tournament/${tournament.parentTournamentId}/registration?category=${tournament.categoryId || ''}`, { replace: true });
    }
  }, [tournament?.parentTournamentId, tournament?.categoryId, navigate]);

  if (!tid || !tournament) return null;
  if (tournament.parentTournamentId) return null; // redirecting

  // ── Tourny Style (parent): delegate to CategoryRegistrationView ──
  if (tournament.tournyStyleEnabled && tournament.childTournamentIds?.length) {
    return <CategoryRegistrationView tournament={tournament} />;
  }

  const checkedInCount = pairs.filter((pair) => pair.checkedIn).length;
  const unpaidCount = countUnpaid(pairs);
  const visiblePairs = unpaidOnly ? pairs.filter((pair) => pairPaymentState(pair) === 'unpaid') : pairs;
  const needsCategorySetup = tournament.eventMode === 'tourny_style' && !tournament.childTournamentIds?.length;
  const minimumTeams = getMinimumTeamsForFormat(tournament.format);
  const canProceed = tournament.format === 'single_elimination' ? canManageKnockout : canManageGroups;
  const pairIsLocked = (pairId: string) => (
    Object.values(groupsRecord).some((group) => group.tournamentId === tid && group.pairIds.includes(pairId))
    || Object.values(matchesRecord).some((match) => (
      match.tournamentId === tid && (match.pair1Id === pairId || match.pair2Id === pairId)
    ))
  );
  const deleteCandidate = deleteConfirmId ? pairs.find((pair) => pair.id === deleteConfirmId) : undefined;
  const deleteCandidateLocked = deleteCandidate ? pairIsLocked(deleteCandidate.id) : false;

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

  const handleAdd = () => {
    if (!canManageTeams) return;
    const errors: Record<string, string> = {};
    if (!teamName.trim()) errors.teamName = 'Team name is required';
    if (!p1.trim()) errors.p1 = 'Player 1 name is required';
    if (!p2.trim()) errors.p2 = 'Player 2 name is required';
    if (p1.trim() && p2.trim() && normalizePlayerName(p1) === normalizePlayerName(p2)) {
      errors.p2 = 'Player 2 must be a different player';
    }
    if (p1.trim() && hasDuplicatePlayerInPairs(pairs, p1)) {
      errors.p1 = 'This player is already registered in another pair';
    }
    if (p2.trim() && hasDuplicatePlayerInPairs(pairs, p2)) {
      errors.p2 = 'This player is already registered in another pair';
    }
    // Check for duplicate team names
    if (teamName.trim() && pairs.some(p => p.teamName.toLowerCase() === teamName.trim().toLowerCase())) {
      errors.teamName = 'A team with this name already exists';
    }
    if (emailError(em1)) errors.em1 = emailError(em1)!;
    if (emailError(em2)) errors.em2 = emailError(em2)!;
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }
    setFormErrors({});
    addPair({ teamName: teamName.trim(), player1: { name: p1.trim(), phone: storedPhone(ph1), email: storedEmail(em1) },
      player2: { name: p2.trim(), phone: storedPhone(ph2), email: storedEmail(em2) }, tournamentId: tid,
      ...(skillLevel ? { skillLevel } : {}) });
    addToast({ type: 'success', message: `"${teamName.trim()}" registered` });
    setTeamName(''); setP1(''); setP2(''); setPh1(''); setPh2(''); setEm1(''); setEm2(''); setSkillLevel(''); setShowForm(false);
  };

  const handleStartEdit = (pair: Pair) => {
    if (!canManageTeams) return;
    setEditingPairId(pair.id);
    setEditTeamName(pair.teamName);
    setEditP1(pair.player1.name);
    setEditP2(pair.player2.name);
    setEditPh1(pair.player1.phone || '');
    setEditPh2(pair.player2.phone || '');
    setEditEm1(pair.player1.email || '');
    setEditEm2(pair.player2.email || '');
    setEditSkillLevel(pair.skillLevel || '');
    setEditErrors({});
  };

  const handleCancelEdit = () => {
    setEditingPairId(null);
    setEditErrors({});
  };

  const handleSaveEdit = () => {
    if (!canManageTeams) return;
    if (!editingPairId) return;
    const pair = pairs.find(p => p.id === editingPairId);
    if (!pair) return;

    const errors: Record<string, string> = {};
    if (!editTeamName.trim()) errors.editTeamName = 'Team name is required';
    if (!editP1.trim()) errors.editP1 = 'Player 1 name is required';
    if (!editP2.trim()) errors.editP2 = 'Player 2 name is required';
    if (editP1.trim() && editP2.trim() && normalizePlayerName(editP1) === normalizePlayerName(editP2)) {
      errors.editP2 = 'Player 2 must be a different player';
    }
    if (editP1.trim() && hasDuplicatePlayerInPairs(pairs, editP1, editingPairId)) {
      errors.editP1 = 'This player is already registered in another pair';
    }
    if (editP2.trim() && hasDuplicatePlayerInPairs(pairs, editP2, editingPairId)) {
      errors.editP2 = 'This player is already registered in another pair';
    }
    // Check for duplicate team name (excluding self)
    if (editTeamName.trim() && pairs.some(p => p.id !== editingPairId && p.teamName.toLowerCase() === editTeamName.trim().toLowerCase())) {
      errors.editTeamName = 'A team with this name already exists';
    }
    if (emailError(editEm1)) errors.editEm1 = emailError(editEm1)!;
    if (emailError(editEm2)) errors.editEm2 = emailError(editEm2)!;
    if (Object.keys(errors).length > 0) {
      setEditErrors(errors);
      return;
    }

    updatePair(editingPairId, {
      teamName: editTeamName.trim(),
      player1: { ...pair.player1, name: editP1.trim(), phone: storedPhone(editPh1), email: storedEmail(editEm1) },
      player2: { ...pair.player2, name: editP2.trim(), phone: storedPhone(editPh2), email: storedEmail(editEm2) },
      ...(editSkillLevel ? { skillLevel: editSkillLevel } : { skillLevel: undefined }),
    });
    addToast({ type: 'success', message: `"${editTeamName.trim()}" updated` });
    setEditingPairId(null);
    setEditErrors({});
  };

  const handleShuffle = () => {
    if (!canManageTeams) return;
    const s = [...pairs].sort(() => Math.random() - 0.5);
    const m: Record<string, number> = {};
    s.forEach((p, i) => { m[p.id] = i + 1; });
    bulkSetSeeding(m);
  };

  const handleAutoSeed = () => {
    if (!canManageTeams) return;
    const m: Record<string, number> = {};
    pairs.forEach((p, i) => { m[p.id] = i + 1; });
    bulkSetSeeding(m);
  };

  const handleProceed = () => {
    if (pairs.length < minimumTeams) return;
    if (tournament.format === 'single_elimination') {
      if (!canManageKnockout) return;
      if (tournament.status === 'registration' || tournament.status === 'setup') setStatus(tid, 'knockout');
      navigate(`/tournament/${tid}/knockout`);
      return;
    }
    if (!canManageGroups) return;
    if (tournament.status === 'registration' || tournament.status === 'setup') setStatus(tid, 'group_stage');
    navigate(`/tournament/${tid}/groups`);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Teams"
        title="Team Registration"
        description="Add teams, manage contact details, confirm arrivals, and keep seeding tidy before group creation."
        icon={Users}
        meta={
          <>
            <HeaderChip>{pairs.length} pair{pairs.length !== 1 ? 's' : ''} registered</HeaderChip>
            {pairs.length > 0 && <HeaderChip>{checkedInCount}/{pairs.length} checked in</HeaderChip>}
          </>
        }
        actions={!needsCategorySetup && canManageTeams ? (
          <div className="flex flex-wrap gap-2">
            {pairs.length > 0 && (
              <Button variant="secondary" onClick={() => bulkSetCheckIn(tid, true)}>
                <Check size={16} /> Check in all
              </Button>
            )}
            <Button onClick={() => setShowForm(true)}><Plus size={16} /> Add Pair</Button>
          </div>
        ) : undefined}
      />

      {needsCategorySetup ? (
        <EmptyState
          icon={Users}
          title="Configure categories before registration"
          description="Tourny Style needs at least one active category lane before teams can be registered."
          action={canEditSettings ? <Button onClick={() => navigate(`/tournament/${tid}/setup`)}>Configure Categories</Button> : undefined}
        />
      ) : (
        <>
          <PaymentsSummary tournamentIds={[tid]} canManageTeams={canManageTeams} />
          <RegistrationRequestsPanel
            tournamentId={tid}
            pairs={pairs}
            canManageTeams={canManageTeams}
            initialView={linkedView}
          />

          {canManageTeams && showForm && (
            <Card className="animate-fadeIn">
              <CardHeader title="Register New Pair" />
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2"><Input label="Team Name" value={teamName} onChange={(e) => { setTeamName(e.target.value); setFormErrors(prev => { const { teamName: _, ...rest } = prev; return rest; }); }} placeholder="e.g. Smash Bros" required autoFocus error={formErrors.teamName} /></div>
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
              <div className="flex gap-3 mt-5">
                <Button onClick={handleAdd} disabled={!teamName.trim() || !p1.trim() || !p2.trim()}>Register Pair</Button>
                <Button variant="ghost" onClick={() => setShowForm(false)}>Cancel</Button>
              </div>
            </Card>
          )}

          {pairs.length === 0 ? (
            <EmptyState
              icon={Users}
              title="No pairs registered"
              description={canManageTeams ? 'Start by adding pairs to your tournament' : 'An owner, admin, or editor needs to add teams before this event can start.'}
              action={canManageTeams && !showForm ? <Button onClick={() => setShowForm(true)}><Plus size={16} /> Add First Pair</Button> : undefined}
            />
          ) : (
            <>
              {canManageTeams && (
                <Card>
                  <CardHeader title="Contact everyone" subtitle={`All ${pairs.length} team${pairs.length === 1 ? '' : 's'} in ${tournament.name}`} />
                  <ContactAllActions
                    pairs={pairs}
                    categoryLabelOf={() => tournament.name}
                    scopeLabel="tournament"
                    eventName={tournament.name}
                    soloRequests={waitingSolos}
                  />
                </Card>
              )}
              <Card>
                <div className="flex items-center justify-between mb-4">
                  <CardHeader title="Registered Pairs" subtitle="Seeding order determines group placement" />
                  {canManageTeams && (
                    <div className="flex gap-2">
                      <Button variant={unpaidOnly ? 'primary' : 'ghost'} size="sm" aria-pressed={unpaidOnly} onClick={() => setUnpaidOnly((value) => !value)}>
                        Unpaid only ({unpaidCount})
                      </Button>
                      <Button variant="ghost" size="sm" onClick={handleAutoSeed}><ArrowUpDown size={14} /> Auto Seed</Button>
                      <Button variant="ghost" size="sm" onClick={handleShuffle}>Shuffle</Button>
                    </div>
                  )}
                </div>
                <div className="space-y-2">
                  {visiblePairs.map((pair, i) => (
                    canManageTeams && editingPairId === pair.id ? (
                      /* ── Inline Edit Form ── */
                      <div key={pair.id} className="p-4 rounded-lg border-2 border-primary-300 dark:border-primary-600 bg-primary-50/50 dark:bg-primary-900/20 animate-fadeIn">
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
                        <div className="flex gap-2 mt-4">
                          <Button size="sm" onClick={handleSaveEdit}><Check size={14} /> Save</Button>
                          <Button variant="ghost" size="sm" onClick={handleCancelEdit}><X size={14} /> Cancel</Button>
                        </div>
                      </div>
                    ) : (
                      /* ── Normal Display Row ── */
                      <div key={pair.id} className="flex flex-col gap-3 p-3 rounded-lg border border-slate-100 dark:border-slate-700 hover:border-slate-200 dark:hover:border-slate-600 transition-colors sm:flex-row sm:flex-wrap sm:items-center">
                        <div className="w-8 h-8 rounded-full bg-primary-100 dark:bg-primary-900/40 text-primary-700 dark:text-primary-400 flex items-center justify-center text-sm font-bold shrink-0">
                          {pair.seeding || i + 1}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="font-medium text-slate-900 dark:text-slate-100 truncate">{pair.teamName}</div>
                          <div className="text-xs text-slate-500 dark:text-slate-400">{pair.player1.name} & {pair.player2.name}</div>
                        </div>
                        {pair.skillLevel && (
                          <Badge variant={pair.skillLevel === 'advanced' ? 'danger' : pair.skillLevel === 'intermediate' ? 'warning' : 'success'}>
                            {skillLevelEmoji(pair.skillLevel)} {formatSkillLevel(pair.skillLevel)}
                          </Badge>
                        )}
                        {pair.withdrawnAt && <Badge variant="danger">Withdrawn</Badge>}
                        {canManageTeams && !pair.withdrawnAt && (
                          <Button
                            type="button"
                            size="sm"
                            variant={pair.checkedIn ? 'success' : 'secondary'}
                            onClick={() => setPairCheckIn(pair.id, !pair.checkedIn)}
                          >
                            <Check size={13} /> {pair.checkedIn ? 'Checked in' : 'Check in'}
                          </Button>
                        )}
                        {pair.seeding && pair.seeding <= 4 && <Badge variant="warning">Seed {pair.seeding}</Badge>}
                        {canManageTeams && (
                          <>
                            <button type="button" onClick={() => handleStartEdit(pair)}
                              className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-primary-500 dark:hover:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20 rounded-lg transition-colors shrink-0"
                              title="Edit pair" aria-label={`Edit pair ${pair.teamName}`}>
                              <Pencil size={15} />
                            </button>
                            {!pair.withdrawnAt && (
                              <button type="button" onClick={() => setWithdrawPairId(pair.id)}
                                className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-amber-600 dark:hover:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-900/20 rounded-lg transition-colors shrink-0"
                                title="Withdraw pair" aria-label={`Withdraw pair ${pair.teamName}`}>
                                <UserX size={15} />
                              </button>
                            )}
                            <button type="button" onClick={() => setDeleteConfirmId(pair.id)}
                              className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors shrink-0"
                              title="Remove pair" aria-label={`Remove pair ${pair.teamName}`}>
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                        <div className="w-full sm:basis-full">
                          <PairPaymentControl pair={pair} canEdit={canManageTeams} />
                        </div>
                        {canManageTeams && (
                          <div className="w-full sm:basis-full">
                            <TeamContacts pair={pair} eventName={tournament.name} />
                          </div>
                        )}
                      </div>
                    )
                  ))}
                </div>
              </Card>
              {pairs.length >= minimumTeams && canProceed && (
                <div className="flex items-center gap-4">
                  <Button onClick={handleProceed} size="lg">
                    {tournament.format === 'single_elimination' ? 'Proceed to Knockout →' : 'Proceed to Group Stage →'}
                  </Button>
                  <span className="text-sm text-slate-500 dark:text-slate-400">{checkedInCount}/{pairs.length} teams checked in</span>
                </div>
              )}
            </>
          )}
        </>
      )}

      <ConfirmDialog
        isOpen={!!deleteConfirmId}
        title="Remove Pair"
        message={deleteCandidateLocked
          ? 'This pair is already used in generated groups or matches. Keep the record for standings integrity and mark remaining matches as forfeits if they withdraw.'
          : 'Are you sure you want to remove this pair from the tournament?'}
        confirmLabel={deleteCandidateLocked ? 'Keep Pair' : 'Remove'}
        variant={deleteCandidateLocked ? 'warning' : 'danger'}
        onConfirm={() => {
          if (deleteConfirmId) {
            const pair = pairs.find(p => p.id === deleteConfirmId);
            if (deleteCandidateLocked) {
              addToast({ type: 'error', message: 'Cannot remove a team after groups or matches are generated' });
            } else if (canManageTeams) {
              deletePair(deleteConfirmId);
              addToast({ type: 'success', message: `"${pair?.teamName}" removed` });
            }
          }
          setDeleteConfirmId(null);
        }}
        onCancel={() => setDeleteConfirmId(null)}
      />
      <WithdrawalForfeitWizard
        pair={withdrawPairId ? pairs.find((pair) => pair.id === withdrawPairId) || null : null}
        isOpen={!!withdrawPairId}
        onClose={() => setWithdrawPairId(null)}
      />
    </div>
  );
}

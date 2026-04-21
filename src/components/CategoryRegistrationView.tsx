import { useState, useEffect } from 'react';
import { usePairStore } from '../stores/pairStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { Card, CardHeader } from './common/Card';
import { Button } from './common/Button';
import { Input } from './common/Input';
import { Select } from './common/Select';
import { Badge } from './common/Badge';
import { EmptyState } from './common/EmptyState';
import { ConfirmDialog } from './common/ConfirmDialog';
import { Users, Plus, Trash2, Pencil, Check, X } from 'lucide-react';
import { useToastStore } from '../stores/toastStore';
import { Tournament, Pair, SkillLevel, CategoryConfig } from '../types';
import { formatSkillLevel, skillLevelEmoji } from '../utils/formatters';
import { useNavigate } from 'react-router-dom';
import { usePermissions } from '../hooks/usePermissions';

interface Props {
  tournament: Tournament; // The PARENT tournament
}

export function CategoryRegistrationView({ tournament }: Props) {
  const navigate = useNavigate();
  const { addPair, updatePair, deletePair, getPairsByTournament } = usePairStore();
  const getChildTournaments = useTournamentStore((s) => s.getChildTournaments);
  const setStatus = useTournamentStore((s) => s.setTournamentStatus);
  const addToast = useToastStore((s) => s.addToast);
  const { canManageTeams, canManageGroups } = usePermissions();

  const children = getChildTournaments(tournament.id);
  const activeCategories = tournament.tournyStyleCategories?.filter(c => c.isActive) || [];

  // Tab state — which category is selected
  const [activeTab, setActiveTab] = useState<string>(children[0]?.id || '');
  const activeChild = children.find(c => c.id === activeTab);

  // Reset tab if current one no longer exists (category toggled off)
  useEffect(() => {
    if (children.length > 0 && !children.find(c => c.id === activeTab)) {
      setActiveTab(children[0].id);
    }
  }, [children, activeTab]);

  // Add form state
  const [showForm, setShowForm] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [p1, setP1] = useState(''); const [p2, setP2] = useState('');
  const [ph1, setPh1] = useState(''); const [ph2, setPh2] = useState('');
  const [skillLevel, setSkillLevel] = useState<SkillLevel | ''>('');
  const [selectedCategoryIds, setSelectedCategoryIds] = useState<string[]>([]);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Edit state
  const [editingPairId, setEditingPairId] = useState<string | null>(null);
  const [editTeamName, setEditTeamName] = useState('');
  const [editP1, setEditP1] = useState(''); const [editP2, setEditP2] = useState('');
  const [editPh1, setEditPh1] = useState(''); const [editPh2, setEditPh2] = useState('');
  const [editSkillLevel, setEditSkillLevel] = useState<SkillLevel | ''>('');
  const [editErrors, setEditErrors] = useState<Record<string, string>>({});

  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);

  // Get pairs for the active child tournament
  const pairs = activeChild ? getPairsByTournament(activeChild.id) : [];

  // Total pairs across all children
  const totalPairs = children.reduce((sum, child) => sum + getPairsByTournament(child.id).length, 0);

  const handleAdd = () => {
    const errors: Record<string, string> = {};
    if (!teamName.trim()) errors.teamName = 'Team name is required';
    if (!p1.trim()) errors.p1 = 'Player 1 name is required';
    if (!p2.trim()) errors.p2 = 'Player 2 name is required';
    if (selectedCategoryIds.length === 0) errors.categories = 'Select at least one category';

    // Check for duplicate team name within each selected category's child tournament
    for (const childId of selectedCategoryIds) {
      const childPairs = getPairsByTournament(childId);
      if (teamName.trim() && childPairs.some(p => p.teamName.toLowerCase() === teamName.trim().toLowerCase())) {
        const child = children.find(c => c.id === childId);
        errors.teamName = `Team name already exists in ${child?.categoryLabel || 'a category'}`;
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
        player1: { name: p1.trim(), phone: ph1.trim() || undefined },
        player2: { name: p2.trim(), phone: ph2.trim() || undefined },
        tournamentId: childId,
        ...(skillLevel ? { skillLevel } : {}),
      });
    }

    addToast({ type: 'success', message: `"${teamName.trim()}" registered in ${selectedCategoryIds.length} categor${selectedCategoryIds.length === 1 ? 'y' : 'ies'}` });
    setTeamName(''); setP1(''); setP2(''); setPh1(''); setPh2(''); setSkillLevel('');
    setSelectedCategoryIds([]); setShowForm(false);
  };

  const handleStartEdit = (pair: Pair) => {
    setEditingPairId(pair.id);
    setEditTeamName(pair.teamName);
    setEditP1(pair.player1.name); setEditP2(pair.player2.name);
    setEditPh1(pair.player1.phone || ''); setEditPh2(pair.player2.phone || '');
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
    if (editTeamName.trim() && pairs.some(p => p.id !== editingPairId && p.teamName.toLowerCase() === editTeamName.trim().toLowerCase())) {
      errors.editTeamName = 'A team with this name already exists';
    }
    if (Object.keys(errors).length > 0) { setEditErrors(errors); return; }

    updatePair(editingPairId, {
      teamName: editTeamName.trim(),
      player1: { ...pair.player1, name: editP1.trim(), phone: editPh1.trim() || undefined },
      player2: { ...pair.player2, name: editP2.trim(), phone: editPh2.trim() || undefined },
      ...(editSkillLevel ? { skillLevel: editSkillLevel } : { skillLevel: undefined }),
    });
    addToast({ type: 'success', message: `"${editTeamName.trim()}" updated` });
    setEditingPairId(null); setEditErrors({});
  };

  const handleProceed = (childId: string) => {
    const child = children.find(c => c.id === childId);
    if (child && (child.status === 'registration' || child.status === 'setup')) {
      setStatus(childId, 'group_stage');
    }
    navigate(`/tournament/${childId}/groups`);
  };

  const toggleCategory = (childId: string) => {
    setSelectedCategoryIds(prev =>
      prev.includes(childId) ? prev.filter(id => id !== childId) : [...prev, childId]
    );
  };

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

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Team Registration</h2>
          <p className="text-slate-500 dark:text-slate-400 mt-1">
            {totalPairs} pair{totalPairs !== 1 ? 's' : ''} across {children.length} categor{children.length === 1 ? 'y' : 'ies'}
          </p>
        </div>
        {canManageTeams && <Button onClick={() => setShowForm(true)}><Plus size={16} /> Add Pair</Button>}
      </div>

      {/* ═══ Add Pair Form (multi-category) ═══ */}
      {showForm && (
        <Card className="animate-fadeIn">
          <CardHeader title="Register New Pair" subtitle="Select which categories to enter" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Input label="Team Name" value={teamName} onChange={(e) => { setTeamName(e.target.value); setFormErrors(prev => { const { teamName: _, ...rest } = prev; return rest; }); }} placeholder="e.g. Smash Bros" required autoFocus error={formErrors.teamName} />
            </div>
            <Input label="Player 1 Name" value={p1} onChange={(e) => { setP1(e.target.value); setFormErrors(prev => { const { p1: _, ...rest } = prev; return rest; }); }} required error={formErrors.p1} />
            <Input label="Player 1 Phone" value={ph1} onChange={(e) => setPh1(e.target.value)} placeholder="Optional" />
            <Input label="Player 2 Name" value={p2} onChange={(e) => { setP2(e.target.value); setFormErrors(prev => { const { p2: _, ...rest } = prev; return rest; }); }} required error={formErrors.p2} />
            <Input label="Player 2 Phone" value={ph2} onChange={(e) => setPh2(e.target.value)} placeholder="Optional" />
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
                    className={`flex items-center gap-2 p-2.5 rounded-lg border-2 transition-all text-left text-sm ${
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

          <div className="flex gap-3 mt-5">
            <Button onClick={handleAdd} disabled={!teamName.trim() || !p1.trim() || !p2.trim() || selectedCategoryIds.length === 0}>
              Register Pair
            </Button>
            <Button variant="ghost" onClick={() => { setShowForm(false); setFormErrors({}); setSelectedCategoryIds([]); }}>Cancel</Button>
          </div>
        </Card>
      )}

      {/* ═══ Category Tabs ═══ */}
      <div className="flex gap-1.5 overflow-x-auto pb-1">
        {children.map(child => {
          const cat = activeCategories.find(c => c.id === child.categoryId);
          const childPairCount = getPairsByTournament(child.id).length;
          return (
            <button
              key={child.id}
              onClick={() => setActiveTab(child.id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium whitespace-nowrap transition-colors ${
                activeTab === child.id
                  ? 'bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-400'
                  : 'bg-slate-100 text-slate-500 hover:bg-slate-200 dark:bg-slate-700 dark:text-slate-400 dark:hover:bg-slate-600'
              }`}
            >
              <span>{cat?.emoji || '🏸'}</span>
              {child.categoryLabel}
              <Badge variant="default" size="sm">{childPairCount}</Badge>
            </button>
          );
        })}
      </div>

      {/* ═══ Pairs for active category ═══ */}
      {activeChild && (
        pairs.length === 0 ? (
          <EmptyState
            icon={Users}
            title={`No pairs in ${activeChild.categoryLabel}`}
            description="Add pairs using the button above and select this category"
          />
        ) : (
          <>
            <Card>
              <CardHeader title={`${activeChild.categoryLabel}`} subtitle={`${pairs.length} pair${pairs.length !== 1 ? 's' : ''} registered`} />
              <div className="space-y-2">
                {pairs.map((pair, i) => (
                  editingPairId === pair.id ? (
                    <div key={pair.id} className="p-4 rounded-lg border-2 border-primary-300 dark:border-primary-600 bg-primary-50/50 dark:bg-primary-900/20 animate-fadeIn">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                          <Input label="Team Name" value={editTeamName} onChange={(e) => { setEditTeamName(e.target.value); setEditErrors(prev => { const { editTeamName: _, ...rest } = prev; return rest; }); }} required autoFocus error={editErrors.editTeamName} />
                        </div>
                        <Input label="Player 1 Name" value={editP1} onChange={(e) => { setEditP1(e.target.value); setEditErrors(prev => { const { editP1: _, ...rest } = prev; return rest; }); }} required error={editErrors.editP1} />
                        <Input label="Player 1 Phone" value={editPh1} onChange={(e) => setEditPh1(e.target.value)} placeholder="Optional" />
                        <Input label="Player 2 Name" value={editP2} onChange={(e) => { setEditP2(e.target.value); setEditErrors(prev => { const { editP2: _, ...rest } = prev; return rest; }); }} required error={editErrors.editP2} />
                        <Input label="Player 2 Phone" value={editPh2} onChange={(e) => setEditPh2(e.target.value)} placeholder="Optional" />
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
                        <Button variant="ghost" size="sm" onClick={() => setEditingPairId(null)}><X size={14} /> Cancel</Button>
                      </div>
                    </div>
                  ) : (
                    <div key={pair.id} className="flex items-center gap-3 p-3 rounded-lg border border-slate-100 dark:border-slate-700 hover:border-slate-200 dark:hover:border-slate-600 transition-colors">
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
                      {canManageTeams && (
                        <>
                          <button onClick={() => handleStartEdit(pair)}
                            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-primary-500 dark:hover:text-primary-400 hover:bg-primary-50 dark:hover:bg-primary-900/20 rounded-lg transition-colors shrink-0" title="Edit pair">
                            <Pencil size={15} />
                          </button>
                          <button onClick={() => setDeleteConfirmId(pair.id)}
                            className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors shrink-0" title="Remove pair">
                            <Trash2 size={15} />
                          </button>
                        </>
                      )}
                    </div>
                  )
                ))}
              </div>
            </Card>
            {pairs.length >= 4 && canManageGroups && (
              <div className="flex items-center gap-4">
                <Button onClick={() => handleProceed(activeChild.id)} size="lg">
                  Proceed {activeChild.categoryLabel} to Groups →
                </Button>
                <span className="text-sm text-slate-500 dark:text-slate-400">{pairs.length} pairs ready</span>
              </div>
            )}
          </>
        )
      )}

      <ConfirmDialog
        isOpen={!!deleteConfirmId}
        title="Remove Pair"
        message="Are you sure you want to remove this pair from this category?"
        confirmLabel="Remove"
        variant="danger"
        onConfirm={() => {
          if (deleteConfirmId) {
            const pair = pairs.find(p => p.id === deleteConfirmId);
            deletePair(deleteConfirmId);
            addToast({ type: 'success', message: `"${pair?.teamName}" removed` });
          }
          setDeleteConfirmId(null);
        }}
        onCancel={() => setDeleteConfirmId(null)}
      />
    </div>
  );
}

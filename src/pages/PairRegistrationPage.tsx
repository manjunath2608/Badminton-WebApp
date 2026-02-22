import { useParams, useNavigate } from 'react-router-dom';
import { usePairStore } from '../stores/pairStore';
import { useTournamentStore } from '../stores/tournamentStore';
import { Card, CardHeader } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Input } from '../components/common/Input';
import { EmptyState } from '../components/common/EmptyState';
import { Badge } from '../components/common/Badge';
import { Select } from '../components/common/Select';
import { Users, Plus, Trash2, ArrowUpDown } from 'lucide-react';
import { useState } from 'react';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { useToastStore } from '../stores/toastStore';
import { SkillLevel } from '../types';
import { formatSkillLevel, skillLevelEmoji } from '../utils/formatters';

export function PairRegistrationPage() {
  const { id: tid } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { addPair, deletePair, getPairsByTournament, bulkSetSeeding } = usePairStore();
  const tournament = useTournamentStore((s) => tid ? s.tournaments[tid] : undefined);
  const setStatus = useTournamentStore((s) => s.setTournamentStatus);
  const pairs = getPairsByTournament(tid || '');
  const addToast = useToastStore((s) => s.addToast);
  const [showForm, setShowForm] = useState(false);
  const [teamName, setTeamName] = useState('');
  const [p1, setP1] = useState(''); const [p2, setP2] = useState('');
  const [ph1, setPh1] = useState(''); const [ph2, setPh2] = useState('');
  const [skillLevel, setSkillLevel] = useState<SkillLevel | ''>('');
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  if (!tid || !tournament) return null;

  const handleAdd = () => {
    const errors: Record<string, string> = {};
    if (!teamName.trim()) errors.teamName = 'Team name is required';
    if (!p1.trim()) errors.p1 = 'Player 1 name is required';
    if (!p2.trim()) errors.p2 = 'Player 2 name is required';
    // Check for duplicate team names
    if (teamName.trim() && pairs.some(p => p.teamName.toLowerCase() === teamName.trim().toLowerCase())) {
      errors.teamName = 'A team with this name already exists';
    }
    if (Object.keys(errors).length > 0) {
      setFormErrors(errors);
      return;
    }
    setFormErrors({});
    addPair({ teamName: teamName.trim(), player1: { name: p1.trim(), phone: ph1.trim() || undefined },
      player2: { name: p2.trim(), phone: ph2.trim() || undefined }, tournamentId: tid,
      ...(skillLevel ? { skillLevel } : {}) });
    addToast({ type: 'success', message: `"${teamName.trim()}" registered` });
    setTeamName(''); setP1(''); setP2(''); setPh1(''); setPh2(''); setSkillLevel(''); setShowForm(false);
  };

  const handleShuffle = () => {
    const s = [...pairs].sort(() => Math.random() - 0.5);
    const m: Record<string, number> = {};
    s.forEach((p, i) => { m[p.id] = i + 1; });
    bulkSetSeeding(m);
  };

  const handleAutoSeed = () => {
    const m: Record<string, number> = {};
    pairs.forEach((p, i) => { m[p.id] = i + 1; });
    bulkSetSeeding(m);
  };

  const handleProceed = () => {
    if (tournament.status === 'registration' || tournament.status === 'setup') setStatus(tid, 'group_stage');
    navigate(`/tournament/${tid}/groups`);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div><h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Team Registration</h2>
          <p className="text-slate-500 dark:text-slate-400 mt-1">{pairs.length} pair{pairs.length !== 1 ? 's' : ''} registered</p></div>
        <Button onClick={() => setShowForm(true)}><Plus size={16} /> Add Pair</Button>
      </div>

      {showForm && (
        <Card className="animate-fadeIn">
          <CardHeader title="Register New Pair" />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2"><Input label="Team Name" value={teamName} onChange={(e) => { setTeamName(e.target.value); setFormErrors(prev => { const { teamName: _, ...rest } = prev; return rest; }); }} placeholder="e.g. Smash Bros" required autoFocus error={formErrors.teamName} /></div>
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
          <div className="flex gap-3 mt-5">
            <Button onClick={handleAdd} disabled={!teamName.trim() || !p1.trim() || !p2.trim()}>Register Pair</Button>
            <Button variant="ghost" onClick={() => setShowForm(false)}>Cancel</Button>
          </div>
        </Card>
      )}

      {pairs.length === 0 ? (
        <EmptyState icon={Users} title="No pairs registered" description="Start by adding pairs to your tournament"
          action={!showForm ? <Button onClick={() => setShowForm(true)}><Plus size={16} /> Add First Pair</Button> : undefined} />
      ) : (
        <>
          <Card>
            <div className="flex items-center justify-between mb-4">
              <CardHeader title="Registered Pairs" subtitle="Seeding order determines group placement" />
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={handleAutoSeed}><ArrowUpDown size={14} /> Auto Seed</Button>
                <Button variant="ghost" size="sm" onClick={handleShuffle}>Shuffle</Button>
              </div>
            </div>
            <div className="space-y-2">
              {pairs.map((pair, i) => (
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
                  {pair.seeding && pair.seeding <= 4 && <Badge variant="warning">Seed {pair.seeding}</Badge>}
                  <button onClick={() => setDeleteConfirmId(pair.id)}
                    className="p-1.5 text-slate-400 dark:text-slate-500 hover:text-red-500 dark:hover:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 rounded-lg transition-colors shrink-0">
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          </Card>
          {pairs.length >= 4 && (
            <div className="flex items-center gap-4">
              <Button onClick={handleProceed} size="lg">Proceed to Group Stage →</Button>
              <span className="text-sm text-slate-500 dark:text-slate-400">{pairs.length} pairs ready</span>
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        isOpen={!!deleteConfirmId}
        title="Remove Pair"
        message="Are you sure you want to remove this pair from the tournament?"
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

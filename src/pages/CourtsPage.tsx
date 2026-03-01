import { useParams } from 'react-router-dom';
import { useState } from 'react';
import { useCourtStore } from '../stores/courtStore';
import { useMatchStore } from '../stores/matchStore';
import { usePairStore } from '../stores/pairStore';
import { Card } from '../components/common/Card';
import { Button } from '../components/common/Button';
import { Badge } from '../components/common/Badge';
import { EmptyState } from '../components/common/EmptyState';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { Timer, Play, Pause, Wrench } from 'lucide-react';
import { formatCourtStatus, formatMatchScoreLine } from '../utils/formatters';
import { ensureArray } from '../utils/firebaseSanitize';
import { usePermissions } from '../hooks/usePermissions';

export function CourtsPage() {
  const { id: tid } = useParams<{ id: string }>();
  const { getCourtsByTournament, updateCourtStatus, releaseCourtFromMatch } = useCourtStore();
  const { getMatch } = useMatchStore();
  const { getPair } = usePairStore();
  const { canManageCourts } = usePermissions();
  const [confirmAction, setConfirmAction] = useState<{ action: () => void; title: string; message: string; variant?: 'danger' | 'warning' } | null>(null);

  if (!tid) return null;
  const courts = getCourtsByTournament(tid);

  if (courts.length === 0) return (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Court Management</h2>
      <EmptyState icon={Timer} title="No courts configured" description="Set up courts in Tournament Settings first." />
    </div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-slate-100">Court Management</h2>
        <p className="text-slate-500 dark:text-slate-400 mt-1">{courts.filter(c=>c.status==='available').length} of {courts.length} courts available</p>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {courts.map(court => {
          const cm = court.currentMatchId ? getMatch(court.currentMatchId) : null;
          const p1 = cm ? getPair(cm.pair1Id) : null;
          const p2 = cm ? getPair(cm.pair2Id) : null;
          const borderColor = court.status === 'in_use'
            ? 'border-red-200 dark:border-red-800/60 bg-red-50/30 dark:bg-red-900/20'
            : court.status === 'maintenance'
            ? 'border-amber-200 dark:border-amber-800/60 bg-amber-50/30 dark:bg-amber-900/20'
            : 'border-green-200 dark:border-green-800/60 bg-green-50/30 dark:bg-green-900/20';
          return (
            <Card key={court.id} className={borderColor}>
              <div className="flex items-center justify-between mb-3">
                <h3 className="font-semibold text-slate-900 dark:text-slate-100">{court.name}</h3>
                <Badge variant={court.status==='available'?'success':court.status==='in_use'?'live':'warning'}>{formatCourtStatus(court.status)}</Badge>
              </div>
              {cm && p1 && p2 ? (
                <div className="text-sm space-y-1 mb-3">
                  <div className="font-medium text-slate-900 dark:text-slate-100">{p1.teamName} vs {p2.teamName}</div>
                  {ensureArray(cm.score.sets).length > 0 && <div className="text-slate-500 dark:text-slate-400 font-mono">{formatMatchScoreLine(cm.score.sets)}</div>}
                </div>
              ) : <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">{court.matchesPlayed} matches played</p>}
              {canManageCourts && (
                <div className="flex gap-2">
                  {court.status === 'in_use' && (
                    <Button size="sm" variant="secondary" onClick={() => setConfirmAction({
                      action: () => releaseCourtFromMatch(court.id),
                      title: `Release ${court.name}`,
                      message: 'This will release the court from its current match. The match will continue but no longer be assigned to this court.',
                      variant: 'warning',
                    })}><Pause size={12} /> Release</Button>
                  )}
                  {court.status === 'available' && (
                    <Button size="sm" variant="ghost" onClick={() => setConfirmAction({
                      action: () => updateCourtStatus(court.id, 'maintenance'),
                      title: `${court.name} — Maintenance`,
                      message: 'Mark this court as under maintenance? It will not be available for matches until reactivated.',
                      variant: 'warning',
                    })}><Wrench size={12} /> Maintenance</Button>
                  )}
                  {court.status === 'maintenance' && (
                    <Button size="sm" variant="success" onClick={() => updateCourtStatus(court.id, 'available')}><Play size={12} /> Activate</Button>
                  )}
                </div>
              )}
            </Card>
          );
        })}
      </div>

      <ConfirmDialog
        isOpen={!!confirmAction}
        title={confirmAction?.title || ''}
        message={confirmAction?.message || ''}
        confirmLabel="Confirm"
        variant={confirmAction?.variant || 'warning'}
        onConfirm={() => { confirmAction?.action(); setConfirmAction(null); }}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}

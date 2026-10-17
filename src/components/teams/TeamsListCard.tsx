import type { ReactNode } from 'react';
import { ArrowUpDown } from 'lucide-react';
import { Button } from '../common/Button';
import { SectionCard } from '../layout/SectionCard';

interface TeamsListCardProps {
  title?: string;
  description: string;
  /** Seeding buttons stay VISIBLE in the card header (never in an overflow menu). Single events only. */
  onAutoSeed?: () => void;
  onShuffle?: () => void;
  /** Present only for roles that may see payments. */
  unpaidFilter?: { count: number; active: boolean; onToggle: () => void };
  children: ReactNode;
}

/** The "Registered Pairs" card shared by single events and every Tourny-Style category. */
export function TeamsListCard({ title = 'Registered Pairs', description, onAutoSeed, onShuffle, unpaidFilter, children }: TeamsListCardProps) {
  const hasSeeding = !!onAutoSeed || !!onShuffle;
  return (
    <SectionCard
      id="teams-list"
      title={title}
      description={description}
      actions={hasSeeding ? (
        <>
          {onAutoSeed && <Button variant="secondary" onClick={onAutoSeed}><ArrowUpDown size={16} aria-hidden="true" /> Auto Seed</Button>}
          {onShuffle && <Button variant="secondary" onClick={onShuffle}>Shuffle</Button>}
        </>
      ) : undefined}
    >
      {unpaidFilter && (
        <div className="mb-3">
          <Button
            variant={unpaidFilter.active ? 'danger' : 'secondary'}
            className="w-full sm:w-auto"
            aria-pressed={unpaidFilter.active}
            onClick={unpaidFilter.onToggle}
          >
            Unpaid only ({unpaidFilter.count})
          </Button>
        </div>
      )}
      <div className="space-y-2">{children}</div>
    </SectionCard>
  );
}

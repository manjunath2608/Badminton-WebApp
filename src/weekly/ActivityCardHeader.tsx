import type { LucideIcon } from 'lucide-react';

export function ActivityCardHeader({
  title,
  icon: Icon,
  count,
  unit,
}: {
  title: string;
  icon: LucideIcon;
  count: number;
  unit: string;
}) {
  return (
    <header className="wk-activity-head">
      <h2>{title}</h2>
      <Icon size={18} aria-hidden="true" />
      <p>
        <strong>{count}</strong> {unit}
      </p>
    </header>
  );
}

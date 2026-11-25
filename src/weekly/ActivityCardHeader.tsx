import type { LucideIcon } from 'lucide-react';

export function ActivityCardHeader({
  title,
  icon: Icon,
  count,
  unit,
  description,
}: {
  title: string;
  icon: LucideIcon;
  count?: number | string;
  unit?: string;
  description?: string;
}) {
  return (
    <header className="wk-activity-head">
      <h2>{title}</h2>
      <Icon size={18} aria-hidden="true" />
      {count !== undefined && (
        <p>
          <strong>{count}</strong>
          {unit && ' ' + unit}
        </p>
      )}
      {description && <p>{description}</p>}
    </header>
  );
}

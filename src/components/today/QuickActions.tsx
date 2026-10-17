import { Link } from 'react-router-dom';
import type { LucideIcon } from 'lucide-react';
import { buttonClasses } from '../common/buttonStyles';

export interface QuickAction {
  key: string;
  label: string;
  icon: LucideIcon;
  to: string;
}

/** One row of 48px shortcuts: 2x2 on phones and tablets, 4 across on desktop. The page decides which actions the role may see. */
export function QuickActions({ actions }: { actions: QuickAction[] }) {
  if (actions.length === 0) return null;
  return (
    <nav aria-label="Quick actions">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4" data-testid="today-quick-actions">
        {actions.map(({ key, label, icon: Icon, to }) => (
          <Link key={key} to={to} className={buttonClasses('secondary', 'lg', 'px-2 text-sm leading-tight')}>
            <Icon size={16} aria-hidden="true" /> {label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

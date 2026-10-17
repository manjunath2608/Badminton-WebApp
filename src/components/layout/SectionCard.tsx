import { useId, type ReactNode } from 'react';
import { Card } from '../common/Card';
import { ActionRow } from '../common/ActionRow';

export interface SectionCardProps {
  id?: string;
  title: string;
  description?: string;
  actions?: ReactNode;
  tone?: 'default' | 'info' | 'success' | 'warning' | 'danger';
  /** Default true (`p-4 sm:p-6`). Pass false for edge-to-edge content such as lists or tables. */
  padded?: boolean;
  className?: string;
  children: ReactNode;
}

/** Tones tint the border and background only, never the text of the whole card. */
const TONE_CLASS: Record<NonNullable<SectionCardProps['tone']>, string> = {
  default: '',
  info: 'border-sky-200 bg-sky-50/60',
  success: 'border-emerald-200 bg-emerald-50/60',
  warning: 'border-amber-200 bg-amber-50/60',
  danger: 'border-red-200 bg-red-50/60',
};

/**
 * The standard content card: `<section aria-labelledby>` > Card > header (h3 title, optional description,
 * actions) > content with a 16px gap. Actions sit on the right from sm up and below the title on phones
 * (in an `ActionRow`, so buttons are equal-width pairs).
 */
export function SectionCard({ id, title, description, actions, tone = 'default', padded = true, className = '', children }: SectionCardProps) {
  const autoId = useId();
  const titleId = `${id ?? autoId}-title`;
  return (
    <section id={id} aria-labelledby={titleId}>
      <Card padding={padded} className={`${TONE_CLASS[tone]} ${padded ? '' : 'overflow-hidden'} ${className}`.trim()}>
        <div className={`flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between ${padded ? 'mb-4' : 'px-4 pt-4 sm:px-6 sm:pt-6'}`}>
          <div className="min-w-0">
            <h3 id={titleId} className="type-section-title">{title}</h3>
            {description && <p className="type-body mt-1 text-slate-500">{description}</p>}
          </div>
          {actions && (
            <div className="w-full sm:w-auto sm:shrink-0">
              <ActionRow align="end">{actions}</ActionRow>
            </div>
          )}
        </div>
        <div className={padded ? '' : 'mt-4'}>{children}</div>
      </Card>
    </section>
  );
}

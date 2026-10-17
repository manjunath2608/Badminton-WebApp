import { useId, type ReactNode } from 'react';
import { Card } from '../common/Card';

const TONE: Record<'info' | 'success' | 'warning' | 'danger', string> = {
  info: 'border-sky-200 bg-sky-50/60',
  success: 'border-emerald-200 bg-emerald-50/60',
  warning: 'border-amber-200 bg-amber-50/60',
  danger: 'border-red-200 bg-red-50/60',
};

/**
 * Tinted card with a tight header (title row, optional action on the right, 8px to the content).
 * Same look as `SectionCard` but without its 16px header gap: Today is the one page that has to stay
 * within two phone screens, so every card there saves what it can.
 */
export function TodayCard({ id, title, tone, action, children }: {
  id?: string; title: string; tone: keyof typeof TONE; action?: ReactNode; children: ReactNode;
}) {
  const autoId = useId();
  const titleId = `${id ?? autoId}-title`;
  return (
    <section id={id} aria-labelledby={titleId}>
      <Card className={`${TONE[tone]} !p-4`}>
        <div className="mb-2 flex min-h-8 items-center justify-between gap-3">
          <h3 id={titleId} className="type-section-title">{title}</h3>
          {action}
        </div>
        {children}
      </Card>
    </section>
  );
}

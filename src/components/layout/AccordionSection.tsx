import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { Card } from '../common/Card';
import { STATUS_DOT, STATUS_LABEL, type SectionStatus } from './status';

export type { SectionStatus } from './status';

export interface AccordionSectionProps {
  /** DOM id of the `<section>`; also used for aria-controls (`${id}-panel`). */
  id: string;
  title: string;
  /** One line, truncates; always visible so the collapsed page is scannable. */
  summary?: ReactNode;
  /** 8px status dot: ok emerald, attention amber, problem red, neutral slate. */
  status?: SectionStatus;
  /** Uncontrolled initial state (default false). */
  defaultOpen?: boolean;
  /** Controlled mode: pass `open` (and `onOpenChange`) to own the state. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Scroll the section into view whenever it is open on mount or opens (default false). */
  scrollIntoViewOnOpen?: boolean;
  /** Right side of the header, only while open. */
  actions?: ReactNode;
  children: ReactNode;
}

/**
 * Collapsible form section: `<h3><button aria-expanded aria-controls>` header with a summary line and a
 * status dot. The panel (`role="region"`) is hidden with the `hidden` attribute, so its children STAY
 * MOUNTED when collapsed: unsaved editor state survives and tests can still find fields by label.
 * Enter / Space toggle (native button).
 */
export function AccordionSection({
  id,
  title,
  summary,
  status = 'neutral',
  defaultOpen = false,
  open,
  onOpenChange,
  scrollIntoViewOnOpen = false,
  actions,
  children,
}: AccordionSectionProps) {
  const [innerOpen, setInnerOpen] = useState(defaultOpen);
  const controlled = open !== undefined;
  const isOpen = controlled ? open : innerOpen;
  const sectionRef = useRef<HTMLElement>(null);
  const headerId = `${id}-header`;
  const panelId = `${id}-panel`;

  const toggle = () => {
    const next = !isOpen;
    if (!controlled) setInnerOpen(next);
    onOpenChange?.(next);
  };

  useEffect(() => {
    if (!isOpen || !scrollIntoViewOnOpen) return;
    const el = sectionRef.current;
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'start' });
  }, [isOpen, scrollIntoViewOnOpen]);

  const statusLabel = STATUS_LABEL[status];

  return (
    <section id={id} ref={sectionRef} className="scroll-mt-20">
      <Card padding={false} className="overflow-hidden">
        <div className="flex items-stretch">
          <h3 className="min-w-0 flex-1">
            <button
              type="button"
              id={headerId}
              aria-expanded={isOpen}
              aria-controls={panelId}
              onClick={toggle}
              className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500"
            >
              <span aria-hidden="true" data-status={status} className={`h-2 w-2 shrink-0 rounded-full ${STATUS_DOT[status]}`} />
              <span className="min-w-0 flex-1">
                <span className="type-section-title block truncate">{title}</span>
                {summary && <span className="type-caption block truncate">{summary}</span>}
              </span>
              {statusLabel && <span className="sr-only">{statusLabel}</span>}
              <ChevronDown
                size={18}
                aria-hidden="true"
                className={`shrink-0 text-slate-500 transition-transform motion-reduce:transition-none ${isOpen ? 'rotate-180' : ''}`}
              />
            </button>
          </h3>
          {isOpen && actions && <div className="flex shrink-0 items-center gap-2 pr-4">{actions}</div>}
        </div>
        <div id={panelId} role="region" aria-labelledby={headerId} hidden={!isOpen} className="space-y-4 border-t border-slate-100 p-4 sm:p-6">
          {children}
        </div>
      </Card>
    </section>
  );
}

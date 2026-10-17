import { useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { ChevronRight, MoreHorizontal, type LucideIcon } from 'lucide-react';
import { IconButton } from '../common/IconButton';
import { Modal } from '../common/Modal';

export interface OverflowItem {
  key: string;
  label: string;
  icon?: LucideIcon;
  onSelect?: () => void;
  /** Internal route (react-router `Link`) or, with `external`, a URL opened in a new tab. */
  href?: string;
  external?: boolean;
  tone?: 'default' | 'danger';
  hidden?: boolean;
  disabled?: boolean;
}

const ROW = 'flex min-h-12 w-full items-center gap-3 px-4 py-2 text-left text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500';

function rowClasses(tone: OverflowItem['tone'], disabled?: boolean) {
  const colour = tone === 'danger'
    ? 'text-danger-700 hover:bg-danger-50 active:bg-danger-100'
    : 'text-slate-800 hover:bg-slate-50 active:bg-slate-100';
  return `${ROW} ${colour} ${disabled ? 'pointer-events-none opacity-50' : ''}`;
}

function RowContent({ item }: { item: OverflowItem }) {
  const Icon = item.icon;
  const danger = item.tone === 'danger';
  return (
    <>
      {Icon && (
        <span
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${danger ? 'bg-danger-50 text-danger-600' : 'bg-slate-100 text-slate-600'}`}
          aria-hidden="true"
        >
          <Icon size={18} />
        </span>
      )}
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {!danger && <ChevronRight size={16} className="shrink-0 text-slate-400" aria-hidden="true" />}
    </>
  );
}

/**
 * Secondary actions behind one 44px "more" button. Opens a bottom sheet on phones (centred dialog from
 * sm up) with 48px rows, the same look as `AccountMenu`. Items with `hidden: true` are dropped, and the
 * button disappears entirely when nothing is left. Arrow Up/Down move between rows, Escape closes and
 * focus returns to the button (via `Modal`).
 */
export function OverflowMenu({ items, label = 'More actions' }: { items: OverflowItem[]; label?: string }) {
  const [open, setOpen] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const visible = items.filter((item) => !item.hidden);
  if (visible.length === 0) return null;

  const close = () => setOpen(false);

  const moveFocus = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp' && event.key !== 'Home' && event.key !== 'End') return;
    const rows = Array.from(listRef.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled])') ?? []);
    if (rows.length === 0) return;
    event.preventDefault();
    const current = rows.indexOf(document.activeElement as HTMLElement);
    let next = current;
    if (event.key === 'ArrowDown') next = current < 0 ? 0 : (current + 1) % rows.length;
    else if (event.key === 'ArrowUp') next = current <= 0 ? rows.length - 1 : current - 1;
    else if (event.key === 'Home') next = 0;
    else next = rows.length - 1;
    rows[next].focus();
  };

  return (
    <>
      <IconButton
        aria-label={label}
        aria-haspopup="dialog"
        aria-expanded={open}
        title={label}
        variant="outline"
        onClick={() => setOpen(true)}
      >
        <MoreHorizontal size={20} aria-hidden="true" />
      </IconButton>
      <Modal isOpen={open} onClose={close} title={label} size="sm">
        <div ref={listRef} onKeyDown={moveFocus} role="group" aria-label={label} className="-mx-4 -mt-4 divide-y divide-slate-100 sm:-mx-5 sm:-mt-5">
          {visible.map((item) => {
            if (item.href && !item.disabled) {
              return item.external ? (
                <a
                  key={item.key}
                  href={item.href}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => { close(); item.onSelect?.(); }}
                  className={rowClasses(item.tone)}
                >
                  <RowContent item={item} />
                </a>
              ) : (
                <Link
                  key={item.key}
                  to={item.href}
                  onClick={() => { close(); item.onSelect?.(); }}
                  className={rowClasses(item.tone)}
                >
                  <RowContent item={item} />
                </Link>
              );
            }
            return (
              <button
                key={item.key}
                type="button"
                disabled={item.disabled}
                onClick={() => { close(); item.onSelect?.(); }}
                className={rowClasses(item.tone, item.disabled)}
              >
                <RowContent item={item} />
              </button>
            );
          })}
        </div>
      </Modal>
    </>
  );
}

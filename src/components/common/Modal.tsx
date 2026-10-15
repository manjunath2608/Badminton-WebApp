import { KeyboardEvent as ReactKeyboardEvent, ReactNode, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  size?: string;
  /**
   * Action bar pinned to the bottom of the dialog (Save / Cancel). It stays reachable while the body
   * scrolls and above the on-screen keyboard, and respects the home-indicator safe area.
   */
  footer?: ReactNode;
}

/**
 * Phones: a bottom sheet capped to the dynamic viewport (so it shrinks with the on-screen keyboard
 * and browser chrome) with a sticky header and an optional sticky footer.
 * sm and up: a centred dialog.
 */
const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

export function Modal({ isOpen, onClose, title, children, size = 'md', footer }: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);

  // Focus management: move focus into the dialog on open (unless a field already took it via autoFocus)
  // and hand it back to whatever opened the dialog on close.
  useEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    if (panel && !panel.contains(document.activeElement)) {
      const first = panel.querySelector<HTMLElement>(FOCUSABLE);
      (first ?? panel).focus();
    }
    return () => { if (opener && opener.isConnected) opener.focus(); };
  }, [isOpen]);

  // Keep Tab / Shift+Tab inside the dialog.
  const trapTab = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key !== 'Tab') return;
    const panel = panelRef.current;
    if (!panel) return;
    const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.getAttribute('aria-hidden') !== 'true');
    if (items.length === 0) { e.preventDefault(); panel.focus(); return; }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !panel.contains(active) || active === panel)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !panel.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };

  useEffect(() => {
    document.body.style.overflow = isOpen ? 'hidden' : '';
    return () => { document.body.style.overflow = ''; };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const s: Record<string, string> = { sm: 'sm:max-w-sm', md: 'sm:max-w-lg', lg: 'sm:max-w-2xl', xl: 'sm:max-w-4xl' };

  // Render via portal at document.body so the modal escapes any ancestor
  // containing block (transform/filter/will-change parents would otherwise
  // anchor `position: fixed` to the parent instead of the viewport).
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label={title || 'Dialog'}>
      <div className="absolute inset-0 bg-slate-950/50 backdrop-blur-[3px] dark:bg-black/65 animate-fadeIn" onClick={onClose} />
      <div ref={panelRef} tabIndex={-1} onKeyDown={trapTab} className={`relative flex outline-none max-h-[calc(100dvh-0.75rem-env(safe-area-inset-top,0px))] w-full flex-col overflow-hidden rounded-t-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-950/25 sm:max-h-[90dvh] sm:rounded-2xl dark:border-slate-700 dark:bg-slate-900 dark:shadow-black/40 ${s[size] || s.md} animate-scaleIn`}>
        {title && (
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-200 bg-white py-2 pl-4 pr-2 sm:py-3 sm:pl-5 sm:pr-3 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="min-w-0 text-lg font-bold tracking-[-0.018em] text-slate-950 dark:text-slate-100">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close dialog"
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>
        )}
        <div className={`min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5 ${footer ? '' : 'pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:pb-5'}`}>{children}</div>
        {footer && (
          <div className="shrink-0 border-t border-slate-200 bg-white px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))] pt-3 sm:px-5 sm:pb-4 dark:border-slate-800 dark:bg-slate-900">
            {footer}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

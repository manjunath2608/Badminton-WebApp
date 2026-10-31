import { useCallback, useEffect, useRef, useState } from 'react';
import type { LucideIcon } from 'lucide-react';
import { sectionId } from './sectionId';

export interface SpectatorNavItem {
  /** Section key; the section element must have id `sp-${key}`. */
  key: string;
  label: string;
  count?: number;
  /** Shows a red live dot (e.g. matches in progress). */
  live?: boolean;
  icon?: LucideIcon;
}


const prefersReducedMotion = () => (
  typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches
);

/**
 * Sticky pill navigation that scrolls to anchors on the single-page spectator hub, with scroll-spy
 * highlighting. Uses buttons plus scrollIntoView (not href="#id") so the HashRouter URL is untouched.
 */
export function SpectatorSectionNav({ items }: { items: SpectatorNavItem[] }) {
  const [active, setActive] = useState<string | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const navRef = useRef<HTMLElement>(null);
  const keys = items.map((i) => i.key).join('|');

  const measure = useCallback(() => {
    const list = keys ? keys.split('|') : [];
    // sticky bar + breathing room, plus the safe-area inset the bar sticks below on notched phones
    const stickyTop = navRef.current ? parseFloat(window.getComputedStyle(navRef.current).top) || 0 : 0;
    const threshold = 96 + stickyTop;
    let current: string | null = list[0] ?? null;
    let best = -Infinity;
    list.forEach((key) => {
      const el = document.getElementById(sectionId(key));
      if (!el) return;
      const top = el.getBoundingClientRect().top;
      if (top <= threshold && top > best) {
        best = top;
        current = key;
      }
    });
    setActive((prev) => (prev === current ? prev : current));
  }, [keys]);

  useEffect(() => {
    let frame = 0;
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(() => {
        frame = 0;
        measure();
      });
    };
    frame = window.requestAnimationFrame(() => {
      frame = 0;
      measure();
    });
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [measure]);

  // Keep the highlighted pill visible inside the horizontally scrollable bar (never scrolls the page).
  useEffect(() => {
    const bar = barRef.current;
    const pill = bar?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!bar || !pill) return;
    const left = pill.offsetLeft - 16;
    const right = pill.offsetLeft + pill.offsetWidth + 16;
    if (left < bar.scrollLeft) bar.scrollLeft = Math.max(left, 0);
    else if (right > bar.scrollLeft + bar.clientWidth) bar.scrollLeft = right - bar.clientWidth;
  }, [active]);

  if (items.length === 0) return null;

  const go = (key: string) => {
    setActive(key);
    document.getElementById(sectionId(key))?.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
  };

  return (
    <nav ref={navRef} aria-label="Sections" className="sp-sticky-top sticky z-30 border-b border-slate-200 bg-white 2xl:hidden dark:border-slate-800 dark:bg-slate-950">
      <div className="mx-auto max-w-7xl px-3 sm:px-4">
        <div ref={barRef} className="sp-scroll-x flex gap-1.5 py-2">
          {items.map((item) => {
            const isActive = active === item.key;
            const Icon = item.icon;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => go(item.key)}
                aria-current={isActive ? 'true' : undefined}
                className={`inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary-600 ${
                  isActive
                    ? 'bg-primary-700 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700'
                }`}
              >
                {Icon && <Icon size={15} aria-hidden="true" />}
                {item.label}
                {item.live && (isActive
                  ? <span className="h-2 w-2 rounded-full bg-white" aria-hidden="true" />
                  : <span className="sp-live-dot" aria-hidden="true" />)}
                {item.count !== undefined && item.count > 0 && (
                  <span className={`rounded-full px-1.5 py-px text-xs tabular-nums ${isActive ? 'bg-white/20 text-white' : 'bg-white text-slate-700 dark:bg-slate-900 dark:text-slate-300'}`}>
                    {item.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}

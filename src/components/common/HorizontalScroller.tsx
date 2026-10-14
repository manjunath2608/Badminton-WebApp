import { ReactNode, useCallback, useEffect, useRef, useState } from 'react';

interface HorizontalScrollerProps {
  children: ReactNode;
  className?: string;
  /** Classes for the scrolling element itself (layout of the chips/columns, e.g. "flex gap-2"). */
  innerClassName?: string;
  /** Fade colour classes (gradient start); defaults to the page-card white. */
  fadeFrom?: string;
  /** Accessible name when the strip is keyboard-focusable. */
  label?: string;
}

/**
 * A horizontally scrollable strip (tab bars, filter chips, bracket columns) that shows a fade on
 * whichever edge has more content, snaps to children and hides the scrollbar. Without the fade a
 * clipped last chip looks like a layout bug; with it, it reads as "swipe for more".
 */
export function HorizontalScroller({ children, className = '', innerClassName = 'flex gap-2', fadeFrom = 'from-white', label }: HorizontalScrollerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ left: false, right: false });

  const update = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const left = el.scrollLeft > 1;
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
    setEdges((prev) => (prev.left === left && prev.right === right ? prev : { left, right }));
  }, []);

  useEffect(() => {
    update();
    const el = ref.current;
    if (!el) return;
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(update);
    observer.observe(el);
    Array.from(el.children).forEach((child) => observer.observe(child));
    return () => observer.disconnect();
  }, [update, children]);

  return (
    <div className={`relative min-w-0 ${className}`}>
      <div
        ref={ref}
        onScroll={update}
        role={label ? 'region' : undefined}
        aria-label={label}
        className={`scrollbar-none snap-x snap-proximity overflow-x-auto overscroll-x-contain scroll-px-4 [&>*]:snap-start ${innerClassName}`}
      >
        {children}
      </div>
      {edges.left && <div aria-hidden="true" data-testid="scroll-fade-left" className={`pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r ${fadeFrom} to-transparent`} />}
      {edges.right && <div aria-hidden="true" data-testid="scroll-fade-right" className={`pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l ${fadeFrom} to-transparent`} />}
    </div>
  );
}

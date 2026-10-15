import { Children, Fragment, isValidElement, type HTMLAttributes, type ReactNode } from 'react';

interface ActionRowProps extends HTMLAttributes<HTMLDivElement> {
  children: ReactNode;
  /**
   * Phones: `2` (default) lays buttons out in equal-width pairs and lets a trailing odd button span the
   * full row, so nothing is ever orphaned at a different width. `1` stacks them full width.
   */
  columns?: 1 | 2;
  /** Alignment of the row on large screens (phones are always full width). */
  align?: 'start' | 'end';
}

/** Count the rendered buttons, looking through fragments and ignoring false / null children. */
function countItems(children: ReactNode): number {
  let n = 0;
  Children.forEach(children, (child) => {
    if (child === null || child === undefined || typeof child === 'boolean') return;
    if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment) n += countItems(child.props.children);
    else n += 1;
  });
  return n;
}

/**
 * Reusable cluster of action buttons. Place <Button>/<LinkButton> elements directly in the row.
 *
 * - Phones: equal-width columns with a consistent 8px gap.
 * - One or two actions: natural widths from sm up (a lone button is never stretched across a tablet).
 * - Three or more: the equal columns are kept through tablets (so nothing is orphaned) and, in a header
 *   row at lg, become a fixed-width 2-column block that sits beside the title.
 */
export function ActionRow({ columns = 2, align = 'start', className = '', children, ...props }: ActionRowProps) {
  const few = countItems(children) <= 2;
  const cols = columns === 1
    ? 'grid-cols-1'
    : 'grid-cols-2 max-[359px]:grid-cols-1 min-[360px]:[&>*:last-child:nth-child(odd)]:col-span-2';
  const wide = few
    ? 'sm:flex sm:w-auto sm:flex-wrap sm:[&>*]:w-auto'
    : 'lg:w-[28rem] lg:max-w-full';
  const justify = align === 'end' ? 'lg:justify-end' : '';
  return (
    <div
      data-action-row=""
      className={`grid w-full gap-2 ${cols} [&>*]:min-w-0 ${wide} ${justify} ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

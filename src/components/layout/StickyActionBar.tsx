import type { ReactNode } from 'react';
import { ActionRow } from '../common/ActionRow';

export interface StickyActionBarProps {
  /** Button elements (max 2: one primary, one secondary). */
  children: ReactNode;
  /** Small hint above the buttons, e.g. "Unsaved changes". */
  note?: ReactNode;
  /** Default true. Pass false to hide the bar and its spacer without unmounting the caller. */
  visible?: boolean;
}

/**
 * Page-level save / continue bar. Phones: fixed directly above the bottom nav (solid white, top border,
 * z-40) with its own 80px spacer so the last card is never hidden. lg and up: a `sticky bottom-4` card
 * inside the content column, no spacer.
 */
export function StickyActionBar({ children, note, visible = true }: StickyActionBarProps) {
  if (!visible) return null;
  return (
    <>
      <div
        data-testid="sticky-action-bar"
        className="m-0 fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom,0px))] z-40 border-t border-slate-200 bg-white px-4 pb-3 pt-3 lg:sticky lg:bottom-4 lg:inset-x-auto lg:rounded-xl lg:border lg:p-3 lg:shadow-lg"
      >
        {note && <div className="type-caption mb-2">{note}</div>}
        <ActionRow align="end">{children}</ActionRow>
      </div>
      <div className="h-20 lg:hidden" aria-hidden="true" />
    </>
  );
}

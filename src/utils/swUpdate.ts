/**
 * When a new service worker takes over, a phone that has only just opened the page may reload once so it
 * runs the new version at once. It must NEVER do so once the person has started working in the page
 * (typing a score, filling a form, an open dialog): a reload there throws the unsaved input away.
 */
export const FRESH_PAGE_WINDOW_MS = 60_000;

export interface UpdateReloadContext {
  openedAt: number;
  now: number;
  /** A tap, key press or input happened since the page opened. */
  interacted: boolean;
  /** A dialog is open or a text field has focus. */
  working: boolean;
}

export function shouldReloadForUpdate({ openedAt, now, interacted, working }: UpdateReloadContext): boolean {
  if (now - openedAt > FRESH_PAGE_WINDOW_MS) return false;
  return !interacted && !working;
}

/** True while a dialog is open or a field that takes text (or a choice) has focus. */
export function isUserWorking(doc: Document = document): boolean {
  if (doc.querySelector('[role="dialog"], [aria-modal="true"]')) return true;
  const active = doc.activeElement as HTMLElement | null;
  if (!active) return false;
  const tag = active.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || !!active.isContentEditable;
}

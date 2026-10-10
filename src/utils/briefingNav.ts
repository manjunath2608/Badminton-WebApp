export const BRIEFING_SECTION_IDS = {
  categories: 'event-categories',
  price: 'event-price',
  rules: 'event-rules',
  form: 'registration-form',
} as const;

/** Scroll to a section without touching the hash (the app uses hash routing). */
export function scrollToSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduce = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  el.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
  if (el instanceof HTMLDetailsElement) el.open = true;
  window.setTimeout(() => el.focus({ preventScroll: true }), reduce ? 0 : 350);
}


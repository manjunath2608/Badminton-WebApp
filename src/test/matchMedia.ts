/**
 * jsdom has no `window.matchMedia`. Call `mockViewportWidth(390)` (e.g. in `beforeEach`) before rendering
 * anything built on `useMediaQuery` / `useScreenClass`; it evaluates `min-width` / `max-width` queries
 * against the given width. Returns a restore function.
 */
export function mockViewportWidth(width: number): () => void {
  const original = window.matchMedia;
  const evaluate = (query: string) => {
    const min = /\(min-width:\s*(\d+)px\)/.exec(query);
    const max = /\(max-width:\s*(\d+)px\)/.exec(query);
    if (min && width < Number(min[1])) return false;
    if (max && width > Number(max[1])) return false;
    return !!(min || max);
  };
  window.matchMedia = ((query: string) => ({
    matches: evaluate(query),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
  return () => {
    window.matchMedia = original;
  };
}

// ── Theme store ──────────────────────────────────────────────
// Dark mode was removed in v7.5.2 per user request. The app is
// light-mode only. This module is kept as a tiny no-op so existing
// imports don't break, but the toggle UI components have been deleted
// and the `dark` class is never applied to <html>.

import { create } from 'zustand';

interface ThemeState {
  /** Always 'light'. Kept for back-compat with persist data. */
  theme: 'light';
  setTheme: (_t: 'light') => void;
  getResolvedTheme: () => 'light';
}

/** Strip any leftover `dark` class — runs once when the store is first imported. */
export function applyThemeToDOM(_t?: unknown) {
  if (typeof document !== 'undefined') {
    document.documentElement.classList.remove('dark');
  }
}

// Run on module load to clear any persisted dark-mode state for users
// who upgraded mid-session.
applyThemeToDOM();

export const useThemeStore = create<ThemeState>(() => ({
  theme: 'light',
  setTheme: () => {
    /* no-op: dark mode removed */
  },
  getResolvedTheme: () => 'light',
}));

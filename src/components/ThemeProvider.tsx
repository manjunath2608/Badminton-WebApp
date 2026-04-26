import { useEffect } from 'react';
import { applyThemeToDOM } from '../stores/themeStore';

/**
 * Light-mode only since v7.5.2 — dark mode has been removed entirely.
 * This provider just ensures any leftover `dark` class is stripped on mount.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    applyThemeToDOM();
  }, []);
  return <>{children}</>;
}

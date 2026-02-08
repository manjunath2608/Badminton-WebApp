import { useEffect } from 'react';
import { useThemeStore, applyThemeToDOM } from '../stores/themeStore';

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const theme = useThemeStore((s) => s.theme);

  useEffect(() => {
    // Apply theme on mount and when it changes
    applyThemeToDOM(theme);
  }, [theme]);

  useEffect(() => {
    // Listen for system theme changes when in 'system' mode
    if (theme !== 'system') return;

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handler = () => applyThemeToDOM('system');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [theme]);

  return <>{children}</>;
}

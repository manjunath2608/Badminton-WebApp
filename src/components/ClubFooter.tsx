import { Code2 } from 'lucide-react';
import { APP_VERSION } from '../version';

export function ClubFooter() {
  return (
    <footer className="mt-10 space-y-1.5 border-t border-slate-200 pt-6 text-center text-slate-600 dark:border-slate-800 dark:text-slate-400">
      <p className="flex items-center justify-center gap-2 text-xs">
        <Code2 size={12} aria-hidden="true" />
        <span>Designed &amp; Developed by <strong className="font-semibold">Manjunath K</strong></span>
      </p>
      <p className="text-[11px]">Shuttle Smashers Tournament v{APP_VERSION}</p>
    </footer>
  );
}

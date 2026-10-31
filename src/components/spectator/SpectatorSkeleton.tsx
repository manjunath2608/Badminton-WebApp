import { useEffect, useState } from 'react';

/** After this long the skeleton says what is going on instead of shimmering forever (first visit while offline). */
const SLOW_MS = 12_000;

/** Placeholder layout shown while the live tournament is still loading (shimmer, static under reduced motion). */
export function SpectatorSkeleton() {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), SLOW_MS);
    return () => clearTimeout(timer);
  }, []);
  const bar = (w: string, h = 'h-3') => <div className={`sp-skeleton rounded-md ${h} ${w}`} />;
  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950" role="status" aria-label="Loading live tournament">
      <div className="border-b border-primary-100 bg-primary-50">
        <div className="h-1 bg-primary-600" />
        <div className="mx-auto max-w-7xl px-3 pb-5 pt-4 sm:px-4">
          <div className="mb-4 flex items-center gap-2"><div className="sp-skeleton h-8 w-8 rounded-full" />{bar('w-40', 'h-4')}</div>
          {bar('w-3/4 max-w-md', 'h-7')}
          <div className="mt-3 flex gap-2">{bar('w-28', 'h-6')}{bar('w-32', 'h-6')}</div>
          <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <div key={i} className="sp-skeleton h-16 rounded-xl" />)}
          </div>
        </div>
      </div>
      <div className="mx-auto max-w-7xl space-y-3 px-3 py-4 sm:px-4">
        {bar('w-32', 'h-5')}
        {[0, 1].map((i) => <div key={i} className="sp-skeleton h-28 rounded-xl" />)}
        <p className="pt-2 text-center text-sm font-medium text-slate-700">Loading live tournament...</p>
        {slow && (
          <p className="text-center text-sm text-slate-700" data-testid="spectator-slow">
            Still connecting. Check your internet connection; this page loads as soon as you are back online.
          </p>
        )}
      </div>
    </div>
  );
}

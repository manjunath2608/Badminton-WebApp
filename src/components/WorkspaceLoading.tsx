import { useEffect, useState } from 'react';

export function WorkspaceLoading({ error = '' }: { error?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 15000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <main className="min-h-screen grid place-content-center justify-items-center gap-3 bg-slate-50 px-5 text-center text-slate-700">
      <img src={import.meta.env.BASE_URL + 'shuttle-smashers-logo.jpg'} width="48" height="48" alt="" className="rounded-full" />
      {error ? <p role="alert">{error}</p> : <p role="status">Loading Shuttle Smashers…</p>}
      {slow && !error && <p>This is taking longer than usual. Check your connection or retry.</p>}
      {(error || slow) && <button className="underline" onClick={() => window.location.reload()}>Retry</button>}
    </main>
  );
}

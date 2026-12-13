import { useEffect, useState } from 'react';

export function WorkspaceLoading({ error = '' }: { error?: string }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setSlow(true), 15000);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <main className="club-launch" aria-busy={!error}>
      <div className="club-rally" aria-hidden="true"><i /></div>
      {error ? <p role="alert">{error}</p> : <p role="status">Loading Shuttle Smashers…</p>}
      {slow && !error && <p>This is taking longer than usual. Check your connection or retry.</p>}
      {(error || slow) && <button onClick={() => window.location.reload()}>Retry</button>}
    </main>
  );
}

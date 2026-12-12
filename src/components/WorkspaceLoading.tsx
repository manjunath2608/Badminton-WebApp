export function WorkspaceLoading({ retry = false }: { retry?: boolean }) {
  return (
    <main className="min-h-screen grid place-content-center justify-items-center gap-3 bg-slate-50 text-slate-700">
      <img src={import.meta.env.BASE_URL + 'shuttle-smashers-logo.jpg'} width="48" height="48" alt="" className="rounded-full" />
      <p role="status">{retry ? 'Waiting for your club profile…' : 'Opening Shuttle Smashers…'}</p>
      {retry && <button className="underline" onClick={() => window.location.reload()}>Retry</button>}
    </main>
  );
}

/**
 * App-wide background — v2.0.
 *
 * The old full-page badminton photo + glass overlay competed with the
 * data-dense management screens. This is a quiet, professional backdrop:
 * a flat light base, one soft teal wash anchored top-left, and a subtle
 * dot grid for texture. Photography now lives only on the login hero.
 */
export function AppBackground() {
  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden -z-10" aria-hidden>
      <div className="absolute inset-0 bg-[#f4f6f9] dark:bg-slate-950" />
      {/* Single soft brand wash — keeps large empty regions from feeling sterile */}
      <div className="absolute inset-0 bg-[radial-gradient(80rem_40rem_at_-10%_-10%,rgba(13,148,136,0.07),transparent_60%)] dark:bg-[radial-gradient(80rem_40rem_at_-10%_-10%,rgba(20,184,166,0.09),transparent_60%)]" />
      {/* Subtle dot-grid texture for tactile detail */}
      <div
        className="absolute inset-0 opacity-[0.05] dark:opacity-[0.06]"
        style={{
          backgroundImage: 'radial-gradient(circle, currentColor 1px, transparent 1px)',
          backgroundSize: '24px 24px',
          color: 'rgb(15 23 42)',
        }}
      />
    </div>
  );
}

import badmintonBg from '../assets/badminton-bg.jpg';

/**
 * Reusable app-wide background — a fixed badminton photo with a tone-down
 * overlay and a faint dot-grid texture. Drop this into any page wrapper
 * (or once into Layout) to get a consistent themed look.
 *
 * Overlay is tuned so:
 *   - Light mode: image shows as a very subtle accent, content reads dark on light
 *   - Dark mode: image is clearly visible (~45%) without competing with content
 */
export function AppBackground() {
  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden -z-10" aria-hidden>
      <img src={badmintonBg} alt="" className="absolute inset-0 h-full w-full object-cover" />
      {/* Tone-down overlay — lighter in dark mode so the photo is visible */}
      <div className="absolute inset-0 bg-white/85 dark:bg-slate-950/55" />
      {/* Subtle dot-grid texture for tactile detail */}
      <div
        className="absolute inset-0 opacity-[0.04] dark:opacity-[0.06]"
        style={{
          backgroundImage: 'radial-gradient(circle, currentColor 1px, transparent 1px)',
          backgroundSize: '24px 24px',
          color: 'rgb(15 23 42)',
        }}
      />
    </div>
  );
}

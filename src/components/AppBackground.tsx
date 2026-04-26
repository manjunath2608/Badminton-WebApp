import playerSmash from '../assets/player-smash.jpg';

/**
 * Reusable app-wide background — the same low-poly badminton illustration
 * used on the Hall of Fame, applied as a fixed full-page backdrop with
 * a tone-down overlay matching the HoF treatment.
 *
 * The dark rackets photo we tried previously was unusable in dark mode —
 * dark-on-dark made the image effectively invisible. The colorful geometric
 * smash illustration has bright blues / purples / reds that push through
 * a heavy overlay cleanly.
 */
export function AppBackground() {
  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden -z-10" aria-hidden>
      {/* Image anchored right so the player figure sits on the right side
          of the screen, leaving the left clear for content text. */}
      <img src={playerSmash} alt="" className="absolute inset-0 h-full w-full object-cover object-right" />
      {/* Tone-down overlay — matches the Hall of Fame strength so content is readable */}
      <div className="absolute inset-0 bg-white/82 dark:bg-slate-950/82" />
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

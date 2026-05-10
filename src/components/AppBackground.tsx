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
      {/* Tone-down overlay with a light color wash so glass surfaces keep depth. */}
      <div className="absolute inset-0 bg-white/74 dark:bg-slate-950/78" />
      <div className="absolute inset-0 bg-[linear-gradient(115deg,rgba(20,184,166,0.18),rgba(255,255,255,0.54)_34%,rgba(245,158,11,0.13)_68%,rgba(56,189,248,0.16))] dark:bg-[linear-gradient(115deg,rgba(20,184,166,0.14),rgba(15,23,42,0.58)_38%,rgba(168,85,247,0.12)_70%,rgba(245,158,11,0.10))]" />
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

interface RacketIconProps {
  size?: number;
  className?: string;
}

export function RacketIcon({ size = 48, className = '' }: RacketIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Racket handle */}
      <rect x="28" y="42" width="8" height="18" rx="3" fill="currentColor" opacity="0.7" />
      <rect x="29" y="44" width="6" height="14" rx="2" fill="currentColor" opacity="0.5" />

      {/* Racket head outline */}
      <ellipse cx="32" cy="24" rx="16" ry="20" stroke="currentColor" strokeWidth="3" opacity="0.8" />

      {/* String grid - horizontal */}
      <line x1="18" y1="16" x2="46" y2="16" stroke="currentColor" strokeWidth="0.7" opacity="0.3" />
      <line x1="17" y1="20" x2="47" y2="20" stroke="currentColor" strokeWidth="0.7" opacity="0.3" />
      <line x1="17" y1="24" x2="47" y2="24" stroke="currentColor" strokeWidth="0.7" opacity="0.3" />
      <line x1="18" y1="28" x2="46" y2="28" stroke="currentColor" strokeWidth="0.7" opacity="0.3" />
      <line x1="19" y1="32" x2="45" y2="32" stroke="currentColor" strokeWidth="0.7" opacity="0.3" />

      {/* String grid - vertical */}
      <line x1="24" y1="6" x2="24" y2="40" stroke="currentColor" strokeWidth="0.7" opacity="0.3" />
      <line x1="28" y1="5" x2="28" y2="42" stroke="currentColor" strokeWidth="0.7" opacity="0.3" />
      <line x1="32" y1="4" x2="32" y2="42" stroke="currentColor" strokeWidth="0.7" opacity="0.3" />
      <line x1="36" y1="5" x2="36" y2="42" stroke="currentColor" strokeWidth="0.7" opacity="0.3" />
      <line x1="40" y1="6" x2="40" y2="40" stroke="currentColor" strokeWidth="0.7" opacity="0.3" />

      {/* Handle grip lines */}
      <line x1="29" y1="48" x2="35" y2="48" stroke="currentColor" strokeWidth="0.5" opacity="0.3" />
      <line x1="29" y1="50" x2="35" y2="50" stroke="currentColor" strokeWidth="0.5" opacity="0.3" />
      <line x1="29" y1="52" x2="35" y2="52" stroke="currentColor" strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

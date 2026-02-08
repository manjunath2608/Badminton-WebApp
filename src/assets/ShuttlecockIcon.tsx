interface ShuttlecockIconProps {
  size?: number;
  className?: string;
}

export function ShuttlecockIcon({ size = 48, className = '' }: ShuttlecockIconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Cork base (bottom) */}
      <ellipse cx="32" cy="48" rx="8" ry="6" fill="currentColor" opacity="0.9" />
      <ellipse cx="32" cy="46" rx="7" ry="5" fill="currentColor" opacity="0.7" />

      {/* Feather skirt */}
      <path d="M32 44 L20 18 Q22 14 26 12 L32 38Z" fill="currentColor" opacity="0.5" />
      <path d="M32 44 L24 16 Q27 12 30 11 L32 38Z" fill="currentColor" opacity="0.6" />
      <path d="M32 44 L32 10 Q34 10 36 11 L32 38Z" fill="currentColor" opacity="0.7" />
      <path d="M32 44 L40 16 Q37 12 34 11 L32 38Z" fill="currentColor" opacity="0.6" />
      <path d="M32 44 L44 18 Q42 14 38 12 L32 38Z" fill="currentColor" opacity="0.5" />

      {/* Feather tips */}
      <circle cx="20" cy="17" r="2" fill="currentColor" opacity="0.4" />
      <circle cx="24" cy="14" r="2" fill="currentColor" opacity="0.4" />
      <circle cx="32" cy="10" r="2" fill="currentColor" opacity="0.4" />
      <circle cx="40" cy="14" r="2" fill="currentColor" opacity="0.4" />
      <circle cx="44" cy="17" r="2" fill="currentColor" opacity="0.4" />

      {/* Cork detail lines */}
      <line x1="27" y1="47" x2="37" y2="47" stroke="currentColor" strokeWidth="0.5" opacity="0.3" />
      <line x1="28" y1="49" x2="36" y2="49" stroke="currentColor" strokeWidth="0.5" opacity="0.3" />
    </svg>
  );
}

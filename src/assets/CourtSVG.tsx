interface CourtSVGProps {
  className?: string;
}

export function CourtSVG({ className = '' }: CourtSVGProps) {
  return (
    <svg
      viewBox="0 0 200 100"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
    >
      {/* Court outline */}
      <rect x="10" y="5" width="180" height="90" rx="2" stroke="currentColor" strokeWidth="1.5" opacity="0.2" />

      {/* Center line (net) */}
      <line x1="100" y1="5" x2="100" y2="95" stroke="currentColor" strokeWidth="1.5" opacity="0.3" strokeDasharray="4 2" />

      {/* Service lines - left */}
      <line x1="55" y1="5" x2="55" y2="95" stroke="currentColor" strokeWidth="0.8" opacity="0.15" />
      {/* Service lines - right */}
      <line x1="145" y1="5" x2="145" y2="95" stroke="currentColor" strokeWidth="0.8" opacity="0.15" />

      {/* Center service line - left */}
      <line x1="10" y1="50" x2="55" y2="50" stroke="currentColor" strokeWidth="0.8" opacity="0.15" />
      {/* Center service line - right */}
      <line x1="145" y1="50" x2="190" y2="50" stroke="currentColor" strokeWidth="0.8" opacity="0.15" />

      {/* Doubles sidelines */}
      <rect x="10" y="5" width="180" height="90" rx="2" stroke="currentColor" strokeWidth="0.5" opacity="0.1" />
      <rect x="15" y="10" width="170" height="80" rx="1" stroke="currentColor" strokeWidth="0.5" opacity="0.1" />
    </svg>
  );
}

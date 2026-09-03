import { Link } from 'react-router-dom';
import { cn } from '../lib/utils';

/** The WAHJ wordmark with the glowing brand mark. */
export function WahjMark({ size = 26, className }: { size?: number; className?: string }) {
  return (
    <svg
      viewBox="0 0 100 100"
      width={size}
      height={size}
      className={className}
      style={{ color: 'var(--ink)', filter: 'drop-shadow(0 0 9px rgba(140,205,255,.34))' }}
      aria-hidden
    >
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        strokeLinejoin="miter"
        d="M50 4L57 11L66.5 7L70.5 16.5L80.5 16.5L80.5 26.5L90 30.5L86 40L93 47L86 54L90 63.5L80.5 67.5L80.5 77.5L70.5 77.5L66.5 87L57 83L50 90L43 83L33.5 87L29.5 77.5L19.5 77.5L19.5 67.5L10 63.5L14 54L7 47L14 40L10 30.5L19.5 26.5L19.5 16.5L29.5 16.5L33.5 7L43 11Z"
      />
      <circle cx="50" cy="47" r="15" fill="none" stroke="#8ccdff" strokeWidth="3" />
      <circle cx="50" cy="47" r="7" fill="#8ccdff" opacity="0.9" />
    </svg>
  );
}

export function Wordmark({ to = '/', className }: { to?: string; className?: string }) {
  return (
    <Link to={to} className={cn('inline-flex items-center gap-2', className)} aria-label="WAHJ">
      <WahjMark />
      <span className="text-[1.03rem] font-bold tracking-tight">WAHJ</span>
    </Link>
  );
}

import { Link } from 'react-router-dom';
import { cn } from '../lib/utils';

/** el brand mark bta3 WAHJ (el starburst logo el rasmy, ink 3ala transparent). */
export function WahjMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <img
      src="/brand/wahj-mark-ink.png"
      width={size}
      height={size}
      className={cn('select-none object-contain', className)}
      style={{ filter: 'drop-shadow(0 0 9px rgba(140,205,255,.22))' }}
      alt=""
      draggable={false}
    />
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

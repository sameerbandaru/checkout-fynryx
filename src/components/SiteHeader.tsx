'use client';

import Link from 'next/link';

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <Link href="/" className="group inline-flex items-center gap-2.5" aria-label="CHECKOUT by Fynryx — home">
      <span className="relative flex h-7 w-7 items-center justify-center rounded-md border-2 border-ink bg-surface shadow-[2px_2px_0_var(--color-ink)] sm:h-8 sm:w-8" aria-hidden="true">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 3h14v18l-2.5-1.6L14 21l-2-1.6L10 21l-2.5-1.6L5 21Z" />
          <path d="M9 8h6M9 12h6" />
        </svg>
      </span>
      <span className="flex items-baseline gap-2">
        <span className="font-display text-[19px] font-bold tracking-[0.06em] text-ink sm:text-[22px]">CHECKOUT</span>
        {!compact ? <span className="hidden font-mono text-[10.5px] uppercase tracking-[0.14em] text-ink-3 sm:inline">by Fynryx</span> : null}
      </span>
    </Link>
  );
}

export function SiteHeader({
  right,
  className = '',
}: {
  right?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={`no-print sticky top-0 z-40 border-b border-rule/80 bg-paper/90 backdrop-blur supports-[backdrop-filter]:bg-paper/75 ${className}`}>
      <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Wordmark />
        <div className="flex items-center gap-2">{right}</div>
      </div>
    </header>
  );
}

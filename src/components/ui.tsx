'use client';

import React from 'react';

// ---------- Icons (inline, stroke-based) ----------

export type IconName =
  | 'mic' | 'doc' | 'photo' | 'text' | 'upload' | 'play' | 'pause' | 'link' | 'copy' | 'check' | 'arrow-right'
  | 'chevron-down' | 'chevron-right' | 'x' | 'trash' | 'edit' | 'plus' | 'speaker' | 'alert' | 'info' | 'clock'
  | 'lock' | 'external' | 'share' | 'download' | 'rotate' | 'record' | 'printer' | 'eye' | 'shield' | 'sparkle'
  | 'stop' | 'arrow-up-right' | 'scale' | 'question' | 'history' | 'file-check' | 'zap';

const paths: Record<IconName, React.ReactNode> = {
  mic: (<><path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3Z" /><path d="M19 11a7 7 0 0 1-14 0" /><path d="M12 18v3" /></>),
  doc: (<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h6" /></>),
  photo: (<><rect x="3" y="4" width="18" height="16" rx="2" /><circle cx="8.5" cy="9.5" r="1.5" /><path d="m21 16-5-5-8 8" /></>),
  text: (<><path d="M4 6h16M4 12h16M4 18h10" /></>),
  upload: (<><path d="M12 16V4" /><path d="m7 9 5-5 5 5" /><path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" /></>),
  play: (<path d="M7 4.5v15l12-7.5Z" />),
  pause: (<><rect x="6" y="4" width="4" height="16" rx="1" /><rect x="14" y="4" width="4" height="16" rx="1" /></>),
  link: (<><path d="M10 13a5 5 0 0 0 7.5.5l2-2a5 5 0 0 0-7-7l-1 1" /><path d="M14 11a5 5 0 0 0-7.5-.5l-2 2a5 5 0 0 0 7 7l1-1" /></>),
  copy: (<><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h10" /></>),
  check: (<path d="m4 12.5 5 5L20 6.5" />),
  'arrow-right': (<><path d="M4 12h16" /><path d="m14 6 6 6-6 6" /></>),
  'chevron-down': (<path d="m6 9 6 6 6-6" />),
  'chevron-right': (<path d="m9 6 6 6-6 6" />),
  x: (<><path d="m6 6 12 12M18 6 6 18" /></>),
  trash: (<><path d="M4 7h16" /><path d="M9 7V4h6v3" /><path d="M6 7l1 13h10l1-13" /></>),
  edit: (<><path d="M4 20h4L19 9l-4-4L4 16Z" /><path d="m13.5 6.5 4 4" /></>),
  plus: (<><path d="M12 5v14M5 12h14" /></>),
  speaker: (<><path d="M4 9v6h4l5 4V5L8 9Z" /><path d="M16 8.5a5 5 0 0 1 0 7" /><path d="M18.5 6a8.5 8.5 0 0 1 0 12" /></>),
  alert: (<><path d="M12 4 2.5 20h19Z" /><path d="M12 10v4" /><circle cx="12" cy="17" r="0.6" fill="currentColor" /></>),
  info: (<><circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><circle cx="12" cy="8" r="0.6" fill="currentColor" /></>),
  clock: (<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>),
  lock: (<><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>),
  external: (<><path d="M14 4h6v6" /><path d="M20 4 10 14" /><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" /></>),
  share: (<><circle cx="6" cy="12" r="2.5" /><circle cx="17" cy="6" r="2.5" /><circle cx="17" cy="18" r="2.5" /><path d="m8.2 10.8 6.6-3.6M8.2 13.2l6.6 3.6" /></>),
  download: (<><path d="M12 4v12" /><path d="m7 11 5 5 5-5" /><path d="M4 20h16" /></>),
  rotate: (<><path d="M4 12a8 8 0 0 1 13.7-5.6L20 8" /><path d="M20 3v5h-5" /><path d="M20 12a8 8 0 0 1-13.7 5.6L4 16" /><path d="M4 21v-5h5" /></>),
  record: (<circle cx="12" cy="12" r="6" fill="currentColor" stroke="none" />),
  printer: (<><path d="M7 8V4h10v4" /><rect x="4" y="8" width="16" height="9" rx="2" /><path d="M7 14h10v6H7Z" /></>),
  eye: (<><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="3" /></>),
  shield: (<><path d="M12 3 4.5 6v6c0 4.5 3.2 7.6 7.5 9 4.3-1.4 7.5-4.5 7.5-9V6Z" /><path d="m8.5 12 2.5 2.5 4.5-5" /></>),
  sparkle: (<><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18" /></>),
  stop: (<rect x="6" y="6" width="12" height="12" rx="1.5" fill="currentColor" stroke="none" />),
  'arrow-up-right': (<><path d="M7 17 17 7" /><path d="M8 7h9v9" /></>),
  scale: (<><path d="M12 4v16" /><path d="M5 8h14" /><path d="m5 8-2.5 6a3 3 0 0 0 5 0Z" /><path d="m19 8-2.5 6a3 3 0 0 0 5 0Z" /><path d="M8 20h8" /></>),
  question: (<><circle cx="12" cy="12" r="9" /><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 .9-1 1.7" /><circle cx="12" cy="16.5" r="0.6" fill="currentColor" /></>),
  history: (<><path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1" /><path d="M3.5 4.5v4h4" /><path d="M12 8v4l3 2" /></>),
  'file-check': (<><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8Z" /><path d="M14 3v5h5" /><path d="m9 14 2 2 4-4" /></>),
  zap: (<path d="M13 3 4 14h7l-1 7 9-11h-7Z" />),
};

export function Icon({ name, size = 18, className = '', filled = false }: { name: IconName; size?: number; className?: string; filled?: boolean }) {
  const solid = name === 'play' || name === 'pause' || name === 'record' || name === 'stop';
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={solid ? 'currentColor' : 'none'}
      stroke={solid ? 'none' : 'currentColor'}
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {paths[name]}
    </svg>
  );
}

// ---------- Button ----------

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'stamp' | 'carbon' | 'outline';
type ButtonSize = 'sm' | 'md' | 'lg';

const variantClasses: Record<ButtonVariant, string> = {
  primary: 'bg-exit text-white hover:bg-exit-2 active:bg-exit-2 border border-transparent shadow-sm',
  secondary: 'bg-surface text-ink border border-rule-strong hover:border-ink hover:bg-white',
  ghost: 'bg-transparent text-ink-2 hover:bg-surface-2 hover:text-ink border border-transparent',
  stamp: 'bg-stamp text-white hover:bg-stamp-2 border border-transparent shadow-sm',
  carbon: 'bg-carbon text-white hover:bg-carbon-2 border border-transparent shadow-sm',
  outline: 'bg-transparent text-exit border border-exit hover:bg-exit-tint',
};

const sizeClasses: Record<ButtonSize, string> = {
  sm: 'h-9 px-3 text-[13px] gap-1.5 rounded-lg',
  md: 'h-11 px-4 text-sm gap-2 rounded-lg',
  lg: 'h-12 px-5 text-[15px] gap-2 rounded-lg',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  icon,
  iconRight,
  loading = false,
  className = '',
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  iconRight?: IconName;
  loading?: boolean;
}) {
  return (
    <button
      {...rest}
      disabled={rest.disabled || loading}
      className={`inline-flex items-center justify-center font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed select-none ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
    >
      {loading ? <Spinner size={16} /> : icon ? <Icon name={icon} size={size === 'sm' ? 15 : 17} /> : null}
      {children}
      {iconRight && !loading ? <Icon name={iconRight} size={size === 'sm' ? 15 : 17} /> : null}
    </button>
  );
}

export function Spinner({ size = 18, className = '' }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" className={`animate-spin ${className}`} aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// ---------- Stamp / Badge / Eyebrow ----------

export function Stamp({ tone = 'stamp', children, className = '', flat = false }: { tone?: 'stamp' | 'exit' | 'amber' | 'carbon' | 'ink' | 'muted'; children: React.ReactNode; className?: string; flat?: boolean }) {
  const tones: Record<string, string> = {
    stamp: 'text-stamp',
    exit: 'text-exit',
    amber: 'text-amber',
    carbon: 'text-carbon',
    ink: 'text-ink',
    muted: 'text-ink-3',
  };
  return <span className={`stamp ${flat ? 'stamp-flat' : ''} ${tones[tone]} ${className}`}>{children}</span>;
}

export function Badge({ tone = 'neutral', children, className = '', icon }: { tone?: 'neutral' | 'exit' | 'stamp' | 'amber' | 'carbon'; children: React.ReactNode; className?: string; icon?: IconName }) {
  const tones: Record<string, string> = {
    neutral: 'bg-surface-2 text-ink-2 border-rule',
    exit: 'bg-exit-tint text-exit-2 border-exit/25',
    stamp: 'bg-stamp-tint text-stamp-2 border-stamp/25',
    amber: 'bg-amber-tint text-amber border-amber/25',
    carbon: 'bg-carbon-tint text-carbon-2 border-carbon/25',
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 font-mono text-[10.5px] uppercase tracking-[0.08em] leading-tight ${tones[tone]} ${className}`}>
      {icon ? <Icon name={icon} size={11} /> : null}
      {children}
    </span>
  );
}

export function Eyebrow({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <div className={`font-mono text-[11px] font-medium uppercase tracking-[0.16em] text-ink-3 ${className}`}>{children}</div>;
}

// ---------- Card ----------

export function Card({ children, className = '', as: Tag = 'section', ...rest }: React.HTMLAttributes<HTMLElement> & { as?: React.ElementType }) {
  return (
    <Tag {...rest} className={`bg-surface border border-rule rounded-xl shadow-slip ${className}`}>
      {children}
    </Tag>
  );
}

export function Divider({ className = '' }: { className?: string }) {
  return <hr className={`border-0 border-t border-rule ${className}`} />;
}

// ---------- Form fields ----------

export function Field({ label, hint, children, className = '', htmlFor }: { label: React.ReactNode; hint?: React.ReactNode; children: React.ReactNode; className?: string; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className={`block ${className}`}>
      <span className="block text-[13px] font-medium text-ink-2 mb-1.5">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-ink-3 mt-1.5 leading-relaxed">{hint}</span> : null}
    </label>
  );
}

export const inputClass =
  'w-full h-11 rounded-lg border border-rule-strong bg-white px-3 text-[15px] text-ink placeholder:text-ink-3/70 focus:border-carbon focus:outline-none focus:ring-2 focus:ring-carbon/25 disabled:opacity-60';

export const textareaClass =
  'w-full rounded-lg border border-rule-strong bg-white px-3 py-2.5 text-[15px] text-ink placeholder:text-ink-3/70 focus:border-carbon focus:outline-none focus:ring-2 focus:ring-carbon/25';

export function Select({ className = '', children, ...rest }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={`${inputClass} appearance-none pr-8 bg-[url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%233d4d48' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><path d='m4 6 4 4 4-4'/></svg>")] bg-no-repeat bg-[right_0.65rem_center] ${className}`}>
      {children}
    </select>
  );
}

// ---------- Sheet / Modal ----------

export function Sheet({
  open,
  onClose,
  title,
  children,
  side = 'right',
  width = 'max-w-xl',
  footer,
}: {
  open: boolean;
  onClose: () => void;
  title: React.ReactNode;
  children: React.ReactNode;
  side?: 'right' | 'bottom';
  width?: string;
  footer?: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const t = setTimeout(() => ref.current?.focus(), 30);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
      clearTimeout(t);
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex" role="dialog" aria-modal="true" aria-label={typeof title === 'string' ? title : 'Panel'}>
      <button aria-label="Close panel" className="absolute inset-0 bg-ink/35 backdrop-blur-[2px]" onClick={onClose} tabIndex={-1} />
      <div
        ref={ref}
        tabIndex={-1}
        className={
          side === 'right'
            ? `relative ml-auto h-full w-full ${width} bg-surface shadow-lift flex flex-col animate-rise outline-none`
            : `relative mt-auto w-full max-h-[92vh] bg-surface rounded-t-2xl shadow-lift flex flex-col animate-rise outline-none sm:ml-auto sm:mr-auto sm:max-w-2xl`
        }
      >
        <div className="flex items-start justify-between gap-3 border-b border-rule px-5 py-4">
          <div className="min-w-0">{typeof title === 'string' ? <h2 className="font-display text-xl font-semibold leading-tight">{title}</h2> : title}</div>
          <button onClick={onClose} aria-label="Close" className="shrink-0 rounded-lg p-2 text-ink-2 hover:bg-surface-2 hover:text-ink">
            <Icon name="x" size={20} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-5">{children}</div>
        {footer ? <div className="border-t border-rule bg-surface-2/60 px-5 py-3.5">{footer}</div> : null}
      </div>
    </div>
  );
}

// ---------- Toast ----------

export interface ToastMessage {
  id: number;
  text: string;
  tone?: 'info' | 'error' | 'success';
}

export function ToastStack({ toasts, onDismiss }: { toasts: ToastMessage[]; onDismiss: (id: number) => void }) {
  return (
    <div className="fixed bottom-4 left-1/2 z-[60] flex w-[min(92vw,440px)] -translate-x-1/2 flex-col gap-2 no-print" aria-live="polite">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-lift animate-rise ${
            t.tone === 'error' ? 'border-stamp/40 bg-stamp-tint text-stamp-2' : t.tone === 'success' ? 'border-exit/30 bg-exit-tint text-exit-2' : 'border-rule-strong bg-surface text-ink'
          }`}
        >
          <Icon name={t.tone === 'error' ? 'alert' : t.tone === 'success' ? 'check' : 'info'} size={17} className="mt-0.5 shrink-0" />
          <div className="flex-1 leading-snug">{t.text}</div>
          <button onClick={() => onDismiss(t.id)} aria-label="Dismiss" className="opacity-70 hover:opacity-100">
            <Icon name="x" size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}

// ---------- Small helpers ----------

export function Money({ paise, className = '', sign = false }: { paise: number | null | undefined; className?: string; sign?: boolean }) {
  if (paise === null || paise === undefined) return <span className={className}>—</span>;
  const neg = paise < 0;
  const abs = Math.abs(paise);
  const whole = abs % 100 === 0;
  const body = new Intl.NumberFormat('en-IN', { maximumFractionDigits: whole ? 0 : 2, minimumFractionDigits: whole ? 0 : 2 }).format(abs / 100);
  return (
    <span className={`tnum ${className}`}>
      {neg ? '−' : sign && paise > 0 ? '+' : ''}₹{body}
    </span>
  );
}

export function SpokenText({ text, lang, className = '' }: { text: string; lang?: string; className?: string }) {
  const l = lang === 'te-IN' ? 'te' : lang === 'hi-IN' ? 'hi' : lang === 'en-IN' ? 'en' : undefined;
  return (
    <span lang={l} className={`${l === 'te' ? 'font-telugu' : l === 'hi' ? 'font-devanagari' : ''} ${className}`}>
      {text}
    </span>
  );
}

export function langAttr(lang?: string | null): 'te' | 'hi' | 'en' | undefined {
  if (!lang) return undefined;
  if (lang.startsWith('te')) return 'te';
  if (lang.startsWith('hi')) return 'hi';
  if (lang.startsWith('en')) return 'en';
  return undefined;
}

export function langClass(lang?: string | null): string {
  const a = langAttr(lang);
  return a === 'te' ? 'font-telugu' : a === 'hi' ? 'font-devanagari' : '';
}

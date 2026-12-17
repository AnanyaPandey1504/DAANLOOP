import type { ReactNode } from 'react';

type Tone = 'neutral' | 'amber' | 'indigo' | 'teal' | 'red';

const toneClasses: Record<Tone, string> = {
  neutral: 'bg-snow text-pine-body border-frost',
  amber: 'bg-brass-soft text-brass border-amber-300/60',
  indigo: 'bg-pine-soft text-pine border-pine/15',
  teal: 'bg-verified-soft text-verified border-teal-300/60',
  red: 'bg-berry-soft text-berry border-berry/20',
};

export function Badge({
  children,
  tone = 'neutral',
  className = '',
}: {
  children: ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-tight ${toneClasses[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

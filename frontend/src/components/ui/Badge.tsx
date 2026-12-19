import type { ReactNode } from 'react';

type Tone = 'neutral' | 'amber' | 'indigo' | 'teal' | 'red';

const toneClasses: Record<Tone, string> = {
  neutral: 'bg-[#eff5f6] text-[#496461] border-[#d3e1e4]',
  amber: 'bg-[#faf1ec] text-[#8a4c36] border-[#e8cfc4]',
  indigo: 'bg-[#ebf3f0] text-[#214b43] border-[#c4dad2]',
  teal: 'bg-[#e8f4f0] text-[#1e6b5b] border-[#bcdcd2]',
  red: 'bg-[#f9eceb] text-[#8e2e2b] border-[#e6c6c4]',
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
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 font-mono text-[11px] font-medium leading-4 ${toneClasses[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

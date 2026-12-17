import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'pine' | 'secondary' | 'ghost';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const variantStyles: Record<Variant, string> = {
  primary:
    'bg-berry text-white hover:bg-berry-hover active:translate-y-px border border-transparent shadow-sm',
  pine:
    'bg-pine text-white hover:bg-pine-hover active:translate-y-px border border-transparent shadow-sm',
  secondary:
    'bg-surface text-pine hover:bg-frost-soft/70 border border-frost',
  ghost:
    'bg-transparent text-pine-body hover:text-pine hover:bg-frost-soft/60 border border-transparent',
};

const sizeStyles: Record<Size, string> = {
  sm: 'px-3.5 py-1.5 text-sm rounded-lg',
  md: 'px-4 py-2.5 text-[15px] rounded-lg',
  lg: 'px-5 py-3 text-base rounded-xl',
};

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none ${variantStyles[variant]} ${sizeStyles[size]} ${className}`}
      {...props}
    />
  );
}

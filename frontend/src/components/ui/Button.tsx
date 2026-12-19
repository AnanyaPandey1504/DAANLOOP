import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'pine' | 'warm' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const variantStyles: Record<Variant, string> = {
  primary:
    'bg-[#245245] text-white hover:bg-[#173b31] active:scale-[0.99] border border-transparent shadow-sm',
  pine:
    'bg-[#245245] text-white hover:bg-[#173b31] active:scale-[0.99] border border-transparent shadow-sm',
  warm:
    'bg-[#a4654c] text-white hover:bg-[#884e38] active:scale-[0.99] border border-transparent shadow-sm',
  secondary:
    'bg-white text-[#1b423a] hover:bg-[#eef5f3] active:scale-[0.99] border border-[#cde0de]',
  ghost:
    'bg-transparent text-[#3d5a53] hover:text-[#1b423a] hover:bg-[#eaf3f0] border border-transparent',
  danger:
    'bg-[#9b2226] text-white hover:bg-[#7d1a1d] active:scale-[0.99] border border-transparent shadow-sm',
};

const sizeStyles: Record<Size, string> = {
  sm: 'px-3.5 py-1.5 text-sm rounded-lg',
  md: 'px-4 py-2.5 text-[14.5px] rounded-xl',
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
      className={`inline-flex items-center justify-center gap-2 font-semibold transition-all duration-150 disabled:opacity-50 disabled:pointer-events-none ${variantStyles[variant]} ${sizeStyles[size]} ${className}`}
      {...props}
    />
  );
}

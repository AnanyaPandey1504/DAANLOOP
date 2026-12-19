import type { ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'pine' | 'warm' | 'secondary' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const variantStyles: Record<Variant, string> = {
  primary:
    'bg-[#28584a] text-white hover:bg-[#173f34] active:scale-[0.98] border border-transparent',
  pine:
    'bg-[#28584a] text-white hover:bg-[#173f34] active:scale-[0.98] border border-transparent',
  warm:
    'bg-[#92533d] text-white hover:bg-[#7b432f] active:scale-[0.98] border border-transparent',
  secondary:
    'bg-white text-[#214b43] hover:bg-[#eff5f6] active:scale-[0.98] border border-[#c8d9dc]',
  ghost:
    'bg-transparent text-[#496461] hover:text-[#214b43] hover:bg-[#eff5f6] border border-transparent',
  danger:
    'bg-[#8e2e2b] text-white hover:bg-[#72221f] active:scale-[0.98] border border-transparent',
};

const sizeStyles: Record<Size, string> = {
  sm: 'min-h-[36px] px-3 py-1.5 text-[13.5px] rounded-lg',
  md: 'min-h-[40px] px-4 py-2 text-[14px] rounded-lg',
  lg: 'min-h-[44px] px-5 py-2.5 text-[15px] rounded-lg',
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

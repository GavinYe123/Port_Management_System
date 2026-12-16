/* frontend/src/components/ui/Button.tsx */
import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'icon';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
}

const VARIANTS: Record<ButtonVariant, string> = {
  // 集装箱橙主按钮：深色文字保证对比度，悬停时一道高光扫过
  primary:
    'btn-shimmer bg-accent text-[#1b0e03] hover:bg-accent/90 shadow-[0_12px_30px_-14px_rgb(var(--accent-rgb)/0.75)] font-medium',
  secondary:
    'border border-line bg-white/[0.05] text-text1 hover:border-line-strong hover:bg-white/[0.09]',
  ghost: 'text-text2 hover:bg-surface-hover hover:text-text1',
  danger: 'border border-danger/35 bg-danger/12 text-danger hover:bg-danger/20',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'h-8 gap-1.5 px-3 text-[13px]',
  md: 'h-9 gap-2 px-3.5 text-[14px]',
  lg: 'h-11 gap-2 px-5 text-[15px]',
  icon: 'h-9 w-9 p-0',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'secondary',
    size = 'md',
    loading = false,
    leftIcon,
    rightIcon,
    className,
    children,
    disabled,
    type = 'button',
    ...rest
  },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center whitespace-nowrap rounded-control transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-55',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...rest}
    >
      {loading ? <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} /> : leftIcon}
      {children}
      {loading ? null : rightIcon}
    </button>
  );
});

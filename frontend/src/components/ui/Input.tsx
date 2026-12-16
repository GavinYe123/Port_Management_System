/* frontend/src/components/ui/Input.tsx */
import { forwardRef, useId, type InputHTMLAttributes, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  hint?: ReactNode;
  error?: string | null;
  leftIcon?: ReactNode;
  rightSlot?: ReactNode;
  /** 数字输入：等宽字体 + tabular-nums */
  mono?: boolean;
  containerClassName?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { label, hint, error, leftIcon, rightSlot, mono, className, containerClassName, id, ...rest },
  ref,
) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;

  return (
    <div className={cn('w-full', containerClassName)}>
      {label ? (
        <label htmlFor={inputId} className="mb-1.5 block text-caption text-text2">
          {label}
        </label>
      ) : null}
      <div className="relative flex items-center">
        {leftIcon ? (
          <span className="pointer-events-none absolute left-3 flex text-text3">{leftIcon}</span>
        ) : null}
        <input
          ref={ref}
          id={inputId}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          className={cn(
            'h-10 w-full rounded-control border border-line bg-white/[0.03] px-3 text-body text-text1 transition-colors placeholder:text-text3 hover:border-line-strong focus:border-line-strong disabled:opacity-60',
            leftIcon && 'pl-9',
            rightSlot && 'pr-16',
            mono && 'num',
            error && 'border-danger/60 focus:border-danger',
            className,
          )}
          {...rest}
        />
        {rightSlot ? <div className="absolute right-2 flex items-center">{rightSlot}</div> : null}
      </div>
      {error ? (
        <p id={`${inputId}-error`} role="alert" className="mt-1.5 text-caption text-danger">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="mt-1.5 text-caption text-text3">
          {hint}
        </p>
      ) : null}
    </div>
  );
});

/* frontend/src/components/ui/Segmented.tsx */
import { useId, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/cn';

export interface SegmentedOption<T extends string> {
  value: T;
  label: ReactNode;
  icon?: ReactNode;
  disabled?: boolean;
}

export interface SegmentedProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange: (value: T) => void;
  size?: 'sm' | 'md';
  className?: string;
  ariaLabel?: string;
  idPrefix?: string;
}

/** 分段切换：选中态的底板用 layoutId 在选项之间平滑滑动。 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  className,
  ariaLabel,
  idPrefix,
}: SegmentedProps<T>) {
  const reactId = useId();
  const layoutId = `${idPrefix ?? 'segmented'}-${reactId}`;

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex w-full items-center gap-1 rounded-control border border-line bg-white/[0.03] p-1',
        className,
      )}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="tab"
            aria-selected={active}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'relative flex-1 rounded-[7px] px-3 transition-colors disabled:cursor-not-allowed disabled:opacity-50',
              size === 'sm' ? 'h-7 text-[13px]' : 'h-8 text-body',
              active ? 'text-text1' : 'text-text2 hover:text-text1',
            )}
          >
            {active ? (
              <motion.span
                layoutId={layoutId}
                transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                className="absolute inset-0 rounded-[7px] border border-line-strong bg-white/[0.08]"
              />
            ) : null}
            <span className="relative flex items-center justify-center gap-1.5">
              {option.icon}
              {option.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}

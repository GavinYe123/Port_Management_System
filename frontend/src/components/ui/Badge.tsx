/* frontend/src/components/ui/Badge.tsx */
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export type BadgeTone =
  'neutral' | 'accent' | 'teal' | 'sky' | 'danger' | 'gold' | 'silver' | 'bronze';

const TONES: Record<BadgeTone, string> = {
  neutral: 'border-line bg-white/[0.04] text-text2',
  accent: 'border-accent/30 bg-accent/10 text-accent',
  teal: 'border-teal/30 bg-teal/10 text-teal',
  sky: 'border-sky/30 bg-sky/10 text-sky',
  danger: 'border-danger/30 bg-danger/10 text-danger',
  gold: 'border-gold/35 bg-gold/10 text-gold',
  silver: 'border-silver/35 bg-silver/10 text-silver',
  bronze: 'border-bronze/35 bg-bronze/10 text-bronze',
};

export interface BadgeProps {
  children: ReactNode;
  tone?: BadgeTone;
  icon?: ReactNode;
  className?: string;
}

/** 全圆角徽章。 */
export function Badge({ children, tone = 'neutral', icon, className }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-caption',
        TONES[tone],
        className,
      )}
    >
      {icon}
      {children}
    </span>
  );
}

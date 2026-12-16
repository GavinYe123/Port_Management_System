/* frontend/src/components/terminal/ThroughputBar.tsx */
import { cn } from '@/lib/cn';

export interface ThroughputBarProps {
  value: number;
  max: number;
  className?: string;
}

/** 行内吞吐量条：长度按最大值归一化。 */
export function ThroughputBar({ value, max, className }: ThroughputBarProps) {
  const ratio = max > 0 ? Math.min(1, Math.max(0.015, value / max)) : 0;
  return (
    <div className={cn('h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]', className)}>
      <div
        className="h-full rounded-full bg-gradient-to-r from-accent/90 to-accent/30"
        style={{ width: `${ratio * 100}%` }}
      />
    </div>
  );
}

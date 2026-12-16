/* frontend/src/components/terminal/GrowthTag.tsx */
import { cn } from '@/lib/cn';
import { formatGrowth } from '@/lib/format';

export interface GrowthTagProps {
  rate: number | null | undefined;
  className?: string;
}

/** 同比：▲ 12.3%（青）/ ▼ 2.1%（红）/ —（没有去年数据）。 */
export function GrowthTag({ rate, className }: GrowthTagProps) {
  const { text, tone } = formatGrowth(rate);
  return (
    <span
      className={cn(
        'num whitespace-nowrap text-caption',
        tone === 'up' && 'text-teal',
        tone === 'down' && 'text-danger',
        tone === 'flat' && 'text-text3',
        className,
      )}
    >
      {text}
    </span>
  );
}

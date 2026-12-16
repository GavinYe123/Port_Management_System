/* frontend/src/components/terminal/RankChange.tsx */
import { cn } from '@/lib/cn';
import { formatRankChange } from '@/lib/format';

export interface RankChangeProps {
  /** prevRank − rank，正数是上升 */
  change: number | null;
  /** 上一年有数据、但这个码头在上一年没有记录 */
  isNew?: boolean;
  className?: string;
}

/** 名次变化：▲2（青）/ ▼1（红）/ —（灰）/ NEW（橙色小徽章）。 */
export function RankChange({ change, isNew = false, className }: RankChangeProps) {
  const { text, tone } = formatRankChange(change, isNew);

  if (tone === 'new') {
    return (
      <span
        className={cn(
          'inline-flex items-center rounded-full border border-accent/40 bg-accent/10 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-accent',
          className,
        )}
      >
        NEW
      </span>
    );
  }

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

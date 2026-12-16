/* frontend/src/components/terminal/RankBadge.tsx */
import { cn } from '@/lib/cn';

export interface RankBadgeProps {
  rank: number;
  /** 并列名次 */
  tied?: boolean;
  size?: 'sm' | 'md';
}

const MEDALS: Record<number, { from: string; to: string; text: string; ring: string }> = {
  1: { from: '#FFE08A', to: '#F5C451', text: '#3b2a00', ring: 'rgba(245,196,81,0.55)' },
  2: { from: '#F4F7FA', to: '#C9D3DD', text: '#1f2933', ring: 'rgba(201,211,221,0.5)' },
  3: { from: '#EBB98F', to: '#D08B5B', text: '#3a1e0a', ring: 'rgba(208,139,91,0.5)' },
};

/** 名次徽章：前三名用金 / 银 / 铜奖牌形，并列名次加"并列"小标。 */
export function RankBadge({ rank, tied = false, size = 'md' }: RankBadgeProps) {
  const medal = MEDALS[rank];
  const dimension = size === 'sm' ? 'h-6 w-6 text-[12px]' : 'h-7 w-7 text-[13px]';

  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={cn(
          'num inline-flex shrink-0 items-center justify-center rounded-full font-semibold',
          dimension,
          !medal && 'text-text2',
        )}
        style={
          medal
            ? {
                backgroundImage: `linear-gradient(135deg, ${medal.from}, ${medal.to})`,
                color: medal.text,
                boxShadow: `0 0 0 1px ${medal.ring}, 0 6px 14px -6px rgba(0,0,0,0.7)`,
              }
            : undefined
        }
      >
        {rank}
      </span>
      {tied ? (
        <span className="rounded-full border border-line px-1.5 py-0.5 text-[10px] leading-none text-text3">
          并列
        </span>
      ) : null}
    </span>
  );
}

/* frontend/src/components/year/YearTimeline.tsx */
/*
 * 年份时间轴：每个年份一个小圆点，当前年份高亮。
 * 用来直观表现"两层顺序表"：外层是按年份升序的索引，内层是按吞吐量降序的年度表。
 */
import { motion } from 'framer-motion';
import { cn } from '@/lib/cn';

export interface YearTimelineProps {
  /** 已有年份（升序） */
  years: number[];
  current: number;
  /** 正在插入的新年份（会带动画滑入时间轴） */
  pendingYear?: number | null;
  /** 新年份在索引中的位置（1 起），只用于提示文字 */
  pendingPosition?: number | null;
  /** 折半查找的比较次数，只用于提示文字 */
  lookupComparisons?: number | null;
  className?: string;
}

export function YearTimeline({
  years,
  current,
  pendingYear = null,
  pendingPosition = null,
  lookupComparisons = null,
  className,
}: YearTimelineProps) {
  const withPending =
    pendingYear !== null && !years.includes(pendingYear)
      ? [...years, pendingYear].sort((a, b) => a - b)
      : years;

  return (
    <div className={cn('w-full', className)}>
      <div className="flex items-center gap-2">
        <span className="shrink-0 text-caption text-text3">年份索引</span>
        <div className="relative flex min-w-0 flex-1 items-center">
          <div className="absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-line" />
          <div className="relative flex w-full items-center justify-between">
            {withPending.map((year) => {
              const isCurrent = year === current;
              const isPending = year === pendingYear && !years.includes(year);
              return (
                <motion.div
                  key={year}
                  layout
                  initial={isPending ? { opacity: 0, scale: 0.4, y: -14 } : false}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ type: 'spring', stiffness: 380, damping: 30 }}
                  className="flex flex-col items-center gap-1"
                >
                  <span
                    className={cn(
                      'block h-2 w-2 rounded-full border transition-colors',
                      isPending
                        ? 'border-teal bg-teal shadow-[0_0_12px_rgb(var(--teal-rgb)/0.8)]'
                        : isCurrent
                          ? 'border-accent bg-accent shadow-[0_0_12px_rgb(var(--accent-rgb)/0.8)]'
                          : 'border-line-strong bg-[#0b1a2b]',
                    )}
                  />
                  <span
                    className={cn(
                      'num text-[11px] leading-none',
                      isPending ? 'text-teal' : isCurrent ? 'text-accent' : 'text-text3',
                    )}
                  >
                    {year}
                  </span>
                </motion.div>
              );
            })}
          </div>
        </div>
      </div>

      {pendingYear !== null && pendingPosition !== null ? (
        <motion.p
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          className="num mt-2 text-caption text-teal"
        >
          折半查找比较 {lookupComparisons ?? 0} 次 → 插入年份索引第 {pendingPosition} 位
        </motion.p>
      ) : null}
    </div>
  );
}

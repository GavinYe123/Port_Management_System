/* frontend/src/components/viz/ContainerCell.tsx */
import type { CSSProperties } from 'react';
import { cn } from '@/lib/cn';
import { abbreviateName, formatTon } from '@/lib/format';

export const CELL_WIDTH = 96;
export const CELL_HEIGHT = 64;

export type CellVariant = 'default' | 'sentinel' | 'floating' | 'empty';
export type CellTone = 'none' | 'true' | 'false';

export interface ContainerCellProps {
  /** 方块上方的小字下标，例如 #3 */
  index?: number;
  name?: string;
  throughput?: number;
  variant?: CellVariant;
  /** 比较结果高亮：true 橙色、false 青色 */
  tone?: CellTone;
  className?: string;
  style?: CSSProperties;
}

/**
 * 集装箱方块：宽 96、高 64，表面有竖向波纹线（像集装箱侧板）。
 * - sentinel：data[0] 哨兵，虚线框
 * - floating：正在插入的新元素，橙色描边 + 轻微发光
 * - empty：后移留下的空位，虚线框
 */
export function ContainerCell({
  index,
  name,
  throughput,
  variant = 'default',
  tone = 'none',
  className,
  style,
}: ContainerCellProps) {
  const sentinel = variant === 'sentinel';
  const floating = variant === 'floating';
  const empty = variant === 'empty';

  return (
    <div className={cn('relative select-none', className)} style={{ width: CELL_WIDTH, ...style }}>
      {index !== undefined ? (
        <div
          className={cn(
            'num absolute inset-x-0 -top-5 text-center text-[11px] leading-none',
            floating ? 'text-accent' : 'text-text3',
          )}
        >
          #{index}
        </div>
      ) : null}
      <div
        title={name}
        style={{ height: CELL_HEIGHT }}
        className={cn(
          'container-wall relative flex w-full flex-col items-center justify-center gap-0.5 rounded-[10px] border px-1.5 transition-colors duration-150',
          sentinel || empty
            ? 'border-dashed border-line-strong bg-white/[0.02]'
            : 'border-line-strong bg-[#0f2137]/90',
          floating && 'border-accent bg-accent/12 shadow-accent-glow',
          tone === 'true' && 'border-accent shadow-accent-glow',
          tone === 'false' && 'border-teal shadow-teal-glow',
        )}
      >
        {sentinel ? (
          <span className="text-caption text-text3">哨兵</span>
        ) : empty ? (
          <span className="text-caption text-text3">空位</span>
        ) : (
          <>
            <span className="max-w-full truncate text-[12px] font-medium text-text1">
              {abbreviateName(name ?? '', 7)}
            </span>
            <span className="num max-w-full truncate text-[11px] text-text2">
              {formatTon(throughput ?? 0)}
            </span>
          </>
        )}
      </div>
    </div>
  );
}

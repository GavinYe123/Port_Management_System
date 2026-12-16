/* frontend/src/components/year/YearRangePicker.tsx */
/* 增长榜的起止年份选择：两个下拉 + 交换按钮 + 快捷胶囊；from ≥ to 时禁用并给出提示。 */
import { ArrowLeftRight } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface YearRangePickerProps {
  /** 已有年份（升序） */
  years: number[];
  from: number | null;
  to: number | null;
  onChange: (from: number, to: number) => void;
  className?: string;
}

const selectClass =
  'num h-9 rounded-control border border-line bg-white/[0.03] px-2.5 text-body text-text1 transition-colors hover:border-line-strong focus:border-line-strong disabled:opacity-50';

export function YearRangePicker({ years, from, to, onChange, className }: YearRangePickerProps) {
  const earliest = years[0] ?? null;
  const latest = years[years.length - 1] ?? null;
  const invalid = from !== null && to !== null && from >= to;

  const quick = [
    {
      label: '同比（上一年 → 本年）',
      enabled: latest !== null && years.includes(latest - 1),
      apply: () => latest !== null && onChange(latest - 1, latest),
    },
    {
      label: '近 3 年',
      enabled: years.length >= 3,
      apply: () => {
        const end = latest as number;
        const start = years[years.length - 3];
        onChange(start, end);
      },
    },
    {
      label: '全周期（最早 → 最新）',
      enabled: years.length >= 2,
      apply: () => {
        if (earliest !== null && latest !== null) onChange(earliest, latest);
      },
    },
  ];

  return (
    <div className={cn('space-y-3', className)}>
      <div className="flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-caption text-text3">
          起始年份
          <select
            className={selectClass}
            value={from ?? ''}
            onChange={(event) => onChange(Number(event.target.value), to ?? latest ?? 0)}
            aria-label="起始年份"
          >
            {years.map((year) => (
              <option key={year} value={year} className="bg-[#0b1a2b]">
                {year}
              </option>
            ))}
          </select>
        </label>

        <button
          type="button"
          aria-label="交换起止年份"
          onClick={() => {
            if (from !== null && to !== null) onChange(Math.min(from, to), Math.max(from, to));
          }}
          className="flex h-9 w-9 items-center justify-center rounded-control border border-line text-text3 transition-colors hover:border-line-strong hover:text-text1"
        >
          <ArrowLeftRight className="h-4 w-4" strokeWidth={1.75} />
        </button>

        <label className="flex items-center gap-2 text-caption text-text3">
          截止年份
          <select
            className={selectClass}
            value={to ?? ''}
            onChange={(event) => onChange(from ?? earliest ?? 0, Number(event.target.value))}
            aria-label="截止年份"
          >
            {years.map((year) => (
              <option key={year} value={year} className="bg-[#0b1a2b]">
                {year}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        {quick.map((item) => (
          <button
            key={item.label}
            type="button"
            disabled={!item.enabled}
            onClick={item.apply}
            className="rounded-full border border-line px-2.5 py-1 text-caption text-text2 transition-colors hover:border-line-strong hover:text-text1 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {item.label}
          </button>
        ))}
      </div>

      {invalid ? (
        <p className="text-caption text-danger">起始年份必须早于截止年份，查询已暂停。</p>
      ) : null}
    </div>
  );
}

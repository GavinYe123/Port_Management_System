/* frontend/src/components/charts/ScalingLine.tsx */
import { useMemo, useState } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { ScalingRes } from '@/api/types';
import { cn } from '@/lib/cn';
import { formatCount, formatInt } from '@/lib/format';
import { ALGORITHM_COLOR, CHART_COLORS, TooltipCard } from './parts';

interface Row {
  size: number;
  quick?: number;
  insertion?: number;
  nLogN: number;
  nSquaredOver4: number;
}

interface Series {
  key: string;
  label: string;
  color: string;
  dashed: boolean;
}

function ScalingTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { dataKey?: string; name?: string; value?: number; color?: string }[];
  label?: number | string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <TooltipCard>
      <p className="num text-text1">n = {formatInt(Number(label ?? 0))}</p>
      <ul className="mt-1 space-y-0.5">
        {payload.map((entry) => (
          <li key={entry.dataKey} className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full" style={{ background: entry.color }} />
            <span className="text-text2">{entry.name}</span>
            <span className="num ml-auto text-text1">{formatInt(Number(entry.value ?? 0))}</span>
          </li>
        ))}
      </ul>
    </TooltipCard>
  );
}

export interface ScalingLineProps {
  data: ScalingRes;
  logScale: boolean;
}

/**
 * 规模实验折线图：x 轴 n，y 轴比较次数。
 * 实线是实测值（快速排序 = 青、直接插入排序 = 蓝），虚线是理论参考值 n·log₂n 和 n²/4。
 * 图例可以点击隐藏。
 */
export function ScalingLine({ data, logScale }: ScalingLineProps) {
  const rows = useMemo<Row[]>(
    () =>
      data.reference.map((reference) => {
        const row: Row = {
          size: reference.size,
          nLogN: reference.nLogN,
          nSquaredOver4: reference.nSquaredOver4,
        };
        for (const series of data.series) {
          const point = series.points.find((item) => item.size === reference.size);
          if (point) row[series.algorithm] = point.comparisons;
        }
        return row;
      }),
    [data],
  );

  const series: Series[] = [
    ...data.series.map((item) => ({
      key: item.algorithm as string,
      label: `${item.label}（实测）`,
      color: ALGORITHM_COLOR[item.algorithm],
      dashed: false,
    })),
    { key: 'nLogN', label: 'n·log₂n（理论）', color: CHART_COLORS.muted, dashed: true },
    { key: 'nSquaredOver4', label: 'n²/4（理论）', color: CHART_COLORS.muted, dashed: true },
  ];

  const [hidden, setHidden] = useState<Record<string, boolean>>({});
  const toggle = (key: string) => setHidden((state) => ({ ...state, [key]: !state[key] }));

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {series.map((item) => (
          <button
            key={item.key}
            type="button"
            aria-pressed={!hidden[item.key]}
            onClick={() => toggle(item.key)}
            className={cn(
              'flex items-center gap-2 rounded-full border border-line px-2.5 py-1 text-caption transition-colors',
              hidden[item.key]
                ? 'text-text3 opacity-60'
                : 'text-text2 hover:border-line-strong hover:text-text1',
            )}
          >
            <svg width="18" height="6" aria-hidden>
              <line
                x1="0"
                y1="3"
                x2="18"
                y2="3"
                stroke={item.color}
                strokeWidth="2"
                strokeDasharray={item.dashed ? '3 3' : undefined}
              />
            </svg>
            {item.label}
          </button>
        ))}
      </div>

      <div className="h-[320px] w-full">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
            <CartesianGrid stroke={CHART_COLORS.grid} />
            <XAxis
              dataKey="size"
              type="number"
              scale={logScale ? 'log' : 'linear'}
              domain={logScale ? ['auto', 'auto'] : [0, 'dataMax']}
              allowDataOverflow={logScale}
              tickLine={false}
              axisLine={false}
              tick={{ fill: CHART_COLORS.muted, fontSize: 11 }}
              tickFormatter={(value: number) => formatInt(value)}
            />
            <YAxis
              scale={logScale ? 'log' : 'linear'}
              domain={logScale ? ['auto', 'auto'] : [0, 'auto']}
              allowDataOverflow={logScale}
              width={56}
              tickLine={false}
              axisLine={false}
              tick={{ fill: CHART_COLORS.muted, fontSize: 11 }}
              tickFormatter={formatCount}
            />
            <Tooltip content={<ScalingTooltip />} />
            {series.map((item) =>
              hidden[item.key] ? null : (
                <Line
                  key={item.key}
                  type="monotone"
                  dataKey={item.key}
                  name={item.label}
                  stroke={item.color}
                  strokeWidth={item.dashed ? 1.5 : 2}
                  strokeDasharray={item.dashed ? '4 4' : undefined}
                  dot={item.dashed ? false : { r: 3 }}
                  connectNulls
                  isAnimationActive={false}
                />
              ),
            )}
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

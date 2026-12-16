/* frontend/src/components/charts/RankBump.tsx */
import { useState } from 'react';
import {
  CartesianGrid,
  LabelList,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { TrendSeries } from '@/api/types';
import { cn } from '@/lib/cn';
import { abbreviateName } from '@/lib/format';
import { CHART_COLORS, TooltipCard } from './parts';

const PALETTE = [
  CHART_COLORS.accent,
  CHART_COLORS.teal,
  CHART_COLORS.sky,
  CHART_COLORS.gold,
  '#C084FC',
  '#F472B6',
  '#A3E635',
  '#94A3B8',
];

interface Row {
  year: number;
  [name: string]: number | null;
}

interface EndLabelProps {
  x?: number;
  y?: number;
  value?: number | null;
  index?: number;
  lastIndex: number;
  name: string;
  color: string;
  dimmed: boolean;
}

function EndLabel({ x, y, value, index, lastIndex, name, color, dimmed }: EndLabelProps) {
  if (
    x === undefined ||
    y === undefined ||
    index !== lastIndex ||
    value === null ||
    value === undefined
  ) {
    return null;
  }
  return (
    <text
      x={x + 8}
      y={y}
      dy={4}
      fill={color}
      fontSize={11}
      className={cn('transition-opacity', dimmed && 'opacity-30')}
    >
      {abbreviateName(name, 6)}
    </text>
  );
}

function BumpTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: { dataKey?: string; name?: string; value?: number; color?: string }[];
  label?: number | string;
}) {
  if (!active || !payload?.length) return null;
  const rows = [...payload].sort((a, b) => Number(a.value) - Number(b.value));
  return (
    <TooltipCard>
      <p className="num text-text1">{label} 年</p>
      <ul className="mt-1 space-y-0.5">
        {rows.map((entry) => (
          <li key={entry.dataKey} className="flex items-center gap-2">
            <span className="h-2 w-2 rounded-full" style={{ background: entry.color }} />
            <span className="text-text2">{abbreviateName(entry.name ?? '', 8)}</span>
            <span className="num ml-auto text-text1">
              {entry.value === null || entry.value === undefined ? '—' : `第 ${entry.value} 名`}
            </span>
          </li>
        ))}
      </ul>
    </TooltipCard>
  );
}

export interface RankBumpProps {
  years: number[];
  series: TrendSeries[];
  className?: string;
}

/**
 * Top N 排名走势（bump chart）：y 轴是名次并且反转（第 1 名在最上面），
 * 每个码头一条线，线尾标注名称；某年没有数据时线断开；悬停时只高亮这一条线。
 */
export function RankBump({ years, series, className }: RankBumpProps) {
  const [hovered, setHovered] = useState<string | null>(null);

  const data: Row[] = years.map((year, index) => {
    const row: Row = { year };
    for (const item of series) row[item.name] = item.points[index]?.rank ?? null;
    return row;
  });

  const maxRank = Math.max(
    ...series.flatMap((item) => item.points.map((point) => point.rank ?? 0)),
    1,
  );

  return (
    <div className={cn('h-[280px] w-full', className)}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 12, right: 96, bottom: 4, left: 0 }}>
          <CartesianGrid stroke={CHART_COLORS.grid} />
          <XAxis
            dataKey="year"
            tickLine={false}
            axisLine={false}
            tick={{ fill: CHART_COLORS.muted, fontSize: 11 }}
          />
          <YAxis
            reversed
            domain={[1, Math.max(maxRank, 2)]}
            allowDecimals={false}
            width={36}
            tickLine={false}
            axisLine={false}
            tick={{ fill: CHART_COLORS.muted, fontSize: 11 }}
            tickFormatter={(value: number) => `#${value}`}
          />
          <Tooltip content={<BumpTooltip />} />
          {series.map((item, index) => {
            const color = PALETTE[index % PALETTE.length];
            const dimmed = hovered !== null && hovered !== item.name;
            const lastIndex = item.points.reduce(
              (last, point, position) => (point.rank !== null ? position : last),
              -1,
            );
            return (
              <Line
                key={item.name}
                type="monotone"
                dataKey={item.name}
                name={item.name}
                stroke={color}
                strokeWidth={hovered === item.name ? 3 : 2}
                strokeOpacity={dimmed ? 0.25 : 1}
                dot={{ r: 3, fill: '#0b1a2b', stroke: color, strokeWidth: 2 }}
                activeDot={{ r: 5 }}
                connectNulls={false}
                isAnimationActive={false}
                onMouseEnter={() => setHovered(item.name)}
                onMouseLeave={() => setHovered(null)}
              >
                <LabelList
                  dataKey={item.name}
                  content={
                    <EndLabel
                      lastIndex={lastIndex}
                      name={item.name}
                      color={color}
                      dimmed={dimmed}
                    />
                  }
                />
              </Line>
            );
          })}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

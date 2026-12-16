/* frontend/src/components/charts/HistoryCombo.tsx */
import {
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { HistoryPoint } from '@/api/types';
import { formatCount, formatPercent, formatTon, formatTonExact } from '@/lib/format';
import { CHART_COLORS, TooltipCard } from './parts';

interface Row {
  year: number;
  throughput: number | null;
  rank: number | null;
  total: number | null;
  growthRate: number | null;
}

function ComboTooltip({ active, payload }: { active?: boolean; payload?: { payload?: Row }[] }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <TooltipCard>
      <p className="num text-text1">{row.year} 年</p>
      <p className="num mt-1 text-text2">
        {row.throughput === null ? '没有记录' : formatTonExact(row.throughput)}
      </p>
      {row.rank !== null ? (
        <p className="num text-text3">
          第 {row.rank} 名 / 共 {row.total} 个
        </p>
      ) : null}
      {row.growthRate !== null ? (
        <p className={row.growthRate >= 0 ? 'num text-teal' : 'num text-danger'}>
          同比 {row.growthRate >= 0 ? '▲' : '▼'} {formatPercent(Math.abs(row.growthRate))}
        </p>
      ) : null}
    </TooltipCard>
  );
}

export interface HistoryComboProps {
  /** 所有年份（升序），用来在缺年的地方留空 */
  years: number[];
  /** 该码头有记录的年份 */
  history: HistoryPoint[];
  className?: string;
}

/** 历年记录双轴图：柱子 = 吞吐量（左轴，橙色渐变），折线 = 名次（右轴，反转，青色）。 */
export function HistoryCombo({ years, history, className }: HistoryComboProps) {
  const byYear = new Map(history.map((point) => [point.year, point]));
  const data: Row[] = years.map((year) => {
    const point = byYear.get(year);
    return {
      year,
      throughput: point?.throughput ?? null,
      rank: point?.rank ?? null,
      total: point?.total ?? null,
      growthRate: point?.growthRate ?? null,
    };
  });
  const maxTotal = Math.max(...history.map((point) => point.total), 1);
  const maxTon = Math.max(...history.map((point) => point.throughput), 1);

  return (
    <div className={className ?? 'h-[260px] w-full'}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 12, right: 12, bottom: 4, left: 0 }}>
          <defs>
            <linearGradient id="history-bar" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={CHART_COLORS.accent} stopOpacity={0.95} />
              <stop offset="100%" stopColor={CHART_COLORS.accent} stopOpacity={0.25} />
            </linearGradient>
          </defs>
          <CartesianGrid vertical={false} stroke={CHART_COLORS.grid} />
          <XAxis
            dataKey="year"
            tickLine={false}
            axisLine={false}
            tick={{ fill: CHART_COLORS.muted, fontSize: 11 }}
          />
          <YAxis
            yAxisId="ton"
            width={52}
            domain={[0, maxTon * 1.15]}
            tickLine={false}
            axisLine={false}
            tick={{ fill: CHART_COLORS.muted, fontSize: 11 }}
            tickFormatter={formatCount}
          />
          <YAxis
            yAxisId="rank"
            orientation="right"
            reversed
            width={40}
            domain={[1, Math.max(maxTotal, 2)]}
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={{ fill: CHART_COLORS.teal, fontSize: 11 }}
            tickFormatter={(value: number) => `#${value}`}
          />
          <Tooltip content={<ComboTooltip />} />
          <Bar
            yAxisId="ton"
            dataKey="throughput"
            fill="url(#history-bar)"
            radius={[6, 6, 0, 0]}
            maxBarSize={44}
            isAnimationActive={false}
          />
          <Line
            yAxisId="rank"
            type="monotone"
            dataKey="rank"
            stroke={CHART_COLORS.teal}
            strokeWidth={2}
            dot={{ r: 3.5, fill: '#0b1a2b', stroke: CHART_COLORS.teal, strokeWidth: 2 }}
            connectNulls={false}
            isAnimationActive={false}
          />
        </ComposedChart>
      </ResponsiveContainer>
      <p className="mt-1 text-caption text-text3">
        柱子 = 吞吐量（左轴，最高 {formatTon(maxTon)}）· 折线 = 名次（右轴，越靠上名次越高）
      </p>
    </div>
  );
}

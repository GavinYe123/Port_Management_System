/* frontend/src/components/charts/TotalTrendArea.tsx */
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { YearSummary } from '@/api/types';
import { formatCount, formatTon, formatTonExact } from '@/lib/format';
import { CHART_COLORS, TooltipCard } from './parts';

interface Row {
  year: number;
  total: number;
  count: number;
}

interface DotProps {
  cx?: number;
  cy?: number;
  payload?: Row;
  current: number | null;
  onSelect: (year: number) => void;
  key?: React.Key;
}

function TrendDot({ cx, cy, payload, current, onSelect }: DotProps) {
  if (cx === undefined || cy === undefined || !payload) return null;
  const active = payload.year === current;
  return (
    <g className="cursor-pointer" onClick={() => onSelect(payload.year)}>
      {active ? <circle cx={cx} cy={cy} r={11} fill="rgba(255,138,61,0.22)" /> : null}
      <circle
        cx={cx}
        cy={cy}
        r={active ? 5 : 3.5}
        fill={active ? CHART_COLORS.accent : '#0b1a2b'}
        stroke={CHART_COLORS.accent}
        strokeWidth={2}
      />
    </g>
  );
}

function AreaTooltip({ active, payload }: { active?: boolean; payload?: { payload?: Row }[] }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <TooltipCard>
      <p className="num text-text1">{row.year} 年</p>
      <p className="num mt-1 text-text2">{formatTonExact(row.total)}</p>
      <p className="num text-text3">{row.count} 个码头 · 点击切换到该年份</p>
    </TooltipCard>
  );
}

export interface TotalTrendAreaProps {
  totals: YearSummary[];
  currentYear: number | null;
  onSelect: (year: number) => void;
}

/** 历年总吞吐量面积图：当前年份的点放大并加光晕，点击任意年份的点切换到该年份。 */
export function TotalTrendArea({ totals, currentYear, onSelect }: TotalTrendAreaProps) {
  const data: Row[] = totals.map((item) => ({
    year: item.year,
    total: item.totalThroughput,
    count: item.count,
  }));

  // Recharts 会把 key 一起塞进 dot 的 props，这里拆出来直接传给 JSX
  const renderDot = (props: DotProps) => {
    const { key, ...rest } = props;
    return <TrendDot key={key} {...rest} current={currentYear} onSelect={onSelect} />;
  };

  return (
    <div className="h-[220px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 12, right: 12, bottom: 4, left: 0 }}>
          <defs>
            <linearGradient id="total-trend-area" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={CHART_COLORS.accent} stopOpacity={0.5} />
              <stop offset="100%" stopColor={CHART_COLORS.accent} stopOpacity={0.02} />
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
            width={52}
            tickLine={false}
            axisLine={false}
            tick={{ fill: CHART_COLORS.muted, fontSize: 11 }}
            tickFormatter={formatCount}
          />
          <Tooltip content={<AreaTooltip />} />
          <Area
            type="monotone"
            dataKey="total"
            stroke={CHART_COLORS.accent}
            strokeWidth={2}
            fill="url(#total-trend-area)"
            isAnimationActive={false}
            dot={renderDot}
            activeDot={{ r: 5, stroke: CHART_COLORS.accent, strokeWidth: 2, fill: '#0b1a2b' }}
          />
        </AreaChart>
      </ResponsiveContainer>
      <p className="mt-1 text-caption text-text3">
        最高 {formatTon(Math.max(...data.map((row) => row.total), 0))} ·
        点击年份圆点可以切换到该年度
      </p>
    </div>
  );
}

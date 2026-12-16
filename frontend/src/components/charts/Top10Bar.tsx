/* frontend/src/components/charts/Top10Bar.tsx */
import {
  Bar,
  BarChart,
  CartesianGrid,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { Terminal } from '@/api/types';
import { formatInt, formatPercent, formatTon } from '@/lib/format';
import { CHART_COLORS, NameTick, TooltipCard } from './parts';

interface Row {
  name: string;
  throughput: number;
  share: number;
  rank: number;
}

interface ValueLabelProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  value?: number | string;
}

function ValueLabel({ x, y, width, height, value }: ValueLabelProps) {
  if (x === undefined || y === undefined || width === undefined || height === undefined)
    return null;
  return (
    <text
      x={x + width + 8}
      y={y + height / 2}
      dy={4}
      fill={CHART_COLORS.text1}
      fontSize={11}
      className="num"
    >
      {formatTon(Number(value ?? 0))}
    </text>
  );
}

function Top10Tooltip({ active, payload }: { active?: boolean; payload?: { payload?: Row }[] }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <TooltipCard>
      <p className="text-text1">
        #{row.rank} {row.name}
      </p>
      <p className="num mt-1 text-text2">{formatInt(row.throughput)} 吨</p>
      <p className="num text-text3">份额 {formatPercent(row.share)}</p>
    </TooltipCard>
  );
}

/** Top 10 吞吐量：横向柱状图，橙色到透明橙的渐变，名称在左、数值在右。 */
export function Top10Bar({ items }: { items: Terminal[] }) {
  const data: Row[] = items.slice(0, 10).map((item) => ({
    name: item.name,
    throughput: item.throughput,
    share: item.share,
    rank: item.rank,
  }));
  const height = Math.max(200, data.length * 32 + 16);

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 76, bottom: 4, left: 0 }}
          barCategoryGap={8}
        >
          <defs>
            <linearGradient id="top10-gradient" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor={CHART_COLORS.accent} stopOpacity={0.95} />
              <stop offset="100%" stopColor={CHART_COLORS.accent} stopOpacity={0.2} />
            </linearGradient>
          </defs>
          <CartesianGrid horizontal={false} stroke={CHART_COLORS.grid} />
          <XAxis type="number" hide domain={[0, 'dataMax']} />
          <YAxis
            type="category"
            dataKey="name"
            width={132}
            tickLine={false}
            axisLine={false}
            interval={0}
            tick={<NameTick max={10} />}
          />
          <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} content={<Top10Tooltip />} />
          <Bar
            dataKey="throughput"
            fill="url(#top10-gradient)"
            radius={[0, 6, 6, 0]}
            activeBar={{ fill: CHART_COLORS.accent }}
            isAnimationActive={false}
          >
            <LabelList dataKey="throughput" content={<ValueLabel />} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

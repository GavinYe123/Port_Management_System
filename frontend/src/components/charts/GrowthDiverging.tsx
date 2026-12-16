/* frontend/src/components/charts/GrowthDiverging.tsx */
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { GrowthItem } from '@/api/types';
import { formatCagr, formatPercent, formatTon, formatTonExact } from '@/lib/format';
import { CHART_COLORS, NameTick, TooltipCard } from './parts';

interface Row {
  name: string;
  rate: number;
  rankChange: number;
  item: GrowthItem;
}

function GrowthTooltip({ active, payload }: { active?: boolean; payload?: { payload?: Row }[] }) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  const { item } = row;
  const positive = row.rate >= 0;
  const cagr = formatCagr(item.cagr);
  return (
    <TooltipCard>
      <p className="text-text1">
        增长榜 #{item.growthRank} · {item.name}
      </p>
      <p className={positive ? 'num mt-1 text-teal' : 'num mt-1 text-danger'}>
        {positive ? '▲' : '▼'} {formatPercent(Math.abs(item.growthRate ?? 0))}
        {item.cagr !== null ? ` · ${cagr.text}` : ''}
      </p>
      <p className="num text-text3">
        {formatTon(item.fromThroughput)} → {formatTon(item.toThroughput)}（
        {item.growthAbs >= 0 ? '+' : '−'}
        {formatTonExact(Math.abs(item.growthAbs))}）
      </p>
      <p className="num text-text3">
        名次 第 {item.fromRank} → 第 {item.toRank}（
        {item.rankChange > 0
          ? `▲${item.rankChange}`
          : item.rankChange < 0
            ? `▼${Math.abs(item.rankChange)}`
            : '不变'}
        ）
      </p>
    </TooltipCard>
  );
}

/** 正负发散条形图：零线居中，正增长向右（青），负增长向左（红）。 */
export function GrowthDiverging({ items }: { items: GrowthItem[] }) {
  const data: Row[] = items.map((item) => ({
    name: item.name,
    rate: (item.growthRate ?? 0) * 100,
    rankChange: item.rankChange,
    item,
  }));
  const max = Math.max(...data.map((row) => Math.abs(row.rate)), 1) * 1.15;
  const height = Math.max(220, data.length * 32 + 24);

  return (
    <div className="w-full" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          layout="vertical"
          margin={{ top: 4, right: 24, bottom: 4, left: 0 }}
          barCategoryGap={8}
        >
          <CartesianGrid horizontal={false} stroke={CHART_COLORS.grid} />
          <XAxis
            type="number"
            domain={[-max, max]}
            tickLine={false}
            axisLine={false}
            tick={{ fill: CHART_COLORS.muted, fontSize: 11 }}
            tickFormatter={(value: number) => `${value.toFixed(0)}%`}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={140}
            tickLine={false}
            axisLine={false}
            interval={0}
            tick={<NameTick max={10} />}
          />
          <ReferenceLine x={0} stroke="rgba(148,197,255,0.4)" />
          <Tooltip cursor={{ fill: 'rgba(255,255,255,0.04)' }} content={<GrowthTooltip />} />
          <Bar dataKey="rate" radius={[6, 6, 6, 6]} isAnimationActive={false}>
            {data.map((row) => (
              <Cell key={row.name} fill={row.rate >= 0 ? CHART_COLORS.teal : '#F87171'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** 冠军卡里的"起始年份 → 截止年份"并排细柱。 */
export function YearCompareBars({
  fromLabel,
  toLabel,
  fromThroughput,
  toThroughput,
}: {
  fromLabel: string;
  toLabel: string;
  fromThroughput: number;
  toThroughput: number;
}) {
  const max = Math.max(fromThroughput, toThroughput, 1);
  const rows = [
    { label: fromLabel, value: fromThroughput, tone: 'bg-white/25' },
    { label: toLabel, value: toThroughput, tone: 'bg-teal' },
  ];
  return (
    <div className="space-y-2">
      {rows.map((row) => (
        <div key={row.label} className="flex items-center gap-3">
          <span className="num w-12 shrink-0 text-caption text-text3">{row.label}</span>
          <div className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
            <div
              className={`h-full rounded-full ${row.tone}`}
              style={{ width: `${(row.value / max) * 100}%` }}
            />
          </div>
          <span
            className="num w-24 shrink-0 text-right text-caption text-text2"
            title={formatTonExact(row.value)}
          >
            {formatTon(row.value)}
          </span>
        </div>
      ))}
    </div>
  );
}

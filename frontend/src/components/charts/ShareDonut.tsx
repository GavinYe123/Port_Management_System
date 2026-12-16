/* frontend/src/components/charts/ShareDonut.tsx */
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from 'recharts';
import type { Terminal } from '@/api/types';
import { formatInt, formatPercent, formatTon } from '@/lib/format';
import { CHART_COLORS, TooltipCard } from './parts';

const PALETTE = [
  CHART_COLORS.accent,
  CHART_COLORS.teal,
  CHART_COLORS.sky,
  CHART_COLORS.gold,
  CHART_COLORS.silver,
  CHART_COLORS.muted,
];

interface Slice {
  name: string;
  value: number;
}

function DonutTooltip({
  active,
  payload,
  total,
}: {
  active?: boolean;
  payload?: { payload?: Slice }[];
  total: number;
}) {
  const slice = payload?.[0]?.payload;
  if (!active || !slice) return null;
  return (
    <TooltipCard>
      <p className="text-text1">{slice.name}</p>
      <p className="num mt-1 text-text2">{formatInt(slice.value)} 吨</p>
      <p className="num text-text3">份额 {formatPercent(total > 0 ? slice.value / total : 0)}</p>
    </TooltipCard>
  );
}

/** 吞吐量份额环形图：前 5 名 + 其他，中心显示总量。 */
export function ShareDonut({
  items,
  totalThroughput,
}: {
  items: Terminal[];
  totalThroughput: number;
}) {
  const top = items.slice(0, 5);
  const topSum = top.reduce((sum, item) => sum + item.throughput, 0);
  const rest = Math.max(0, totalThroughput - topSum);
  const data: Slice[] = [
    ...top.map((item) => ({ name: item.name, value: item.throughput })),
    ...(rest > 0 ? [{ name: '其他', value: rest }] : []),
  ];

  return (
    <div className="flex flex-col items-center gap-5 sm:flex-row">
      <div className="relative h-[200px] w-[200px] shrink-0">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              nameKey="name"
              innerRadius="64%"
              outerRadius="90%"
              paddingAngle={2}
              stroke="none"
              isAnimationActive={false}
            >
              {data.map((slice, index) => (
                <Cell key={slice.name} fill={PALETTE[index % PALETTE.length]} />
              ))}
            </Pie>
            <Tooltip content={<DonutTooltip total={totalThroughput} />} />
          </PieChart>
        </ResponsiveContainer>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-caption text-text3">总吞吐量</span>
          <span className="num mt-0.5 text-[15px] font-semibold text-text1">
            {formatTon(totalThroughput)}
          </span>
        </div>
      </div>

      <ul className="w-full min-w-0 flex-1 space-y-2">
        {data.map((slice, index) => (
          <li key={slice.name} className="flex items-center gap-2 text-caption">
            <span
              className="h-2 w-2 shrink-0 rounded-full"
              style={{ background: PALETTE[index % PALETTE.length] }}
            />
            <span className="min-w-0 flex-1 truncate text-text2" title={slice.name}>
              {slice.name}
            </span>
            <span className="num text-text1">
              {formatPercent(totalThroughput > 0 ? slice.value / totalThroughput : 0)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

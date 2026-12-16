/* frontend/src/components/charts/CompareBar.tsx */
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AlgoResult, Algorithm } from '@/api/types';
import { formatCount, formatInt, formatMs } from '@/lib/format';
import { ALGORITHM_COLOR, CHART_COLORS, TooltipCard } from './parts';

interface PlotRow {
  name: string;
  algorithm: Algorithm;
  value: number;
  plot: number | null;
}

interface TopLabelProps {
  x?: number;
  y?: number;
  width?: number;
  value?: number | string;
  format: (value: number) => string;
}

function TopLabel({ x, y, width, value, format }: TopLabelProps) {
  if (x === undefined || y === undefined || width === undefined) return null;
  return (
    <text
      x={x + width / 2}
      y={y - 6}
      textAnchor="middle"
      fill={CHART_COLORS.text1}
      fontSize={11}
      className="num"
    >
      {format(Number(value ?? 0))}
    </text>
  );
}

function CompareTooltip({
  active,
  payload,
  format,
}: {
  active?: boolean;
  payload?: { payload?: PlotRow }[];
  format: (value: number) => string;
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <TooltipCard>
      <p className="text-text1">{row.name}</p>
      <p className="num mt-1 text-text2">{format(row.value)}</p>
    </TooltipCard>
  );
}

const METRICS = [
  {
    key: 'comparisons',
    label: '比较次数',
    format: formatInt,
    get: (r: AlgoResult) => r.comparisons,
  },
  { key: 'moves', label: '移动次数', format: formatInt, get: (r: AlgoResult) => r.moves },
  { key: 'timeMs', label: '平均耗时', format: formatMs, get: (r: AlgoResult) => r.timeMs },
] as const;

export interface CompareBarProps {
  results: AlgoResult[];
  logScale: boolean;
}

/**
 * 分组柱状图：比较次数 / 移动次数 / 耗时三组。
 * 三个指标的量纲差别很大，所以每组各用一张小图、各自的纵轴；支持线性 / 对数坐标切换。
 */
export function CompareBar({ results, logScale }: CompareBarProps) {
  return (
    <div className="grid gap-4 md:grid-cols-3">
      {METRICS.map((metric) => {
        const rows: PlotRow[] = results.map((result) => {
          const value = metric.get(result);
          return {
            name: result.label,
            algorithm: result.algorithm,
            value,
            // 对数坐标画不了 0
            plot: logScale && value <= 0 ? null : value,
          };
        });
        const values = rows.map((row) => row.value);
        const positives = values.filter((value) => value > 0);
        const max = Math.max(...values, 0);
        const minPositive = positives.length > 0 ? Math.min(...positives) : 1;
        const domain: [number, number] = logScale
          ? [Math.max(minPositive / 2, 1e-6), Math.max(max * 2, minPositive * 2)]
          : [0, max > 0 ? max * 1.25 : 1];
        // 耗时这类很小的数值，坐标轴刻度要保留小数
        const tickFormatter = max < 10 ? (value: number) => value.toFixed(2) : formatCount;

        return (
          <div key={metric.key} className="rounded-card border border-line bg-white/[0.02] p-3">
            <p className="mb-1 text-caption text-text2">{metric.label}</p>
            <div className="h-[200px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={rows} margin={{ top: 22, right: 8, bottom: 4, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={CHART_COLORS.grid} />
                  <XAxis
                    dataKey="name"
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: CHART_COLORS.text2, fontSize: 11 }}
                  />
                  <YAxis
                    scale={logScale ? 'log' : 'linear'}
                    domain={domain}
                    allowDataOverflow={logScale}
                    width={46}
                    tickLine={false}
                    axisLine={false}
                    tick={{ fill: CHART_COLORS.muted, fontSize: 11 }}
                    tickFormatter={tickFormatter}
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                    content={<CompareTooltip format={metric.format} />}
                  />
                  <Bar dataKey="plot" radius={[6, 6, 0, 0]} isAnimationActive={false}>
                    {rows.map((row) => (
                      <Cell key={row.algorithm} fill={ALGORITHM_COLOR[row.algorithm]} />
                    ))}
                    <LabelList dataKey="value" content={<TopLabel format={metric.format} />} />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
            {logScale && values.some((value) => value <= 0) ? (
              <p className="mt-1 text-caption text-text3">
                对数坐标下 0 无法绘制，悬停可查看数值。
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

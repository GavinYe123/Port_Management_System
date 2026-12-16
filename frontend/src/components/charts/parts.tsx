/* frontend/src/components/charts/parts.tsx */
/* 图表共用的小部件：固定配色、名称刻度、提示卡片。 */
import type { ReactNode } from 'react';

/** 图表固定配色：快速排序 = 青，直接插入排序 = 蓝，理论参考线 = 辅助灰。 */
export const CHART_COLORS = {
  accent: '#FF8A3D',
  teal: '#2DD4BF',
  sky: '#38BDF8',
  gold: '#F5C451',
  silver: '#C9D3DD',
  muted: '#5B6F88',
  text1: '#E8F1FB',
  text2: '#93A7BF',
  grid: 'rgba(148,197,255,0.08)',
} as const;

export const ALGORITHM_COLOR = {
  quick: CHART_COLORS.teal,
  insertion: CHART_COLORS.sky,
} as const;

export interface NameTickProps {
  x?: number;
  y?: number;
  payload?: { value?: string };
  max?: number;
}

/** 纵轴名称刻度：过长时省略，悬停显示全名。 */
export function NameTick({ x, y, payload, max = 10 }: NameTickProps) {
  const name = payload?.value ?? '';
  const short = name.length > max ? `${name.slice(0, max - 1)}…` : name;
  return (
    <text x={x} y={y} dy={4} textAnchor="end" fill={CHART_COLORS.text2} fontSize={12}>
      <title>{name}</title>
      {short}
    </text>
  );
}

export function TooltipCard({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-control border border-line-strong bg-[#0b1a2b]/95 px-3 py-2 text-caption shadow-card">
      {children}
    </div>
  );
}

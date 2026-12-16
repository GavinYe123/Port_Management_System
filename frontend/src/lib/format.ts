/* frontend/src/lib/format.ts */
/* 数字格式：吨 → 万吨 / 亿吨、百分比、增长率、耗时、年份与名次变化。 */

const WAN = 1e4;
const YI = 1e8;

/** 72,400,000 */
export function formatInt(value: number): string {
  if (!Number.isFinite(value)) return '—';
  return Math.round(value).toLocaleString('en-US');
}

/** 精确值，带千分位：72,400,000 吨 */
export function formatTonExact(value: number): string {
  return `${formatInt(value)} 吨`;
}

/** ≥ 1e8 → x.xx 亿吨；≥ 1e4 → x.xx 万吨；否则 x 吨 */
export function formatTon(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= YI) return `${(value / YI).toFixed(2)} 亿吨`;
  if (abs >= WAN) return `${(value / WAN).toFixed(2)} 万吨`;
  return `${Math.round(value)} 吨`;
}

/** 紧凑写法，用在气泡和坐标轴上：3050万、3.05亿 */
export function formatTonCompact(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  const trim = (text: string) => text.replace(/\.?0+$/, '');
  if (abs >= YI) return `${trim((value / YI).toFixed(2))}亿`;
  if (abs >= WAN) return `${trim((value / WAN).toFixed(1))}万`;
  return `${Math.round(value)}`;
}

/** 带符号的吨数，用在"距上一名 / 领先下一名"：−1390 万吨 */
export function formatTonSigned(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${formatTon(Math.abs(value))}`;
}

/** 比例 → 百分比，保留 1 位小数：0.1234 → 12.3% */
export function formatPercent(ratio: number, digits = 1): string {
  if (!Number.isFinite(ratio)) return '—';
  return `${(ratio * 100).toFixed(digits)}%`;
}

export type GrowthTone = 'up' | 'down' | 'flat';

export interface GrowthText {
  text: string;
  tone: GrowthTone;
}

/** 增长率带符号和箭头：▲ 12.3% / ▼ 2.1% / — */
export function formatGrowth(rate: number | null | undefined): GrowthText {
  if (rate === null || rate === undefined || !Number.isFinite(rate)) {
    return { text: '—', tone: 'flat' };
  }
  const percent = (rate * 100).toFixed(1);
  if (rate > 0) return { text: `▲ ${percent}%`, tone: 'up' };
  if (rate < 0) return { text: `▼ ${Math.abs(Number(percent)).toFixed(1)}%`, tone: 'down' };
  return { text: '0.0%', tone: 'flat' };
}

/** 年均复合增长率：CAGR ▲ 12.3% */
export function formatCagr(rate: number | null | undefined): GrowthText {
  const growth = formatGrowth(rate);
  return growth.tone === 'flat' ? growth : { text: `CAGR ${growth.text}`, tone: growth.tone };
}

/** 2025 年度；没有年份时显示 — */
export function formatYear(year: number | null | undefined): string {
  if (year === null || year === undefined || !Number.isFinite(year)) return '—';
  return `${year} 年度`;
}

export type RankChangeTone = 'up' | 'down' | 'flat' | 'new';

export interface RankChangeText {
  text: string;
  tone: RankChangeTone;
}

/** 榜单的"变化"列：▲2 / ▼1 / — / NEW */
export function formatRankChange(change: number | null | undefined, isNew = false): RankChangeText {
  if (isNew) return { text: 'NEW', tone: 'new' };
  if (change === null || change === undefined || !Number.isFinite(change)) {
    return { text: '—', tone: 'flat' };
  }
  if (change > 0) return { text: `▲${change}`, tone: 'up' };
  if (change < 0) return { text: `▼${Math.abs(change)}`, tone: 'down' };
  return { text: '—', tone: 'flat' };
}

/** 耗时（毫秒）：小数据保留 3 位小数，大数据保留 1 位 */
export function formatMs(ms: number): string {
  if (!Number.isFinite(ms)) return '—';
  if (ms === 0) return '0 ms';
  if (ms < 10) return `${ms.toFixed(3)} ms`;
  if (ms < 1000) return `${ms.toFixed(1)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

/** 大整数缩写，用在坐标轴上：12.3k、4.5M */
export function formatCount(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const abs = Math.abs(value);
  if (abs >= 1e9) return `${(value / 1e9).toFixed(1)}B`;
  if (abs >= 1e6) return `${(value / 1e6).toFixed(1)}M`;
  if (abs >= 1e3) return `${(value / 1e3).toFixed(1)}k`;
  return `${Math.round(value)}`;
}

/** 12:03:45 */
export function formatClock(timestamp: number): string {
  const date = new Date(timestamp);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** 长名称省略：宁波舟山港·北仑码头 → 宁波舟山港 */
export function abbreviateName(name: string, max = 6): string {
  const head = name.includes('·') ? name.split('·')[0] : name;
  if (head.length <= max) return head;
  return `${head.slice(0, max - 1)}…`;
}

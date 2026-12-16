/* frontend/src/api/types.ts */
/* 和后端 v2 契约一一对应的类型。字段名不要随意改动，后端 C 服务的 JSON 输出与之完全一致。 */

export interface ApiEnvelope<T> {
  code: number;
  message: string;
  data: T;
}

/** 某个年份里的一条码头记录（v2：年份由所在年度表决定，没有 lastYear）。 */
export interface Terminal {
  year: number;
  position: number;
  rank: number;
  name: string;
  throughput: number;
  share: number;
  /** 恒为 year − 1 */
  prevYear: number;
  prevThroughput: number | null;
  prevRank: number | null;
  /** prevRank − rank，正数是上升 */
  rankChange: number | null;
  /** 上一年有数据、但这个码头在上一年没有记录 */
  isNew: boolean;
  growthRate: number | null;
}

export interface YearSummary {
  year: number;
  count: number;
  totalThroughput: number;
}

export interface YearsRes {
  /** 按年份升序 */
  years: YearSummary[];
  latest: number | null;
}

export interface TerminalsRes {
  year: number | null;
  total: number;
  totalThroughput: number;
  prevYearTotal: number | null;
  items: Terminal[];
}

export type TraceStep =
  | { type: 'compare'; index: number; result: boolean }
  | { type: 'shift'; from: number; to: number }
  | { type: 'place'; index: number };

export interface InsertReq {
  year: number;
  name: string;
  throughput: number;
}

export interface InsertResult {
  year: number;
  /** 这次录入是否新建了年度顺序表 */
  yearCreated: boolean;
  /** 年份索引折半查找的比较次数 */
  yearLookupComparisons: number;
  item: Terminal;
  insertPosition: number;
  lengthBefore: number;
  comparisons: number;
  moves: number;
  trace: TraceStep[];
  traceTruncated: boolean;
}

export interface BatchItem {
  year: number;
  name: string;
  throughput: number;
}

export interface BatchResult {
  inserted: number;
  totalComparisons: number;
  totalMoves: number;
  yearsCreated: number[];
  byYear: {
    year: number;
    inserted: number;
    comparisons: number;
    moves: number;
    total: number;
  }[];
  failed: { index: number; year: number; name: string; code: number; reason: string }[];
  results: {
    year: number;
    name: string;
    insertPosition: number;
    comparisons: number;
    moves: number;
  }[];
}

export interface HistoryPoint {
  year: number;
  throughput: number;
  rank: number;
  total: number;
  /** 相对自然上一年；上一年没有记录时为 null */
  growthRate: number | null;
}

export interface SearchHit {
  found: true;
  year: number;
  item: Terminal;
  total: number;
  comparisons: number;
  yearLookupComparisons: number;
  percentile: number;
  prev: Terminal | null;
  next: Terminal | null;
  gapToPrev: number | null;
  gapToNext: number | null;
  neighbors: Terminal[];
  history: HistoryPoint[];
}

export interface SearchMiss {
  found: false;
  year: number | null;
  comparisons: number;
  suggestions: string[];
  availableYears: number[];
}

export type SearchResult = SearchHit | SearchMiss;

export interface SuggestItem {
  name: string;
  rank: number;
  throughput: number;
  year: number;
}

export interface SuggestRes {
  items: SuggestItem[];
}

export interface GrowthItem {
  growthRank: number;
  name: string;
  fromThroughput: number;
  toThroughput: number;
  growthAbs: number;
  growthRate: number | null;
  /** 跨度大于 1 年时才有值 */
  cagr: number | null;
  fromRank: number;
  toRank: number;
  rankChange: number;
}

export interface GrowthRes {
  from: number;
  to: number;
  span: number;
  items: GrowthItem[];
  fastest: GrowthItem | null;
  excluded: { onlyInFrom: string[]; onlyInTo: string[] };
}

export interface TrendPoint {
  year: number;
  throughput: number | null;
  rank: number | null;
}

export interface TrendSeries {
  name: string;
  points: TrendPoint[];
}

export interface TrendRes {
  years: number[];
  totals: YearSummary[];
  series: TrendSeries[];
}

export type Algorithm = 'quick' | 'insertion';
export type Distribution = 'random' | 'sorted' | 'reversed' | 'nearly_sorted';

export interface BenchmarkReq {
  source: 'random' | 'current';
  size: number;
  distribution: Distribution;
  algorithms: Algorithm[];
  repeat: number;
  seed: number;
  /** source = current 时使用哪一年的数据（默认最新年份） */
  year?: number;
}

export interface AlgoResult {
  algorithm: Algorithm;
  label: string;
  comparisons: number;
  moves: number;
  timeMs: number;
  complexity: string;
  stable: boolean;
}

export interface BenchmarkRes {
  size: number;
  distribution: Distribution;
  source: string;
  repeat: number;
  year: number | null;
  results: AlgoResult[];
  consistent: boolean;
  matchesMaintained: boolean | null;
  preview: { position: number; name: string; throughput: number }[];
}

export interface ScalingReq {
  sizes: number[];
  distribution: Distribution;
  algorithms: Algorithm[];
  repeat: number;
  seed: number;
}

export interface ScalingRes {
  distribution: Distribution;
  series: {
    algorithm: Algorithm;
    label: string;
    points: { size: number; comparisons: number; moves: number; timeMs: number }[];
  }[];
  reference: { size: number; nLogN: number; nSquaredOver4: number }[];
}

/* ---------- 契约里没有逐字段列出、但接口确实会返回的负载 ---------- */

export interface HealthRes {
  status: string;
  version: string;
  years: number;
  records: number;
  capacityPerYear: number;
}

export interface UpdateResult {
  item: Terminal;
  oldRank: number;
  newRank: number;
  oldPosition: number;
  newPosition: number;
  comparisons: number;
  moves: number;
}

export interface DeleteResult {
  deleted: Terminal;
  year: number;
  total: number;
  moves: number;
}

export interface DeleteYearResult {
  deletedYear: number;
  removedRecords: number;
  years: YearSummary[];
}

export interface SeedRes {
  years: number;
  records: number;
}

/** 业务错误码 */
export const ErrorCode = {
  INVALID: 1001,
  DUPLICATE: 1002,
  FULL: 1003,
  BENCH: 1004,
  YEAR_INVALID: 1005,
  NOT_FOUND: 2001,
  YEAR_NOT_FOUND: 2002,
} as const;

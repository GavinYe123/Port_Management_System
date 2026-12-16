/* frontend/src/lib/algorithms.ts */
/*
 * 和 C 后端 v2 同一套算法、同一套计数口径的 TypeScript 实现。
 * Mock 模式靠它给出与后端一致的比较次数、移动次数和插入轨迹；前端其他地方（校验、预览）也复用这里的名字规则。
 *
 * 约定：
 *  - 两层顺序表：外层 YearIndex 按年份升序（折半查找 + 有序直接插入），内层每年一张 SeqList 按吞吐量降序；
 *  - 年度表用数组表示，data[0] 是哨兵，有效元素在 data[1..length]；
 *  - 全序比较：吞吐量降序，吞吐相同按名称的 UTF-8 字节序升序；
 *  - 一次 terminalBefore 调用记 1 次比较；写入正式表位记 1 次移动（含最终落位）。
 */
import type {
  Algorithm,
  Distribution,
  HistoryPoint,
  TraceStep,
  TrendSeries,
  YearSummary,
} from '@/api/types';

export interface TerminalRecord {
  name: string;
  throughput: number;
}

export interface SortStats {
  comparisons: number;
  moves: number;
  timeMs: number;
}

export interface OrderedInsertResult {
  position: number;
  comparisons: number;
  moves: number;
  trace: TraceStep[];
  traceTruncated: boolean;
}

/* ---------- 常量：和后端 common.h、router.c 保持一致 ---------- */
export const MAXSIZE = 2000; // 每个年度顺序表的容量
export const MAX_YEARS = 64;
export const YEAR_MIN = 1900;
export const YEAR_MAX = 2100;
export const NAME_MAX_BYTES = 63;
export const TRACE_MAX = 400;
export const MAX_VOLUME = 1e13;
export const BENCH_MAX_N = 20000;
export const BENCH_MAX_REPEAT = 20;
export const BATCH_MAX = 2000;
export const SUGGEST_MAX = 8;
export const MISS_MAX = 5;
export const NEIGHBOR_RADIUS = 2;
export const GROWTH_DEFAULT = 10;
export const GROWTH_MAX = 2000;
export const TREND_TOP_MAX = 20;
export const PREVIEW_MAX = 10;
export const SCALE_MAX = 10;

export const ALGORITHM_META: Record<
  Algorithm,
  { label: string; complexity: string; stable: boolean }
> = {
  quick: { label: '快速排序', complexity: 'O(n log n)', stable: false },
  insertion: { label: '直接插入排序', complexity: 'O(n²)', stable: true },
};

export const DISTRIBUTIONS: Distribution[] = ['random', 'sorted', 'reversed', 'nearly_sorted'];

/* ---------- 名称的 UTF-8 字节序比较 ---------- */

const encoder = new TextEncoder();
const byteCache = new Map<string, Uint8Array>();

function bytesOf(text: string): Uint8Array {
  let cached = byteCache.get(text);
  if (!cached) {
    if (byteCache.size > 60_000) byteCache.clear();
    cached = encoder.encode(text);
    byteCache.set(text, cached);
  }
  return cached;
}

export function byteLength(text: string): number {
  return bytesOf(text).length;
}

/** 按 UTF-8 字节序比较两个名称，返回 -1 / 0 / 1。 */
export function compareNames(a: string, b: string): number {
  if (a === b) return 0;
  const x = bytesOf(a);
  const y = bytesOf(b);
  const n = Math.min(x.length, y.length);
  for (let i = 0; i < n; i += 1) {
    if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
  }
  if (x.length === y.length) return 0;
  return x.length < y.length ? -1 : 1;
}

/* ---------- 全序比较 ---------- */

/** a 是否应该排在 b 前面：吞吐量大的在前，相同则名称字节序小的在前。 */
export function terminalBefore(a: TerminalRecord, b: TerminalRecord, stats?: SortStats): boolean {
  if (stats) stats.comparisons += 1;
  if (a.throughput !== b.throughput) return a.throughput > b.throughput;
  return compareNames(a.name, b.name) < 0;
}

/** 两条记录是否完全相同（逐项比对排序结果用）。 */
export function recordsEqual(a: TerminalRecord, b: TerminalRecord): boolean {
  return a.throughput === b.throughput && a.name === b.name;
}

/* ---------- 名称、数值与年份校验 ---------- */

const SPACE_CLASS =
  '[\\t\\n\\v\\f\\r \\u0085\\u00a0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000]';
const TRIM_RE = new RegExp(`^${SPACE_CLASS}+|${SPACE_CLASS}+$`, 'g');
// eslint-disable-next-line no-control-regex -- 名称不允许控制字符，与后端 normalize_name 的规则一致
const FORBIDDEN_RE = /[,"\u0000-\u001f\u007f-\u009f\u2028\u2029]/;

/** 去掉首尾空白后返回合法名称；不合法返回 null。 */
export function normalizeName(raw: string): string | null {
  const trimmed = raw.replace(TRIM_RE, '');
  if (!trimmed) return null;
  if (byteLength(trimmed) > NAME_MAX_BYTES) return null;
  if (FORBIDDEN_RE.test(trimmed)) return null;
  return trimmed;
}

export function isValidVolume(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_VOLUME;
}

export function isValidYear(value: unknown): value is number {
  return (
    typeof value === 'number' && Number.isInteger(value) && value >= YEAR_MIN && value <= YEAR_MAX
  );
}

/* ---------- 有序直接插入（年度表的核心） ---------- */

function recordStep(trace: TraceStep[], truncated: { value: boolean }, step: TraceStep): void {
  if (trace.length < TRACE_MAX) trace.push(step);
  else truncated.value = true;
}

/**
 * 把 e 有序插入 data[1..length]，返回插入位置。
 * trace 非 null 时记录过程轨迹，最多 TRACE_MAX 步。
 */
function orderedInsertInto(
  data: TerminalRecord[],
  length: number,
  e: TerminalRecord,
  stats: SortStats,
  trace: TraceStep[] | null,
  truncated: { value: boolean },
): number {
  data[0] = e; // 哨兵
  let i = length;
  for (;;) {
    const before = terminalBefore(data[0], data[i], stats);
    if (trace) recordStep(trace, truncated, { type: 'compare', index: i, result: before });
    if (!before) break;
    data[i + 1] = data[i]; // 后移
    stats.moves += 1;
    if (trace) recordStep(trace, truncated, { type: 'shift', from: i, to: i + 1 });
    i -= 1;
  }
  data[i + 1] = data[0]; // 落位
  stats.moves += 1;
  if (trace) recordStep(trace, truncated, { type: 'place', index: i + 1 });
  return i + 1;
}

/** 顺序表：连续数组 + length，data[0] 作哨兵。 */
export class SeqList {
  readonly capacity: number;
  data: TerminalRecord[];
  length = 0;

  constructor(capacity: number = MAXSIZE) {
    this.capacity = capacity;
    this.data = [];
  }

  clear(): void {
    this.data = [];
    this.length = 0;
  }

  /** data[1..length] 的浅拷贝。 */
  records(): TerminalRecord[] {
    return this.data.slice(1, this.length + 1);
  }

  /** 顺序查找名称，返回位置（1 起），找不到返回 0。 */
  findIndex(name: string): number {
    for (let i = 1; i <= this.length; i += 1) {
      if (this.data[i].name === name) return i;
    }
    return 0;
  }

  /** 带比较次数的顺序查找。 */
  findIndexCounted(name: string): { position: number; comparisons: number } {
    let comparisons = 0;
    for (let i = 1; i <= this.length; i += 1) {
      comparisons += 1;
      if (this.data[i].name === name) return { position: i, comparisons };
    }
    return { position: 0, comparisons };
  }

  /** 有序直接插入；表满时返回 null。 */
  orderedInsert(e: TerminalRecord, withTrace = false): OrderedInsertResult | null {
    if (this.length >= this.capacity) return null;
    const stats: SortStats = { comparisons: 0, moves: 0, timeMs: 0 };
    const trace: TraceStep[] = [];
    const truncated = { value: false };
    const position = orderedInsertInto(
      this.data,
      this.length,
      e,
      stats,
      withTrace ? trace : null,
      truncated,
    );
    this.length += 1;
    return {
      position,
      comparisons: stats.comparisons,
      moves: stats.moves,
      trace,
      traceTruncated: truncated.value,
    };
  }

  /** 删除位置 position 上的元素，后面的元素依次前移。返回移动次数。 */
  eraseAt(position: number): number {
    const moves = this.length - position;
    for (let i = position; i < this.length; i += 1) this.data[i] = this.data[i + 1];
    this.data.pop();
    this.length -= 1;
    return moves;
  }

  /** 并列名次：向前找到同吞吐量的组首，组首下标就是名次。 */
  rankAt(position: number): number {
    if (position < 1 || position > this.length) return 0;
    let i = position;
    while (i > 1 && this.data[i - 1].throughput === this.data[i].throughput) i -= 1;
    return i;
  }

  totalThroughput(): number {
    let total = 0;
    for (let i = 1; i <= this.length; i += 1) total += this.data[i].throughput;
    return total;
  }
}

/* ---------- 年份索引：外层顺序表，按年份升序 ---------- */

export interface YearTable {
  year: number;
  list: SeqList;
}

export interface YearLookup {
  /** 命中时是下标（0 起），未命中是 -1 */
  index: number;
  /** 折半查找的比较次数 */
  comparisons: number;
}

export interface YearGetResult extends YearLookup {
  table: YearTable;
  created: boolean;
  /** 在年份索引中的位置（1 起） */
  position: number;
}

export class YearIndex {
  /** 按年份升序 */
  items: YearTable[] = [];

  get count(): number {
    return this.items.length;
  }

  /** 折半查找年份：O(log Y)，返回下标和比较次数。 */
  find(year: number): YearLookup {
    let low = 0;
    let high = this.items.length - 1;
    let comparisons = 0;
    while (low <= high) {
      const mid = (low + high) >> 1;
      comparisons += 1;
      const value = this.items[mid].year;
      if (value === year) return { index: mid, comparisons };
      if (value < year) low = mid + 1;
      else high = mid - 1;
    }
    return { index: -1, comparisons };
  }

  /** 拿到某年的表；不存在就用有序直接插入新建一张空表。年份满了返回 null。 */
  getOrCreate(year: number): YearGetResult | null {
    const found = this.find(year);
    if (found.index >= 0) {
      return {
        table: this.items[found.index],
        created: false,
        comparisons: found.comparisons,
        position: found.index + 1,
        index: found.index,
      };
    }
    if (this.items.length >= MAX_YEARS) return null;
    const table: YearTable = { year, list: new SeqList() };
    // 从后往前比较、后移，把新年份插到升序位置
    let i = this.items.length;
    while (i > 0 && this.items[i - 1].year > year) {
      this.items[i] = this.items[i - 1];
      i -= 1;
    }
    this.items[i] = table;
    return { table, created: true, comparisons: found.comparisons, position: i + 1, index: i };
  }

  /** 删除整个年份，后面的年份前移。返回被删掉的记录数，年份不存在返回 null。 */
  deleteYear(year: number): number | null {
    const found = this.find(year);
    if (found.index < 0) return null;
    const removed = this.items[found.index].list.length;
    this.items.splice(found.index, 1);
    return removed;
  }

  table(year: number): YearTable | null {
    const found = this.find(year);
    return found.index >= 0 ? this.items[found.index] : null;
  }

  /** 最新年份；没有年份时返回 null。 */
  latest(): number | null {
    return this.items.length > 0 ? this.items[this.items.length - 1].year : null;
  }

  years(): number[] {
    return this.items.map((item) => item.year);
  }

  summaries(): YearSummary[] {
    return this.items.map((item) => ({
      year: item.year,
      count: item.list.length,
      totalThroughput: item.list.totalThroughput(),
    }));
  }

  /** 某个名称在哪些年份有记录（升序）。 */
  yearsOf(name: string): number[] {
    const years: number[] = [];
    for (const item of this.items) {
      if (item.list.findIndex(name) > 0) years.push(item.year);
    }
    return years;
  }

  /** 记录总数。 */
  recordCount(): number {
    return this.items.reduce((sum, item) => sum + item.list.length, 0);
  }
}

/* ---------- 增长率、CAGR、增长对比 ---------- */

/** 增长率 = (to − from) / from；from ≤ 0 时为 null。 */
export function growthRateOf(from: number, to: number): number | null {
  if (from <= 0) return null;
  return (to - from) / from;
}

/** 年均复合增长率：跨度大于 1 年时才计算。 */
export function cagrOf(from: number, to: number, span: number): number | null {
  if (span <= 1 || from <= 0) return null;
  return Math.pow(to / from, 1 / span) - 1;
}

export interface GrowthRow {
  name: string;
  fromThroughput: number;
  toThroughput: number;
  growthAbs: number;
  growthRate: number | null;
  cagr: number | null;
  fromRank: number;
  toRank: number;
  rankChange: number;
}

export interface GrowthBetween {
  rows: GrowthRow[];
  onlyInFrom: string[];
  onlyInTo: string[];
}

/**
 * 两个年份的增长对比：遍历 to 年的每条记录，在 from 年的表里顺序查找同名码头。
 * 在副本上按增长率降序做稳定的插入排序，不改变任何年度表。
 */
export function growthBetween(index: YearIndex, from: number, to: number): GrowthBetween {
  const fromTable = index.table(from);
  const toTable = index.table(to);
  if (!fromTable || !toTable) return { rows: [], onlyInFrom: [], onlyInTo: [] };

  const span = to - from;
  const rows: GrowthRow[] = [];
  const onlyInTo: string[] = [];
  const inTo = new Set<string>();

  for (let i = 1; i <= toTable.list.length; i += 1) {
    const record = toTable.list.data[i];
    inTo.add(record.name);
    const fromPosition = fromTable.list.findIndex(record.name);
    if (fromPosition === 0) {
      onlyInTo.push(record.name);
      continue;
    }
    const fromRecord = fromTable.list.data[fromPosition];
    rows.push({
      name: record.name,
      fromThroughput: fromRecord.throughput,
      toThroughput: record.throughput,
      growthAbs: record.throughput - fromRecord.throughput,
      growthRate: growthRateOf(fromRecord.throughput, record.throughput),
      cagr: cagrOf(fromRecord.throughput, record.throughput, span),
      fromRank: fromTable.list.rankAt(fromPosition),
      toRank: toTable.list.rankAt(i),
      rankChange: fromTable.list.rankAt(fromPosition) - toTable.list.rankAt(i),
    });
  }

  const onlyInFrom: string[] = [];
  for (let i = 1; i <= fromTable.list.length; i += 1) {
    const name = fromTable.list.data[i].name;
    if (!inTo.has(name)) onlyInFrom.push(name);
  }

  // 增长率降序；null 排在最后；相同增长率保留原有次序（稳定）
  const sorted: GrowthRow[] = [];
  for (const row of rows) {
    let j = sorted.length;
    while (j > 0 && fasterGrowth(row, sorted[j - 1])) {
      sorted[j] = sorted[j - 1];
      j -= 1;
    }
    sorted[j] = row;
  }

  return { rows: sorted, onlyInFrom, onlyInTo };
}

/** 精确比较两个增长率（今年/去年），用 BigInt 交叉相乘避免溢出和浮点误差；null 永远排在后面。 */
function fasterGrowth(a: GrowthRow, b: GrowthRow): boolean {
  if (a.growthRate === null) return false;
  if (b.growthRate === null) return true;
  return (
    BigInt(a.toThroughput) * BigInt(b.fromThroughput) >
    BigInt(b.toThroughput) * BigInt(a.fromThroughput)
  );
}

/* ---------- 历年记录与走势 ---------- */

/** 某个码头所有有记录的年份（升序）；growthRate 相对自然上一年。 */
export function historyOf(index: YearIndex, name: string): HistoryPoint[] {
  const points: HistoryPoint[] = [];
  for (const item of index.items) {
    const position = item.list.findIndex(name);
    if (position === 0) continue;
    const record = item.list.data[position];
    const prevTable = index.table(item.year - 1);
    let growthRate: number | null = null;
    if (prevTable) {
      const prevPosition = prevTable.list.findIndex(name);
      if (prevPosition > 0) {
        growthRate = growthRateOf(prevTable.list.data[prevPosition].throughput, record.throughput);
      }
    }
    points.push({
      year: item.year,
      throughput: record.throughput,
      rank: item.list.rankAt(position),
      total: item.list.length,
      growthRate,
    });
  }
  return points;
}

/** 若干名称的历年走势：每一年都给一个点，没有记录时 throughput / rank 都是 null。 */
export function trendOf(index: YearIndex, names: string[]): TrendSeries[] {
  const years = index.years();
  return names.map((name) => ({
    name,
    points: years.map((year) => {
      const table = index.table(year);
      const position = table ? table.list.findIndex(name) : 0;
      if (!table || position === 0) return { year, throughput: null, rank: null };
      return {
        year,
        throughput: table.list.data[position].throughput,
        rank: table.list.rankAt(position),
      };
    }),
  }));
}

/* ---------- 直接插入排序（教材版） ---------- */

function now(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

/**
 * 对 r[1..n] 做直接插入排序，r[0] 作哨兵。
 * 已经降序时：比较 n−1 次、移动 0 次。
 */
export function insertionSort(r: TerminalRecord[], n: number): SortStats {
  const stats: SortStats = { comparisons: 0, moves: 0, timeMs: 0 };
  const start = now();
  for (let i = 2; i <= n; i += 1) {
    if (!terminalBefore(r[i], r[i - 1], stats)) continue;
    r[0] = r[i];
    r[i] = r[i - 1];
    stats.moves += 1;
    let j = i - 2;
    while (terminalBefore(r[0], r[j], stats)) {
      r[j + 1] = r[j];
      stats.moves += 1;
      j -= 1;
    }
    r[j + 1] = r[0];
    stats.moves += 1;
  }
  stats.timeMs = now() - start;
  return stats;
}

/* ---------- 快速排序（三数取中） ---------- */

function medianIndex(r: TerminalRecord[], low: number, high: number, stats: SortStats): number {
  let a = low;
  let b = low + ((high - low) >> 1);
  const c = high;
  if (terminalBefore(r[b], r[a], stats)) {
    const tmp = a;
    a = b;
    b = tmp;
  }
  if (terminalBefore(r[b], r[c], stats)) return b;
  return terminalBefore(r[a], r[c], stats) ? c : a;
}

function partition(r: TerminalRecord[], low: number, high: number, stats: SortStats): number {
  const pivot = medianIndex(r, low, high, stats);
  r[0] = r[pivot]; // 枢轴暂存到 r[0]
  if (pivot !== low) {
    r[pivot] = r[low];
    stats.moves += 1;
  }
  while (low < high) {
    while (low < high && !terminalBefore(r[high], r[0], stats)) high -= 1;
    if (low < high) {
      r[low] = r[high];
      low += 1;
      stats.moves += 1;
    }
    while (low < high && !terminalBefore(r[0], r[low], stats)) low += 1;
    if (low < high) {
      r[high] = r[low];
      high -= 1;
      stats.moves += 1;
    }
  }
  r[low] = r[0];
  stats.moves += 1;
  return low;
}

function quickRange(r: TerminalRecord[], low: number, high: number, stats: SortStats): void {
  while (low < high) {
    const p = partition(r, low, high, stats);
    if (p - low < high - p) {
      quickRange(r, low, p - 1, stats);
      low = p + 1;
    } else {
      quickRange(r, p + 1, high, stats);
      high = p - 1;
    }
  }
}

export function quickSort(r: TerminalRecord[], n: number): SortStats {
  const stats: SortStats = { comparisons: 0, moves: 0, timeMs: 0 };
  const start = now();
  quickRange(r, 1, n, stats);
  stats.timeMs = now() - start;
  return stats;
}

export function sortRecords(r: TerminalRecord[], n: number, algorithm: Algorithm): SortStats {
  return algorithm === 'quick' ? quickSort(r, n) : insertionSort(r, n);
}

/**
 * 对同一份输入重复跑 repeat 次：比较 / 移动取第一次的结果，耗时取平均。
 * 返回排序后的数组（第一次运行的结果）。
 */
export function runSortBenchmark(
  input: TerminalRecord[],
  n: number,
  algorithm: Algorithm,
  repeat: number,
): { stats: SortStats; sorted: TerminalRecord[] } {
  let first: SortStats = { comparisons: 0, moves: 0, timeMs: 0 };
  let sorted: TerminalRecord[] = [];
  let elapsed = 0;
  for (let i = 0; i < repeat; i += 1) {
    const work = input.slice(0, n + 1);
    const run = sortRecords(work, n, algorithm);
    if (i === 0) {
      first = run;
      sorted = work;
    }
    elapsed += run.timeMs;
  }
  return {
    stats: { comparisons: first.comparisons, moves: first.moves, timeMs: elapsed / repeat },
    sorted,
  };
}

/** 两个结果是否逐项相同。 */
export function sequencesEqual(a: TerminalRecord[], b: TerminalRecord[], n: number): boolean {
  for (let i = 1; i <= n; i += 1) {
    if (!a[i] || !b[i] || !recordsEqual(a[i], b[i])) return false;
  }
  return true;
}

/* ---------- 可复现的随机数与数据分布 ---------- */

/** 32 位 LCG，和后端 sort.c 的 random_below 完全一致。 */
export class Lcg {
  state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  below(bound: number): number {
    this.state = (Math.imul(this.state, 1664525) + 1013904223) >>> 0;
    return Number((BigInt(this.state) * BigInt(bound)) >> 32n);
  }
}

function swapRecords(r: TerminalRecord[], i: number, j: number): void {
  const tmp = r[i];
  r[i] = r[j];
  r[j] = tmp;
}

/** 按分布打乱一份已经降序的数据。 */
export function arrange(
  r: TerminalRecord[],
  n: number,
  distribution: Distribution,
  seed: number,
): void {
  const rng = new Lcg(seed);
  if (distribution === 'random') {
    for (let i = n; i > 1; i -= 1) {
      const j = 1 + rng.below(i);
      swapRecords(r, i, j);
    }
  } else if (distribution === 'reversed') {
    for (let i = 1; i <= Math.floor(n / 2); i += 1) swapRecords(r, i, n + 1 - i);
  } else if (distribution === 'nearly_sorted' && n > 1) {
    const pairs = n < 20 ? 1 : Math.floor(n / 20);
    for (let k = 0; k < pairs; k += 1) {
      const i = 1 + rng.below(n);
      let j = 1 + rng.below(n - 1);
      if (j >= i) j += 1;
      swapRecords(r, i, j);
    }
  }
  /* sorted：输入本来就已经降序 */
}

/** 生成 n 条实验数据，返回长度 n+1 的数组（r[0] 留作哨兵）。 */
export function generateDataset(
  n: number,
  distribution: Distribution,
  seed: number,
): TerminalRecord[] {
  const minimum = 100_000;
  const maximum = 1_000_000_000;
  const rng = new Lcg(seed);
  const r: TerminalRecord[] = new Array<TerminalRecord>(n + 1);
  r[0] = { name: '', throughput: 0 };
  for (let i = 1; i <= n; i += 1) {
    const name = `码头-${String(i).padStart(5, '0')}`;
    const throughput = minimum + rng.below(maximum - minimum + 1);
    r[i] = { name, throughput };
  }
  if (distribution !== 'random') {
    quickSort(r, n);
    arrange(r, n, distribution, rng.state);
  }
  return r;
}

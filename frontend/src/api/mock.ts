/* frontend/src/api/mock.ts */
/*
 * Mock 后端（v2）：两层顺序表 —— 外层年份索引（折半查找 + 有序插入），内层每年一张按吞吐量降序的顺序表。
 * 实现和 C 后端 v2 完全一样的接口、字段、null 规则和错误码。
 * 数据保存在 localStorage（键 portrank:v2），首次运行写入 5 个年份、63 条示例记录；
 * 检测到旧的 v1 数据会自动迁移（吞吐量记入 2025 年，去年数据记入 2024 年）。
 */
import {
  ALGORITHM_META,
  BATCH_MAX,
  BENCH_MAX_N,
  BENCH_MAX_REPEAT,
  DISTRIBUTIONS,
  GROWTH_DEFAULT,
  GROWTH_MAX,
  MAXSIZE,
  MAX_YEARS,
  MISS_MAX,
  NEIGHBOR_RADIUS,
  PREVIEW_MAX,
  SCALE_MAX,
  SUGGEST_MAX,
  TREND_TOP_MAX,
  YearIndex,
  arrange,
  generateDataset,
  growthBetween,
  historyOf,
  isValidVolume,
  isValidYear,
  normalizeName,
  runSortBenchmark,
  sequencesEqual,
  trendOf,
  type TerminalRecord,
  type YearTable,
} from '@/lib/algorithms';
import { ApiError } from './errors';
import {
  ErrorCode,
  type AlgoResult,
  type Algorithm,
  type BatchItem,
  type BatchResult,
  type BenchmarkReq,
  type BenchmarkRes,
  type DeleteResult,
  type DeleteYearResult,
  type Distribution,
  type GrowthItem,
  type GrowthRes,
  type HealthRes,
  type HistoryPoint,
  type InsertReq,
  type InsertResult,
  type ScalingReq,
  type ScalingRes,
  type SearchResult,
  type SeedRes,
  type SuggestRes,
  type Terminal,
  type TerminalsRes,
  type TrendRes,
  type UpdateResult,
  type YearsRes,
} from './types';

const STORAGE_KEY = 'portrank:v2';
const LEGACY_KEYS = ['portrank:v1', 'portrank.mock.v1'];
const MOCK_VERSION = 'mock-2.0.0';
const LEGACY_YEAR = 2025;

/** 示例数据：和后端 v2 的 seed 完全一致（5 个年份、63 条）。null 表示该年没有记录。 */
const SEED: { name: string; values: (number | null)[] }[] = [
  {
    name: '宁波舟山港·北仑码头',
    values: [79_700_000, 84_900_000, 87_500_000, 91_200_000, 98_500_000],
  },
  {
    name: '上海港·洋山深水港区',
    values: [70_700_000, 73_900_000, 78_100_000, 80_100_000, 86_300_000],
  },
  { name: '青岛港·前湾码头', values: [64_100_000, 65_600_000, 69_200_000, 70_900_000, 72_400_000] },
  { name: '广州港·南沙码头', values: [53_100_000, 54_500_000, 55_900_000, 58_700_000, 65_800_000] },
  { name: '天津港·北疆码头', values: [53_700_000, 55_200_000, 59_500_000, 62_500_000, 61_200_000] },
  { name: '深圳港·盐田码头', values: [45_900_000, 49_900_000, 53_100_000, 55_000_000, 57_600_000] },
  { name: '厦门港·海沧码头', values: [32_900_000, 35_800_000, 37_500_000, 39_800_000, 43_900_000] },
  {
    name: '大连港·大窑湾码头',
    values: [35_000_000, 36_400_000, 39_300_000, 40_200_000, 38_700_000],
  },
  { name: '日照港·石臼码头', values: [28_900_000, 30_100_000, 31_000_000, 31_900_000, 36_500_000] },
  { name: '连云港·庙岭码头', values: [23_400_000, 24_800_000, 25_600_000, 27_600_000, 29_800_000] },
  {
    name: '北部湾港·钦州码头',
    values: [18_500_000, 19_600_000, 20_500_000, 21_800_000, 27_300_000],
  },
  {
    name: '烟台港·西港区码头',
    values: [19_200_000, 19_900_000, 20_400_000, 20_900_000, 21_600_000],
  },
  { name: '北部湾港·防城港码头', values: [null, null, 18_000_000, 22_600_000, 30_500_000] },
];
const SEED_YEARS = [2021, 2022, 2023, 2024, 2025];

const REASONS: Record<number, string> = {
  [ErrorCode.INVALID]: '参数不合法',
  [ErrorCode.DUPLICATE]: '该年份已存在同名码头',
  [ErrorCode.FULL]: '顺序表已满',
  [ErrorCode.BENCH]: '实验参数不合法',
  [ErrorCode.YEAR_INVALID]: '年份需为 1900–2100 的整数',
  [ErrorCode.NOT_FOUND]: '码头不存在',
  [ErrorCode.YEAR_NOT_FOUND]: '该年份暂无数据',
};

interface StoredRow {
  year?: unknown;
  name?: unknown;
  throughput?: unknown;
  lastYear?: unknown;
}

let migrationNotice: string | null = null;

/** 迁移完成后由 App 取走，弹一次 toast。 */
export function takeMigrationNotice(): string | null {
  const notice = migrationNotice;
  migrationNotice = null;
  return notice;
}

function seededIndex(): YearIndex {
  const index = new YearIndex();
  for (const year of SEED_YEARS) {
    const table = index.getOrCreate(year);
    if (!table) continue;
    for (const row of SEED) {
      const value = row.values[SEED_YEARS.indexOf(year)];
      if (value === null || value === undefined) continue;
      table.table.list.orderedInsert({ name: row.name, throughput: value });
    }
  }
  return index;
}

function save(index: YearIndex): void {
  try {
    const rows: { year: number; name: string; throughput: number }[] = [];
    for (const item of index.items) {
      for (const record of item.list.records()) {
        rows.push({ year: item.year, name: record.name, throughput: record.throughput });
      }
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(rows));
  } catch {
    // 隐私模式或配额已满：退化为只在内存里维护
  }
}

/** 旧格式：{ name, throughput, lastYear }，一条记录拆成 2025 + 2024 两条。 */
function migrateLegacy(raw: string, index: YearIndex): number {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return 0;
  }
  if (!Array.isArray(parsed)) return 0;
  let migrated = 0;
  for (const value of parsed) {
    if (!value || typeof value !== 'object') continue;
    const row = value as StoredRow;
    const name = typeof row.name === 'string' ? normalizeName(row.name) : null;
    if (!name || !isValidVolume(row.throughput)) continue;
    const insert = (year: number, throughput: number) => {
      const table = index.getOrCreate(year);
      if (!table || table.table.list.findIndex(name) > 0) return;
      if (table.table.list.orderedInsert({ name, throughput })) migrated += 1;
    };
    insert(LEGACY_YEAR, row.throughput);
    if (isValidVolume(row.lastYear) && row.lastYear > 0) insert(LEGACY_YEAR - 1, row.lastYear);
  }
  return migrated;
}

function load(): YearIndex {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      const index = new YearIndex();
      if (Array.isArray(parsed)) {
        for (const value of parsed) {
          if (!value || typeof value !== 'object') continue;
          const row = value as StoredRow;
          const name = typeof row.name === 'string' ? normalizeName(row.name) : null;
          if (!name || !isValidYear(row.year) || !isValidVolume(row.throughput)) continue;
          const table = index.getOrCreate(row.year);
          if (!table || table.table.list.findIndex(name) > 0) continue;
          table.table.list.orderedInsert({ name, throughput: row.throughput });
        }
        return index;
      }
    }

    // 没有 v2 数据：先看有没有旧的 v1 数据需要迁移
    for (const key of LEGACY_KEYS) {
      const legacy = localStorage.getItem(key);
      if (legacy === null) continue;
      const index = new YearIndex();
      const migrated = migrateLegacy(legacy, index);
      localStorage.removeItem(key);
      if (migrated > 0) {
        save(index);
        migrationNotice = `已把旧的本地数据迁移到按年份存储：${migrated} 条记录（${LEGACY_YEAR} 年与 ${LEGACY_YEAR - 1} 年）`;
        return index;
      }
    }

    const fresh = seededIndex();
    save(fresh);
    return fresh;
  } catch {
    return seededIndex();
  }
}

const index = load();

/* ---------- Terminal 对象 ---------- */

function buildTerminal(table: YearTable, position: number): Terminal {
  const list = table.list;
  const record = list.data[position];
  const total = list.totalThroughput();
  const rank = list.rankAt(position);
  const prev = index.table(table.year - 1);

  let prevThroughput: number | null = null;
  let prevRank: number | null = null;
  let rankChange: number | null = null;
  let growthRate: number | null = null;
  let isNew = false;

  if (prev) {
    const prevPosition = prev.list.findIndex(record.name);
    if (prevPosition > 0) {
      const prevRecord = prev.list.data[prevPosition];
      prevThroughput = prevRecord.throughput;
      prevRank = prev.list.rankAt(prevPosition);
      rankChange = prevRank - rank;
      growthRate =
        prevRecord.throughput > 0
          ? Number(((record.throughput - prevRecord.throughput) / prevRecord.throughput).toFixed(6))
          : null;
    } else {
      isNew = true;
    }
  }

  return {
    year: table.year,
    position,
    rank,
    name: record.name,
    throughput: record.throughput,
    share: total > 0 ? record.throughput / total : 0,
    prevYear: table.year - 1,
    prevThroughput,
    prevRank,
    rankChange,
    isNew,
    growthRate,
  };
}

/* ---------- 参数读取与校验 ---------- */

function readYear(value: unknown): number {
  if (!isValidYear(value))
    throw new ApiError(ErrorCode.YEAR_INVALID, REASONS[ErrorCode.YEAR_INVALID]);
  return value;
}

function readName(raw: unknown): string {
  const name = typeof raw === 'string' ? normalizeName(raw) : null;
  if (!name) throw new ApiError(ErrorCode.INVALID, REASONS[ErrorCode.INVALID]);
  return name;
}

function requireTable(year: number): YearTable {
  const table = index.table(year);
  if (!table) throw new ApiError(ErrorCode.YEAR_NOT_FOUND, REASONS[ErrorCode.YEAR_NOT_FOUND]);
  return table;
}

function readInput(input: InsertReq): { year: number; record: TerminalRecord } {
  const year = readYear(input?.year);
  const name = readName(input?.name);
  if (!isValidVolume(input?.throughput)) {
    throw new ApiError(ErrorCode.INVALID, REASONS[ErrorCode.INVALID]);
  }
  return { year, record: { name, throughput: input.throughput } };
}

interface Experiment {
  distribution: Distribution;
  algorithms: Algorithm[];
  repeat: number;
  seed: number;
}

function readExperiment(body: BenchmarkReq | ScalingReq): Experiment {
  if (!DISTRIBUTIONS.includes(body.distribution)) {
    throw new ApiError(ErrorCode.BENCH, REASONS[ErrorCode.BENCH]);
  }
  const repeat = body.repeat ?? 5;
  if (!Number.isInteger(repeat) || repeat < 1 || repeat > BENCH_MAX_REPEAT) {
    throw new ApiError(ErrorCode.BENCH, REASONS[ErrorCode.BENCH]);
  }
  const seed = body.seed ?? 1;
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) {
    throw new ApiError(ErrorCode.BENCH, REASONS[ErrorCode.BENCH]);
  }
  const algorithms = body.algorithms;
  if (!Array.isArray(algorithms) || algorithms.length < 1 || algorithms.length > 2) {
    throw new ApiError(ErrorCode.BENCH, REASONS[ErrorCode.BENCH]);
  }
  if (new Set(algorithms).size !== algorithms.length) {
    throw new ApiError(ErrorCode.BENCH, REASONS[ErrorCode.BENCH]);
  }
  for (const algorithm of algorithms) {
    if (algorithm !== 'quick' && algorithm !== 'insertion') {
      throw new ApiError(ErrorCode.BENCH, REASONS[ErrorCode.BENCH]);
    }
  }
  return { distribution: body.distribution, algorithms, repeat, seed };
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function suggestNames(table: YearTable, query: string, cap: number): string[] {
  const out: string[] = [];
  for (let i = 1; i <= table.list.length && out.length < cap; i += 1) {
    if (table.list.data[i].name.includes(query)) out.push(table.list.data[i].name);
  }
  return out;
}

export const mockApi = {
  health(): HealthRes {
    return {
      status: 'ok',
      version: MOCK_VERSION,
      years: index.count,
      records: index.recordCount(),
      capacityPerYear: MAXSIZE,
    };
  },

  years(): YearsRes {
    return { years: index.summaries(), latest: index.latest() };
  },

  deleteYear(year: number): DeleteYearResult {
    const target = readYear(year);
    const removed = index.deleteYear(target);
    if (removed === null) {
      throw new ApiError(ErrorCode.YEAR_NOT_FOUND, REASONS[ErrorCode.YEAR_NOT_FOUND]);
    }
    save(index);
    return { deletedYear: target, removedRecords: removed, years: index.summaries() };
  },

  listTerminals(year?: number): TerminalsRes {
    if (index.count === 0) {
      return { year: null, total: 0, totalThroughput: 0, prevYearTotal: null, items: [] };
    }
    const target = year === undefined ? (index.latest() as number) : readYear(year);
    const table = requireTable(target);
    const prev = index.table(target - 1);
    const items: Terminal[] = [];
    for (let i = 1; i <= table.list.length; i += 1) items.push(buildTerminal(table, i));
    return {
      year: target,
      total: table.list.length,
      totalThroughput: table.list.totalThroughput(),
      prevYearTotal: prev ? prev.list.totalThroughput() : null,
      items,
    };
  },

  insertTerminal(input: InsertReq): InsertResult {
    const { year, record } = readInput(input);
    const got = index.getOrCreate(year);
    if (!got) throw new ApiError(ErrorCode.FULL, `最多支持 ${MAX_YEARS} 个年份`);
    const table = got.table;
    if (table.list.findIndex(record.name) > 0) {
      throw new ApiError(ErrorCode.DUPLICATE, REASONS[ErrorCode.DUPLICATE]);
    }
    const lengthBefore = table.list.length;
    const outcome = table.list.orderedInsert(record, true);
    if (!outcome) throw new ApiError(ErrorCode.FULL, REASONS[ErrorCode.FULL]);
    save(index);
    return {
      year,
      yearCreated: got.created,
      yearLookupComparisons: got.comparisons,
      item: buildTerminal(table, outcome.position),
      insertPosition: outcome.position,
      lengthBefore,
      comparisons: outcome.comparisons,
      moves: outcome.moves,
      trace: outcome.trace,
      traceTruncated: outcome.traceTruncated,
    };
  },

  batchInsert(items: BatchItem[]): BatchResult {
    if (!Array.isArray(items) || items.length > BATCH_MAX) {
      throw new ApiError(ErrorCode.INVALID, REASONS[ErrorCode.INVALID]);
    }
    const results: BatchResult['results'] = [];
    const failed: BatchResult['failed'] = [];
    const yearsCreated: number[] = [];
    const byYear = new Map<number, BatchResult['byYear'][number]>();
    let inserted = 0;
    let totalComparisons = 0;
    let totalMoves = 0;

    items.forEach((input, position) => {
      const rawYear = typeof input?.year === 'number' ? input.year : Number.NaN;
      const rawName = typeof input?.name === 'string' ? input.name : '';
      try {
        const { year, record } = readInput(input);
        const got = index.getOrCreate(year);
        if (!got) throw new ApiError(ErrorCode.FULL, `最多支持 ${MAX_YEARS} 个年份`);
        const table = got.table;
        if (table.list.findIndex(record.name) > 0) {
          throw new ApiError(ErrorCode.DUPLICATE, REASONS[ErrorCode.DUPLICATE]);
        }
        const outcome = table.list.orderedInsert(record, false);
        if (!outcome) throw new ApiError(ErrorCode.FULL, REASONS[ErrorCode.FULL]);
        if (got.created && !yearsCreated.includes(year)) yearsCreated.push(year);
        results.push({
          year,
          name: record.name,
          insertPosition: outcome.position,
          comparisons: outcome.comparisons,
          moves: outcome.moves,
        });
        totalComparisons += outcome.comparisons;
        totalMoves += outcome.moves;
        inserted += 1;
        const stat = byYear.get(year) ?? {
          year,
          inserted: 0,
          comparisons: 0,
          moves: 0,
          total: table.list.length,
        };
        stat.inserted += 1;
        stat.comparisons += outcome.comparisons;
        stat.moves += outcome.moves;
        stat.total = table.list.length;
        byYear.set(year, stat);
      } catch (error) {
        const code = error instanceof ApiError ? error.code : ErrorCode.INVALID;
        failed.push({
          index: position,
          year: Number.isFinite(rawYear) ? rawYear : 0,
          name: rawName,
          code,
          reason: REASONS[code] ?? REASONS[ErrorCode.INVALID],
        });
      }
    });

    save(index);
    return {
      inserted,
      totalComparisons,
      totalMoves,
      yearsCreated: yearsCreated.sort((a, b) => a - b),
      byYear: [...byYear.values()].sort((a, b) => a.year - b.year),
      failed,
      results,
    };
  },

  updateTerminal(input: InsertReq): UpdateResult {
    const { year, record } = readInput(input);
    const table = requireTable(year);
    const oldPosition = table.list.findIndex(record.name);
    if (oldPosition === 0) throw new ApiError(ErrorCode.NOT_FOUND, REASONS[ErrorCode.NOT_FOUND]);
    const oldRank = table.list.rankAt(oldPosition);
    table.list.eraseAt(oldPosition);
    const outcome = table.list.orderedInsert(record, false);
    if (!outcome) throw new ApiError(ErrorCode.FULL, REASONS[ErrorCode.FULL]);
    save(index);
    return {
      item: buildTerminal(table, outcome.position),
      oldRank,
      newRank: table.list.rankAt(outcome.position),
      oldPosition,
      newPosition: outcome.position,
      comparisons: outcome.comparisons,
      moves: outcome.moves,
    };
  },

  deleteTerminal(year: number, rawName: string): DeleteResult {
    const target = readYear(year);
    const name = readName(rawName);
    const table = requireTable(target);
    const position = table.list.findIndex(name);
    if (position === 0) throw new ApiError(ErrorCode.NOT_FOUND, REASONS[ErrorCode.NOT_FOUND]);
    const deleted = buildTerminal(table, position); // 删除前快照
    const moves = table.list.eraseAt(position);
    save(index);
    return { deleted, year: target, total: table.list.length, moves };
  },

  search(rawName: string, year?: number): SearchResult {
    const name = readName(rawName);
    const availableYears = index.yearsOf(name);

    // 不传年份时取"该码头有记录的最新年份"；都没有记录时退回到最新年份
    let target: number | null;
    if (year !== undefined) {
      target = readYear(year);
      requireTable(target);
    } else if (availableYears.length > 0) {
      target = availableYears[availableYears.length - 1];
    } else {
      target = index.latest();
    }

    if (target === null) {
      return { found: false, year: null, comparisons: 0, suggestions: [], availableYears: [] };
    }

    const table = requireTable(target);
    const { position, comparisons } = table.list.findIndexCounted(name);
    if (position === 0) {
      return {
        found: false,
        year: target,
        comparisons,
        suggestions: suggestNames(table, name, MISS_MAX),
        availableYears: availableYears.filter((item) => item !== target),
      };
    }

    const n = table.list.length;
    const rank = table.list.rankAt(position);
    const value = table.list.data[position].throughput;
    const first = position > NEIGHBOR_RADIUS ? position - NEIGHBOR_RADIUS : 1;
    const neighbors: Terminal[] = [];
    for (let i = first; i <= n && i <= position + NEIGHBOR_RADIUS; i += 1) {
      neighbors.push(buildTerminal(table, i));
    }
    const history: HistoryPoint[] = historyOf(index, name).map((point) => ({
      ...point,
      growthRate: point.growthRate === null ? null : Number(point.growthRate.toFixed(6)),
    }));

    return {
      found: true,
      year: target,
      item: buildTerminal(table, position),
      total: n,
      comparisons,
      yearLookupComparisons: index.find(target).comparisons,
      percentile: n > 0 ? (n - rank) / n : 0,
      prev: position > 1 ? buildTerminal(table, position - 1) : null,
      next: position < n ? buildTerminal(table, position + 1) : null,
      gapToPrev: position > 1 ? table.list.data[position - 1].throughput - value : null,
      gapToNext: position < n ? value - table.list.data[position + 1].throughput : null,
      neighbors,
      history,
    };
  },

  suggest(query: string, year?: number): SuggestRes {
    const q = typeof query === 'string' ? query.trim() : '';
    if (year !== undefined) {
      const table = requireTable(readYear(year));
      const items: SuggestRes['items'] = [];
      for (let i = 1; i <= table.list.length && items.length < SUGGEST_MAX; i += 1) {
        const record = table.list.data[i];
        if (!record.name.includes(q)) continue;
        items.push({
          name: record.name,
          rank: table.list.rankAt(i),
          throughput: record.throughput,
          year: table.year,
        });
      }
      return { items };
    }

    // 不传年份：在所有年份里按名称去重，取该码头最新年份的数据
    const seen = new Set<string>();
    const items: SuggestRes['items'] = [];
    for (let y = index.items.length - 1; y >= 0 && items.length < SUGGEST_MAX; y -= 1) {
      const table = index.items[y];
      for (let i = 1; i <= table.list.length && items.length < SUGGEST_MAX; i += 1) {
        const record = table.list.data[i];
        if (seen.has(record.name) || !record.name.includes(q)) continue;
        seen.add(record.name);
        items.push({
          name: record.name,
          rank: table.list.rankAt(i),
          throughput: record.throughput,
          year: table.year,
        });
      }
    }
    return { items };
  },

  growth(from?: number, to?: number, top: number = GROWTH_DEFAULT): GrowthRes {
    const target = to === undefined ? index.latest() : readYear(to);
    if (target === null)
      throw new ApiError(ErrorCode.YEAR_NOT_FOUND, REASONS[ErrorCode.YEAR_NOT_FOUND]);
    const source = from === undefined ? target - 1 : readYear(from);
    if (source >= target) {
      throw new ApiError(ErrorCode.YEAR_INVALID, '起始年份必须早于截止年份');
    }
    requireTable(source);
    requireTable(target);
    if (!Number.isInteger(top) || top < 1 || top > GROWTH_MAX) {
      throw new ApiError(ErrorCode.INVALID, REASONS[ErrorCode.INVALID]);
    }

    const { rows, onlyInFrom, onlyInTo } = growthBetween(index, source, target);
    const items: GrowthItem[] = rows.slice(0, top).map((row, position) => ({
      growthRank: position + 1,
      name: row.name,
      fromThroughput: row.fromThroughput,
      toThroughput: row.toThroughput,
      growthAbs: row.growthAbs,
      growthRate: row.growthRate === null ? null : Number(row.growthRate.toFixed(6)),
      cagr: row.cagr === null ? null : Number(row.cagr.toFixed(6)),
      fromRank: row.fromRank,
      toRank: row.toRank,
      rankChange: row.rankChange,
    }));

    return {
      from: source,
      to: target,
      span: target - source,
      items,
      fastest: items[0] ?? null,
      excluded: { onlyInFrom, onlyInTo },
    };
  },

  trend(params: { top?: number; year?: number; names?: string[] }): TrendRes {
    const years = index.years();
    const totals = index.summaries();
    let names: string[] = [];

    if (params.names && params.names.length > 0) {
      names = params.names.map((name) => readName(name));
    } else {
      const top = params.top ?? 5;
      if (!Number.isInteger(top) || top < 1 || top > TREND_TOP_MAX) {
        throw new ApiError(ErrorCode.INVALID, REASONS[ErrorCode.INVALID]);
      }
      if (index.count === 0) return { years, totals, series: [] };
      const target = params.year === undefined ? (index.latest() as number) : readYear(params.year);
      const table = requireTable(target);
      for (let i = 1; i <= table.list.length && names.length < top; i += 1) {
        names.push(table.list.data[i].name);
      }
    }

    return { years, totals, series: trendOf(index, names) };
  },

  async benchmark(req: BenchmarkReq): Promise<BenchmarkRes> {
    const experiment = readExperiment(req);
    if (req.source !== 'current' && req.source !== 'random') {
      throw new ApiError(ErrorCode.BENCH, REASONS[ErrorCode.BENCH]);
    }
    const current = req.source === 'current';
    let n = 0;
    let year: number | null = null;
    let input: TerminalRecord[] = [];

    if (current) {
      if (index.count > 0) {
        year = req.year === undefined ? (index.latest() as number) : readYear(req.year);
        const table = requireTable(year);
        n = table.list.length;
        input = table.list.data.slice(0, n + 1);
        arrange(input, n, experiment.distribution, experiment.seed);
      }
    } else {
      if (!Number.isInteger(req.size) || req.size < 1 || req.size > BENCH_MAX_N) {
        throw new ApiError(ErrorCode.BENCH, REASONS[ErrorCode.BENCH]);
      }
      n = req.size;
    }

    await yieldToBrowser(); // 让"运行中"的界面先画出来
    if (!current) input = generateDataset(n, experiment.distribution, experiment.seed);

    const results: AlgoResult[] = [];
    let reference: TerminalRecord[] = [];
    let consistent = true;
    let matches = true;
    for (let i = 0; i < experiment.algorithms.length; i += 1) {
      const algorithm = experiment.algorithms[i];
      const { stats, sorted } = runSortBenchmark(input, n, algorithm, experiment.repeat);
      if (i === 0) reference = sorted;
      else consistent = sequencesEqual(reference, sorted, n);
      if (current && year !== null) {
        const table = index.table(year);
        if (table && !sequencesEqual(sorted, table.list.data, n)) matches = false;
      }
      results.push({
        algorithm,
        label: ALGORITHM_META[algorithm].label,
        complexity: ALGORITHM_META[algorithm].complexity,
        stable: ALGORITHM_META[algorithm].stable,
        comparisons: stats.comparisons,
        moves: stats.moves,
        timeMs: Number(stats.timeMs.toFixed(3)),
      });
    }

    const preview: BenchmarkRes['preview'] = [];
    for (let i = 1; i <= n && i <= PREVIEW_MAX; i += 1) {
      preview.push({ position: i, name: reference[i].name, throughput: reference[i].throughput });
    }

    return {
      size: n,
      distribution: experiment.distribution,
      source: req.source,
      repeat: experiment.repeat,
      year,
      results,
      consistent,
      matchesMaintained: current ? matches : null,
      preview,
    };
  },

  async scaling(req: ScalingReq): Promise<ScalingRes> {
    const experiment = readExperiment(req);
    const sizes = req.sizes;
    if (!Array.isArray(sizes) || sizes.length < 1 || sizes.length > SCALE_MAX) {
      throw new ApiError(ErrorCode.BENCH, REASONS[ErrorCode.BENCH]);
    }
    for (const size of sizes) {
      if (!Number.isInteger(size) || size < 1 || size > BENCH_MAX_N) {
        throw new ApiError(ErrorCode.BENCH, REASONS[ErrorCode.BENCH]);
      }
    }

    await yieldToBrowser();
    const points = experiment.algorithms.map(() => [] as ScalingRes['series'][number]['points']);
    for (let i = 0; i < sizes.length; i += 1) {
      const size = sizes[i];
      const input = generateDataset(size, experiment.distribution, experiment.seed);
      for (let a = 0; a < experiment.algorithms.length; a += 1) {
        const { stats } = runSortBenchmark(
          input,
          size,
          experiment.algorithms[a],
          experiment.repeat,
        );
        points[a].push({
          size,
          comparisons: stats.comparisons,
          moves: stats.moves,
          timeMs: Number(stats.timeMs.toFixed(3)),
        });
      }
      await yieldToBrowser();
    }

    return {
      distribution: experiment.distribution,
      series: experiment.algorithms.map((algorithm, position) => ({
        algorithm,
        label: ALGORITHM_META[algorithm].label,
        points: points[position],
      })),
      reference: sizes.map((size) => ({
        size,
        nLogN: Number((size * Math.log2(size)).toFixed(3)),
        nSquaredOver4: Number(((size * size) / 4).toFixed(2)),
      })),
    };
  },

  seed(): SeedRes {
    index.items = [];
    for (const year of SEED_YEARS) {
      const got = index.getOrCreate(year);
      if (!got) continue;
      for (const row of SEED) {
        const value = row.values[SEED_YEARS.indexOf(year)];
        if (value === null || value === undefined) continue;
        got.table.list.orderedInsert({ name: row.name, throughput: value });
      }
    }
    save(index);
    return { years: index.count, records: index.recordCount() };
  },

  reset(): SeedRes {
    index.items = [];
    save(index);
    return { years: 0, records: 0 };
  },
};

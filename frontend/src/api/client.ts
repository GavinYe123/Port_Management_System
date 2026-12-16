/* frontend/src/api/client.ts */
/*
 * fetch 封装：统一处理 { code, message, data } 返回格式；
 * 后端不可达时自动降级到 Mock（api/mock.ts），并在顶栏胶囊上显示当前模式。
 */
import { toast } from 'sonner';
import { MAXSIZE } from '@/lib/algorithms';
import { useAppStore } from '@/store/useAppStore';
import { ApiError } from './errors';
import { mockApi } from './mock';
import type {
  ApiEnvelope,
  BatchItem,
  BatchResult,
  BenchmarkReq,
  BenchmarkRes,
  DeleteResult,
  DeleteYearResult,
  GrowthRes,
  HealthRes,
  InsertReq,
  InsertResult,
  ScalingReq,
  ScalingRes,
  SearchResult,
  SeedRes,
  SuggestRes,
  TerminalsRes,
  TrendRes,
  UpdateResult,
  YearsRes,
} from './types';

const RAW_BASE = import.meta.env.VITE_API_BASE ?? '/api';
export const API_BASE = RAW_BASE.replace(/\/+$/, '');
export const FORCE_MOCK = import.meta.env.VITE_FORCE_MOCK === 'true';
export const BACKEND_ORIGIN = import.meta.env.VITE_BACKEND_ORIGIN ?? 'http://localhost:8080';

const HEALTH_TIMEOUT_MS = 1500;
const DEFAULT_TIMEOUT_MS = 15_000;
const LONG_TIMEOUT_MS = 180_000;
const RECHECK_INTERVAL_MS = 15_000;
const MOCK_LATENCY_MS = 90;

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

/** /trend 的两种参数：按名次取前 top，或指定名称 */
export interface TrendParams {
  top?: number;
  year?: number;
  names?: string[];
}

interface RequestOptions {
  method?: Method;
  body?: unknown;
  query?: Record<string, string | number | undefined>;
  timeoutMs?: number;
  signal?: AbortSignal;
}

/** 拼 URL：查询参数一律用 encodeURIComponent 编码（码头名称是中文）。 */
function buildUrl(path: string, query?: RequestOptions['query']): string {
  const params = Object.entries(query ?? {})
    .filter(([, value]) => value !== undefined && value !== '')
    .map(([key, value]) => `${key}=${encodeURIComponent(String(value))}`);
  return params.length > 0 ? `${API_BASE}${path}?${params.join('&')}` : `${API_BASE}${path}`;
}

class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

async function fetchJson<T>(url: string, options: RequestOptions): Promise<T> {
  const controller = new AbortController();
  const external = options.signal;
  const onExternalAbort = () => controller.abort();
  if (external) {
    if (external.aborted) controller.abort();
    else external.addEventListener('abort', onExternalAbort);
  }
  const timer = window.setTimeout(
    () => controller.abort(),
    options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  );

  try {
    const response = await fetch(url, {
      method: options.method ?? 'GET',
      headers: options.body === undefined ? undefined : { 'Content-Type': 'application/json' },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
    const text = await response.text();

    let payload: ApiEnvelope<T> | null = null;
    try {
      payload = text ? (JSON.parse(text) as ApiEnvelope<T>) : null;
    } catch {
      payload = null;
    }

    // 不是后端的返回格式：代理错误页、网关错误、空响应 —— 一律当作"后端不可达"，
    // 这样后端没启动时（Vite 代理返回 500）才能正确降级到 Mock。
    if (!payload || typeof payload.code !== 'number') {
      throw new NetworkError(`HTTP ${response.status}`);
    }
    if (payload.code !== 0) throw new ApiError(payload.code, payload.message || '请求失败');
    return payload.data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (external?.aborted) throw error; // 查询被取消：原样抛出
    throw new NetworkError(error instanceof Error ? error.message : '网络异常');
  } finally {
    window.clearTimeout(timer);
    if (external) external.removeEventListener('abort', onExternalAbort);
  }
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/* ---------- 连接探测 ---------- */

let detection: Promise<void> | null = null;
let watchStarted = false;
let announcedMock = false;

/** 探测 /health；返回 null 表示后端不可达。 */
export async function probeBackend(): Promise<HealthRes | null> {
  try {
    return await fetchJson<HealthRes>(`${API_BASE}/health`, {
      method: 'GET',
      timeoutMs: HEALTH_TIMEOUT_MS,
    });
  } catch (error) {
    if (error instanceof ApiError) {
      // 有 HTTP 响应但 /health 不可用：服务在，仍然按"后端在线"处理
      return { status: 'unknown', version: '未知', years: 0, records: 0, capacityPerYear: MAXSIZE };
    }
    return null;
  }
}

function applyBackend(health: HealthRes): void {
  useAppStore.getState().setConnection({
    mode: 'backend',
    version: health.version,
    capacity: health.capacityPerYear,
    years: health.years,
    records: health.records,
    checkedAt: Date.now(),
    probing: false,
  });
}

function applyMock(forced = false): void {
  useAppStore.getState().setConnection({
    mode: 'mock',
    version: null,
    capacity: MAXSIZE,
    years: null,
    records: null,
    checkedAt: Date.now(),
    probing: false,
    forced,
  });
}

/** 按探测结果直接切换模式（启动时和手动重新检测时使用）。 */
export async function detectBackend(): Promise<boolean> {
  const health = await probeBackend();
  if (health) {
    applyBackend(health);
    return true;
  }
  applyMock();
  return false;
}

/**
 * 首次探测只做一次：谁先需要数据谁触发（请求、启动监测都走这里），
 * 这样不管组件挂载顺序如何，都不会在探测完成前把请求打到后端上。
 */
function ensureDetection(): Promise<void> {
  if (!detection) {
    detection = (async () => {
      if (FORCE_MOCK) {
        applyMock(true);
        return;
      }
      const online = await detectBackend();
      if (!online && !announcedMock) {
        announcedMock = true;
        toast.warning('未检测到 C 后端，已切换到 Mock 模式', {
          description: 'Mock 数据保存在浏览器本地；后端启动后会自动提示切换',
        });
      }
    })();
  }
  return detection;
}

/** 顶栏胶囊点击：重新检测一次。 */
export async function recheckConnection(): Promise<void> {
  const store = useAppStore.getState();
  if (store.connection.forced) {
    toast.info('已通过 VITE_FORCE_MOCK 强制使用 Mock 模式');
    return;
  }
  const before = store.connection.mode;
  store.setConnection({ probing: true });
  const health = await probeBackend();
  if (health) {
    applyBackend(health);
    toast.success(before === 'mock' ? '已连接 C 后端，数据切换为后端数据' : 'C 后端连接正常');
  } else {
    applyMock();
    if (before === 'mock') toast.info('仍未检测到 C 后端，继续使用 Mock 模式');
    else toast.warning('未检测到 C 后端，已切换到 Mock 模式');
  }
}

/**
 * 启动连接监测：先探测一次；处于 Mock 模式时每 15 秒在后台重新探测，
 * 检测到后端后提示是否切换回去（不会自动切换）。
 * 监测伴随整个页面生命周期，重复调用（例如 StrictMode 的二次挂载）不会重复启动。
 */
export function startConnectionWatch(): () => void {
  if (watchStarted) return () => undefined;
  watchStarted = true;

  void ensureDetection();

  window.setInterval(async () => {
    const { connection } = useAppStore.getState();
    if (connection.mode !== 'mock' || connection.forced || connection.probing) return;
    const health = await probeBackend();
    if (!health) return;
    toast.success('检测到 C 后端已启动', {
      duration: 12_000,
      action: { label: '切换回去', onClick: () => applyBackend(health) },
    });
  }, RECHECK_INTERVAL_MS);

  return () => undefined;
}

/* ---------- 请求分发 ---------- */

function fallbackToMock(): void {
  const { connection, setConnection } = useAppStore.getState();
  if (connection.mode === 'mock') return;
  setConnection({ mode: 'mock', version: null, capacity: MAXSIZE, checkedAt: Date.now() });
  toast.warning('C 后端无响应，已切换到 Mock 模式', {
    description: '后端恢复后会自动提示切换',
  });
}

async function request<T>(
  path: string,
  options: RequestOptions,
  mock: () => T | Promise<T>,
): Promise<T> {
  await ensureDetection();
  if (useAppStore.getState().connection.mode !== 'mock') {
    try {
      return await fetchJson<T>(buildUrl(path, options.query), options);
    } catch (error) {
      if (error instanceof ApiError) throw error;
      if (options.signal?.aborted) throw error;
      fallbackToMock();
    }
  }
  await delay(MOCK_LATENCY_MS); // 让骨架屏有机会出现，模拟真实网络
  return mock();
}

export const api = {
  health: (signal?: AbortSignal) =>
    request<HealthRes>('/health', { method: 'GET', timeoutMs: HEALTH_TIMEOUT_MS, signal }, () =>
      mockApi.health(),
    ),

  years: (signal?: AbortSignal) =>
    request<YearsRes>('/years', { method: 'GET', signal }, () => mockApi.years()),

  deleteYear: (year: number) =>
    request<DeleteYearResult>('/years', { method: 'DELETE', query: { year } }, () =>
      mockApi.deleteYear(year),
    ),

  listTerminals: (year?: number, signal?: AbortSignal) =>
    request<TerminalsRes>('/terminals', { method: 'GET', query: { year }, signal }, () =>
      mockApi.listTerminals(year),
    ),

  insertTerminal: (input: InsertReq) =>
    request<InsertResult>('/terminals', { method: 'POST', body: input }, () =>
      mockApi.insertTerminal(input),
    ),

  batchInsert: (items: BatchItem[]) =>
    request<BatchResult>('/terminals/batch', { method: 'POST', body: { items } }, () =>
      mockApi.batchInsert(items),
    ),

  updateTerminal: (input: InsertReq) =>
    request<UpdateResult>('/terminals', { method: 'PUT', body: input }, () =>
      mockApi.updateTerminal(input),
    ),

  deleteTerminal: (year: number, name: string) =>
    request<DeleteResult>('/terminals', { method: 'DELETE', query: { year, name } }, () =>
      mockApi.deleteTerminal(year, name),
    ),

  search: (name: string, year?: number | null, signal?: AbortSignal) =>
    request<SearchResult>(
      '/terminals/search',
      { method: 'GET', query: { name, year: year ?? undefined }, signal },
      () => mockApi.search(name, year ?? undefined),
    ),

  suggest: (q: string, year?: number | null, signal?: AbortSignal) =>
    request<SuggestRes>(
      '/terminals/suggest',
      { method: 'GET', query: { q, year: year ?? undefined }, signal },
      () => mockApi.suggest(q, year ?? undefined),
    ),

  growth: (from: number, to: number, top: number, signal?: AbortSignal) =>
    request<GrowthRes>('/growth', { method: 'GET', query: { from, to, top }, signal }, () =>
      mockApi.growth(from, to, top),
    ),

  trend: (params: TrendParams, signal?: AbortSignal) => {
    // 名称本身不含逗号，可以安全地用逗号拼接后再整体编码
    const query = params.names?.length
      ? { names: params.names.join(',') }
      : { top: params.top, year: params.year };
    return request<TrendRes>('/trend', { method: 'GET', query, signal }, () =>
      mockApi.trend(params),
    );
  },

  benchmark: (body: BenchmarkReq) =>
    request<BenchmarkRes>(
      '/sort/benchmark',
      { method: 'POST', body, timeoutMs: LONG_TIMEOUT_MS },
      () => mockApi.benchmark(body),
    ),

  scaling: (body: ScalingReq) =>
    request<ScalingRes>('/sort/scaling', { method: 'POST', body, timeoutMs: LONG_TIMEOUT_MS }, () =>
      mockApi.scaling(body),
    ),

  seed: () => request<SeedRes>('/data/seed', { method: 'POST' }, () => mockApi.seed()),

  reset: () => request<SeedRes>('/data/reset', { method: 'POST' }, () => mockApi.reset()),
};

export { ApiError };

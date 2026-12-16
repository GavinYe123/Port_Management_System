/* frontend/src/api/hooks.ts */
/* TanStack Query 封装：查询 + 变更。所有 key 都带年份；变更成功后让 years / terminals / growth / trend / search 失效并重新获取。 */
import { useEffect, useRef } from 'react';
import {
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import { toast } from 'sonner';
import { flashKey, useAppStore, type SnapshotItem } from '@/store/useAppStore';
import { api, type TrendParams } from './client';
import type { BenchmarkReq, BenchmarkRes, InsertReq, ScalingReq, ScalingRes } from './types';

export const queryKeys = {
  health: ['health'] as const,
  years: ['years'] as const,
  terminals: (year: number | null) => ['terminals', year] as const,
  growth: (from: number | null, to: number | null, top: number) =>
    ['growth', from, to, top] as const,
  trend: (params: TrendParams) => ['trend', params] as const,
  search: (name: string, year: number | null) => ['search', name, year] as const,
  suggest: (q: string, year: number | null) => ['suggest', q, year] as const,
};

/** 数据变了：年份列表、各年度榜单、增长榜、走势、查询和联想都要重新获取。 */
function invalidateData(queryClient: QueryClient): void {
  for (const key of ['years', 'terminals', 'growth', 'trend', 'search', 'suggest', 'health']) {
    void queryClient.invalidateQueries({ queryKey: [key] });
  }
}

/** 连接模式变化（Mock ↔ 后端）时整体刷新一次。 */
export function useConnectionSync(): void {
  const mode = useAppStore((state) => state.connection.mode);
  const queryClient = useQueryClient();
  const previous = useRef(mode);

  useEffect(() => {
    if (previous.current === mode) return;
    previous.current = mode;
    if (mode !== 'checking') invalidateData(queryClient);
  }, [mode, queryClient]);
}

export function useHealth() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: ({ signal }) => api.health(signal),
    staleTime: 10_000,
  });
}

export function useYears() {
  return useQuery({
    queryKey: queryKeys.years,
    queryFn: ({ signal }) => api.years(signal),
    staleTime: 5_000,
  });
}

/** 某一年份的榜单；year 为 null（还没有任何年份）时不发请求。 */
export function useTerminals(year: number | null) {
  return useQuery({
    queryKey: queryKeys.terminals(year),
    queryFn: ({ signal }) => api.listTerminals(year ?? undefined, signal),
    enabled: year !== null,
    staleTime: 5_000,
  });
}

/** 同时拿多个年份的榜单（批量导入预览、增长榜的排除项等用）。 */
export function useTerminalsForYears(years: number[]) {
  return useQueries({
    queries: years.map((year) => ({
      queryKey: queryKeys.terminals(year),
      queryFn: ({ signal }: { signal: AbortSignal }) => api.listTerminals(year, signal),
      staleTime: 5_000,
    })),
  });
}

/** 确保某年的榜单已经在缓存里（录入前取快照用）。 */
export function fetchTerminals(queryClient: QueryClient, year: number) {
  return queryClient.ensureQueryData({
    queryKey: queryKeys.terminals(year),
    queryFn: ({ signal }: { signal: AbortSignal }) => api.listTerminals(year, signal),
  });
}

export interface InsertVariables {
  input: InsertReq;
  /** 插入前的年度表快照，用于回放动画 */
  before: SnapshotItem[];
  /** 这次录入的年份在年份索引中的位置（1 起） */
  yearIndexPosition?: number;
}

export function useInsert() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ input }: InsertVariables) => api.insertTerminal(input),
    onSuccess: (result, variables) => {
      const store = useAppStore.getState();
      store.pushInsertLog({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        at: Date.now(),
        year: result.year,
        name: result.item.name,
        insertPosition: result.insertPosition,
        comparisons: result.comparisons,
        moves: result.moves,
        result,
        before: variables.before,
        yearIndexPosition: variables.yearIndexPosition,
      });
      store.markFlash(flashKey(result.year, result.item.name));
      const created = result.yearCreated ? `· 已新建 ${result.year} 年度顺序表 · ` : '';
      toast.success(`已插入 ${result.year} 年度第 ${result.insertPosition} 位`, {
        description: `${created}比较 ${result.comparisons} 次 · 移动 ${result.moves} 次`,
      });
      invalidateData(queryClient);
    },
  });
}

export function useBatch() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (items: InsertReq[]) => api.batchInsert(items),
    onSuccess: (result) => {
      if (result.results[0]) {
        useAppStore.getState().markFlash(flashKey(result.results[0].year, result.results[0].name));
      }
      const created =
        result.yearsCreated.length > 0 ? `新建年份 ${result.yearsCreated.join('、')} · ` : '';
      const failed = result.failed.length > 0 ? `${result.failed.length} 条失败，见结果卡` : '';
      toast.success(`成功导入 ${result.inserted} 条`, {
        description: `${created}${failed}` || `共 ${result.byYear.length} 个年份`,
      });
      invalidateData(queryClient);
    },
  });
}

export function useUpdate() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: InsertReq) => api.updateTerminal(input),
    onSuccess: (result) => {
      useAppStore.getState().markFlash(flashKey(result.item.year, result.item.name));
      toast.success(`名次 ${result.oldRank} → ${result.newRank}`, {
        description: `${result.item.year} 年度 · 重新插入比较 ${result.comparisons} 次 · 移动 ${result.moves} 次`,
      });
      invalidateData(queryClient);
    },
  });
}

export function useDelete() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ year, name }: { year: number; name: string }) => api.deleteTerminal(year, name),
    onSuccess: (result) => {
      toast.success(`已删除「${result.deleted.name}」`, {
        description: `${result.year} 年度 · 后移 ${result.moves} 次 · 剩余 ${result.total} 个码头`,
      });
      invalidateData(queryClient);
    },
  });
}

export function useDeleteYear() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (year: number) => api.deleteYear(year),
    onSuccess: (result) => {
      useAppStore.getState().clearInsertLogs();
      toast.success(`已删除 ${result.deletedYear} 年度`, {
        description: `共移除 ${result.removedRecords} 条记录`,
      });
      invalidateData(queryClient);
    },
  });
}

/** 按名称查询；year 为 null 表示"该码头有记录的最新年份"。 */
export function useSearch(name: string, year: number | null) {
  const trimmed = name.trim();
  return useQuery({
    queryKey: queryKeys.search(trimmed, year),
    queryFn: ({ signal }) => api.search(trimmed, year, signal),
    enabled: trimmed.length > 0,
    staleTime: 5_000,
  });
}

export function useSuggest(q: string, year?: number | null) {
  const trimmed = q.trim();
  return useQuery({
    queryKey: queryKeys.suggest(trimmed, year ?? null),
    queryFn: ({ signal }) => api.suggest(trimmed, year, signal),
    enabled: trimmed.length > 0,
    staleTime: 30_000,
  });
}

/** 两个年份的增长对比；from / to 还没选好或 from ≥ to 时不发请求。 */
export function useGrowth(from: number | null, to: number | null, top: number) {
  const enabled = from !== null && to !== null && from < to;
  return useQuery({
    queryKey: queryKeys.growth(from, to, top),
    queryFn: ({ signal }) => api.growth(from as number, to as number, top, signal),
    enabled,
    staleTime: 5_000,
  });
}

export function useTrend(params: TrendParams, enabled = true) {
  return useQuery({
    queryKey: queryKeys.trend(params),
    queryFn: ({ signal }) => api.trend(params, signal),
    enabled,
    staleTime: 5_000,
  });
}

export function useBenchmark() {
  return useMutation({
    mutationFn: (body: BenchmarkReq): Promise<BenchmarkRes> => api.benchmark(body),
  });
}

export function useScaling() {
  return useMutation({
    mutationFn: (body: ScalingReq): Promise<ScalingRes> => api.scaling(body),
  });
}

export function useSeed() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.seed(),
    onSuccess: (result) => {
      const store = useAppStore.getState();
      store.clearInsertLogs();
      store.setSelectedYear(null); // 重新解析到最新年份
      toast.success(`已载入示例数据（${result.years} 个年份 · ${result.records} 条记录）`);
      invalidateData(queryClient);
    },
  });
}

export function useReset() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => api.reset(),
    onSuccess: () => {
      const store = useAppStore.getState();
      store.clearInsertLogs();
      store.setSelectedYear(null);
      toast.success('已清空全部数据');
      invalidateData(queryClient);
    },
  });
}

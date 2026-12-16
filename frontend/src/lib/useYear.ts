/* frontend/src/lib/useYear.ts */
/* 全局年份：解析（选中 → latest）、与地址栏 ?year= 双向同步、相邻年份。 */
import { useEffect } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { useYears } from '@/api/hooks';
import type { YearSummary } from '@/api/types';
import { useAppStore } from '@/store/useAppStore';

export interface ResolvedYear {
  /** 当前生效的年份；还没有任何年份时为 null */
  year: number | null;
  /** 按年份升序 */
  years: YearSummary[];
  latest: number | null;
  isPending: boolean;
  setYear: (year: number) => void;
}

/** 全局年份：优先用用户选中的（必须仍然存在），否则用 /years 返回的 latest。 */
export function useResolvedYear(): ResolvedYear {
  const { data, isPending } = useYears();
  const selectedYear = useAppStore((state) => state.selectedYear);
  const setSelectedYear = useAppStore((state) => state.setSelectedYear);
  const years = data?.years ?? [];
  const latest = data?.latest ?? null;
  const valid = selectedYear !== null && years.some((item) => item.year === selectedYear);

  return {
    year: valid ? selectedYear : latest,
    years,
    latest,
    isPending,
    setYear: setSelectedYear,
  };
}

/** 相邻年份：direction 为 -1（更早）或 1（更晚）；没有相邻年份时返回 null。 */
export function adjacentYear(
  years: YearSummary[],
  year: number | null,
  direction: 1 | -1,
): number | null {
  if (year === null) return null;
  const index = years.findIndex((item) => item.year === year);
  if (index < 0) return null;
  const target = years[index + direction];
  return target ? target.year : null;
}

/**
 * 地址栏与全局年份双向同步（刷新、分享后状态不丢）。
 * 查询页的 ?year= 属于它自己的年份选择器，所以那里不同步。
 */
export function useYearUrlSync(): void {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const selectedYear = useAppStore((state) => state.selectedYear);
  const setSelectedYear = useAppStore((state) => state.setSelectedYear);
  const onQueryPage = location.pathname === '/query';

  // URL → store
  useEffect(() => {
    if (onQueryPage) return;
    const param = searchParams.get('year');
    const parsed = param && /^\d{4}$/.test(param) ? Number(param) : null;
    if (parsed !== selectedYear) setSelectedYear(parsed);
    // 只在地址栏变化时读取，避免和下面的写入互相打架
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onQueryPage, searchParams]);

  // store → URL
  useEffect(() => {
    if (onQueryPage || selectedYear === null) return;
    if (searchParams.get('year') === String(selectedYear)) return;
    const next = new URLSearchParams(searchParams);
    next.set('year', String(selectedYear));
    setSearchParams(next, { replace: true });
  }, [onQueryPage, selectedYear, searchParams, setSearchParams]);
}

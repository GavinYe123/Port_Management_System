/* frontend/src/components/year/YearSwitcher.tsx */
/*
 * 顶栏年份切换器：胶囊下拉 + ‹ › 相邻年份箭头。
 * 下拉里按年份倒序列出 `2025 · 13 个码头 · 6.70 亿吨`，当前年份用橙色指示条标出；
 * 每一行的 ⋯ 菜单可以删除整个年份（二次确认）；底部"＋ 录入新年份数据"跳到录入页并聚焦年份输入框。
 */
import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, MoreHorizontal, Plus } from 'lucide-react';
import { describeApiError } from '@/api/errors';
import { useDeleteYear } from '@/api/hooks';
import type { YearSummary } from '@/api/types';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { cn } from '@/lib/cn';
import { formatTon } from '@/lib/format';
import { adjacentYear, useResolvedYear } from '@/lib/useYear';
import { useAppStore } from '@/store/useAppStore';

export interface YearSwitcherProps {
  className?: string;
}

export function YearSwitcher({ className }: YearSwitcherProps) {
  const navigate = useNavigate();
  const { year, years, setYear } = useResolvedYear();
  const focusYearInput = useAppStore((state) => state.focusYearInput);
  const deleteYear = useDeleteYear();

  const [open, setOpen] = useState(false);
  const [menuYear, setMenuYear] = useState<number | null>(null);
  const [deleting, setDeleting] = useState<YearSummary | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setMenuYear(null);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        setMenuYear(null);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const sorted = [...years].sort((a, b) => b.year - a.year);
  const prev = adjacentYear(years, year, -1);
  const next = adjacentYear(years, year, 1);

  const handleAddYear = () => {
    setOpen(false);
    navigate('/entry');
    focusYearInput();
  };

  const handleDelete = () => {
    if (!deleting) return;
    deleteYear.mutate(deleting.year, {
      onSuccess: () => setDeleting(null),
      onError: (error) => toast.error(describeApiError(error)),
    });
  };

  return (
    <div ref={containerRef} className={cn('relative', className)}>
      <div className="flex h-9 items-center rounded-full border border-line bg-white/[0.03] text-caption">
        <button
          type="button"
          disabled={prev === null}
          onClick={() => prev !== null && setYear(prev)}
          aria-label="上一年"
          className="flex h-full items-center pl-2 pr-1 text-text3 transition-colors hover:text-text1 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label="选择年份"
          className="num flex h-full items-center gap-1 px-1 text-text1 transition-colors hover:text-accent"
        >
          {year === null ? '暂无年份' : `${year} 年度`}
          <span className="text-[10px] text-text3">▾</span>
        </button>
        <button
          type="button"
          disabled={next === null}
          onClick={() => next !== null && setYear(next)}
          aria-label="下一年"
          className="flex h-full items-center pl-1 pr-2 text-text3 transition-colors hover:text-text1 disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>

      {open ? (
        <div
          role="listbox"
          aria-label="年份列表"
          className="absolute right-0 top-11 z-30 w-72 overflow-hidden rounded-card border border-line-strong bg-[#0b1a2b] shadow-card"
        >
          <div className="max-h-[300px] overflow-y-auto p-1.5">
            {sorted.length === 0 ? (
              <p className="px-3 py-4 text-center text-caption text-text3">还没有任何年份的数据</p>
            ) : (
              sorted.map((item) => {
                const active = item.year === year;
                return (
                  <div key={item.year} className="relative">
                    <button
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => {
                        setYear(item.year);
                        setOpen(false);
                        setMenuYear(null);
                      }}
                      className={cn(
                        'flex w-full items-center gap-2 rounded-control py-2 pl-3 pr-8 text-left transition-colors',
                        active ? 'bg-accent/10 text-text1' : 'text-text2 hover:bg-surface-hover',
                      )}
                    >
                      {active ? (
                        <span className="absolute bottom-1.5 left-1 top-1.5 w-[2px] rounded-r bg-accent" />
                      ) : null}
                      <span className="num font-medium">{item.year}</span>
                      <span className="text-text3">·</span>
                      <span className="num text-caption">{item.count} 个码头</span>
                      <span className="text-text3">·</span>
                      <span className="num text-caption">{formatTon(item.totalThroughput)}</span>
                    </button>
                    <button
                      type="button"
                      aria-label={`${item.year} 年的更多操作`}
                      onClick={() =>
                        setMenuYear((value) => (value === item.year ? null : item.year))
                      }
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-control p-1 text-text3 transition-colors hover:bg-surface-hover hover:text-text1"
                    >
                      <MoreHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                    {menuYear === item.year ? (
                      <div className="absolute right-2 top-9 z-10 w-36 rounded-control border border-line-strong bg-[#0e2036] p-1 shadow-card">
                        <button
                          type="button"
                          onClick={() => {
                            setDeleting(item);
                            setMenuYear(null);
                            setOpen(false);
                          }}
                          className="w-full rounded px-2 py-1.5 text-left text-caption text-danger transition-colors hover:bg-danger/10"
                        >
                          删除该年份
                        </button>
                      </div>
                    ) : null}
                  </div>
                );
              })
            )}
          </div>
          <button
            type="button"
            onClick={handleAddYear}
            className="flex w-full items-center gap-2 border-t border-line px-3 py-2.5 text-left text-caption text-teal transition-colors hover:bg-teal/10"
          >
            <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
            录入新年份数据
          </button>
        </div>
      ) : null}

      <Dialog
        open={deleting !== null}
        onClose={() => setDeleting(null)}
        title={deleting ? `删除 ${deleting.year} 年度？` : '删除年份'}
        description="这个年份的整张顺序表都会被删除，无法撤销。"
        footer={
          <>
            <Button onClick={() => setDeleting(null)}>取消</Button>
            <Button variant="danger" loading={deleteYear.isPending} onClick={handleDelete}>
              确认删除
            </Button>
          </>
        }
      >
        <p className="text-body text-text2">
          {deleting ? `将删除 ${deleting.year} 年全部 ${deleting.count} 条记录。` : ''}
        </p>
      </Dialog>
    </div>
  );
}

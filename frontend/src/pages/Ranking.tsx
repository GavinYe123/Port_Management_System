/* frontend/src/pages/Ranking.tsx */
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { ChevronLeft, ChevronRight, Download, Pencil, Search, Trash2 } from 'lucide-react';
import { describeApiError } from '@/api/errors';
import { useDelete, useTerminals, useUpdate } from '@/api/hooks';
import type { Terminal } from '@/api/types';
import { GrowthTag } from '@/components/terminal/GrowthTag';
import { RankBadge } from '@/components/terminal/RankBadge';
import { RankChange } from '@/components/terminal/RankChange';
import { ThroughputBar } from '@/components/terminal/ThroughputBar';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Segmented } from '@/components/ui/Segmented';
import { Skeleton } from '@/components/ui/Skeleton';
import { Tooltip } from '@/components/ui/Tooltip';
import { YearSwitcher } from '@/components/year/YearSwitcher';
import { cn } from '@/lib/cn';
import { downloadCsv, toCsv } from '@/lib/csv';
import { formatInt, formatPercent, formatTon, formatTonExact } from '@/lib/format';
import { useResolvedYear } from '@/lib/useYear';
import { checkVolume } from '@/lib/validation';
import { flashKey, useAppStore, type Density } from '@/store/useAppStore';

const PAGE_SIZE = 50;
const PAGINATE_THRESHOLD = 100;
const FLASH_TTL = 90_000; // 90 秒内的插入 / 修改才闪烁
const SPRING = { type: 'spring' as const, stiffness: 380, damping: 32 };

interface RowProps {
  item: Terminal;
  max: number;
  tied: boolean;
  compact: boolean;
  showChange: boolean;
  year: number;
  onEdit: () => void;
  onDelete: () => void;
}

function Row({ item, max, tied, compact, showChange, year, onEdit, onDelete }: RowProps) {
  const stamp = useAppStore((state) => state.flash[flashKey(year, item.name)]);
  const rowRef = useRef<HTMLTableRowElement>(null);
  const [flashing, setFlashing] = useState(false);

  useEffect(() => {
    if (!stamp || Date.now() - stamp > FLASH_TTL) return;
    setFlashing(true);
    rowRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const timer = window.setTimeout(() => setFlashing(false), 1500);
    return () => window.clearTimeout(timer);
  }, [stamp]);

  const pad = compact ? 'py-2' : 'py-3.5';

  return (
    <motion.tr
      ref={rowRef}
      layout
      transition={{ ...SPRING, backgroundColor: { duration: flashing ? 0.12 : 1.3 } }}
      animate={{
        backgroundColor: flashing ? 'rgba(255,138,61,0.16)' : 'rgba(255,138,61,0)',
      }}
      className={cn(
        'border-b border-line transition-colors hover:bg-surface-hover',
        compact ? 'text-[13px]' : 'text-body',
      )}
    >
      <td className={cn('px-5', pad)}>
        <RankBadge rank={item.rank} tied={tied} size={compact ? 'sm' : 'md'} />
      </td>
      {showChange ? (
        <td className={cn('px-3', pad)}>
          <RankChange change={item.rankChange} isNew={item.isNew} />
        </td>
      ) : null}
      <td className={cn('max-w-[260px] px-3', pad)}>
        <span className="block truncate text-text1" title={item.name}>
          {item.name}
        </span>
        <span className="num text-caption text-text3">位置 #{item.position}</span>
      </td>
      <td className={cn('min-w-[170px] px-3', pad)}>
        <Tooltip content={formatTonExact(item.throughput)}>
          <span className="num block w-full text-right text-text1">
            {formatInt(item.throughput)}
          </span>
        </Tooltip>
        <ThroughputBar value={item.throughput} max={max} className="mt-1.5" />
      </td>
      <td className={cn('num px-3 text-right text-text2', pad)}>{formatPercent(item.share)}</td>
      <td className={cn('num px-3 text-right text-text2', pad)}>
        {item.prevThroughput === null ? '—' : formatInt(item.prevThroughput)}
      </td>
      <td className={cn('px-3 text-right', pad)}>
        <GrowthTag rate={item.growthRate} />
      </td>
      <td className={cn('px-5 text-right', pad)}>
        <div className="inline-flex items-center gap-1">
          <button
            type="button"
            onClick={onEdit}
            aria-label={`编辑 ${item.name}`}
            className="rounded-control p-1.5 text-text3 transition-colors hover:bg-surface-hover hover:text-text1"
          >
            <Pencil className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={onDelete}
            aria-label={`删除 ${item.name}`}
            className="rounded-control p-1.5 text-text3 transition-colors hover:bg-danger/10 hover:text-danger"
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </td>
    </motion.tr>
  );
}

function EditDialog({ item, onClose }: { item: Terminal | null; onClose: () => void }) {
  const update = useUpdate();
  const [throughput, setThroughput] = useState('');
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (!item) return;
    setThroughput(String(item.throughput));
    setSubmitted(false);
  }, [item]);

  const throughputCheck = checkVolume(throughput, true);

  const handleSubmit = () => {
    if (!item) return;
    setSubmitted(true);
    if (!throughputCheck.ok) return;
    update.mutate(
      { year: item.year, name: item.name, throughput: Number(throughputCheck.value) },
      {
        onSuccess: onClose,
        onError: (error) => toast.error(describeApiError(error)),
      },
    );
  };

  return (
    <Dialog
      open={item !== null}
      onClose={onClose}
      title={item ? `编辑「${item.name}」` : '编辑'}
      description="修改 = 先从该年度的顺序表里删除，再按新的吞吐量有序插入"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" loading={update.isPending} onClick={handleSubmit}>
            保存
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Input label="年份" mono value={item ? String(item.year) : ''} readOnly disabled />
        <Input
          label="吞吐量（吨）"
          mono
          inputMode="numeric"
          value={throughput}
          onChange={(event) => setThroughput(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') handleSubmit();
          }}
          error={submitted && !throughputCheck.ok ? throughputCheck.error : undefined}
          hint={
            throughputCheck.ok && throughputCheck.value
              ? `= ${formatTon(Number(throughputCheck.value))}`
              : '非负整数'
          }
        />
      </div>
    </Dialog>
  );
}

function DeleteDialog({ item, onClose }: { item: Terminal | null; onClose: () => void }) {
  const remove = useDelete();

  const handleDelete = () => {
    if (!item) return;
    remove.mutate(
      { year: item.year, name: item.name },
      {
        onSuccess: onClose,
        onError: (error) => toast.error(describeApiError(error)),
      },
    );
  };

  return (
    <Dialog
      open={item !== null}
      onClose={onClose}
      title={item ? `删除 ${item.year} 年的「${item.name}」？` : '删除'}
      description="删除后，它后面的元素会依次前移一格。"
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="danger" loading={remove.isPending} onClick={handleDelete}>
            确认删除
          </Button>
        </>
      }
    >
      <p className="text-body text-text2">
        {item
          ? `${item.year} 年当前名次 #${item.rank}，吞吐量 ${formatTonExact(item.throughput)}。`
          : ''}
        这个操作不可撤销。
      </p>
    </Dialog>
  );
}

export function Ranking() {
  const { year, years } = useResolvedYear();
  const { data, isPending } = useTerminals(year);
  const density = useAppStore((state) => state.density);
  const setDensity = useAppStore((state) => state.setDensity);
  const [filter, setFilter] = useState('');
  const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<Terminal | null>(null);
  const [deleting, setDeleting] = useState<Terminal | null>(null);

  const items = useMemo(() => data?.items ?? [], [data]);
  const maxThroughput = items[0]?.throughput ?? 0;
  const showChange = year !== null && years.some((item) => item.year === year - 1);

  const rankCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const item of items) counts.set(item.rank, (counts.get(item.rank) ?? 0) + 1);
    return counts;
  }, [items]);

  const filtered = useMemo(() => {
    const query = filter.trim().toLowerCase();
    if (!query) return items;
    return items.filter((item) => item.name.toLowerCase().includes(query));
  }, [items, filter]);

  useEffect(() => {
    setPage(1);
  }, [filter, year]);

  const paginate = filtered.length > PAGINATE_THRESHOLD;
  const pageCount = paginate ? Math.ceil(filtered.length / PAGE_SIZE) : 1;
  const safePage = Math.min(page, pageCount);
  const visible = paginate
    ? filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE)
    : filtered;
  const compact = density === 'compact';

  const handleExport = () => {
    if (year === null) return;
    // 长表格式：year,name,throughput
    const csv = toCsv(
      ['year', 'name', 'throughput'],
      filtered.map((item) => [item.year, item.name, item.throughput]),
    );
    downloadCsv(`portrank-${year}.csv`, csv);
  };

  return (
    <div className="space-y-5">
      <Card
        title={year === null ? '排名榜单' : `${year} 年度排名`}
        subtitle="按吞吐量降序；吞吐量相同的码头名次相同，按名称字节序排列"
        action={<YearSwitcher />}
      >
        {/* 工具栏 */}
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Input
            containerClassName="max-w-xs"
            leftIcon={<Search className="h-4 w-4" strokeWidth={1.75} />}
            placeholder="筛选名称（不改变名次）"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            aria-label="筛选名称"
          />
          <Segmented<Density>
            size="sm"
            className="w-[168px]"
            ariaLabel="表格密度"
            value={density}
            onChange={setDensity}
            options={[
              { value: 'comfortable', label: '舒适' },
              { value: 'compact', label: '紧凑' },
            ]}
          />
          <Button
            className="ml-auto"
            variant="secondary"
            leftIcon={<Download className="h-4 w-4" strokeWidth={1.75} />}
            onClick={handleExport}
            disabled={filtered.length === 0}
          >
            导出 CSV
          </Button>
        </div>

        {isPending || year === null ? (
          <div className="space-y-2">
            {[0, 1, 2, 3, 4, 5, 6, 7].map((index) => (
              <Skeleton key={index} className="h-12 w-full" />
            ))}
          </div>
        ) : visible.length === 0 ? (
          <EmptyState
            title={items.length === 0 ? `${year} 年还没有码头数据` : '没有匹配的码头'}
            description={
              items.length === 0
                ? '到「数据录入」插入数据，或者在顶栏「数据」菜单里载入示例数据。'
                : '换一个关键词试试。'
            }
          />
        ) : (
          <div className="-mx-5 overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-line text-caption text-text3">
                  <th className="px-5 py-3 font-normal">名次</th>
                  {showChange ? <th className="px-3 py-3 font-normal">变化</th> : null}
                  <th className="px-3 py-3 font-normal">码头名称</th>
                  <th className="px-3 py-3 text-right font-normal">{year} 年吞吐量（吨）</th>
                  <th className="px-3 py-3 text-right font-normal">份额</th>
                  <th className="px-3 py-3 text-right font-normal">{year - 1} 年吞吐量（吨）</th>
                  <th className="px-3 py-3 text-right font-normal">同比</th>
                  <th className="px-5 py-3 text-right font-normal">操作</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((item) => (
                  <Row
                    key={item.name}
                    item={item}
                    max={maxThroughput}
                    tied={(rankCounts.get(item.rank) ?? 0) > 1}
                    compact={compact}
                    showChange={showChange}
                    year={year}
                    onEdit={() => setEditing(item)}
                    onDelete={() => setDeleting(item)}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}

        {paginate ? (
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-4">
            <span className="num text-caption text-text3">
              第 {safePage} / {pageCount} 页 · 每页 {PAGE_SIZE} 行
            </span>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="secondary"
                disabled={safePage <= 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
                leftIcon={<ChevronLeft className="h-4 w-4" strokeWidth={1.75} />}
              >
                上一页
              </Button>
              <Button
                size="sm"
                variant="secondary"
                disabled={safePage >= pageCount}
                onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
                rightIcon={<ChevronRight className="h-4 w-4" strokeWidth={1.75} />}
              >
                下一页
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      <EditDialog item={editing} onClose={() => setEditing(null)} />
      <DeleteDialog item={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

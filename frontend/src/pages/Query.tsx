/* frontend/src/pages/Query.tsx */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Info, Search } from 'lucide-react';
import { describeApiError } from '@/api/errors';
import { useSearch, useSuggest } from '@/api/hooks';
import type { HistoryPoint, SearchHit, SearchMiss } from '@/api/types';
import { HistoryCombo } from '@/components/charts/HistoryCombo';
import { GrowthTag } from '@/components/terminal/GrowthTag';
import { RankBadge } from '@/components/terminal/RankBadge';
import { Card } from '@/components/ui/Card';
import { Skeleton } from '@/components/ui/Skeleton';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { formatPercent, formatTon, formatTonExact } from '@/lib/format';
import { useResolvedYear } from '@/lib/useYear';
import { useAppStore } from '@/store/useAppStore';

const MEDAL_GRADIENT: Record<number, string> = {
  1: 'linear-gradient(135deg, #FFE08A, #F5C451)',
  2: 'linear-gradient(135deg, #F4F7FA, #C9D3DD)',
  3: 'linear-gradient(135deg, #EBB98F, #D08B5B)',
};

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query) return <>{text}</>;
  const index = text.toLowerCase().indexOf(query.toLowerCase());
  if (index < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, index)}
      <mark className="rounded bg-accent/20 text-accent">
        {text.slice(index, index + query.length)}
      </mark>
      {text.slice(index + query.length)}
    </>
  );
}

function PercentileRing({ value }: { value: number }) {
  const size = 132;
  const stroke = 10;
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const dash = circumference * Math.min(1, Math.max(0, value));

  return (
    <div className="relative" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90" aria-hidden>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#2DD4BF"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${dash} ${circumference}`}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="num text-[22px] font-semibold text-text1">{formatPercent(value, 0)}</span>
        <span className="text-caption text-text3">超过</span>
      </div>
    </div>
  );
}

function Metric({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-caption text-text3">{label}</p>
      <p className="num mt-1 text-[18px] font-semibold text-text1">{children}</p>
    </div>
  );
}

function SmallMetric({ label, value, tip }: { label: string; value: string; tip?: string }) {
  return (
    <div className="rounded-control border border-line bg-white/[0.03] px-3 py-2.5">
      <p className="flex items-center gap-1 text-caption text-text3">
        {label}
        {tip ? (
          <Tooltip
            focusable
            content={tip}
            className="text-text3 transition-colors hover:text-text1"
          >
            <Info className="h-3.5 w-3.5" strokeWidth={1.75} aria-label="为什么" />
          </Tooltip>
        ) : null}
      </p>
      <p className="num mt-1 text-[15px] font-semibold text-text1">{value}</p>
    </div>
  );
}

function HistoryTable({
  history,
  currentYear,
  onSelect,
}: {
  history: HistoryPoint[];
  currentYear: number;
  onSelect: (year: number) => void;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-line text-caption text-text3">
            <th className="py-2 pr-3 font-normal">年份</th>
            <th className="px-3 py-2 text-right font-normal">吞吐量</th>
            <th className="px-3 py-2 text-right font-normal">名次</th>
            <th className="px-3 py-2 text-right font-normal">总数</th>
            <th className="py-2 pl-3 text-right font-normal">同比</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line text-body">
          {history.map((point) => (
            <tr
              key={point.year}
              onClick={() => onSelect(point.year)}
              className={cn(
                'cursor-pointer transition-colors hover:bg-surface-hover',
                point.year === currentYear && 'bg-accent/10',
              )}
            >
              <td className="num py-2 pr-3 text-text1">{point.year}</td>
              <td
                className="num px-3 py-2 text-right text-text2"
                title={formatTonExact(point.throughput)}
              >
                {formatTon(point.throughput)}
              </td>
              <td className="num px-3 py-2 text-right text-text2">第 {point.rank} 名</td>
              <td className="num px-3 py-2 text-right text-text2">{point.total}</td>
              <td className="py-2 pl-3 text-right">
                <GrowthTag rate={point.growthRate} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function HitCard({
  hit,
  years,
  onSelectYear,
}: {
  hit: SearchHit;
  years: number[];
  onSelectYear: (year: number) => void;
}) {
  const { item } = hit;
  const tiedRanks = new Map<number, number>();
  for (const neighbor of hit.neighbors) {
    tiedRanks.set(neighbor.rank, (tiedRanks.get(neighbor.rank) ?? 0) + 1);
  }

  return (
    <div className="space-y-5">
      <Card>
        <div className="grid gap-6 lg:grid-cols-[auto_minmax(0,1fr)_auto]">
          {/* 超大名次：前三名用奖牌色渐变文字 */}
          <div className="flex flex-col justify-center">
            <span
              className={cn(
                'num text-[96px] font-semibold leading-none tracking-tight',
                item.rank <= 3 ? 'medal-text' : 'text-text1',
              )}
              style={item.rank <= 3 ? { backgroundImage: MEDAL_GRADIENT[item.rank] } : undefined}
            >
              #{item.rank}
            </span>
            <span className="num mt-2 text-caption text-text3">
              / {hit.total} · {hit.year} 年
            </span>
          </div>

          {/* 名称与核心指标 */}
          <div className="min-w-0 space-y-4">
            <div>
              <h2 className="truncate text-[22px] font-semibold text-text1" title={item.name}>
                {item.name}
              </h2>
              <p className="num mt-1 text-caption text-text3">
                位置 #{item.position} · 份额 {formatPercent(item.share)}
              </p>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Metric label={`${hit.year} 年吞吐量`}>
                <span title={formatTonExact(item.throughput)}>{formatTon(item.throughput)}</span>
              </Metric>
              <Metric label={`${hit.year - 1} 年吞吐量`}>
                {item.prevThroughput === null ? '—' : formatTon(item.prevThroughput)}
              </Metric>
              <Metric label="同比">
                <GrowthTag rate={item.growthRate} className="text-[18px]" />
              </Metric>
            </div>
          </div>

          {/* 百分位圆环 */}
          <div className="flex flex-col items-center justify-center gap-2">
            <PercentileRing value={hit.percentile} />
            <span className="text-caption text-text3">
              超过 {formatPercent(hit.percentile, 0)} 的码头
            </span>
          </div>
        </div>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <SmallMetric
            label="距上一名"
            value={hit.gapToPrev === null ? '已是榜首' : `−${formatTon(hit.gapToPrev)}`}
          />
          <SmallMetric
            label="领先下一名"
            value={hit.gapToNext === null ? '已是榜尾' : `+${formatTon(hit.gapToNext)}`}
          />
          <SmallMetric
            label="年份定位"
            value={`折半查找 ${hit.yearLookupComparisons} 次`}
            tip="年份索引本身按年份升序排列，所以定位年份可以用折半查找，O(log Y)。"
          />
          <SmallMetric
            label="顺序查找比较"
            value={`${hit.comparisons} 次`}
            tip="年度表按吞吐量排序，名称不是排序键，所以按名称查只能从第一个元素开始逐个比较，O(n)。"
          />
        </div>

        <div className="mt-6">
          <p className="mb-2 text-caption text-text2">排名邻居（{hit.year} 年）</p>
          <ul className="divide-y divide-line rounded-card border border-line">
            {hit.neighbors.map((neighbor) => {
              const current = neighbor.position === item.position;
              return (
                <li
                  key={neighbor.position}
                  className={cn('flex items-center gap-3 px-4 py-2.5', current && 'bg-accent/10')}
                >
                  <RankBadge
                    rank={neighbor.rank}
                    size="sm"
                    tied={(tiedRanks.get(neighbor.rank) ?? 0) > 1}
                  />
                  <span
                    className={cn(
                      'min-w-0 flex-1 truncate',
                      current ? 'font-medium text-text1' : 'text-text2',
                    )}
                    title={neighbor.name}
                  >
                    {neighbor.name}
                  </span>
                  <span className="num text-caption text-text2">
                    {formatTon(neighbor.throughput)}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      </Card>

      {/* 历年记录 */}
      <Card
        title="历年记录"
        subtitle="柱子 = 吞吐量，折线 = 名次；点击表格里的年份可以切换到那一年的结果"
      >
        <HistoryCombo years={years} history={hit.history} />
        <div className="mt-4">
          <HistoryTable history={hit.history} currentYear={hit.year} onSelect={onSelectYear} />
        </div>
      </Card>
    </div>
  );
}

function MissCard({
  miss,
  name,
  onSelectYear,
}: {
  miss: SearchMiss;
  name: string;
  onSelectYear: (year: number) => void;
}) {
  return (
    <Card>
      <div className="py-8 text-center">
        <p className="text-[18px] font-semibold text-text1">未找到「{name}」</p>
        <p className="num mt-2 text-caption text-text3">
          {miss.year === null
            ? '还没有任何年份的数据'
            : `在 ${miss.year} 年顺序查找比较了 ${miss.comparisons} 次`}
        </p>
        {miss.availableYears.length > 0 ? (
          <div className="mt-5">
            <p className="text-caption text-text2">
              「{name}」在 {miss.year} 年没有记录，可以查看：
            </p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              {miss.availableYears.map((year) => (
                <button
                  key={year}
                  type="button"
                  onClick={() => onSelectYear(year)}
                  className="num rounded-full border border-line px-3 py-1 text-caption text-text2 transition-colors hover:border-accent/50 hover:text-accent"
                >
                  {year}
                </button>
              ))}
            </div>
          </div>
        ) : miss.suggestions.length > 0 ? (
          <div className="mt-5">
            <p className="text-caption text-text2">你是不是要找</p>
            <div className="mt-2 flex flex-wrap justify-center gap-2">
              {miss.suggestions.map((suggestion) => (
                <span
                  key={suggestion}
                  className="rounded-full border border-line px-3 py-1 text-caption text-text3"
                >
                  {suggestion}
                </span>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

export function Query() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { years } = useResolvedYear();
  const nameParam = searchParams.get('name') ?? '';
  const yearParam = useMemo(() => {
    const raw = searchParams.get('year');
    return raw && /^\d{4}$/.test(raw) ? Number(raw) : null;
  }, [searchParams]);

  const [input, setInput] = useState(nameParam);
  const [debounced, setDebounced] = useState(nameParam);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const focusNonce = useAppStore((state) => state.searchFocusNonce);

  const { data: suggestions } = useSuggest(debounced);
  const { data: result, isPending, isError, error } = useSearch(nameParam, yearParam);

  const yearNumbers = useMemo(() => years.map((item) => item.year), [years]);
  const sortedYears = useMemo(() => [...yearNumbers].sort((a, b) => b - a), [yearNumbers]);

  // 200ms 防抖调用 suggest 接口
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(input), 200);
    return () => window.clearTimeout(timer);
  }, [input]);

  // 地址栏变化（例如点击建议）时同步输入框
  useEffect(() => {
    setInput(nameParam);
  }, [nameParam]);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (focusNonce > 0) inputRef.current?.focus();
  }, [focusNonce]);

  const items = suggestions?.items ?? [];

  const applySearch = (name: string, year: number | null) => {
    const next = new URLSearchParams();
    if (name.trim()) next.set('name', name.trim());
    if (year !== null) next.set('year', String(year));
    setSearchParams(next);
  };

  const submit = (name: string) => {
    const trimmed = name.trim();
    setOpen(false);
    setActiveIndex(-1);
    applySearch(trimmed, yearParam);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => Math.min(items.length - 1, index + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(-1, index - 1));
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const chosen = activeIndex >= 0 ? items[activeIndex] : undefined;
      submit(chosen ? chosen.name : input);
    } else if (event.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  return (
    <div className="space-y-5">
      {/* 大搜索框 + 年份选择器 */}
      <div className="mx-auto flex max-w-3xl flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative min-w-0 flex-1">
          <div className="relative flex h-14 items-center">
            <Search
              className="pointer-events-none absolute left-4 h-5 w-5 text-text3"
              strokeWidth={1.75}
            />
            <input
              ref={inputRef}
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                setOpen(true);
                setActiveIndex(-1);
              }}
              onKeyDown={handleKeyDown}
              onFocus={() => setOpen(true)}
              onBlur={() => window.setTimeout(() => setOpen(false), 150)}
              placeholder="输入码头名称，例如：青岛港·前湾码头"
              aria-label="按名称查询码头"
              aria-expanded={open && items.length > 0}
              aria-controls="query-suggestions"
              autoComplete="off"
              className="h-14 w-full rounded-card border border-line bg-white/[0.04] pl-12 pr-16 text-[16px] text-text1 transition-colors placeholder:text-text3 hover:border-line-strong focus:border-line-strong"
            />
            <kbd className="num absolute right-4 rounded border border-line px-2 py-0.5 text-caption text-text3">
              /
            </kbd>
          </div>

          {open && items.length > 0 ? (
            <ul
              id="query-suggestions"
              role="listbox"
              className="absolute left-0 right-0 top-16 z-20 overflow-hidden rounded-card border border-line-strong bg-[#0b1a2b] shadow-card"
            >
              {items.map((item, index) => (
                <li key={item.name} role="option" aria-selected={index === activeIndex}>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => submit(item.name)}
                    className={cn(
                      'flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors',
                      index === activeIndex && 'bg-surface-hover',
                    )}
                  >
                    <span className="num w-10 shrink-0 text-caption text-text3">#{item.rank}</span>
                    <span className="min-w-0 flex-1 truncate text-body text-text1">
                      <Highlight text={item.name} query={debounced} />
                    </span>
                    <span className="num shrink-0 text-caption text-text3">{item.year} 年</span>
                    <span className="num shrink-0 text-caption text-text2">
                      {formatTon(item.throughput)}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <label className="flex h-14 shrink-0 items-center gap-2 rounded-card border border-line bg-white/[0.04] px-3 text-caption text-text3">
          年份
          <select
            className="num bg-transparent text-body text-text1 focus:outline-none"
            value={yearParam === null ? '' : String(yearParam)}
            onChange={(event) =>
              applySearch(nameParam, event.target.value === '' ? null : Number(event.target.value))
            }
            aria-label="查询年份"
          >
            <option value="" className="bg-[#0b1a2b]">
              最新记录
            </option>
            {sortedYears.map((year) => (
              <option key={year} value={year} className="bg-[#0b1a2b]">
                {year}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* 结果 */}
      {!nameParam ? (
        <Card>
          <div className="py-8 text-center">
            <p className="text-[16px] font-semibold text-text1">输入码头名称开始查询</p>
            <p className="mt-2 text-caption text-text2">
              查询是精确匹配名称的顺序查找；不选年份时会查这个码头有记录的最新年份。
            </p>
            {yearNumbers.length > 0 ? (
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {sortedYears.slice(0, 3).map((year) => (
                  <span
                    key={year}
                    className="num rounded-full border border-line px-3 py-1 text-caption text-text3"
                  >
                    {year} 年
                  </span>
                ))}
              </div>
            ) : null}
          </div>
        </Card>
      ) : isPending ? (
        <Card>
          <div className="grid gap-6 lg:grid-cols-[auto_minmax(0,1fr)_auto]">
            <Skeleton className="h-24 w-40" />
            <div className="space-y-3">
              <Skeleton className="h-6 w-56" />
              <Skeleton className="h-16 w-full" />
            </div>
            <Skeleton className="h-32 w-32 rounded-full" />
          </div>
          <Skeleton className="mt-6 h-20 w-full" />
        </Card>
      ) : isError ? (
        <Card>
          <p className="py-8 text-center text-body text-danger">{describeApiError(error)}</p>
        </Card>
      ) : result && result.found ? (
        <HitCard
          hit={result}
          years={yearNumbers}
          onSelectYear={(year) => applySearch(nameParam, year)}
        />
      ) : result ? (
        <MissCard
          miss={result}
          name={nameParam}
          onSelectYear={(year) => applySearch(nameParam, year)}
        />
      ) : null}
    </div>
  );
}

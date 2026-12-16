/* frontend/src/pages/Dashboard.tsx */
import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowRight, Ship, TrendingUp, Trophy, Warehouse } from 'lucide-react';
import { describeApiError } from '@/api/errors';
import { useGrowth, useSeed, useTerminals, useTrend } from '@/api/hooks';
import { RankBump } from '@/components/charts/RankBump';
import { ShareDonut } from '@/components/charts/ShareDonut';
import { Top10Bar } from '@/components/charts/Top10Bar';
import { TotalTrendArea } from '@/components/charts/TotalTrendArea';
import { GrowthTag } from '@/components/terminal/GrowthTag';
import { Badge } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { NoYearsState } from '@/components/ui/EmptyState';
import { NumberTicker } from '@/components/ui/NumberTicker';
import { Skeleton } from '@/components/ui/Skeleton';
import { cn } from '@/lib/cn';
import { formatClock, formatGrowth, formatPercent, formatTon, formatTonExact } from '@/lib/format';
import { useResolvedYear } from '@/lib/useYear';
import { useAppStore } from '@/store/useAppStore';

interface KpiCardProps {
  label: string;
  icon: ReactNode;
  children: ReactNode;
  sub?: ReactNode;
  className?: string;
  /** 右上角光晕的颜色 */
  glow?: 'accent' | 'teal' | 'sky' | 'gold';
}

const GLOW: Record<NonNullable<KpiCardProps['glow']>, string> = {
  accent: 'bg-accent/20',
  teal: 'bg-teal/20',
  sky: 'bg-sky/20',
  gold: 'bg-gold/20',
};

function KpiCard({ label, icon, children, sub, className, glow = 'sky' }: KpiCardProps) {
  return (
    <div className={cn('glass glass-hover overflow-hidden p-5', className)}>
      {/* 右上角的光晕 */}
      <div
        aria-hidden
        className={cn(
          'pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full blur-2xl',
          GLOW[glow],
        )}
      />
      <div className="relative flex items-start justify-between gap-3">
        <p className="text-caption text-text2">{label}</p>
        <span className="text-text3/80">{icon}</span>
      </div>
      <div className="relative mt-3 min-w-0">{children}</div>
      {sub ? <p className="relative mt-2 text-caption text-text3">{sub}</p> : null}
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="glass p-5">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="mt-4 h-9 w-32" />
            <Skeleton className="mt-3 h-3 w-24" />
          </div>
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Skeleton className="h-[300px] w-full rounded-card" />
        <Skeleton className="h-[300px] w-full rounded-card" />
      </div>
    </div>
  );
}

export function Dashboard() {
  const navigate = useNavigate();
  const { year, years, isPending: yearsPending, setYear } = useResolvedYear();
  const { data, isPending } = useTerminals(year);
  const { data: trend } = useTrend({ top: 5, year: year ?? undefined }, year !== null);
  const prevExists = year !== null && years.some((item) => item.year === year - 1);
  const { data: growth } = useGrowth(prevExists && year !== null ? year - 1 : null, year, 1);
  const logs = useAppStore((state) => state.insertLogs);
  const requestReplay = useAppStore((state) => state.requestReplay);
  const seed = useSeed();

  const handleSeed = () => {
    seed.mutate(undefined, { onError: (error) => toast.error(describeApiError(error)) });
  };

  if (yearsPending) return <DashboardSkeleton />;

  if (years.length === 0 || year === null) {
    return (
      <Card>
        <NoYearsState
          onSeed={handleSeed}
          onEntry={() => navigate('/entry')}
          seeding={seed.isPending}
        />
      </Card>
    );
  }

  if (isPending || !data) return <DashboardSkeleton />;

  const items = data.items;
  if (items.length === 0) {
    return (
      <Card>
        <NoYearsState
          onSeed={handleSeed}
          onEntry={() => navigate('/entry')}
          seeding={seed.isPending}
        />
      </Card>
    );
  }

  const top = items[0];
  const prevSummary = years.find((item) => item.year === year - 1);
  const countDiff = prevSummary ? data.total - prevSummary.count : null;
  const yoy =
    data.prevYearTotal !== null
      ? formatGrowth(
          data.prevYearTotal > 0
            ? (data.totalThroughput - data.prevYearTotal) / data.prevYearTotal
            : null,
        )
      : null;
  const fastest = growth?.fastest ?? null;

  return (
    <div className="space-y-5">
      {/* KPI × 4：全部按当前年份计算 */}
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="码头数"
          icon={<Warehouse className="h-4 w-4" strokeWidth={1.75} />}
          sub={
            countDiff === null
              ? '这是第一个有数据的年份'
              : `较 ${year - 1} 年 ${countDiff >= 0 ? `+${countDiff}` : `−${Math.abs(countDiff)}`}`
          }
          glow="sky"
        >
          <NumberTicker
            value={data.total}
            className="text-gradient text-[36px] font-semibold leading-none"
          />
        </KpiCard>

        <KpiCard
          label="年度总吞吐量"
          icon={<Ship className="h-4 w-4" strokeWidth={1.75} />}
          sub={
            yoy === null ? (
              `没有 ${year - 1} 年的数据`
            ) : (
              <span className="flex items-center gap-1.5">
                同比{' '}
                <GrowthTag
                  rate={
                    data.prevYearTotal && data.prevYearTotal > 0
                      ? (data.totalThroughput - data.prevYearTotal) / data.prevYearTotal
                      : null
                  }
                />
              </span>
            )
          }
          glow="teal"
        >
          <NumberTicker
            value={data.totalThroughput}
            format={formatTon}
            className="text-gradient text-[36px] font-semibold leading-none"
          />
        </KpiCard>

        <KpiCard
          label="榜首码头"
          icon={<Trophy className="h-4 w-4 text-gold" strokeWidth={1.75} />}
          sub={`份额 ${formatPercent(top.share)}`}
          className="border-gold/40"
          glow="gold"
        >
          <p className="truncate text-[20px] font-semibold text-text1" title={top.name}>
            {top.name}
          </p>
          <p className="num mt-1 text-caption text-gold" title={formatTonExact(top.throughput)}>
            {formatTon(top.throughput)}
          </p>
        </KpiCard>

        <KpiCard
          label="增速最快"
          icon={<TrendingUp className="h-4 w-4 text-teal" strokeWidth={1.75} />}
          sub={fastest ? `${year - 1} → ${year}` : `需要 ${year - 1} 年的数据`}
          className="border-teal/35"
          glow="teal"
        >
          {fastest ? (
            <>
              <p className="truncate text-[20px] font-semibold text-text1" title={fastest.name}>
                {fastest.name}
              </p>
              <GrowthTag rate={fastest.growthRate} className="mt-1 text-[15px]" />
            </>
          ) : (
            <p className="text-[20px] font-semibold text-text3">—</p>
          )}
        </KpiCard>
      </div>

      {/* 历年总吞吐量 + Top 5 排名走势 */}
      <div className="grid gap-5 xl:grid-cols-2">
        <Card title="历年总吞吐量" subtitle="点击年份圆点可以切换到该年度">
          {trend && trend.totals.length > 0 ? (
            <TotalTrendArea totals={trend.totals} currentYear={year} onSelect={setYear} />
          ) : (
            <Skeleton className="h-[220px] w-full" />
          )}
        </Card>
        <Card title="Top 5 排名走势" subtitle="y 轴是名次，越靠上名次越高；悬停可以单独高亮一条线">
          {trend && trend.series.length > 0 ? (
            <RankBump years={trend.years} series={trend.series} />
          ) : (
            <Skeleton className="h-[280px] w-full" />
          )}
        </Card>
      </div>

      {/* Top 10 + 份额 */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Card title={`${year} 年 Top 10 吞吐量`} subtitle="按吞吐量降序，悬停查看精确值">
          <Top10Bar items={items} />
        </Card>
        <Card title={`${year} 年吞吐量份额`} subtitle="前 5 名 + 其他">
          <ShareDonut items={items} totalThroughput={data.totalThroughput} />
        </Card>
      </div>

      {/* 最近插入日志 */}
      <Card title="最近插入日志" subtitle="点击任意一条，回放这次插入的动画">
        {logs.length === 0 ? (
          <p className="py-6 text-center text-caption text-text3">
            还没有插入记录。到「数据录入」插入一条数据，这里会出现它的比较 / 移动次数。
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {logs.map((log) => (
              <li key={log.id}>
                <button
                  type="button"
                  onClick={() => {
                    requestReplay(log.id);
                    navigate('/entry');
                  }}
                  className="flex w-full items-center gap-3 rounded-control px-2 py-3 text-left transition-colors hover:bg-surface-hover"
                >
                  <span className="num w-16 shrink-0 text-caption text-text3">
                    {formatClock(log.at)}
                  </span>
                  <Badge tone="neutral" className="num shrink-0">
                    {log.year}
                  </Badge>
                  <span className="min-w-0 flex-1 truncate text-body text-text1">{log.name}</span>
                  <Badge tone="accent">第 {log.insertPosition} 位</Badge>
                  <span className="num hidden shrink-0 text-caption text-text2 sm:inline">
                    比较 {log.comparisons} 次 · 移动 {log.moves} 次
                  </span>
                  <ArrowRight className="h-4 w-4 shrink-0 text-text3" strokeWidth={1.75} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

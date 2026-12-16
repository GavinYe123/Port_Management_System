/* frontend/src/pages/Growth.tsx */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronDown, ChevronRight, PackagePlus, TrendingUp } from 'lucide-react';
import { useGrowth } from '@/api/hooks';
import type { GrowthItem } from '@/api/types';
import { GrowthDiverging, YearCompareBars } from '@/components/charts/GrowthDiverging';
import { RankChange } from '@/components/terminal/RankChange';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { NoYearsState } from '@/components/ui/EmptyState';
import { Segmented } from '@/components/ui/Segmented';
import { Skeleton } from '@/components/ui/Skeleton';
import { YearRangePicker } from '@/components/year/YearRangePicker';
import { cn } from '@/lib/cn';
import { formatCagr, formatGrowth, formatPercent, formatTon } from '@/lib/format';
import { useResolvedYear } from '@/lib/useYear';

type TopOption = '5' | '10' | 'all';

function ExcludedSection({
  title,
  names,
  tone,
}: {
  title: string;
  names: string[];
  tone: 'teal' | 'danger';
}) {
  const [open, setOpen] = useState(false);
  if (names.length === 0) return null;
  return (
    <div className="border-t border-line first:border-t-0">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center gap-2 px-5 py-3 text-left transition-colors hover:bg-surface-hover"
      >
        {open ? (
          <ChevronDown className="h-4 w-4 text-text3" strokeWidth={1.75} />
        ) : (
          <ChevronRight className="h-4 w-4 text-text3" strokeWidth={1.75} />
        )}
        <span className="text-body text-text1">{title}</span>
        <span className="num text-caption text-text3">{names.length} 个</span>
      </button>
      {open ? (
        <div className="flex flex-wrap gap-2 px-5 pb-4">
          {names.map((name) => (
            <Badge key={name} tone={tone}>
              {name}
            </Badge>
          ))}
        </div>
      ) : null}
    </div>
  );
}

function GrowthTable({ items, span }: { items: GrowthItem[]; span: number }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-left">
        <thead>
          <tr className="border-b border-line text-caption text-text3">
            <th className="py-2 pr-3 font-normal">#</th>
            <th className="px-3 py-2 font-normal">码头名称</th>
            <th className="px-3 py-2 text-right font-normal">起始 → 截止</th>
            <th className="px-3 py-2 text-right font-normal">增长量</th>
            <th className="px-3 py-2 text-right font-normal">增长率</th>
            {span > 1 ? <th className="px-3 py-2 text-right font-normal">CAGR</th> : null}
            <th className="py-2 pl-3 text-right font-normal">名次变化</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line text-body">
          {items.map((item) => (
            <tr key={item.name} className="transition-colors hover:bg-surface-hover">
              <td className="num py-2 pr-3 text-text3">{item.growthRank}</td>
              <td className="max-w-[240px] truncate px-3 py-2 text-text1" title={item.name}>
                {item.name}
              </td>
              <td className="num px-3 py-2 text-right text-text2">
                {formatTon(item.fromThroughput)} → {formatTon(item.toThroughput)}
              </td>
              <td
                className={cn(
                  'num px-3 py-2 text-right',
                  item.growthAbs >= 0 ? 'text-teal' : 'text-danger',
                )}
              >
                {item.growthAbs >= 0 ? '+' : '−'}
                {formatTon(Math.abs(item.growthAbs))}
              </td>
              <td className="num px-3 py-2 text-right">
                <span
                  className={
                    item.growthRate !== null && item.growthRate < 0 ? 'text-danger' : 'text-teal'
                  }
                >
                  {item.growthRate === null ? '—' : formatPercent(item.growthRate)}
                </span>
              </td>
              {span > 1 ? (
                <td className="num px-3 py-2 text-right text-text2">
                  {item.cagr === null ? '—' : formatPercent(item.cagr)}
                </td>
              ) : null}
              <td className="py-2 pl-3 text-right">
                <RankChange change={item.rankChange} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function Growth() {
  const navigate = useNavigate();
  const { years, isPending: yearsPending } = useResolvedYear();
  const [top, setTop] = useState<TopOption>('10');
  const [from, setFrom] = useState<number | null>(null);
  const [to, setTo] = useState<number | null>(null);

  const yearNumbers = useMemo(() => years.map((item) => item.year), [years]);
  const latest = yearNumbers[yearNumbers.length - 1] ?? null;

  // 默认对比"上一年 → 最新年份"；只在当前选择无效（首次加载 / 年份被删）时才改
  useEffect(() => {
    if (latest === null) return;
    setTo((current) => (current !== null && yearNumbers.includes(current) ? current : latest));
    setFrom((current) => {
      if (current !== null && yearNumbers.includes(current)) return current;
      return yearNumbers.includes(latest - 1) ? latest - 1 : yearNumbers[0];
    });
  }, [latest, yearNumbers]);

  const topValue = top === '5' ? 5 : top === '10' ? 10 : 50;
  const { data, isPending, isError } = useGrowth(from, to, topValue);

  if (yearsPending) {
    return (
      <div className="space-y-5">
        <Skeleton className="h-40 w-full rounded-card" />
        <Skeleton className="h-[360px] w-full rounded-card" />
      </div>
    );
  }

  if (yearNumbers.length === 0) {
    return (
      <Card>
        <NoYearsState onSeed={() => navigate('/')} onEntry={() => navigate('/entry')} />
      </Card>
    );
  }

  if (yearNumbers.length < 2) {
    return (
      <Card>
        <div className="py-10 text-center">
          <p className="text-[16px] font-semibold text-text1">至少需要两个年份才能做增长对比</p>
          <p className="mt-2 text-caption text-text2">
            现在只有 {yearNumbers[0]}{' '}
            年的数据。再录入一个年份的数据，或者在顶栏「数据」菜单里载入示例数据。
          </p>
          <div className="mt-4 flex justify-center">
            <Button
              variant="primary"
              leftIcon={<PackagePlus className="h-4 w-4" strokeWidth={1.75} />}
              onClick={() => navigate('/entry')}
            >
              去录入
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  const fastest = data?.fastest ?? null;
  const span = data?.span ?? 0;

  return (
    <div className="space-y-5">
      {/* 对比控制条 */}
      <Card
        title="对比年份"
        subtitle="任意两个年份之间的增长对比；增长榜在副本上排序，不会改变任何年度的吞吐量排名"
      >
        <YearRangePicker
          years={yearNumbers}
          from={from}
          to={to}
          onChange={(nextFrom, nextTo) => {
            setFrom(nextFrom);
            setTo(nextTo);
          }}
        />
      </Card>

      {isPending ? (
        <Skeleton className="h-40 w-full rounded-card" />
      ) : isError || !data ? (
        <Card>
          <p className="py-8 text-center text-body text-text3">
            请选择两个不同的年份（起始年份要早于截止年份）。
          </p>
        </Card>
      ) : (
        <>
          {fastest ? (
            <>
              {/* 增速冠军 */}
              <div className="glass border-teal/35 p-6 shadow-teal-glow">
                <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
                  <div className="min-w-0">
                    <Badge
                      tone="teal"
                      icon={<TrendingUp className="h-3.5 w-3.5" strokeWidth={1.75} />}
                    >
                      增速冠军 · {data.from} → {data.to}
                    </Badge>
                    <p className="num mt-3 text-[56px] font-semibold leading-none text-teal">
                      {formatGrowth(fastest.growthRate).text}
                    </p>
                    {span > 1 ? (
                      <p className="num mt-2 text-caption text-text2">
                        {formatCagr(fastest.cagr).text}（{span} 年）
                      </p>
                    ) : null}
                    <p
                      className="mt-3 truncate text-[20px] font-semibold text-text1"
                      title={fastest.name}
                    >
                      {fastest.name}
                    </p>
                    <p className="num mt-1 text-caption text-text3">
                      第 {fastest.fromRank} → 第 {fastest.toRank} 名 · 增长量{' '}
                      {fastest.growthAbs >= 0 ? '+' : '−'}
                      {formatTon(Math.abs(fastest.growthAbs))}
                    </p>
                  </div>
                  <div className="w-full max-w-sm">
                    <p className="mb-2 text-caption text-text3">
                      {data.from} → {data.to} 吞吐量
                    </p>
                    <YearCompareBars
                      fromLabel={String(data.from)}
                      toLabel={String(data.to)}
                      fromThroughput={fastest.fromThroughput}
                      toThroughput={fastest.toThroughput}
                    />
                  </div>
                </div>
              </div>

              <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
                <Card title="同比增长率" subtitle="零线居中，正增长向右，负增长向左">
                  <GrowthDiverging items={data.items} />
                </Card>

                <div className="space-y-5">
                  <Card title="显示范围">
                    <Segmented<TopOption>
                      ariaLabel="显示范围"
                      value={top}
                      onChange={setTop}
                      options={[
                        { value: '5', label: 'Top 5' },
                        { value: '10', label: 'Top 10' },
                        { value: 'all', label: '全部' },
                      ]}
                    />
                    <p className="mt-3 text-caption text-text3">
                      共 {data.items.length} 个码头参与对比；增长率为空的排在最后。
                    </p>
                  </Card>

                  <Card title="说明">
                    <p className="text-caption text-text2">
                      增长榜在副本上排序，不会改变任何年度的吞吐量排名。
                    </p>
                    <p className="mt-2 text-caption text-text3">
                      增长率 =（截止 − 起始）/ 起始；跨度大于 1 年时另算年均复合增长率 CAGR。
                    </p>
                  </Card>
                </div>
              </div>

              <Card title="明细" subtitle="按增长率降序；可以对照起止吞吐量、增长量和名次变化">
                <GrowthTable items={data.items} span={span} />
              </Card>
            </>
          ) : (
            <Card>
              <p className="py-8 text-center text-body text-text3">
                {data.from} 和 {data.to} 年之间没有同时出现的码头。
              </p>
            </Card>
          )}

          {/* 未参与对比：即使没有可对比的码头也要列出来 */}
          <Card title="未参与对比" bodyClassName="px-0 pb-0">
            <ExcludedSection
              title={`新出现的码头（仅 ${data.to} 有）`}
              names={data.excluded.onlyInTo}
              tone="teal"
            />
            <ExcludedSection
              title={`退出的码头（仅 ${data.from} 有）`}
              names={data.excluded.onlyInFrom}
              tone="danger"
            />
            {data.excluded.onlyInTo.length === 0 && data.excluded.onlyInFrom.length === 0 ? (
              <p className="px-5 py-6 text-center text-caption text-text3">
                两个年份的码头名单完全一致。
              </p>
            ) : null}
          </Card>
        </>
      )}
    </div>
  );
}

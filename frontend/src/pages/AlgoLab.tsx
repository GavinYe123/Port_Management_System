/* frontend/src/pages/AlgoLab.tsx */
import { useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { toast } from 'sonner';
import { CheckCircle2, Dices, FlaskConical, Play, XCircle } from 'lucide-react';
import { describeApiError } from '@/api/errors';
import { useBenchmark, useScaling, useTerminals } from '@/api/hooks';
import type { AlgoResult, Algorithm, Distribution } from '@/api/types';
import { CompareBar } from '@/components/charts/CompareBar';
import { ALGORITHM_COLOR } from '@/components/charts/parts';
import { ScalingLine } from '@/components/charts/ScalingLine';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Input } from '@/components/ui/Input';
import { Segmented } from '@/components/ui/Segmented';
import { Slider } from '@/components/ui/Slider';
import { ALGORITHM_META } from '@/lib/algorithms';
import { cn } from '@/lib/cn';
import { formatInt, formatTon } from '@/lib/format';
import { useResolvedYear } from '@/lib/useYear';

const SCALING_SIZES = [100, 500, 1000, 2000, 5000, 10000];
const QUICK_SIZES = [100, 1000, 5000, 20000];
const ALGORITHM_ORDER: Algorithm[] = ['quick', 'insertion'];

const DISTRIBUTION_OPTIONS: { value: Distribution; label: string; hint: string }[] = [
  { value: 'random', label: '随机', hint: '平均情况：插入排序约 n²/4 次比较' },
  { value: 'sorted', label: '已降序（最好）', hint: '插入排序只需 n−1 次比较、0 次移动' },
  { value: 'reversed', label: '升序（最坏）', hint: '插入排序约 n²/2 次比较' },
  {
    value: 'nearly_sorted',
    label: '基本有序',
    hint: '插入排序接近 O(n)——这正是"边录入边插入"适合它的原因',
  },
];

const DISTRIBUTION_LABEL: Record<Distribution, string> = {
  random: '随机',
  sorted: '已降序',
  reversed: '升序',
  nearly_sorted: '基本有序',
};

const COMPLEXITY_ROWS = [
  {
    name: '有序直接插入（单条录入）',
    best: 'O(1)',
    average: 'O(n)',
    worst: 'O(n)',
    space: 'O(1)',
    stable: '—',
  },
  {
    name: '直接插入排序',
    best: 'O(n)',
    average: 'O(n²)',
    worst: 'O(n²)',
    space: 'O(1)',
    stable: '稳定',
  },
  {
    name: '快速排序（三数取中）',
    best: 'O(n log n)',
    average: 'O(n log n)',
    worst: 'O(n²)',
    space: 'O(log n)',
    stable: '不稳定',
  },
  {
    name: '按名称顺序查找',
    best: 'O(1)',
    average: 'O(n)',
    worst: 'O(n)',
    space: 'O(1)',
    stable: '—',
  },
];

const CONCLUSIONS = [
  '快速排序的比较次数是 O(n log n)，直接插入排序是 O(n²)：n 越大，差距越悬殊。',
  '数据基本有序时插入排序接近 O(n)，这正是"边录入边插入"这个场景适合用直接插入的原因。',
  '主表按吞吐量排序，名称不是排序键，所以按名称查询只能顺序查找，O(n)。',
];

function BigStat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-caption text-text3">{label}</p>
      <p className="num mt-1 text-[24px] font-semibold leading-tight text-text1">{value}</p>
    </div>
  );
}

function CompareCard({ result, footer }: { result: AlgoResult; footer: string | null }) {
  return (
    <div className="glass p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span
          className="h-2.5 w-2.5 rounded-full"
          style={{ background: ALGORITHM_COLOR[result.algorithm] }}
        />
        <h3 className="text-card-title text-text1">{result.label}</h3>
        <Badge tone={result.algorithm === 'quick' ? 'teal' : 'sky'}>{result.complexity}</Badge>
        <Badge>{result.stable ? '稳定' : '不稳定'}</Badge>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <BigStat label="比较次数" value={formatInt(result.comparisons)} />
        <BigStat label="移动次数" value={formatInt(result.moves)} />
        <BigStat label="平均耗时（ms）" value={result.timeMs.toFixed(3)} />
      </div>

      {footer ? (
        <p className="mt-4 border-t border-line pt-3 text-caption text-text2">{footer}</p>
      ) : null}
    </div>
  );
}

function ProgressBar() {
  return (
    <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.06]">
      <motion.div
        className="h-full w-1/3 rounded-full bg-accent"
        animate={{ x: ['-100%', '300%'] }}
        transition={{ repeat: Infinity, duration: 1.2, ease: 'linear' }}
      />
    </div>
  );
}

export function AlgoLab() {
  const [source, setSource] = useState<'random' | 'current'>('random');
  const [size, setSize] = useState(1000);
  const [distribution, setDistribution] = useState<Distribution>('random');
  const [algorithms, setAlgorithms] = useState<Algorithm[]>(['quick', 'insertion']);
  const [repeat, setRepeat] = useState(5);
  const [seed, setSeed] = useState(1);
  const [logScale, setLogScale] = useState(false);
  const [scalingLog, setScalingLog] = useState(false);

  const benchmark = useBenchmark();
  const scaling = useScaling();
  const { year, years } = useResolvedYear();
  // "当前榜单数据"默认跟随全局年份，也可以单独选
  const [labYear, setLabYear] = useState<number | null>(null);
  const effectiveYear = labYear ?? year;
  const { data: terminals } = useTerminals(effectiveYear);
  const currentSize = terminals?.total ?? 0;
  const resultsRef = useRef<HTMLDivElement>(null);

  const toggleAlgorithm = (algorithm: Algorithm) => {
    setAlgorithms((current) => {
      const next = current.includes(algorithm)
        ? current.filter((item) => item !== algorithm)
        : [...current, algorithm];
      return ALGORITHM_ORDER.filter((item) => next.includes(item));
    });
  };

  const handleRun = () => {
    benchmark.mutate(
      {
        source,
        size: source === 'current' ? currentSize : size,
        distribution,
        algorithms,
        repeat,
        seed,
        ...(source === 'current' && effectiveYear !== null ? { year: effectiveYear } : {}),
      },
      {
        onSuccess: () => {
          // 参数面板很高，运行完把结果滚到视野里
          resultsRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        },
        onError: (error) => toast.error(describeApiError(error)),
      },
    );
  };

  const handleScaling = () => {
    scaling.mutate(
      { sizes: SCALING_SIZES, distribution, algorithms, repeat, seed },
      { onError: (error) => toast.error(describeApiError(error)) },
    );
  };

  const data = benchmark.data;
  const quick = data?.results.find((item) => item.algorithm === 'quick');
  const insertion = data?.results.find((item) => item.algorithm === 'insertion');
  const comparisonRatio =
    quick && insertion && quick.comparisons > 0 ? insertion.comparisons / quick.comparisons : null;
  const timeRatio = quick && insertion && quick.timeMs > 0 ? insertion.timeMs / quick.timeMs : null;

  const footerFor = (result: AlgoResult): string | null => {
    if (!quick || !insertion || comparisonRatio === null) return null;
    if (result.algorithm === 'insertion') {
      const time =
        timeRatio !== null && timeRatio >= 1 ? `，平均耗时是它的 ${timeRatio.toFixed(1)} 倍` : '';
      return `直接插入排序的比较次数是快速排序的 ${comparisonRatio.toFixed(1)} 倍${time}`;
    }
    return `比较次数只有直接插入排序的 1/${comparisonRatio.toFixed(1)}`;
  };

  const slow = source === 'random' && size >= 10_000 && algorithms.includes('insertion');

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[320px_minmax(0,1fr)]">
      {/* 参数面板 */}
      <Card
        className="xl:sticky xl:top-20"
        title="实验参数"
        icon={<FlaskConical className="h-4 w-4 text-text3" strokeWidth={1.75} />}
      >
        <div className="space-y-5">
          <div>
            <p className="mb-1.5 text-caption text-text2">数据来源</p>
            <Segmented
              ariaLabel="数据来源"
              value={source}
              onChange={setSource}
              options={[
                { value: 'random', label: '随机生成' },
                { value: 'current', label: `${effectiveYear ?? '当前'} 年度数据` },
              ]}
            />
            {source === 'current' ? (
              <div className="mt-2 flex items-center gap-2 text-caption text-text3">
                <span>使用</span>
                <select
                  className="num rounded-control border border-line bg-white/[0.03] px-2 py-1 text-body text-text1 transition-colors hover:border-line-strong focus:border-line-strong"
                  value={effectiveYear ?? ''}
                  onChange={(event) => setLabYear(Number(event.target.value))}
                  aria-label="实验使用的年份"
                >
                  {years.map((item) => (
                    <option key={item.year} value={item.year} className="bg-[#0b1a2b]">
                      {item.year}
                    </option>
                  ))}
                </select>
                <span>年的 {currentSize} 条数据，忽略规模 n。</span>
              </div>
            ) : null}
          </div>

          <div>
            <Slider
              label="规模 n"
              value={size}
              min={10}
              max={20000}
              scale="log"
              disabled={source === 'current'}
              onChange={setSize}
              valueLabel={formatInt(size)}
              hint="对数刻度，10 – 20000"
            />
            <div className="mt-2 flex flex-wrap gap-1.5">
              {QUICK_SIZES.map((quickSize) => (
                <button
                  key={quickSize}
                  type="button"
                  disabled={source === 'current'}
                  onClick={() => setSize(quickSize)}
                  className={cn(
                    'num rounded-full border px-2.5 py-0.5 text-caption transition-colors disabled:opacity-50',
                    size === quickSize
                      ? 'border-accent/50 bg-accent/10 text-accent'
                      : 'border-line text-text3 hover:text-text1',
                  )}
                >
                  {quickSize >= 1000 ? `${quickSize / 1000}k` : quickSize}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-caption text-text2">初始分布</p>
            <div className="space-y-1.5" role="radiogroup" aria-label="初始分布">
              {DISTRIBUTION_OPTIONS.map((option) => {
                const active = distribution === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setDistribution(option.value)}
                    className={cn(
                      'block w-full rounded-control border px-3 py-2 text-left transition-colors',
                      active
                        ? 'border-accent/50 bg-accent/10'
                        : 'border-line hover:border-line-strong',
                    )}
                  >
                    <span className="flex items-center gap-2 text-body text-text1">
                      <span
                        className={cn('h-2 w-2 rounded-full', active ? 'bg-accent' : 'bg-white/20')}
                      />
                      {option.label}
                    </span>
                    <span className="mt-0.5 block pl-4 text-caption text-text3">{option.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-caption text-text2">算法（可多选）</p>
            <div className="flex flex-wrap gap-2">
              {ALGORITHM_ORDER.map((algorithm) => {
                const active = algorithms.includes(algorithm);
                return (
                  <button
                    key={algorithm}
                    type="button"
                    aria-pressed={active}
                    onClick={() => toggleAlgorithm(algorithm)}
                    className={cn(
                      'flex items-center gap-2 rounded-full border px-3 py-1.5 text-caption transition-colors',
                      active
                        ? 'border-line-strong bg-white/[0.08] text-text1'
                        : 'border-line text-text3 hover:text-text2',
                    )}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{
                        background: active ? ALGORITHM_COLOR[algorithm] : 'rgba(255,255,255,0.2)',
                      }}
                    />
                    {ALGORITHM_META[algorithm].label}
                  </button>
                );
              })}
            </div>
            {algorithms.length === 0 ? (
              <p className="mt-1.5 text-caption text-danger">至少选择一个算法</p>
            ) : null}
          </div>

          <Slider
            label="重复次数"
            value={repeat}
            min={1}
            max={20}
            onChange={setRepeat}
            valueLabel={`${repeat} 次`}
            hint="比较 / 移动取单次值，耗时取平均"
          />

          <div>
            <label htmlFor="lab-seed" className="mb-1.5 block text-caption text-text2">
              随机种子
            </label>
            <div className="flex items-center gap-2">
              <Input
                id="lab-seed"
                mono
                inputMode="numeric"
                value={String(seed)}
                onChange={(event) => {
                  const digits = event.target.value.replace(/\D/g, '');
                  setSeed(digits ? Math.min(4_294_967_295, Number(digits)) : 0);
                }}
              />
              <Button
                size="icon"
                variant="secondary"
                aria-label="随机一个种子"
                onClick={() => setSeed(Math.floor(Math.random() * 100_000))}
              >
                <Dices className="h-4 w-4" strokeWidth={1.75} />
              </Button>
            </div>
          </div>

          {slow ? (
            <p className="text-caption text-accent">n ≥ 10000 且包含插入排序，可能需要数秒。</p>
          ) : null}

          <Button
            variant="primary"
            size="lg"
            className="w-full"
            loading={benchmark.isPending}
            disabled={algorithms.length === 0}
            leftIcon={<Play className="h-4 w-4" strokeWidth={1.75} />}
            onClick={handleRun}
          >
            运行实验
          </Button>
          {benchmark.isPending ? <ProgressBar /> : null}
        </div>
      </Card>

      {/* 结果区 */}
      <div ref={resultsRef} className="min-w-0 scroll-mt-20 space-y-5">
        {data ? (
          <>
            <div className="flex flex-wrap items-center gap-2 text-caption text-text3">
              <span className="num">n = {formatInt(data.size)}</span>
              <span>·</span>
              <span>{DISTRIBUTION_LABEL[data.distribution]}分布</span>
              <span>·</span>
              <span>
                {data.source === 'current' ? `${data.year ?? ''} 年度数据`.trim() : '随机生成'}
              </span>
              <span>·</span>
              <span className="num">重复 {data.repeat} 次</span>
            </div>

            <div className="grid gap-4 lg:grid-cols-2">
              {data.results.map((result) => (
                <CompareCard key={result.algorithm} result={result} footer={footerFor(result)} />
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {data.results.length > 1 ? (
                <Badge
                  tone={data.consistent ? 'teal' : 'danger'}
                  icon={
                    data.consistent ? (
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                    )
                  }
                >
                  {data.consistent ? '两种排序结果逐项一致' : '两种排序结果不一致'}
                </Badge>
              ) : null}
              {data.matchesMaintained !== null ? (
                <Badge
                  tone={data.matchesMaintained ? 'teal' : 'danger'}
                  icon={
                    data.matchesMaintained ? (
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" strokeWidth={1.75} />
                    )
                  }
                >
                  {data.matchesMaintained
                    ? `与 ${data.year ?? ''} 年度有序表一致`.replace('  ', ' ')
                    : `与 ${data.year ?? ''} 年度有序表不一致`.replace('  ', ' ')}
                </Badge>
              ) : null}
            </div>

            <Card
              title="分组柱状图"
              subtitle="比较次数 / 移动次数 / 平均耗时，每组各自归一化"
              action={
                <Segmented
                  size="sm"
                  className="w-[132px]"
                  ariaLabel="坐标轴"
                  value={logScale ? 'log' : 'linear'}
                  onChange={(value) => setLogScale(value === 'log')}
                  options={[
                    { value: 'linear', label: '线性' },
                    { value: 'log', label: '对数' },
                  ]}
                />
              }
            >
              <CompareBar results={data.results} logScale={logScale} />
            </Card>

            <Card title="排序结果预览" subtitle="前 10 条结果">
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-line text-caption text-text3">
                      <th className="py-2 pr-3 font-normal">位置</th>
                      <th className="px-3 py-2 font-normal">名称</th>
                      <th className="py-2 pl-3 text-right font-normal">吞吐量</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line text-body">
                    {data.preview.map((row) => (
                      <tr key={row.position}>
                        <td className="num py-2 pr-3 text-text3">#{row.position}</td>
                        <td className="px-3 py-2 text-text1">{row.name}</td>
                        <td className="num py-2 pl-3 text-right text-text2">
                          {formatTon(row.throughput)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>
          </>
        ) : (
          <Card>
            <EmptyState
              icon={<FlaskConical className="h-10 w-10 text-text3" strokeWidth={1.25} />}
              title="还没有运行实验"
              description="在左侧选好数据来源、规模、分布和算法，然后点「运行实验」。"
            />
          </Card>
        )}

        <Card
          title="规模实验"
          subtitle={`sizes = ${SCALING_SIZES.join(' / ')}，验证 O(n²) 和 O(n log n)`}
          action={
            <div className="flex items-center gap-2">
              <Segmented
                size="sm"
                className="w-[132px]"
                ariaLabel="规模实验坐标轴"
                value={scalingLog ? 'log' : 'linear'}
                onChange={(value) => setScalingLog(value === 'log')}
                options={[
                  { value: 'linear', label: '线性' },
                  { value: 'log', label: '对数' },
                ]}
              />
              <Button size="sm" loading={scaling.isPending} onClick={handleScaling}>
                一键规模实验
              </Button>
            </div>
          }
        >
          {scaling.data ? (
            <ScalingLine data={scaling.data} logScale={scalingLog} />
          ) : (
            <p className="py-10 text-center text-caption text-text3">
              点击「一键规模实验」，画出比较次数随 n 变化的曲线，并叠加理论参考线。
            </p>
          )}
        </Card>

        <Card title="知识卡" subtitle="复杂度对照与结论">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-line text-caption text-text3">
                  <th className="py-2 pr-3 font-normal">操作</th>
                  <th className="px-3 py-2 font-normal">最好</th>
                  <th className="px-3 py-2 font-normal">平均</th>
                  <th className="px-3 py-2 font-normal">最坏</th>
                  <th className="px-3 py-2 font-normal">空间</th>
                  <th className="py-2 pl-3 font-normal">稳定性</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line text-body">
                {COMPLEXITY_ROWS.map((row) => (
                  <tr key={row.name}>
                    <td className="py-2 pr-3 text-text1">{row.name}</td>
                    <td className="num px-3 py-2 text-text2">{row.best}</td>
                    <td className="num px-3 py-2 text-text2">{row.average}</td>
                    <td className="num px-3 py-2 text-text2">{row.worst}</td>
                    <td className="num px-3 py-2 text-text2">{row.space}</td>
                    <td className="py-2 pl-3 text-text2">{row.stable}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul className="mt-4 space-y-2">
            {CONCLUSIONS.map((conclusion) => (
              <li key={conclusion} className="flex gap-2 text-caption text-text2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                {conclusion}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}

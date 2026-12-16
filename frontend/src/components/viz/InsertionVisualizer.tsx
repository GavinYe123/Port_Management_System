/* frontend/src/components/viz/InsertionVisualizer.tsx */
/*
 * 有序直接插入的过程可视化（v2：两层顺序表）。
 * 严格按后端返回的 trace 逐步回放：
 *   compare → 新元素移到被比较方块正上方，被比较方块描边闪一下（true 橙 / false 青），气泡显示比较内容
 *   shift   → 被比较方块用 layout 动画向右平移一格，原位置留下虚线空位
 *   place   → 新元素用弹簧动画落入空位，溅起一圈涟漪
 * 如果这次录入新建了年份（yearCreated），先播一段前奏：年份标签滑入年份时间轴，
 * 显示「折半查找比较 k 次 → 插入年份索引第 p 位」，然后出现只有哨兵的空表，再接上原来的插入动画。
 * 父组件通过 key 重新挂载来重置播放状态。
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import type { InsertResult, TraceStep } from '@/api/types';
import { NumberTicker } from '@/components/ui/NumberTicker';
import { YearTimeline } from '@/components/year/YearTimeline';
import { cn } from '@/lib/cn';
import { abbreviateName, formatTonCompact } from '@/lib/format';
import { useAppStore, type SnapshotItem } from '@/store/useAppStore';
import { CELL_HEIGHT, CELL_WIDTH, ContainerCell } from './ContainerCell';
import { TracePlayer } from './TracePlayer';

const GAP = 8;
const PITCH = CELL_WIDTH + GAP;
const ELLIPSIS_WIDTH = 36;
const WINDOW_RADIUS = 4; // 插入位置左右各显示 4 个
const FLOAT_TOP = 44; // 新元素悬浮行
const CELL_TOP = 132; // 集装箱行
const STAGE_HEIGHT = CELL_TOP + CELL_HEIGHT + 8;
const PRELUDE_MS = 650;
const SPRING = { type: 'spring' as const, stiffness: 380, damping: 32 };

interface Cell {
  id: string;
  name: string;
  throughput: number;
}

interface Frame {
  /** 下标 = 位置；0 是哨兵 */
  cells: (Cell | null)[];
  hole: number;
  floatingAt: number;
  focus: number;
  comparisons: number;
  moves: number;
  placed: boolean;
  step: TraceStep | null;
}

interface Column {
  key: string;
  kind: 'sentinel' | 'cell' | 'ellipsis';
  position?: number;
  x: number;
  width: number;
}

const PSEUDOCODE = [
  { id: 1, code: 't = 折半查找年份索引(year);', comment: '// 没有就新建' },
  { id: 2, code: 'L = t.list;' },
  { id: 3, code: 'L.data[0] = e;', comment: '// 哨兵' },
  { id: 4, code: 'i = L.length;' },
  { id: 5, code: 'while (e 排在 data[i] 前面) {' },
  { id: 6, code: '    data[i+1] = data[i];', comment: '// 后移' },
  { id: 7, code: '    i--;' },
  { id: 8, code: '}' },
  { id: 9, code: 'data[i+1] = e;', comment: '// 落位' },
];

function buildColumns(focus: number, lastPosition: number) {
  const windowStart = Math.max(1, focus - WINDOW_RADIUS);
  const windowEnd = Math.min(lastPosition, focus + WINDOW_RADIUS);
  const columns: Column[] = [];
  let x = 0;

  columns.push({ key: 'sentinel', kind: 'sentinel', position: 0, x, width: CELL_WIDTH });
  x += PITCH;
  if (windowStart > 1) {
    columns.push({ key: 'ellipsis-left', kind: 'ellipsis', x, width: ELLIPSIS_WIDTH });
    x += ELLIPSIS_WIDTH + GAP;
  }
  for (let position = windowStart; position <= windowEnd; position += 1) {
    columns.push({ key: `cell-${position}`, kind: 'cell', position, x, width: CELL_WIDTH });
    x += PITCH;
  }
  if (windowEnd < lastPosition) {
    columns.push({ key: 'ellipsis-right', kind: 'ellipsis', x, width: ELLIPSIS_WIDTH });
    x += ELLIPSIS_WIDTH + GAP;
  }

  return { columns, width: x - GAP, windowStart, windowEnd };
}

function buildFrame(
  steps: TraceStep[],
  before: SnapshotItem[],
  element: Cell,
  stepIndex: number,
  finalCounts: { comparisons: number; moves: number },
): Frame {
  const total = before.length;
  const lastPosition = total + 1;
  const cells: (Cell | null)[] = new Array<Cell | null>(lastPosition + 1).fill(null);
  for (let position = 1; position <= total; position += 1) {
    cells[position] = {
      id: `el-${position}`,
      name: before[position - 1].name,
      throughput: before[position - 1].throughput,
    };
  }

  let hole = lastPosition;
  let floatingAt = lastPosition;
  let focus = lastPosition;
  let comparisons = 0;
  let moves = 0;
  let placed = false;
  let step: TraceStep | null = null;

  for (let k = 0; k < stepIndex; k += 1) {
    const current = steps[k];
    step = current;
    if (current.type === 'compare') {
      floatingAt = current.index;
      focus = current.index;
      comparisons += 1;
    } else if (current.type === 'shift') {
      cells[current.to] = cells[current.from];
      cells[current.from] = null;
      hole = current.from;
      floatingAt = current.from;
      focus = current.from;
      moves += 1;
    } else {
      cells[current.index] = element;
      hole = -1;
      focus = current.index;
      moves += 1;
      placed = true;
    }
  }

  const finished = stepIndex >= steps.length;
  return {
    cells,
    hole,
    floatingAt,
    focus,
    comparisons: finished ? finalCounts.comparisons : comparisons,
    moves: finished ? finalCounts.moves : moves,
    placed,
    step,
  };
}

function describeStep(
  step: TraceStep | null,
  stepIndex: number,
  total: number,
  prelude: boolean,
  result: InsertResult,
): string {
  if (prelude) {
    return result.yearCreated
      ? `先在年份索引里定位 ${result.year} 年：折半查找比较 ${result.yearLookupComparisons} 次，没有就新建一张空的年度表。`
      : `在年份索引里定位 ${result.year} 年：折半查找比较 ${result.yearLookupComparisons} 次。`;
  }
  if (stepIndex === 0) return '准备：把新元素放到 data[0] 作哨兵，从表尾开始往前比较。';
  if (!step) return '';
  if (step.type === 'compare') {
    if (step.index === 0) return `第 ${stepIndex} 步 · 与哨兵比较，循环自然结束。`;
    return step.result
      ? `第 ${stepIndex} 步 · 新元素应排在 #${step.index} 前面 → 继续后移。`
      : `第 ${stepIndex} 步 · 新元素不需要排在 #${step.index} 前面 → 停止比较。`;
  }
  if (step.type === 'shift')
    return `第 ${stepIndex} 步 · #${step.from} 的元素后移到 #${step.to}，留下空位。`;
  return `第 ${stepIndex} 步 · 新元素落位到 #${step.index}，插入完成（共 ${total} 步）。`;
}

function StatTile({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-control border border-line bg-white/[0.03] px-3 py-2">
      <p className="text-caption text-text3">{label}</p>
      <p className="num mt-1 text-[18px] font-semibold text-text1">{children}</p>
    </div>
  );
}

export interface InsertionVisualizerProps {
  result: InsertResult;
  /** 插入前该年度的顺序表（位置 1..n） */
  before: SnapshotItem[];
  /** 已有年份（升序），用于年份时间轴 */
  years: number[];
  /** 这次录入的年份在年份索引中的位置（1 起） */
  yearIndexPosition?: number;
  className?: string;
}

export function InsertionVisualizer({
  result,
  before,
  years,
  yearIndexPosition,
  className,
}: InsertionVisualizerProps) {
  const reducedMotion = useReducedMotion();
  const speed = useAppStore((state) => state.playbackSpeed);
  const setSpeed = useAppStore((state) => state.setPlaybackSpeed);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(!reducedMotion);
  const [preludeDone, setPreludeDone] = useState(!result.yearCreated || !!reducedMotion);
  const scrollRef = useRef<HTMLDivElement>(null);

  // 新年份：先播前奏，再进入插入动画
  useEffect(() => {
    if (!result.yearCreated || reducedMotion) {
      setPreludeDone(true);
      return;
    }
    setPreludeDone(false);
    setStep(0);
    const timer = window.setTimeout(() => setPreludeDone(true), PRELUDE_MS);
    return () => window.clearTimeout(timer);
  }, [result, reducedMotion]);

  const activeBefore = useMemo(() => (preludeDone ? before : []), [preludeDone, before]);
  const total = activeBefore.length;
  const lastPosition = total + 1;

  const element = useMemo<Cell>(
    () => ({ id: 'new', name: result.item.name, throughput: result.item.throughput }),
    [result.item.name, result.item.throughput],
  );

  // 轨迹被截断时补一个落位步骤，让动画能收尾
  const steps = useMemo<TraceStep[]>(
    () =>
      result.traceTruncated
        ? [...result.trace, { type: 'place', index: result.insertPosition }]
        : result.trace,
    [result.trace, result.traceTruncated, result.insertPosition],
  );

  const frame = useMemo(
    () =>
      buildFrame(steps, activeBefore, element, preludeDone ? step : 0, {
        comparisons: result.comparisons,
        moves: result.moves,
      }),
    [steps, activeBefore, element, step, preludeDone, result.comparisons, result.moves],
  );

  const { columns, width, windowStart, windowEnd } = useMemo(
    () => buildColumns(frame.focus, lastPosition),
    [frame.focus, lastPosition],
  );

  const xOf = useMemo(() => {
    const map = new Map<number, number>();
    for (const column of columns)
      if (column.position !== undefined) map.set(column.position, column.x);
    return (position: number) => map.get(position) ?? 0;
  }, [columns]);

  // 自动播放
  useEffect(() => {
    if (!playing || !preludeDone) return;
    if (step >= steps.length) {
      setPlaying(false);
      return;
    }
    const next = steps[step];
    const duration = (next.type === 'shift' ? 620 : 900) / speed;
    const timer = window.setTimeout(
      () => setStep((value) => Math.min(value + 1, steps.length)),
      duration,
    );
    return () => window.clearTimeout(timer);
  }, [playing, preludeDone, step, steps, speed]);

  // 让当前关注的位置保持在可视区域中央；哨兵要么完整显示，要么完全移出画面
  useEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    const maxScroll = container.scrollWidth - container.clientWidth;
    let target = xOf(frame.focus) + CELL_WIDTH / 2 - container.clientWidth / 2;
    target = Math.max(0, Math.min(target, maxScroll));
    if (target > 0 && target < PITCH) target = target < PITCH / 2 ? 0 : PITCH;
    container.scrollTo({ left: target, behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [frame.focus, xOf, reducedMotion]);

  const compareStep = frame.step?.type === 'compare' ? frame.step : null;
  const placedPosition = frame.placed ? result.insertPosition : null;
  const newElementX = xOf(frame.placed ? result.insertPosition : frame.floatingAt);

  const bubble = useMemo(() => {
    if (!compareStep) return null;
    if (compareStep.index === 0) {
      return {
        text: '与哨兵比较 ?',
        answer: compareStep.result ? '是' : '否',
        result: compareStep.result,
      };
    }
    const other = frame.cells[compareStep.index];
    if (!other) return null;
    if (element.throughput !== other.throughput) {
      const operator = element.throughput > other.throughput ? '>' : '<';
      return {
        text: `${formatTonCompact(element.throughput)} ${operator} ${formatTonCompact(other.throughput)} ?`,
        answer: compareStep.result ? '是' : '否',
        result: compareStep.result,
      };
    }
    return {
      text: `「${abbreviateName(element.name, 5)}」字节序 < 「${abbreviateName(other.name, 5)}」 ?`,
      answer: compareStep.result ? '是' : '否',
      result: compareStep.result,
    };
  }, [compareStep, frame.cells, element]);

  const activeLine = !preludeDone
    ? 1
    : frame.step === null
      ? 3
      : frame.step.type === 'compare'
        ? 5
        : frame.step.type === 'shift'
          ? 6
          : 9;

  const currentI =
    frame.step === null
      ? total
      : frame.step.type === 'compare'
        ? frame.step.index
        : frame.step.type === 'shift'
          ? frame.step.from - 1
          : frame.step.index - 1;

  const bubbleLeft = Math.min(
    Math.max(newElementX + CELL_WIDTH / 2, 110),
    Math.max(width - 110, 110),
  );

  return (
    <div className={cn('flex flex-col gap-4', className)}>
      {/* 年份时间轴：外层是按年份升序的索引 */}
      <YearTimeline
        years={years}
        current={result.year}
        pendingYear={result.yearCreated ? result.year : null}
        pendingPosition={yearIndexPosition ?? null}
        lookupComparisons={result.yearLookupComparisons}
      />

      {/* 舞台：元素多于 9 个时只显示插入位置附近的窗口 */}
      <div ref={scrollRef} className="overflow-x-auto pb-1">
        <div className="relative mx-auto" style={{ width, height: STAGE_HEIGHT }}>
          {/* 比较气泡 */}
          <AnimatePresence>
            {bubble ? (
              <div
                key={`bubble-anchor-${step}`}
                className="absolute -translate-x-1/2"
                style={{ left: bubbleLeft, top: 0 }}
              >
                <motion.div
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="whitespace-nowrap rounded-full border border-line-strong bg-[#0b1a2b]/95 px-3 py-1 text-caption text-text1 shadow-card"
                >
                  <span className="num">{bubble.text}</span>
                  <span
                    className={cn(
                      'ml-2 font-semibold',
                      bubble.result ? 'text-accent' : 'text-teal',
                    )}
                  >
                    {bubble.answer}
                  </span>
                </motion.div>
              </div>
            ) : null}
          </AnimatePresence>

          {/* 空位：放在方块下面，方块后移时从它上面滑过去 */}
          {frame.hole > 0 ? (
            <div className="absolute" style={{ left: xOf(frame.hole), top: CELL_TOP }}>
              <ContainerCell index={frame.hole} variant="empty" />
            </div>
          ) : null}

          {/* 哨兵、窗口内的方块和省略号 */}
          <AnimatePresence initial={false}>
            {columns.map((column) => {
              if (column.kind === 'sentinel') {
                return (
                  <div
                    key={column.key}
                    className="absolute"
                    style={{ left: column.x, top: CELL_TOP }}
                  >
                    <ContainerCell
                      index={0}
                      variant="sentinel"
                      tone={
                        compareStep?.index === 0 ? (compareStep.result ? 'true' : 'false') : 'none'
                      }
                    />
                  </div>
                );
              }
              if (column.kind === 'ellipsis') {
                return (
                  <div
                    key={column.key}
                    className="absolute flex items-center justify-center text-text3"
                    style={{
                      left: column.x,
                      top: CELL_TOP,
                      width: column.width,
                      height: CELL_HEIGHT,
                    }}
                  >
                    …
                  </div>
                );
              }
              const position = column.position as number;
              const cell = frame.cells[position];
              if (!cell) return null;
              const tone =
                compareStep?.index === position ? (compareStep.result ? 'true' : 'false') : 'none';
              return (
                <motion.div
                  key={cell.id}
                  layout
                  transition={SPRING}
                  className="absolute"
                  style={{ left: column.x, top: CELL_TOP }}
                >
                  <ContainerCell
                    index={position}
                    name={cell.name}
                    throughput={cell.throughput}
                    tone={tone}
                  />
                </motion.div>
              );
            })}
          </AnimatePresence>

          {/* 新元素：悬浮 → 落位（前奏期间还不出现） */}
          {preludeDone ? (
            <motion.div
              key="new"
              layout
              transition={SPRING}
              className="absolute z-10"
              style={{ left: newElementX, top: frame.placed ? CELL_TOP : FLOAT_TOP }}
            >
              <ContainerCell
                index={frame.placed ? result.insertPosition : frame.floatingAt}
                name={element.name}
                throughput={element.throughput}
                variant="floating"
              />
            </motion.div>
          ) : null}

          {/* 落位涟漪 */}
          <AnimatePresence>
            {placedPosition !== null ? (
              <motion.div
                key={`ripple-${placedPosition}`}
                className="pointer-events-none absolute rounded-[12px] border border-accent/60"
                style={{
                  left: xOf(placedPosition) - 6,
                  top: CELL_TOP - 6,
                  width: CELL_WIDTH + 12,
                  height: CELL_HEIGHT + 12,
                }}
                initial={{ opacity: 0.7, scale: 0.85 }}
                animate={{ opacity: 0, scale: 1.35 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.9, ease: 'easeOut' }}
              />
            ) : null}
          </AnimatePresence>
        </div>
      </div>

      {/* 缩略刻度条：当前窗口在整张表中的位置 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-caption text-text3">
          <span className="num">
            窗口 #{windowStart} – #{windowEnd}
          </span>
          <span className="num">插入后表长 {lastPosition}</span>
        </div>
        <div className="relative h-1.5 w-full rounded-full bg-white/[0.06]">
          <div
            className="absolute inset-y-0 rounded-full bg-sky/40"
            style={{
              left: `${((windowStart - 1) / lastPosition) * 100}%`,
              width: `${((windowEnd - windowStart + 1) / lastPosition) * 100}%`,
            }}
          />
          {placedPosition !== null ? (
            <div
              className="absolute -top-1 h-3.5 w-[2px] rounded-full bg-accent"
              style={{ left: `${((placedPosition - 0.5) / lastPosition) * 100}%` }}
              title={`插入位置 #${placedPosition}`}
            />
          ) : null}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className={cn('space-y-3', !preludeDone && 'pointer-events-none opacity-40')}>
          <TracePlayer
            step={preludeDone ? step : 0}
            total={steps.length}
            playing={playing}
            onToggle={() => {
              if (step >= steps.length) setStep(0);
              setPlaying((value) => !value);
            }}
            onPrev={() => {
              setPlaying(false);
              setStep((value) => Math.max(0, value - 1));
            }}
            onNext={() => {
              setPlaying(false);
              setStep((value) => Math.min(steps.length, value + 1));
            }}
            onReplay={() => {
              setStep(0);
              setPlaying(true);
            }}
            speed={speed}
            onSpeedChange={setSpeed}
            onSeek={(value) => {
              setPlaying(false);
              setStep(value);
            }}
          />

          <p className="min-h-[20px] text-caption text-text2">
            {describeStep(frame.step, step, steps.length, !preludeDone, result)}
          </p>

          {result.traceTruncated ? (
            <p className="text-caption text-accent">轨迹过长，只演示前 400 步。</p>
          ) : null}
        </div>

        {/* 实时计数 + 伪代码 */}
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <StatTile label="比较次数">
              <NumberTicker value={frame.comparisons} duration={0.35} />
            </StatTile>
            <StatTile label="移动次数">
              <NumberTicker value={frame.moves} duration={0.35} />
            </StatTile>
            <StatTile label="插入位置">
              {frame.placed ? `#${result.insertPosition}` : '待定'}
            </StatTile>
          </div>

          <div className="overflow-x-auto rounded-card border border-line bg-[#07121f] p-3">
            <div className="mb-2 flex items-center justify-between text-caption text-text3">
              <span>两层顺序表 · 有序直接插入</span>
              <span className="num">i = {currentI}</span>
            </div>
            <div className="font-mono text-[12px] leading-6">
              {PSEUDOCODE.map((line) => (
                <div
                  key={line.id}
                  className={cn(
                    'flex gap-3 whitespace-pre rounded px-2 transition-colors',
                    activeLine === line.id ? 'bg-accent/12 text-accent' : 'text-text2',
                  )}
                >
                  <span className="w-3 select-none text-right text-text3">{line.id}</span>
                  <span>{line.code}</span>
                  {line.comment ? <span className="text-text3">{line.comment}</span> : null}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* frontend/src/components/terminal/TerminalForm.tsx */
import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertTriangle, PackagePlus, Sparkles } from 'lucide-react';
import { useSuggest, useTerminals } from '@/api/hooks';
import type { InsertReq } from '@/api/types';
import { GrowthTag } from '@/components/terminal/GrowthTag';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { YearInput } from '@/components/year/YearInput';
import { cn } from '@/lib/cn';
import { formatTon } from '@/lib/format';
import { checkName, checkVolume, checkYear } from '@/lib/validation';

export interface TerminalFormProps {
  onSubmit: (input: InsertReq) => void;
  /** 已有年份（升序） */
  years: number[];
  /** 默认年份（全局选中的年份） */
  defaultYear: number | null;
  submitting?: boolean;
  /** 后端返回 409 时显示在名称框下面 */
  nameError?: string | null;
  /** 变化时清空名称和吞吐量（年份保留，方便连续录入） */
  resetToken?: number;
  yearInputRef?: React.RefObject<HTMLInputElement>;
  className?: string;
}

/** 按年份录入表单：年份 → 码头名称（跨年份联想）→ 吞吐量，实时显示上一年记录和预计同比。 */
export function TerminalForm({
  onSubmit,
  years,
  defaultYear,
  submitting = false,
  nameError,
  resetToken = 0,
  yearInputRef,
  className,
}: TerminalFormProps) {
  const navigate = useNavigate();
  const [year, setYear] = useState(defaultYear === null ? '' : String(defaultYear));
  const [name, setName] = useState('');
  const [throughput, setThroughput] = useState('');
  const [touched, setTouched] = useState<{ name?: boolean; throughput?: boolean }>({});
  const [submitted, setSubmitted] = useState(false);
  const [debouncedName, setDebouncedName] = useState('');
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const nameWrapRef = useRef<HTMLDivElement>(null);

  // 全局年份变化时跟着变
  useEffect(() => {
    if (defaultYear !== null) setYear(String(defaultYear));
  }, [defaultYear]);

  useEffect(() => {
    setName('');
    setThroughput('');
    setTouched({});
    setSubmitted(false);
  }, [resetToken]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedName(name), 200);
    return () => window.clearTimeout(timer);
  }, [name]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (nameWrapRef.current && !nameWrapRef.current.contains(event.target as Node))
        setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  // 名称联想：跨所有年份，避免同一个码头在不同年份写成不同的名字
  const { data: suggestions } = useSuggest(debouncedName);
  const items = useMemo(() => suggestions?.items ?? [], [suggestions]);

  const yearCheck = checkYear(year);
  const nameCheck = checkName(name);
  const throughputCheck = checkVolume(throughput, true);

  const yearValue = yearCheck.ok ? Number(yearCheck.value) : null;
  const yearExists = yearValue !== null && years.includes(yearValue);
  const prevExists = yearValue !== null && years.includes(yearValue - 1);
  const currentYear = useTerminals(yearExists ? yearValue : null);
  const prevYear = useTerminals(prevExists ? (yearValue as number) - 1 : null);

  const normalizedName = nameCheck.ok ? nameCheck.value : null;
  const duplicate =
    yearExists &&
    normalizedName !== null &&
    (currentYear.data?.items ?? []).some((item) => item.name === normalizedName);
  const prevRecord =
    prevExists && normalizedName !== null
      ? (prevYear.data?.items ?? []).find((item) => item.name === normalizedName)
      : undefined;
  const knownElsewhere = items.find((item) => item.name === normalizedName);

  const throughputValue =
    throughputCheck.ok && throughputCheck.value ? Number(throughputCheck.value) : null;
  const expectedGrowth =
    prevRecord && prevRecord.throughput > 0 && throughputValue !== null
      ? (throughputValue - prevRecord.throughput) / prevRecord.throughput
      : null;

  const isNewYear = yearValue !== null && !yearExists;
  const showNameError = (touched.name || submitted) && !nameCheck.ok;
  const showThroughputError = (touched.throughput || submitted) && !throughputCheck.ok;
  const showYearError = submitted && !yearCheck.ok;
  const ready = yearCheck.ok && nameCheck.ok && throughputCheck.ok;

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (!ready || duplicate || yearValue === null || normalizedName === null) return;
    onSubmit({ year: yearValue, name: normalizedName, throughput: Number(throughputCheck.value) });
  };

  const handleNameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex((index) => Math.min(items.length - 1, index + 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(-1, index - 1));
    } else if (event.key === 'Enter' && open && activeIndex >= 0 && items[activeIndex]) {
      event.preventDefault();
      setName(items[activeIndex].name);
      setOpen(false);
      setActiveIndex(-1);
    } else if (event.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  return (
    <form onSubmit={handleSubmit} noValidate className={cn('space-y-4', className)}>
      <YearInput
        inputRef={yearInputRef}
        value={year}
        onChange={setYear}
        years={years}
        isNewYear={isNewYear}
        error={showYearError ? yearCheck.error : undefined}
      />

      <div ref={nameWrapRef} className="relative">
        <Input
          label="码头名称"
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setOpen(true);
            setActiveIndex(-1);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTouched((state) => ({ ...state, name: true }))}
          onKeyDown={handleNameKeyDown}
          placeholder="例如：青岛港·前湾码头"
          autoComplete="off"
          aria-expanded={open && items.length > 0}
          aria-controls="terminal-name-suggestions"
          error={showNameError ? nameCheck.error : (nameError ?? undefined)}
          hint={
            !showNameError && !nameError
              ? (nameCheck.note ?? '1–63 字节，不能包含逗号或引号')
              : undefined
          }
        />
        {open && items.length > 0 ? (
          <ul
            id="terminal-name-suggestions"
            role="listbox"
            className="absolute left-0 right-0 top-[68px] z-20 max-h-56 overflow-y-auto rounded-control border border-line-strong bg-[#0b1a2b] p-1 shadow-card"
          >
            {items.map((item, index) => (
              <li key={item.name} role="option" aria-selected={index === activeIndex}>
                <button
                  type="button"
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => {
                    setName(item.name);
                    setOpen(false);
                    setActiveIndex(-1);
                  }}
                  className={cn(
                    'flex w-full items-center gap-2 rounded px-2.5 py-1.5 text-left transition-colors',
                    index === activeIndex && 'bg-surface-hover',
                  )}
                >
                  <span className="min-w-0 flex-1 truncate text-body text-text1">{item.name}</span>
                  <span className="num shrink-0 text-caption text-text3">
                    {item.year} 年 · 第 {item.rank} 名
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      <Input
        label="吞吐量（吨）"
        mono
        inputMode="numeric"
        value={throughput}
        onChange={(event) => setThroughput(event.target.value)}
        onBlur={() => setTouched((state) => ({ ...state, throughput: true }))}
        placeholder="例如：30500000"
        autoComplete="off"
        error={showThroughputError ? throughputCheck.error : undefined}
        hint={
          !showThroughputError
            ? throughputValue !== null
              ? `= ${formatTon(throughputValue)}`
              : '非负整数，单位：吨'
            : undefined
        }
      />

      {/* 实时提示卡：名称和年份都填好后显示 */}
      {yearCheck.ok && nameCheck.ok ? (
        <div
          className={cn(
            'rounded-control border px-3 py-2.5 text-caption',
            duplicate
              ? 'border-accent/40 bg-accent/10 text-text1'
              : 'border-line bg-white/[0.03] text-text2',
          )}
        >
          {duplicate ? (
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-accent" strokeWidth={1.75} />
              <div>
                <p className="text-accent">该码头 {yearValue} 年数据已存在</p>
                <button
                  type="button"
                  onClick={() => navigate('/ranking')}
                  className="mt-1 underline decoration-dotted underline-offset-2 transition-colors hover:text-text1"
                >
                  去榜单编辑
                </button>
              </div>
            </div>
          ) : prevRecord ? (
            <div className="space-y-1">
              <p className="num">
                {yearValue! - 1} 年：{formatTon(prevRecord.throughput)} · 第 {prevRecord.rank} 名
              </p>
              {expectedGrowth !== null ? (
                <p className="flex items-center gap-1.5">
                  预计同比增长 <GrowthTag rate={expectedGrowth} />
                </p>
              ) : null}
            </div>
          ) : knownElsewhere ? (
            <p className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-teal" strokeWidth={1.75} />
              该码头在 {knownElsewhere.year} 年有记录，{yearValue} 年是第一次录入
            </p>
          ) : (
            <p className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-teal" strokeWidth={1.75} />
              新码头，首次录入
            </p>
          )}
        </div>
      ) : null}

      <Button
        type="submit"
        variant="primary"
        size="lg"
        className="w-full"
        loading={submitting}
        disabled={duplicate}
        leftIcon={<PackagePlus className="h-4 w-4" strokeWidth={1.75} />}
      >
        插入到 {yearCheck.ok ? `${yearValue} 年度` : '年度'}顺序表
      </Button>

      <p className="text-caption text-text3">
        提交后右侧会逐步演示「折半查找年份 → 哨兵 + 后移 + 落位」的两层顺序表插入过程。
      </p>
    </form>
  );
}

/* frontend/src/components/year/YearInput.tsx */
/* 录入表单里的年份组合输入框：下拉列已有年份（倒序），也可以直接输入四位年份；不存在的年份显示"新年份"徽章。 */
import { useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';
import { Badge } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Input';
import { cn } from '@/lib/cn';
import { YEAR_MAX, YEAR_MIN } from '@/lib/algorithms';

export interface YearInputProps {
  value: string;
  onChange: (value: string) => void;
  /** 已有年份（升序） */
  years: number[];
  /** 输入的年份合法且还不存在 */
  isNewYear: boolean;
  error?: string;
  inputRef?: React.RefObject<HTMLInputElement>;
}

export function YearInput({ value, onChange, years, isNewYear, error, inputRef }: YearInputProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const sorted = [...years].sort((a, b) => b - a);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node))
        setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <Input
        ref={inputRef}
        label="年份"
        mono
        inputMode="numeric"
        maxLength={4}
        value={value}
        onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 4))}
        onFocus={() => setOpen(true)}
        placeholder="例如：2025"
        autoComplete="off"
        error={error}
        hint={error ? undefined : `${YEAR_MIN}–${YEAR_MAX}，可以直接输入新的年份`}
        leftIcon={<Calendar className="h-4 w-4" strokeWidth={1.75} />}
        rightSlot={
          isNewYear ? (
            <Badge tone="teal" className="mr-1">
              新年份
            </Badge>
          ) : undefined
        }
      />

      {open && sorted.length > 0 ? (
        <ul
          role="listbox"
          aria-label="已有年份"
          className="absolute left-0 right-0 top-[68px] z-20 max-h-48 overflow-y-auto rounded-control border border-line-strong bg-[#0b1a2b] p-1 shadow-card"
        >
          {sorted.map((year) => (
            <li key={year}>
              <button
                type="button"
                role="option"
                aria-selected={String(year) === value}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange(String(year));
                  setOpen(false);
                }}
                className={cn(
                  'num flex w-full items-center justify-between rounded px-2.5 py-1.5 text-left text-body transition-colors',
                  String(year) === value
                    ? 'bg-accent/10 text-accent'
                    : 'text-text2 hover:bg-surface-hover',
                )}
              >
                {year}
                {String(year) === value ? <span className="text-caption">当前</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

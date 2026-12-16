/* frontend/src/components/ui/Slider.tsx */
import { useId, type CSSProperties } from 'react';
import { cn } from '@/lib/cn';

export interface SliderProps {
  value: number;
  min: number;
  max: number;
  step?: number;
  /** log：对数刻度（用于规模 n：10 – 20000） */
  scale?: 'linear' | 'log';
  onChange: (value: number) => void;
  label?: string;
  valueLabel?: React.ReactNode;
  hint?: React.ReactNode;
  disabled?: boolean;
  id?: string;
  className?: string;
}

const LOG_STEPS = 1000;

export function Slider({
  value,
  min,
  max,
  step = 1,
  scale = 'linear',
  onChange,
  label,
  valueLabel,
  hint,
  disabled,
  id,
  className,
}: SliderProps) {
  const reactId = useId();
  const sliderId = id ?? reactId;

  const toSlider = (v: number) =>
    scale === 'log' ? Math.round((Math.log(v / min) / Math.log(max / min)) * LOG_STEPS) : v;
  const fromSlider = (s: number) =>
    scale === 'log' ? Math.round(min * Math.pow(max / min, s / LOG_STEPS)) : s;

  const sliderMin = scale === 'log' ? 0 : min;
  const sliderMax = scale === 'log' ? LOG_STEPS : max;
  const sliderValue = toSlider(value);
  const progress = ((sliderValue - sliderMin) / (sliderMax - sliderMin)) * 100;

  return (
    <div className={cn('w-full', className)}>
      {label ? (
        <div className="mb-1 flex items-baseline justify-between gap-2">
          <label htmlFor={sliderId} className="text-caption text-text2">
            {label}
          </label>
          <span className="num text-caption text-text1">{valueLabel ?? value}</span>
        </div>
      ) : null}
      <input
        id={sliderId}
        type="range"
        className="pr-range"
        min={sliderMin}
        max={sliderMax}
        step={scale === 'log' ? 1 : step}
        value={sliderValue}
        disabled={disabled}
        style={{ '--range-progress': `${progress}%` } as CSSProperties}
        onChange={(event) => onChange(fromSlider(Number(event.target.value)))}
      />
      {hint ? <p className="mt-1 text-caption text-text3">{hint}</p> : null}
    </div>
  );
}

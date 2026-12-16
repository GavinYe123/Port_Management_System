/* frontend/src/components/ui/NumberTicker.tsx */
import { useEffect, useState } from 'react';
import { animate, useMotionValue, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/cn';

export interface NumberTickerProps {
  value: number;
  decimals?: number;
  /** 自定义格式化（例如吨 → 万吨） */
  format?: (value: number) => string;
  duration?: number;
  className?: string;
}

/** 数字滚动：数值变化时从旧值缓动到新值；系统开启"减少动态效果"时直接显示。 */
export function NumberTicker({
  value,
  decimals = 0,
  format,
  duration = 0.9,
  className,
}: NumberTickerProps) {
  const reduced = useReducedMotion();
  const motionValue = useMotionValue(value);
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    if (reduced) {
      motionValue.set(value);
      setDisplay(value);
      return;
    }
    const controls = animate(motionValue, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (latest) => setDisplay(latest),
    });
    return () => controls.stop();
  }, [value, reduced, duration, motionValue]);

  return (
    <span className={cn('num', className)}>
      {format ? format(display) : display.toFixed(decimals)}
    </span>
  );
}

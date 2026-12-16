/* frontend/src/components/ui/Tooltip.tsx */
import { useCallback, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { cn } from '@/lib/cn';

export interface TooltipProps {
  content: ReactNode;
  children: ReactNode;
  side?: 'top' | 'bottom';
  /** 让触发区域可聚焦（用于 ⓘ 这类纯图标） */
  focusable?: boolean;
  className?: string;
}

/** 轻量 Tooltip：悬停或聚焦时显示，内容渲染到 body，避免被卡片裁剪。 */
export function Tooltip({
  content,
  children,
  side = 'top',
  focusable = false,
  className,
}: TooltipProps) {
  const triggerRef = useRef<HTMLSpanElement>(null);
  const [position, setPosition] = useState<{ x: number; y: number } | null>(null);

  const show = useCallback(() => {
    const element = triggerRef.current;
    if (!element) return;
    const rect = element.getBoundingClientRect();
    setPosition({
      x: rect.left + rect.width / 2,
      y: side === 'top' ? rect.top - 8 : rect.bottom + 8,
    });
  }, [side]);

  const hide = useCallback(() => setPosition(null), []);

  return (
    <>
      <span
        ref={triggerRef}
        tabIndex={focusable ? 0 : undefined}
        className={cn('inline-flex', focusable && 'cursor-help rounded-sm', className)}
        onMouseEnter={show}
        onMouseLeave={hide}
        onFocus={show}
        onBlur={hide}
      >
        {children}
      </span>
      {position
        ? createPortal(
            <div
              role="tooltip"
              style={{
                left: position.x,
                top: position.y,
                transform: side === 'top' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
              }}
              className="pointer-events-none fixed z-[100] max-w-xs rounded-control border border-line-strong bg-[#0b1a2b]/95 px-2.5 py-1.5 text-caption text-text1 shadow-card backdrop-blur-md"
            >
              {content}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

/* frontend/src/components/ui/Card.tsx */
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface CardProps {
  children: ReactNode;
  className?: string;
  title?: ReactNode;
  subtitle?: ReactNode;
  action?: ReactNode;
  icon?: ReactNode;
  bodyClassName?: string;
}

/** 毛玻璃卡片：16px 圆角、1px 细描边、内嵌高光 + 大范围柔和阴影。 */
export function Card({
  children,
  className,
  title,
  subtitle,
  action,
  icon,
  bodyClassName,
}: CardProps) {
  const hasHeader = title !== undefined || action !== undefined;
  return (
    <section className={cn('glass min-w-0', className)}>
      {hasHeader ? (
        <header className="flex items-start justify-between gap-3 px-5 pt-5">
          <div className="min-w-0">
            <h2 className="flex items-center gap-2 text-card-title text-text1">
              {icon}
              <span className="truncate">{title}</span>
            </h2>
            {subtitle ? <p className="mt-1 text-caption text-text3">{subtitle}</p> : null}
          </div>
          {action ? <div className="shrink-0">{action}</div> : null}
        </header>
      ) : null}
      <div className={cn('px-5 pb-5', hasHeader ? 'pt-4' : 'pt-5', bodyClassName)}>{children}</div>
    </section>
  );
}

/* frontend/src/components/ui/Skeleton.tsx */
import { cn } from '@/lib/cn';

export interface SkeletonProps {
  className?: string;
}

/** 骨架屏：形状和真实内容一致，用微光扫过代替转圈。 */
export function Skeleton({ className }: SkeletonProps) {
  return (
    <div
      aria-hidden
      className={cn('animate-shimmer rounded-control', className)}
      style={{
        backgroundImage:
          'linear-gradient(90deg, rgb(255 255 255 / 0.03), rgb(255 255 255 / 0.09), rgb(255 255 255 / 0.03))',
        backgroundSize: '200% 100%',
      }}
    />
  );
}

/** 页面级骨架：按需加载页面时显示，形状接近常见的"卡片 + 图表"布局。 */
export function PageSkeleton() {
  return (
    <div className="space-y-5">
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <Skeleton key={index} className="h-28 w-full rounded-card" />
        ))}
      </div>
      <Skeleton className="h-[360px] w-full rounded-card" />
    </div>
  );
}

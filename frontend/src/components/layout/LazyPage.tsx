/* frontend/src/components/layout/LazyPage.tsx */
import { Suspense, type ReactNode } from 'react';
import { PageSkeleton } from '@/components/ui/Skeleton';

/** 按需加载的页面：加载期间显示页面级骨架屏。 */
export function LazyPage({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageSkeleton />}>{children}</Suspense>;
}

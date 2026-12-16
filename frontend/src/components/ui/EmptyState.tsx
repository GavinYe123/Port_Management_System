/* frontend/src/components/ui/EmptyState.tsx */
import type { ReactNode } from 'react';
import { PackagePlus, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { cn } from '@/lib/cn';

/** 线条风格的小货轮。 */
export function CargoShipIllustration({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 160 96"
      fill="none"
      aria-hidden
      className={cn('h-24 w-auto text-text3', className)}
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* 船体 */}
      <path d="M14 62h132l-12 18H26L14 62Z" />
      {/* 集装箱 */}
      <rect x="34" y="44" width="22" height="18" />
      <rect x="58" y="44" width="22" height="18" />
      <rect x="82" y="44" width="22" height="18" />
      <rect x="58" y="26" width="22" height="18" />
      {/* 驾驶台与烟囱 */}
      <path d="M112 62V38h18v24" />
      <path d="M118 47h6" />
      <path d="M123 38v-8h4v8" />
      {/* 水线 */}
      <path
        d="M6 90c8-4 16-4 24 0s16 4 24 0 16-4 24 0 16 4 24 0 16-4 24 0"
        className="text-sky/50"
      />
    </svg>
  );
}

export interface EmptyStateProps {
  title: string;
  description?: ReactNode;
  icon?: ReactNode;
  actions?: ReactNode;
  className?: string;
}

export function EmptyState({ title, description, icon, actions, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        'flex flex-col items-center justify-center gap-3 px-6 py-12 text-center',
        className,
      )}
    >
      {icon ?? <CargoShipIllustration />}
      <h3 className="text-card-title text-text1">{title}</h3>
      {description ? <p className="max-w-sm text-caption text-text2">{description}</p> : null}
      {actions ? <div className="mt-2 flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

/** 全站通用的"还没有任何年份"空状态：引导载入示例数据或录入第一条年度数据。 */
export function NoYearsState({
  onSeed,
  onEntry,
  seeding,
}: {
  onSeed: () => void;
  onEntry: () => void;
  seeding?: boolean;
}) {
  return (
    <EmptyState
      title="还没有任何年份的数据"
      description="每条记录是「年份 + 码头名称 + 吞吐量」。载入 5 个年份的示例数据，或者直接录入第一条年度数据。"
      actions={
        <>
          <Button
            variant="primary"
            loading={seeding}
            leftIcon={<Sparkles className="h-4 w-4" strokeWidth={1.75} />}
            onClick={onSeed}
          >
            载入示例数据
          </Button>
          <Button
            leftIcon={<PackagePlus className="h-4 w-4" strokeWidth={1.75} />}
            onClick={onEntry}
          >
            录入第一条年度数据
          </Button>
        </>
      }
    />
  );
}

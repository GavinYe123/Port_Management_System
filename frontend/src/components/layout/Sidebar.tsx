/* frontend/src/components/layout/Sidebar.tsx */
import { NavLink } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Anchor,
  FlaskConical,
  LayoutDashboard,
  PackagePlus,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  TrendingUp,
  Trophy,
  X,
} from 'lucide-react';
import { useTerminals } from '@/api/hooks';
import { Tooltip } from '@/components/ui/Tooltip';
import { cn } from '@/lib/cn';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { useResolvedYear } from '@/lib/useYear';
import { useAppStore } from '@/store/useAppStore';

export const NAV_ITEMS = [
  { to: '/', label: '总览', icon: LayoutDashboard, end: true },
  { to: '/entry', label: '数据录入', icon: PackagePlus, end: false },
  { to: '/ranking', label: '排名榜单', icon: Trophy, end: false },
  { to: '/query', label: '码头查询', icon: Search, end: false },
  { to: '/lab', label: '算法实验室', icon: FlaskConical, end: false },
  { to: '/growth', label: '增长榜', icon: TrendingUp, end: false },
] as const;

interface SidebarContentProps {
  collapsed: boolean;
  idPrefix: string;
  onNavigate?: () => void;
  onToggleCollapse?: () => void;
  onCloseMobile?: () => void;
}

function SidebarContent({
  collapsed,
  idPrefix,
  onNavigate,
  onToggleCollapse,
  onCloseMobile,
}: SidebarContentProps) {
  const { year, years } = useResolvedYear();
  const { data } = useTerminals(year);
  const capacity = useAppStore((state) => state.connection.capacity);
  const replayIntro = useAppStore((state) => state.replayIntro);
  const total = data?.total ?? 0;
  const ratio = capacity > 0 ? Math.min(1, total / capacity) : 0;

  return (
    <div className="flex h-full flex-col">
      {/* Logo：点击可以重播入场动画 */}
      <div
        className={cn(
          'flex h-16 shrink-0 items-center gap-3 border-b border-line px-4',
          collapsed && 'justify-center px-0',
        )}
      >
        <button
          type="button"
          onClick={replayIntro}
          aria-label="重播入场动画"
          title="重播入场动画"
          className="group flex min-w-0 items-center gap-3 rounded-control text-left"
        >
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-control border border-accent/45 bg-accent/12 text-accent shadow-[0_0_22px_-6px_rgb(var(--accent-rgb)/0.75)] transition-transform duration-200 group-hover:scale-105">
            <Anchor className="h-4 w-4" strokeWidth={1.75} />
          </span>
          {!collapsed ? (
            <span className="min-w-0">
              <span className="block truncate text-[15px] font-semibold tracking-tight text-text1">
                Port<span className="text-gradient-accent">Rank</span>
              </span>
              <span className="block truncate text-caption text-text3">港口吞吐量统计与排名</span>
            </span>
          ) : null}
        </button>
        {onToggleCollapse && !collapsed ? (
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="收起侧栏"
            className="ml-auto rounded-control p-1.5 text-text3 transition-colors hover:bg-surface-hover hover:text-text1"
          >
            <PanelLeftClose className="h-4 w-4" strokeWidth={1.75} />
          </button>
        ) : null}
        {onCloseMobile ? (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="关闭导航"
            className="ml-auto rounded-control p-1.5 text-text3 transition-colors hover:bg-surface-hover hover:text-text1"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        ) : null}
      </div>

      {collapsed && onToggleCollapse ? (
        <div className="flex justify-center pt-3">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label="展开侧栏"
            className="rounded-control p-1.5 text-text3 transition-colors hover:bg-surface-hover hover:text-text1"
          >
            <PanelLeftOpen className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      ) : null}

      {/* 导航 */}
      <nav aria-label="主导航" className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'group relative flex items-center gap-3 rounded-control px-3 py-2.5 text-body transition-colors',
                  isActive ? 'text-text1' : 'text-text2 hover:bg-surface-hover hover:text-text1',
                  collapsed && 'justify-center px-0',
                )
              }
            >
              {({ isActive }) => (
                <>
                  {isActive ? (
                    <>
                      <motion.span
                        layoutId={`${idPrefix}-bg`}
                        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                        className="absolute inset-0 rounded-control bg-gradient-to-r from-accent/16 via-accent/6 to-transparent"
                      />
                      <motion.span
                        layoutId={`${idPrefix}-indicator`}
                        transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                        className="absolute bottom-1.5 left-0 top-1.5 w-[2px] rounded-r bg-accent"
                      />
                    </>
                  ) : null}
                  <Icon
                    className={cn(
                      'relative h-[18px] w-[18px] shrink-0',
                      isActive ? 'text-accent' : 'text-text3 group-hover:text-text2',
                    )}
                    strokeWidth={1.75}
                  />
                  {!collapsed ? <span className="relative truncate">{item.label}</span> : null}
                </>
              )}
            </NavLink>
          );
        })}
      </nav>

      {/* 当前年度的顺序表容量 */}
      <div className="shrink-0 border-t border-line p-4">
        {collapsed ? (
          <Tooltip
            content={`${year === null ? '暂无年份' : `${year} 年度`} · ${total} / ${capacity}`}
            side="top"
          >
            <div className="num mx-auto flex h-9 w-9 items-center justify-center rounded-control border border-line text-caption text-text2">
              {total}
            </div>
          </Tooltip>
        ) : (
          <div>
            <div className="flex items-baseline justify-between text-caption">
              <span className="truncate text-text3">
                {year === null ? '顺序表容量' : `${year} 年度容量`}
              </span>
              <span className="num text-text1">
                {total} / {capacity}
              </span>
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/[0.06]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-teal to-sky transition-[width] duration-500"
                style={{ width: `${ratio * 100}%` }}
              />
            </div>
            <p className="num mt-2 text-caption text-text3">共 {years.length} 个年份</p>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * 左侧边栏：≥1280px 展开 248px；768–1279px 默认收起成 72px 图标栏；
 * < 768px 变成抽屉。
 */
export function Sidebar() {
  const isWide = useMediaQuery('(min-width: 1280px)');
  const isMobile = !useMediaQuery('(min-width: 768px)');
  const collapsedPreference = useAppStore((state) => state.sidebarCollapsed);
  const setCollapsedPreference = useAppStore((state) => state.setSidebarCollapsed);
  const mobileNavOpen = useAppStore((state) => state.mobileNavOpen);
  const setMobileNavOpen = useAppStore((state) => state.setMobileNavOpen);

  const collapsed = collapsedPreference ?? !isWide;

  return (
    <>
      {!isMobile ? (
        <aside
          className={cn(
            'sticky top-0 z-30 h-screen shrink-0 border-r border-line bg-bg0/60 backdrop-blur-xl transition-[width] duration-200',
            collapsed ? 'w-[72px]' : 'w-[248px]',
          )}
        >
          <SidebarContent
            collapsed={collapsed}
            idPrefix="sidebar-desktop"
            onToggleCollapse={() => setCollapsedPreference(!collapsed)}
          />
        </aside>
      ) : null}

      <AnimatePresence>
        {isMobile && mobileNavOpen ? (
          <div className="fixed inset-0 z-50">
            <motion.div
              className="absolute inset-0 bg-bg0/70 backdrop-blur-sm"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              onClick={() => setMobileNavOpen(false)}
            />
            <motion.aside
              className="relative z-10 h-full w-[264px] border-r border-line bg-[#081523]"
              initial={{ x: -280 }}
              animate={{ x: 0 }}
              exit={{ x: -280 }}
              transition={{ type: 'spring', stiffness: 380, damping: 36 }}
            >
              <SidebarContent
                collapsed={false}
                idPrefix="sidebar-mobile"
                onNavigate={() => setMobileNavOpen(false)}
                onCloseMobile={() => setMobileNavOpen(false)}
              />
            </motion.aside>
          </div>
        ) : null}
      </AnimatePresence>
    </>
  );
}

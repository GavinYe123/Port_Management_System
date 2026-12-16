/* frontend/src/components/layout/Topbar.tsx */
import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { ChevronRight, Database, Loader2, Menu, Search, Sparkles, Trash2 } from 'lucide-react';
import { BACKEND_ORIGIN, recheckConnection } from '@/api/client';
import { describeApiError } from '@/api/errors';
import { useReset, useSeed } from '@/api/hooks';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { YearSwitcher } from '@/components/year/YearSwitcher';
import { cn } from '@/lib/cn';
import { pageMetaFor, pageTitleFor } from '@/lib/routes';
import { useResolvedYear } from '@/lib/useYear';
import { useAppStore } from '@/store/useAppStore';

function backendPort(): string {
  try {
    const url = new URL(BACKEND_ORIGIN);
    if (url.port) return url.port;
    return url.protocol === 'https:' ? '443' : '80';
  } catch {
    return '8080';
  }
}

/** 连接状态胶囊：点击重新检测。 */
function ConnectionCapsule() {
  const connection = useAppStore((state) => state.connection);
  const [busy, setBusy] = useState(false);

  const handleClick = async () => {
    setBusy(true);
    try {
      await recheckConnection();
    } finally {
      setBusy(false);
    }
  };

  const checking = busy || connection.probing || connection.mode === 'checking';
  const backend = connection.mode === 'backend';

  return (
    <button
      type="button"
      onClick={handleClick}
      aria-label="重新检测后端连接"
      title="点击重新检测"
      className={cn(
        'flex h-9 items-center gap-2 rounded-full border px-3 text-caption transition-colors',
        checking
          ? 'border-line bg-white/[0.04] text-text2'
          : backend
            ? 'border-teal/30 bg-teal/10 text-teal hover:bg-teal/15'
            : 'border-accent/35 bg-accent/10 text-accent hover:bg-accent/15',
      )}
    >
      {checking ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
      ) : backend ? (
        <span className="h-2 w-2 rounded-full bg-teal animate-breathe" />
      ) : (
        // ◐ 半填充圆点：Mock 模式
        <span
          className="h-2.5 w-2.5 rounded-full border border-accent"
          style={{ background: 'linear-gradient(90deg, var(--accent) 50%, transparent 50%)' }}
        />
      )}
      <span className="num">
        {checking ? '检测中…' : backend ? 'C 后端' : 'Mock 模式'}
        {backend && !checking ? (
          <span className="hidden sm:inline"> · :{backendPort()}</span>
        ) : null}
      </span>
    </button>
  );
}

/** 顶栏：页面标题 + 面包屑、连接胶囊、全局搜索、数据菜单。 */
export function Topbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const meta = pageMetaFor(location.pathname);
  const { year } = useResolvedYear();
  const title = pageTitleFor(location.pathname, year);
  const showYearBadge =
    meta.yearScoped === true && year !== null && location.pathname !== '/ranking';
  const setMobileNavOpen = useAppStore((state) => state.setMobileNavOpen);
  const focusSearch = useAppStore((state) => state.focusSearch);

  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const seed = useSeed();
  const reset = useReset();

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const handleSeed = () => {
    setMenuOpen(false);
    seed.mutate(undefined, { onError: (error) => toast.error(describeApiError(error)) });
  };

  const handleReset = () => {
    reset.mutate(undefined, {
      onSuccess: () => setConfirmReset(false),
      onError: (error) => toast.error(describeApiError(error)),
    });
  };

  const handleSearch = () => {
    if (location.pathname !== '/query') navigate('/query');
    focusSearch();
  };

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-line bg-bg0/70 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
      <div className="flex min-w-0 items-center gap-3">
        <button
          type="button"
          onClick={() => setMobileNavOpen(true)}
          aria-label="打开导航"
          className="rounded-control p-2 text-text2 transition-colors hover:bg-surface-hover hover:text-text1 md:hidden"
        >
          <Menu className="h-5 w-5" strokeWidth={1.75} />
        </button>
        <div className="min-w-0">
          <nav
            aria-label="面包屑"
            className="hidden items-center gap-1 text-caption text-text3 sm:flex"
          >
            {meta.breadcrumb.map((crumb, index) => (
              <span key={crumb} className="flex items-center gap-1">
                {index > 0 ? <ChevronRight className="h-3 w-3" strokeWidth={1.75} /> : null}
                <span className={cn(index === meta.breadcrumb.length - 1 && 'text-text2')}>
                  {crumb}
                </span>
              </span>
            ))}
            <span className="hidden text-text3 xl:inline">· {meta.description}</span>
          </nav>
          <h1 className="flex items-center gap-2 truncate text-[20px] font-semibold tracking-tight text-text1 lg:text-page-title">
            <span className="truncate">{title}</span>
            {showYearBadge ? (
              <span className="num shrink-0 rounded-full border border-accent/35 bg-accent/10 px-2 py-0.5 text-caption font-normal text-accent">
                {year} 年度
              </span>
            ) : null}
          </h1>
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <YearSwitcher />
        <ConnectionCapsule />

        <button
          type="button"
          onClick={handleSearch}
          aria-label="搜索码头"
          className="hidden h-9 items-center gap-2 rounded-control border border-line bg-white/[0.03] px-3 text-caption text-text2 transition-colors hover:border-line-strong hover:text-text1 sm:flex"
        >
          <Search className="h-4 w-4" strokeWidth={1.75} />
          <span>搜索码头</span>
          <kbd className="num rounded border border-line px-1.5 py-0.5 text-[11px] text-text3">
            /
          </kbd>
        </button>

        <div className="relative" ref={menuRef}>
          <Button
            variant="secondary"
            leftIcon={<Database className="h-4 w-4" strokeWidth={1.75} />}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label="数据菜单"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className="hidden sm:inline">数据</span>
          </Button>
          {menuOpen ? (
            <div
              role="menu"
              className="absolute right-0 top-11 z-30 w-52 rounded-card border border-line-strong bg-[#0b1a2b] p-1.5 shadow-card"
            >
              <button
                type="button"
                role="menuitem"
                onClick={handleSeed}
                disabled={seed.isPending}
                className="flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left text-body text-text1 transition-colors hover:bg-surface-hover disabled:opacity-60"
              >
                <Sparkles className="h-4 w-4 text-teal" strokeWidth={1.75} />
                <span className="flex-1">载入示例数据</span>
                <span className="num text-caption text-text3">12</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  setConfirmReset(true);
                }}
                className="flex w-full items-center gap-2 rounded-control px-2.5 py-2 text-left text-body text-danger transition-colors hover:bg-danger/10"
              >
                <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                <span className="flex-1">清空全部数据</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>

      <Dialog
        open={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="清空全部数据？"
        description="顺序表会变成空表，最近插入日志也会一并清除。"
        footer={
          <>
            <Button onClick={() => setConfirmReset(false)}>取消</Button>
            <Button variant="danger" loading={reset.isPending} onClick={handleReset}>
              确认清空
            </Button>
          </>
        }
      >
        <p className="text-body text-text2">
          这个操作不可撤销。清空后可以在顶栏「数据」菜单里重新载入 12 个示例码头。
        </p>
      </Dialog>
    </header>
  );
}

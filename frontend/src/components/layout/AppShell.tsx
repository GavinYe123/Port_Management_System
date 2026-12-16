/* frontend/src/components/layout/AppShell.tsx */
import { useEffect } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { pageTitleFor } from '@/lib/routes';
import { adjacentYear, useResolvedYear, useYearUrlSync } from '@/lib/useYear';
import { useAppStore } from '@/store/useAppStore';
import { OceanBackground } from './OceanBackground';
import { Sidebar } from './Sidebar';
import { Topbar } from './Topbar';

/** 应用骨架：侧栏 + 顶栏 + 页面容器。 */
export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const focusSearch = useAppStore((state) => state.focusSearch);
  const { year, years, setYear } = useResolvedYear();

  // 全局年份与地址栏 ?year= 双向同步
  useYearUrlSync();

  // 页面标题同步到 document.title，例如「2025 年度排名 · PortRank」
  useEffect(() => {
    document.title = `${pageTitleFor(location.pathname, year)} · PortRank`;
  }, [location.pathname, year]);

  // 全局快捷键："/" 跳到查询页并聚焦搜索框；"[" / "]" 切换到上一年 / 下一年
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))
      ) {
        return;
      }
      if (event.key === '/') {
        event.preventDefault();
        if (location.pathname !== '/query') navigate('/query');
        focusSearch();
        return;
      }
      if (event.key === '[' || event.key === ']') {
        const next = adjacentYear(years, year, event.key === '[' ? -1 : 1);
        if (next !== null) {
          event.preventDefault();
          setYear(next);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [location.pathname, navigate, focusSearch, years, year, setYear]);

  return (
    <div className="relative flex min-h-screen">
      <OceanBackground />
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar />
        <main className="mx-auto w-full max-w-[1600px] flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {/*
            页面切换：淡入 + 上移 8px + 轻微去模糊，220ms。
            这里用带 key 的 motion.div 而不是 AnimatePresence：路由变化时旧页面直接卸载、新页面挂载并播放入场动画，
            不会出现"入场动画结束后整棵子树被重新挂载"的问题（那会清掉表单里已经输入的内容）。
          */}
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8, filter: 'blur(6px)' }}
            animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          >
            <Outlet />
          </motion.div>
        </main>
      </div>
    </div>
  );
}

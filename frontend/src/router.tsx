/* frontend/src/router.tsx */
import { lazy } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { AppShell } from '@/components/layout/AppShell';
import { LazyPage } from '@/components/layout/LazyPage';

/* 页面按需加载：首屏只需要骨架和布局，其余页面切换时再下载。 */
const Dashboard = lazy(() => import('@/pages/Dashboard').then((m) => ({ default: m.Dashboard })));
const Entry = lazy(() => import('@/pages/Entry').then((m) => ({ default: m.Entry })));
const Ranking = lazy(() => import('@/pages/Ranking').then((m) => ({ default: m.Ranking })));
const Query = lazy(() => import('@/pages/Query').then((m) => ({ default: m.Query })));
const AlgoLab = lazy(() => import('@/pages/AlgoLab').then((m) => ({ default: m.AlgoLab })));
const Growth = lazy(() => import('@/pages/Growth').then((m) => ({ default: m.Growth })));
const NotFound = lazy(() => import('@/pages/NotFound').then((m) => ({ default: m.NotFound })));

export const router = createBrowserRouter(
  [
    {
      element: <AppShell />,
      children: [
        {
          path: '/',
          element: (
            <LazyPage>
              <Dashboard />
            </LazyPage>
          ),
        },
        {
          path: '/entry',
          element: (
            <LazyPage>
              <Entry />
            </LazyPage>
          ),
        },
        {
          path: '/ranking',
          element: (
            <LazyPage>
              <Ranking />
            </LazyPage>
          ),
        },
        {
          path: '/query',
          element: (
            <LazyPage>
              <Query />
            </LazyPage>
          ),
        },
        {
          path: '/lab',
          element: (
            <LazyPage>
              <AlgoLab />
            </LazyPage>
          ),
        },
        {
          path: '/growth',
          element: (
            <LazyPage>
              <Growth />
            </LazyPage>
          ),
        },
        {
          path: '*',
          element: (
            <LazyPage>
              <NotFound />
            </LazyPage>
          ),
        },
      ],
    },
  ],
  {
    // 提前打开 v7 的路径解析行为，避免控制台出现 future flag 警告
    future: {
      v7_relativeSplatPath: true,
    },
  },
);

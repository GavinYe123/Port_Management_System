/* frontend/src/App.tsx */
import { useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { Toaster, toast } from 'sonner';
import { startConnectionWatch } from '@/api/client';
import { useConnectionSync } from '@/api/hooks';
import { takeMigrationNotice } from '@/api/mock';
import { IntroSequence } from '@/components/layout/IntroSequence';
import { router } from '@/router';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      refetchOnWindowFocus: false,
      staleTime: 5_000,
    },
  },
});

/** 启动连接监测；模式切换时让所有查询重新获取。 */
function ConnectionWatcher() {
  useConnectionSync();
  useEffect(() => startConnectionWatch(), []);

  // Mock 模式迁移了旧的本地数据时提示一次。
  // 延迟一点再弹：sonner 的 Toaster 也要先挂载并订阅，否则这条提示会丢。
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const notice = takeMigrationNotice();
      if (notice) toast.info(notice);
    }, 400);
    return () => window.clearTimeout(timer);
  }, []);

  return null;
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ConnectionWatcher />
      <RouterProvider router={router} future={{ v7_startTransition: true }} />
      <IntroSequence />
      <Toaster
        theme="dark"
        position="bottom-right"
        closeButton
        toastOptions={{
          style: {
            background: 'rgba(11, 26, 43, 0.94)',
            border: '1px solid rgba(148, 197, 255, 0.18)',
            color: '#E8F1FB',
            backdropFilter: 'blur(16px)',
          },
        }}
      />
    </QueryClientProvider>
  );
}

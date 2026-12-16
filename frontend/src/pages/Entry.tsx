/* frontend/src/pages/Entry.tsx */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { PackagePlus, Play } from 'lucide-react';
import { describeApiError, isApiError } from '@/api/errors';
import { fetchTerminals, useInsert } from '@/api/hooks';
import { ErrorCode, type InsertReq, type InsertResult } from '@/api/types';
import { BatchImporter } from '@/components/terminal/BatchImporter';
import { TerminalForm } from '@/components/terminal/TerminalForm';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/EmptyState';
import { Segmented } from '@/components/ui/Segmented';
import { InsertionVisualizer } from '@/components/viz/InsertionVisualizer';
import { useResolvedYear } from '@/lib/useYear';
import { useAppStore, type SnapshotItem } from '@/store/useAppStore';

type EntryMode = 'single' | 'batch';

interface Current {
  result: InsertResult;
  before: SnapshotItem[];
  yearIndexPosition: number;
  /** 变化时重新挂载可视化组件，播放状态从头开始 */
  key: string;
}

export function Entry() {
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<EntryMode>('single');
  const [current, setCurrent] = useState<Current | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [formToken, setFormToken] = useState(0);
  const yearInputRef = useRef<HTMLInputElement>(null);

  const { year, years, setYear } = useResolvedYear();
  const yearNumbers = useMemo(() => years.map((item) => item.year), [years]);
  const insert = useInsert();
  const logs = useAppStore((state) => state.insertLogs);
  const replay = useAppStore((state) => state.replay);
  const clearReplay = useAppStore((state) => state.clearReplay);
  const yearInputFocusNonce = useAppStore((state) => state.yearInputFocusNonce);

  // 总览页点日志 → 回放这次插入
  useEffect(() => {
    if (!replay) return;
    const log = logs.find((item) => item.id === replay.logId);
    if (log) {
      setMode('single');
      setCurrent({
        result: log.result,
        before: log.before,
        yearIndexPosition:
          log.yearIndexPosition ?? years.filter((item) => item.year < log.year).length + 1,
        key: `replay-${log.id}-${replay.nonce}`,
      });
    }
    clearReplay();
  }, [replay, logs, clearReplay, years]);

  // 顶栏"＋ 录入新年份数据"：跳到这里并聚焦年份输入框
  useEffect(() => {
    if (yearInputFocusNonce === 0) return;
    setMode('single');
    window.setTimeout(() => yearInputRef.current?.focus(), 80);
  }, [yearInputFocusNonce]);

  const handleSubmit = async (input: InsertReq) => {
    setNameError(null);
    // 快照必须是"所录入年份"的那张表；如果这个年份还不存在，就是一张空表
    let before: SnapshotItem[] = [];
    if (yearNumbers.includes(input.year)) {
      try {
        const data = await fetchTerminals(queryClient, input.year);
        before = data.items.map((item) => ({ name: item.name, throughput: item.throughput }));
      } catch {
        before = [];
      }
    }
    const yearIndexPosition = years.filter((item) => item.year < input.year).length + 1;

    insert.mutate(
      { input, before, yearIndexPosition },
      {
        onSuccess: (result) => {
          setCurrent({
            result,
            before,
            yearIndexPosition,
            key: `insert-${Date.now()}`,
          });
          setFormToken((token) => token + 1);
          if (result.year !== year) setYear(result.year);
        },
        onError: (error) => {
          if (isApiError(error, ErrorCode.DUPLICATE)) {
            setNameError(`${input.year} 年已存在同名码头`);
          } else {
            toast.error(describeApiError(error));
          }
        },
      },
    );
  };

  const latestLog = logs[0];

  return (
    <div className="space-y-5">
      <div className="max-w-xs">
        <Segmented<EntryMode>
          ariaLabel="录入方式"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'single', label: '单条录入' },
            { value: 'batch', label: '批量导入' },
          ]}
        />
      </div>

      {mode === 'single' ? (
        <div className="grid items-start gap-5 xl:grid-cols-[360px_minmax(0,1fr)]">
          <Card title="单条录入" subtitle="年份 + 码头名称 + 吞吐量，插入到该年度的顺序表">
            <TerminalForm
              onSubmit={handleSubmit}
              years={yearNumbers}
              defaultYear={year}
              submitting={insert.isPending}
              nameError={nameError}
              resetToken={formToken}
              yearInputRef={yearInputRef}
            />
          </Card>

          <Card
            title={
              current
                ? `${current.result.year} 年度顺序表 · 共 ${current.before.length + 1} 条`
                : '插入过程可视化'
            }
            subtitle="外层按年份升序（折半查找），内层按吞吐量降序（有序直接插入）"
          >
            {current ? (
              <InsertionVisualizer
                key={current.key}
                result={current.result}
                before={current.before}
                years={yearNumbers}
                yearIndexPosition={current.yearIndexPosition}
              />
            ) : (
              <EmptyState
                icon={<PackagePlus className="h-10 w-10 text-text3" strokeWidth={1.25} />}
                title="提交表单后开始演示"
                description="这里会按后端返回的轨迹，逐步演示年份定位、哨兵、比较、后移和落位。"
                actions={
                  latestLog ? (
                    <Button
                      leftIcon={<Play className="h-4 w-4" strokeWidth={1.75} />}
                      onClick={() =>
                        setCurrent({
                          result: latestLog.result,
                          before: latestLog.before,
                          yearIndexPosition:
                            latestLog.yearIndexPosition ??
                            years.filter((item) => item.year < latestLog.year).length + 1,
                          key: `replay-${latestLog.id}-${Date.now()}`,
                        })
                      }
                    >
                      回放最近一次插入（{latestLog.year} 年）
                    </Button>
                  ) : undefined
                }
              />
            )}
          </Card>
        </div>
      ) : (
        <BatchImporter years={yearNumbers} />
      )}
    </div>
  );
}

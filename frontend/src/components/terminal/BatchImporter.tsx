/* frontend/src/components/terminal/BatchImporter.tsx */
/*
 * 批量导入（v2）：自动识别长表（年份,码头名称,吞吐量）和宽表（码头名称,2021,2022,...），
 * 预览按年份分组、可折叠；用 ✗ 标出非法年份、同一年份内的重复记录和与已有数据冲突的记录；
 * 结果卡显示总成功数、新建的年份、按年份统计、失败列表，以及按年份分色的"每条记录比较次数"迷你柱状图。
 */
import { useMemo, useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { toast } from 'sonner';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Upload,
  X,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { describeApiError } from '@/api/errors';
import { useBatch, useTerminalsForYears } from '@/api/hooks';
import type { BatchResult, InsertReq } from '@/api/types';
import { CHART_COLORS, TooltipCard } from '@/components/charts/parts';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { cn } from '@/lib/cn';
import {
  detectCsvFormat,
  downloadTemplate,
  parseCsv,
  toLongRows,
  type CsvFormat,
  type LongRow,
} from '@/lib/csv';
import { formatCount, formatInt, formatTon } from '@/lib/format';
import { checkName, checkVolume, checkYear } from '@/lib/validation';

const SAMPLE_LONG = `年份,码头名称,吞吐量
2025,南通港·吕四码头,41200000
2024,南通港·吕四码头,37600000`;

const SAMPLE_WIDE = `码头名称,2023,2024,2025
南通港·吕四码头,33000000,37600000,41200000
温州港·状元岙码头,,17200000,18900000`;

const YEAR_COLORS = [
  CHART_COLORS.accent,
  CHART_COLORS.teal,
  CHART_COLORS.sky,
  CHART_COLORS.gold,
  '#C084FC',
  '#F472B6',
];

interface PreviewRow {
  line: number;
  year: number | null;
  yearText: string;
  name: string;
  throughput: number | null;
  status: 'ok' | 'invalid' | 'duplicate' | 'conflict';
  reason?: string;
  send: boolean;
  /** 该名称在这个年份还没有记录 */
  isNewForYear: boolean;
}

function validateRows(rows: LongRow[], existing: Map<number, Set<string>>): PreviewRow[] {
  const seen = new Set<string>();
  return rows.map((row) => {
    const yearCheck = checkYear(row.year);
    const nameCheck = checkName(row.name);
    const throughputCheck = checkVolume(row.throughput, true);
    const base = {
      line: row.line,
      yearText: row.year,
      name: row.name,
      year: null,
      throughput: null,
    };

    if (!yearCheck.ok)
      return {
        ...base,
        status: 'invalid',
        reason: `年份不合法：${row.year || '空'}`,
        send: false,
        isNewForYear: false,
      };
    const year = Number(yearCheck.value);
    if (!nameCheck.ok)
      return {
        ...base,
        year,
        status: 'invalid',
        reason: nameCheck.error,
        send: false,
        isNewForYear: false,
      };
    if (!throughputCheck.ok)
      return {
        ...base,
        year,
        status: 'invalid',
        reason: throughputCheck.error,
        send: false,
        isNewForYear: false,
      };

    const name = nameCheck.value;
    const key = `${year}:${name}`;
    if (seen.has(key)) {
      return {
        ...base,
        year,
        name,
        status: 'duplicate',
        reason: '同一年份内重复',
        send: false,
        isNewForYear: false,
      };
    }
    seen.add(key);
    if (existing.get(year)?.has(name)) {
      return {
        ...base,
        year,
        name,
        status: 'conflict',
        reason: `${year} 年已存在同名码头`,
        send: false,
        isNewForYear: false,
      };
    }
    return {
      line: row.line,
      yearText: row.year,
      year,
      name,
      throughput: Number(throughputCheck.value),
      status: 'ok',
      send: true,
      isNewForYear: true,
    };
  });
}

function StatusBadge({ row }: { row: PreviewRow }) {
  if (row.status === 'ok') {
    return (
      <span className="inline-flex items-center gap-1 text-caption text-teal">
        <Check className="h-3.5 w-3.5" strokeWidth={2} /> 可导入
      </span>
    );
  }
  if (row.status === 'invalid') {
    return (
      <span className="inline-flex items-center gap-1 text-caption text-danger">
        <X className="h-3.5 w-3.5" strokeWidth={2} /> {row.reason}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 text-caption text-gold">
      <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.75} /> {row.reason}
    </span>
  );
}

function BatchTooltip({
  active,
  payload,
}: {
  active?: boolean;
  payload?: {
    payload?: { name: string; year: number; comparisons: number; insertPosition: number };
  }[];
}) {
  const row = payload?.[0]?.payload;
  if (!active || !row) return null;
  return (
    <TooltipCard>
      <p className="text-text1">
        {row.year} 年 · {row.name}
      </p>
      <p className="num mt-1 text-text2">比较 {formatInt(row.comparisons)} 次</p>
      <p className="num text-text3">插入位置 #{row.insertPosition}</p>
    </TooltipCard>
  );
}

export interface BatchImporterProps {
  /** 已有年份（升序） */
  years: number[];
}

/** 批量导入：粘贴 CSV 或拖入文件 → 按年份分组预览 → 提交 batch 接口 → 结果卡。 */
export function BatchImporter({ years }: BatchImporterProps) {
  const [text, setText] = useState('');
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<BatchResult | null>(null);
  const [collapsed, setCollapsed] = useState<Record<number, boolean>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);
  const batch = useBatch();

  const parsed = useMemo(() => parseCsv(text), [text]);
  const format: CsvFormat = useMemo(() => detectCsvFormat(parsed), [parsed]);
  const longRows = useMemo(() => toLongRows(parsed, format), [parsed, format]);

  // 预览里出现的年份（升序），用来查已有数据做冲突检测
  const yearsInPreview = useMemo(() => {
    const set = new Set<number>();
    for (const row of longRows) {
      const check = checkYear(row.year);
      if (check.ok) set.add(Number(check.value));
    }
    return [...set].sort((a, b) => a - b);
  }, [longRows]);

  const yearQueries = useTerminalsForYears(yearsInPreview);
  const existing = useMemo(() => {
    const map = new Map<number, Set<string>>();
    yearQueries.forEach((query, index) => {
      const year = yearsInPreview[index];
      if (query.data) map.set(year, new Set(query.data.items.map((item) => item.name)));
    });
    return map;
  }, [yearQueries, yearsInPreview]);

  const preview = useMemo(() => validateRows(longRows, existing), [longRows, existing]);
  const sendable = preview.filter((row) => row.send);
  const invalidCount = preview.length - sendable.length;

  const groups = useMemo(() => {
    const map = new Map<number, { year: number; rows: PreviewRow[]; newCount: number }>();
    for (const row of preview) {
      if (row.year === null) continue;
      const group = map.get(row.year) ?? { year: row.year, rows: [], newCount: 0 };
      group.rows.push(row);
      if (row.isNewForYear) group.newCount += 1;
      map.set(row.year, group);
    }
    return [...map.values()].sort((a, b) => a.year - b.year);
  }, [preview]);
  const invalidRows = preview.filter((row) => row.year === null);

  const readFile = async (file: File) => {
    try {
      setText(await file.text());
      setResult(null);
    } catch {
      toast.error('读取文件失败');
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) void readFile(file);
    event.target.value = '';
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) void readFile(file);
  };

  const handleImport = () => {
    const items: InsertReq[] = sendable.map((row) => ({
      year: row.year as number,
      name: row.name,
      throughput: row.throughput as number,
    }));
    batch.mutate(items, {
      onSuccess: (response) => setResult(response),
      onError: (error) => toast.error(describeApiError(error)),
    });
  };

  const chartData = (result?.results ?? []).map((item, index) => ({
    index: index + 1,
    name: item.name,
    year: item.year,
    comparisons: item.comparisons,
    insertPosition: item.insertPosition,
  }));
  const yearColor = (year: number) => {
    const index = years.indexOf(year);
    return YEAR_COLORS[(index >= 0 ? index : year) % YEAR_COLORS.length];
  };

  return (
    <div className="space-y-5">
      <Card
        title="批量导入"
        subtitle="支持长表（年份,码头名称,吞吐量）和宽表（码头名称,2021,2022,...），可以带表头"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<Download className="h-3.5 w-3.5" strokeWidth={1.75} />}
              onClick={() => downloadTemplate('long')}
            >
              长表模板
            </Button>
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<Download className="h-3.5 w-3.5" strokeWidth={1.75} />}
              onClick={() => downloadTemplate('wide')}
            >
              宽表模板
            </Button>
            <Button
              size="sm"
              leftIcon={<Upload className="h-3.5 w-3.5" strokeWidth={1.75} />}
              onClick={() => fileInputRef.current?.click()}
            >
              上传 .csv
            </Button>
          </div>
        }
      >
        <div className="mb-2 flex flex-wrap items-center gap-2">
          <Button size="sm" variant="ghost" onClick={() => setText(SAMPLE_LONG)}>
            填入长表示例
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setText(SAMPLE_WIDE)}>
            填入宽表示例
          </Button>
          {text.trim() ? (
            <Badge tone={format === 'unknown' ? 'danger' : 'teal'}>
              {format === 'long' ? '识别为长表' : format === 'wide' ? '识别为宽表' : '无法识别格式'}
            </Badge>
          ) : null}
        </div>

        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn(
            'rounded-card border border-dashed transition-colors',
            dragging ? 'border-accent bg-accent/5' : 'border-line',
          )}
        >
          <textarea
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={8}
            spellCheck={false}
            placeholder={SAMPLE_LONG}
            className="num block w-full resize-y rounded-card bg-transparent p-4 text-[13px] leading-6 text-text1 placeholder:text-text3 focus:outline-none"
          />
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          className="hidden"
          onChange={handleFileChange}
        />
        <p className="mt-2 flex items-center gap-1.5 text-caption text-text3">
          <FileSpreadsheet className="h-3.5 w-3.5" strokeWidth={1.75} />
          可以直接粘贴，也可以把 .csv 文件拖进上面的框里；宽表的空单元格表示该年没有数据。
        </p>
      </Card>

      {preview.length > 0 ? (
        <Card
          title={`预览（${preview.length} 条）`}
          subtitle={invalidCount > 0 ? `${invalidCount} 条有问题，不会提交` : '全部可以导入'}
          action={
            <Button
              variant="primary"
              loading={batch.isPending}
              disabled={sendable.length === 0}
              onClick={handleImport}
            >
              导入 {sendable.length} 条
            </Button>
          }
          bodyClassName="px-0 pb-0"
        >
          <div className="max-h-[420px] overflow-auto">
            {groups.map((group) => {
              const isCollapsed = collapsed[group.year] === true;
              return (
                <div key={group.year} className="border-b border-line last:border-b-0">
                  <button
                    type="button"
                    onClick={() =>
                      setCollapsed((state) => ({ ...state, [group.year]: !isCollapsed }))
                    }
                    className="flex w-full items-center gap-2 px-5 py-2.5 text-left transition-colors hover:bg-surface-hover"
                  >
                    {isCollapsed ? (
                      <ChevronRight className="h-4 w-4 text-text3" strokeWidth={1.75} />
                    ) : (
                      <ChevronDown className="h-4 w-4 text-text3" strokeWidth={1.75} />
                    )}
                    <span className="num font-medium text-text1">{group.year}</span>
                    <span className="num text-caption text-text2">· {group.rows.length} 条</span>
                    <span className="num text-caption text-teal">
                      · 其中新码头 {group.newCount} 条
                    </span>
                  </button>
                  {!isCollapsed ? (
                    <table className="w-full border-collapse text-left">
                      <tbody className="divide-y divide-line text-body">
                        {group.rows.map((row, index) => (
                          <tr
                            key={`${row.line}-${row.name}-${index}`}
                            className={cn(row.status !== 'ok' && 'bg-danger/5')}
                          >
                            <td className="num w-14 px-5 py-2 text-caption text-text3">
                              {row.line}
                            </td>
                            <td
                              className="max-w-[260px] truncate px-3 py-2 text-text1"
                              title={row.name}
                            >
                              {row.name || <span className="text-text3">（空）</span>}
                            </td>
                            <td className="num px-3 py-2 text-right text-text2">
                              {row.throughput === null ? '—' : formatTon(row.throughput)}
                            </td>
                            <td className="px-5 py-2">
                              <StatusBadge row={row} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  ) : null}
                </div>
              );
            })}

            {invalidRows.length > 0 ? (
              <div className="border-t border-line">
                <p className="px-5 py-2.5 text-caption text-danger">
                  年份不合法的行（{invalidRows.length} 条）
                </p>
                <table className="w-full border-collapse text-left">
                  <tbody className="divide-y divide-line text-body">
                    {invalidRows.map((row, index) => (
                      <tr key={`invalid-${row.line}-${index}`} className="bg-danger/5">
                        <td className="num w-14 px-5 py-2 text-caption text-text3">{row.line}</td>
                        <td className="num px-3 py-2 text-text2">{row.yearText || '（空）'}</td>
                        <td className="max-w-[200px] truncate px-3 py-2 text-text1">{row.name}</td>
                        <td className="px-5 py-2">
                          <StatusBadge row={row} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </Card>
      ) : null}

      {result ? (
        <Card title="导入结果" subtitle={`共 ${result.byYear.length} 个年份有新增记录`}>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <div className="rounded-control border border-line bg-white/[0.03] px-3 py-2">
              <p className="text-caption text-text3">成功</p>
              <p className="num mt-1 text-[20px] font-semibold text-teal">{result.inserted}</p>
            </div>
            <div className="rounded-control border border-line bg-white/[0.03] px-3 py-2">
              <p className="text-caption text-text3">失败</p>
              <p className="num mt-1 text-[20px] font-semibold text-danger">
                {result.failed.length}
              </p>
            </div>
            <div className="rounded-control border border-line bg-white/[0.03] px-3 py-2">
              <p className="text-caption text-text3">总比较次数</p>
              <p className="num mt-1 text-[20px] font-semibold text-text1">
                {formatInt(result.totalComparisons)}
              </p>
            </div>
            <div className="rounded-control border border-line bg-white/[0.03] px-3 py-2">
              <p className="text-caption text-text3">总移动次数</p>
              <p className="num mt-1 text-[20px] font-semibold text-text1">
                {formatInt(result.totalMoves)}
              </p>
            </div>
          </div>

          {result.yearsCreated.length > 0 ? (
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="text-caption text-text3">新建的年份</span>
              {result.yearsCreated.map((year) => (
                <Badge key={year} tone="teal" className="num">
                  {year}
                </Badge>
              ))}
            </div>
          ) : null}

          {result.byYear.length > 0 ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full border-collapse text-left">
                <thead>
                  <tr className="border-b border-line text-caption text-text3">
                    <th className="py-2 pr-3 font-normal">年份</th>
                    <th className="px-3 py-2 text-right font-normal">成功条数</th>
                    <th className="px-3 py-2 text-right font-normal">比较次数</th>
                    <th className="px-3 py-2 text-right font-normal">移动次数</th>
                    <th className="py-2 pl-3 text-right font-normal">该年总数</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line text-body">
                  {result.byYear.map((row) => (
                    <tr key={row.year}>
                      <td className="num py-2 pr-3 text-text1">{row.year}</td>
                      <td className="num px-3 py-2 text-right text-teal">{row.inserted}</td>
                      <td className="num px-3 py-2 text-right text-text2">
                        {formatInt(row.comparisons)}
                      </td>
                      <td className="num px-3 py-2 text-right text-text2">
                        {formatInt(row.moves)}
                      </td>
                      <td className="num py-2 pl-3 text-right text-text2">{row.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}

          {result.failed.length > 0 ? (
            <ul className="mt-4 space-y-1.5">
              {result.failed.map((failure) => (
                <li
                  key={`${failure.index}-${failure.name}`}
                  className="flex items-center gap-2 rounded-control border border-danger/25 bg-danger/5 px-3 py-2 text-caption"
                >
                  <span className="num text-text3">第 {failure.index + 1} 条</span>
                  <span className="num text-text3">{failure.year}</span>
                  <span className="min-w-0 flex-1 truncate text-text1">
                    {failure.name || '（空）'}
                  </span>
                  <span className="text-danger">{failure.reason}</span>
                  <span className="num text-text3">code {failure.code}</span>
                </li>
              ))}
            </ul>
          ) : null}

          {chartData.length > 0 ? (
            <div className="mt-5">
              <p className="mb-2 text-caption text-text2">每条记录的比较次数（按年份分色）</p>
              <div className="h-[180px] w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={chartData} margin={{ top: 8, right: 8, bottom: 4, left: 0 }}>
                    <CartesianGrid vertical={false} stroke={CHART_COLORS.grid} />
                    <XAxis
                      dataKey="index"
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: CHART_COLORS.muted, fontSize: 11 }}
                    />
                    <YAxis
                      width={44}
                      tickLine={false}
                      axisLine={false}
                      tick={{ fill: CHART_COLORS.muted, fontSize: 11 }}
                      tickFormatter={formatCount}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(255,255,255,0.04)' }}
                      content={<BatchTooltip />}
                    />
                    <Bar dataKey="comparisons" radius={[4, 4, 0, 0]} isAnimationActive={false}>
                      {chartData.map((row) => (
                        <Cell key={`${row.index}-${row.year}`} fill={yearColor(row.year)} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <p className="mt-2 text-caption text-text3">
                每个年份各自是一张顺序表：越早插入的比较越少；吞吐量越大，插入位置越靠前，比较次数越多。
              </p>
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}

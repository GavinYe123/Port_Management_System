# Prompt：港口货物吞吐量统计与排名系统 · 前端（React）

> 使用方法：把下面「=== PROMPT 开始 ===」到「=== PROMPT 结束 ===」之间的全部内容直接发给 AI 编码助手（Cursor / Claude / Gemini / opencode 等）。
> 方括号 `[ ]` 里的内容可以按需修改。接口契约和[后端 Prompt 第 5 节](./02_后端代码生成Prompt.md)完全一致。

=== PROMPT 开始 ===

## 0. 你的角色与目标

你是一名资深前端工程师，同时有很强的视觉设计和数据可视化能力。请从零实现**「港口货物吞吐量统计与排名系统（PortRank）」的前端**。

它是数据结构课程（顺序表、直接插入、排序对比、查找）的大作业，后端是一个 C 语言写的 HTTP JSON 服务（`http://localhost:8080/api`）。前端有两个任务：

1. 好用的业务界面：录入、榜单、查询、增长榜；
2. **把算法"演示"出来**：有序直接插入的逐步动画、快速排序和直接插入排序的对比实验图表。

**视觉要求**：要有设计感和氛围感，主题是"深海港湾 · 夜色中的集装箱码头"。不要做成千篇一律的后台模板风，也不要堆砌花哨的 AI 渐变。要做到**克制、精致、信息层级清晰**，接近 Linear / Vercel / Stripe Dashboard 的质感。

后端没启动时，前端要能**自动切换到 Mock 模式**（用 TypeScript 实现同样的算法），保证可以单独演示。

---

## 1. 技术栈（必须遵守）

- **框架**：React 18 + TypeScript（strict）+ Vite 5
- **路由**：React Router v6
- **样式**：Tailwind CSS v3 + CSS 变量（Design Tokens 统一放在 `src/styles/tokens.css`）
- **数据请求**：TanStack Query v5（变更成功后让 `terminals`、`growth` 查询失效并重新获取）
- **全局状态**：Zustand（保存 Mock 模式开关、最近插入日志、动画速度等）
- **动效**：Framer Motion（`layout` 动画用来演示元素后移）
- **图表**：Recharts
- **图标**：lucide-react（统一 `strokeWidth={1.75}`）
- **提示**：sonner
- **字体**：`Inter`、`Noto Sans SC`（正文），`JetBrains Mono`（数字、代码），通过 `@fontsource` 本地引入，不依赖外网
- 包管理器用 pnpm；ESLint + Prettier 要配好
- Vite 代理：`/api` → `http://localhost:8080`；接口基地址读取 `VITE_API_BASE`，默认为 `/api`

---

## 2. 目录结构

```text
frontend/
├── index.html  package.json  vite.config.ts  tailwind.config.ts  postcss.config.js  tsconfig.json  .env.example
└── src/
    ├── main.tsx  App.tsx  router.tsx
    ├── styles/      tokens.css  globals.css
    ├── api/
    │   ├── types.ts        # 和后端契约一一对应的类型
    │   ├── client.ts       # fetch 封装、统一处理返回格式、自动降级到 Mock
    │   ├── mock.ts         # Mock 后端：TS 版顺序表 + 有序插入 + 两种排序 + 计数
    │   └── hooks.ts        # useTerminals / useInsert / useBatch / useSearch / useBenchmark ...
    ├── lib/         format.ts（吨 → 万吨/亿吨）  csv.ts  cn.ts  algorithms.ts
    ├── store/       useAppStore.ts
    ├── components/
    │   ├── layout/      AppShell  Sidebar  Topbar  OceanBackground
    │   ├── ui/          Card  Button  Input  Segmented  Slider  Badge  Tooltip  Dialog  Skeleton  EmptyState  NumberTicker
    │   ├── terminal/    RankBadge  ThroughputBar  GrowthTag  TerminalForm
    │   ├── viz/         InsertionVisualizer  ContainerCell  TracePlayer
    │   └── charts/      Top10Bar  ShareDonut  CompareBar  ScalingLine  GrowthDiverging
    └── pages/       Dashboard  Entry  Ranking  Query  AlgoLab  Growth  NotFound
```

---

## 3. 设计系统（Design Tokens）

### 3.1 颜色（暗色为默认主题，必须做好；亮色主题可选）

| Token | 值 | 用途 |
|---|---|---|
| `--bg-0` | `#050D18` | 最底层背景 |
| `--bg-1` | `#0A1A2C` | 页面背景渐变的终点 |
| `--surface` | `rgba(255,255,255,0.035)` | 卡片（配合 `backdrop-blur-xl`） |
| `--surface-hover` | `rgba(255,255,255,0.06)` | 悬停 |
| `--border` | `rgba(148,197,255,0.10)` | 1px 细描边 |
| `--border-strong` | `rgba(148,197,255,0.22)` | 聚焦 / 选中 |
| `--text-1` | `#E8F1FB` | 主文字 |
| `--text-2` | `#93A7BF` | 次要文字 |
| `--text-3` | `#5B6F88` | 辅助说明 |
| `--accent` | `#FF8A3D` | **集装箱橙**：主按钮、当前插入元素、关键数字 |
| `--teal` | `#2DD4BF` | **海港青**：增长、成功、快速排序 |
| `--sky` | `#38BDF8` | **航标蓝**：链接、信息、插入排序 |
| `--danger` | `#F87171` | 下降、错误 |
| `--gold` / `--silver` / `--bronze` | `#F5C451` / `#C9D3DD` / `#D08B5B` | 前三名奖牌 |

图表配色固定：快速排序 = teal，直接插入排序 = sky，理论参考线用 `--text-3` 虚线。

### 3.2 排版与形状

- 字号层级：页面标题 28/600；卡片标题 15/600；正文 14/400；说明文字 12/400，字母间距 0.02em；KPI 大数字 32–40/600，用等宽字体并开启 `font-variant-numeric: tabular-nums`；
- 圆角：卡片 16px，输入框和按钮 10px，徽章用全圆角；
- 阴影：`0 1px 0 rgba(255,255,255,0.04) inset, 0 20px 40px -24px rgba(0,0,0,0.6)`；
- 间距用 4 的倍数；页面内边距 32px；卡片间距 20px。

### 3.3 氛围背景 `OceanBackground`

- 底色：`--bg-0` → `--bg-1` 的径向渐变（左上角透出一点青色光晕，右下角透出一点橙色光晕，透明度不超过 0.12）；
- 叠加一层**海图网格**（40px 间距的 1px 线，透明度 0.03），再加几条稀疏的等深线（SVG path，透明度 0.04）；
- 底部 2–3 层 SVG 波浪，周期 18–30 s 缓慢横向流动，透明度 0.05–0.08；
- `prefers-reduced-motion` 时全部静止。

### 3.4 动效原则

- 页面切换：淡入 + 上移 8px，时长 220ms；
- 数字变化用 `NumberTicker` 滚动；
- 列表重排用 Framer Motion 的 `layout`，弹簧参数 `stiffness: 380, damping: 32`；
- 不要无意义的循环动画，悬停反馈只做轻微的提亮或描边变化。

### 3.5 数字格式（`lib/format.ts`）

- `formatTon(v)`：≥ 1e8 显示 `x.xx 亿吨`，≥ 1e4 显示 `x.xx 万吨`，否则显示 `x 吨`；
- 悬停 Tooltip 显示精确值，带千分位：`72,400,000 吨`；
- 百分比保留 1 位小数；增长率带符号和箭头：`▲ 12.3%`（teal）/ `▼ 2.1%`（danger）/ `—`（null）。

---

## 4. 布局 `AppShell`

- **左侧边栏**（宽 248px，可以收起成 72px 的图标栏；移动端变成抽屉）：
  - 顶部 Logo：锚 / 集装箱图标 + `PortRank`，下面一行小字"港口吞吐量统计与排名"；
  - 导航：总览 `LayoutDashboard`、数据录入 `PackagePlus`、排名榜单 `Trophy`、码头查询 `Search`、算法实验室 `FlaskConical`、增长榜 `TrendingUp`；
  - 当前页用左侧 2px 橙色指示条 + 浅色背景，指示条在切换时用 `layoutId` 平滑滑动；
  - 底部：顺序表容量进度条 `12 / 2000`。
- **顶栏**（高 64px，毛玻璃，吸顶）：左边显示页面标题和面包屑；右边依次是：
  - 连接状态胶囊：已连接时显示 `● C 后端 · :8080`（绿点带呼吸效果）；Mock 模式时显示 `◐ Mock 模式`（橙色），点击可以重新检测；
  - 全局快捷搜索按钮（`/` 键聚焦，跳到查询页）；
  - "载入示例数据" / "清空"菜单（清空前要二次确认）。

---

## 5. 页面需求

### 5.1 总览 `/`

1. **KPI 卡 × 4**（一行四列，窄屏两列）：
   - 码头总数（副文本：容量占用率）；
   - 年总吞吐量（`formatTon`，副文本：平均每个码头的吞吐量）；
   - 榜首码头（名称 + 吞吐量，金色细描边）；
   - 增速最快（名称 + `▲ 25.2%`，青色）。
   每张卡右上角放一个淡色图标，数字用 `NumberTicker`。
2. **Top 10 吞吐量**：横向柱状图，柱子用橙色到透明橙的渐变，圆角 6，名称在左，数值在右；悬停高亮并显示 Tooltip。
3. **吞吐量份额**：环形图，显示前 5 名 + 其他，中心显示总量。
4. **最近插入日志**（来自 Zustand，最多 8 条）：时间、名称、插入位置、`比较 k 次 · 移动 m 次`，点击可以跳到录入页回放这次插入的动画。
5. 数据为空时显示 `EmptyState`：一艘线条风格的小货轮 SVG +"还没有码头数据"+ 两个按钮"载入示例数据 / 去录入"。

### 5.2 数据录入 `/entry`（核心演示页）

页面顶部用 Segmented 切换"单条录入 / 批量导入"。

**单条录入**：左边是表单卡（宽 360px），右边是**插入过程可视化**卡。

- 表单字段：码头名称、本年吞吐量（吨）、去年吞吐量（吨，可以不填）。数字输入时实时显示格式化预览（如 `= 3.05 亿吨`），并显示预计增长率；
- 前端先校验（名称 1–63 字节，不能含逗号或引号；吞吐量是非负整数）；后端返回 409 时，在名称框下面显示错误提示；
- 提交成功后：toast 提示"已插入第 10 位"，然后自动开始播放动画。

**`InsertionVisualizer`（重点，要做得漂亮）**

- 把顺序表画成一排**集装箱方块** `ContainerCell`（宽 96、高 64，表面有竖向波纹线，像集装箱侧板）。每个方块上面一行小字是下标 `#i`，方块里是缩写名称和 `formatTon`；`data[0]` 哨兵画成虚线框，标注"哨兵"；
- 元素多于 9 个时，只显示插入位置附近的窗口（左右各 4 个），两端用 `…` 表示省略，并显示一个缩略刻度条，标出当前窗口在整张表中的位置；
- 新元素一开始悬浮在表尾上方（橙色描边、轻微发光），然后按后端返回的 `trace` 逐步播放：
  - `compare`：新元素移到被比较方块的正上方，被比较的方块描边闪一下（结果为 true 时用橙色，false 时用青色），旁边气泡显示 `3050万 > 2980万 ?  是`；
  - `shift`：被比较的方块用 `layout` 动画向右平移一格，原位置留下一个虚线空位；
  - `place`：新元素用弹簧动画落入空位，落位时溅起一圈淡淡的涟漪；
- 播放控制条 `TracePlayer`：播放 / 暂停、上一步 / 下一步、重播、速度 0.5× / 1× / 2× / 4×、进度条（可以拖动）；
- 右侧实时计数面板：`比较次数`、`移动次数`、`插入位置`，数字随每一步增加；下面显示对应的伪代码（等宽字体），当前执行的那一行高亮：

  ```text
  L.data[0] = e;            // 哨兵
  i = L.length;
  while (e 排在 data[i] 前面) {
      data[i+1] = data[i];  // 后移
      i--;
  }
  data[i+1] = e;            // 落位
  ```

- `traceTruncated = true` 时，提示"轨迹过长，只演示前 400 步"。

**批量导入**

- 一个文本框，支持粘贴 CSV（`名称,本年吞吐量,去年吞吐量`，可以带表头），也支持拖入或上传 `.csv` 文件；
- 解析后显示预览表：每行带校验状态（✓ / ✗ 原因），重复名称（包括和现有数据重复）要标出来；
- 点"导入 N 条"后调用 batch 接口。结果卡显示：成功数、失败列表、总比较次数、总移动次数，以及一张"每条记录的比较次数"迷你柱状图（用来说明：越早插入的比较越少，越大的值插入越靠前、比较越多）。

### 5.3 排名榜单 `/ranking`

- 工具栏：名称筛选（只在前端过滤，不改变名次）、密度切换（舒适 / 紧凑）、导出 CSV；
- 表格列：名次（前三名用金 / 银 / 铜奖牌形 `RankBadge`，并列名次加"并列"小标）、码头名称、本年吞吐量（数字 + 行内 `ThroughputBar`，长度按最大值归一化）、份额、去年吞吐量、同比（`GrowthTag`）、操作（编辑 / 删除）；
- 刚插入或刚修改的行有 1.5 s 的橙色底色渐隐闪烁，并自动滚动到可见区域；
- 编辑：用 Dialog 修改吞吐量，提交 PUT 后 toast 提示"名次 5 → 2"，行用 `layout` 动画移动到新位置；
- 删除：二次确认后提交 DELETE；
- 超过 100 行时分页（每页 50 行）。

### 5.4 码头查询 `/query`

- 页面中央是一个大搜索框（高 56px，左边放搜索图标，右边显示 `/` 快捷键提示）；输入时 200ms 防抖调用 suggest 接口，下拉显示联想结果（名次 + 名称 + 吞吐量，命中的部分高亮），支持键盘上下选择、回车确认；
- **结果卡**（命中时）：
  - 左边是超大的名次 `#3`（96px，等宽字体，前三名用奖牌色渐变文字），下面写 `共 12 个码头`；
  - 中间是名称、本年吞吐量、去年吞吐量、同比、份额；
  - 右边是百分位圆环："超过 75% 的码头"；
  - 下面一行是三个小指标：`距上一名 −1390 万吨`、`领先下一名 +660 万吨`、`顺序查找比较 3 次`（旁边放一个 ⓘ Tooltip，解释为什么按名称查只能顺序查找，时间复杂度 O(n)）；
  - 再下面是"排名邻居"：最多 5 行的迷你榜单，当前码头高亮；
- 未命中：显示"未找到「xxx」"、本次比较次数，以及"你是不是要找"的建议胶囊（点击后直接查询）；
- 地址栏同步查询参数 `?name=`，方便分享和刷新。

### 5.5 算法实验室 `/lab`

**左边是参数面板**（宽 320px，吸顶）：

- 数据来源：Segmented `随机生成 / 当前榜单数据`；
- 规模 n：滑块（10–20000，对数刻度）+ 快捷选项 `100 / 1k / 5k / 20k`；
- 初始分布：`随机 / 已降序（最好） / 升序（最坏） / 基本有序`，每个选项下面有一行小字说明对插入排序的影响；
- 算法：多选 `快速排序`、`直接插入排序`；
- 重复次数：1–20；随机种子：数字输入框 + 骰子按钮；
- "运行实验"主按钮（运行中显示进度动画）；n ≥ 10000 并且选了插入排序时提示"可能需要数秒"。

**右边是结果区**：

1. **对比卡**（每个算法一张，并排）：算法名 + 复杂度徽章（`O(n log n)` / `O(n²)`）+ 稳定性徽章；三个大数字：比较次数、移动次数、平均耗时（ms）。卡片底部写倍数结论，例如：
   `直接插入排序的比较次数是快速排序的 38.7 倍`；
2. **一致性徽章**：`✓ 两种排序结果逐项一致`（青色）；来源是当前榜单时，再显示一个 `✓ 与维护中的有序表一致`；
3. **柱状对比图**：分组柱状图（比较次数 / 移动次数 / 耗时三组），支持切换线性 / 对数坐标；
4. **规模实验**：按钮"一键规模实验"，sizes 默认为 `[100, 500, 1000, 2000, 5000, 10000]`，调用 scaling 接口。画折线图：x 轴为 n，y 轴为比较次数，可以切换对数坐标；两条实线是实测值，两条虚线是理论参考值 `n·log₂n` 和 `n²/4`；图例可以点击隐藏；
5. **排序结果预览**：前 10 条结果的迷你表格；
6. **知识卡**：复杂度对照表（最好 / 平均 / 最坏 / 空间 / 稳定性），以及三条简短结论，例如"数据基本有序时插入排序接近 O(n)，这正是'边录入边插入'这个场景适合用直接插入的原因"。

### 5.6 增长榜 `/growth`

- 顶部是"增速冠军"主卡：大号的增长率 `▲ 25.2%`，青色光晕，显示码头名称和"去年 → 今年"的对比（两根并排的细柱）；
- 主体是正负发散条形图：零线居中，正增长向右（teal），负增长向左（danger），按增长率排序；
- 右边是 Top N 选择（5 / 10 / 全部），并说明"有 k 个码头因为没有去年数据，不参加排名"；
- 页面上要注明：增长榜是在副本上排序得到的，不会改变吞吐量主榜。

---

## 6. API 层

### 6.1 类型（`api/types.ts`，和后端契约完全一致）

```ts
export interface ApiEnvelope<T> { code: number; message: string; data: T }

export interface Terminal {
  position: number; rank: number; name: string;
  throughput: number; lastYear: number;
  growthRate: number | null; share: number;
}
export type TraceStep =
  | { type: 'compare'; index: number; result: boolean }
  | { type: 'shift'; from: number; to: number }
  | { type: 'place'; index: number };

export interface InsertResult {
  item: Terminal; insertPosition: number; lengthBefore: number;
  comparisons: number; moves: number; trace: TraceStep[]; traceTruncated: boolean;
}
export interface BatchResult {
  inserted: number; total: number; totalComparisons: number; totalMoves: number;
  failed: { index: number; name: string; code: number; reason: string }[];
  results: { name: string; insertPosition: number; comparisons: number; moves: number }[];
}
export interface SearchHit {
  found: true; item: Terminal; total: number; comparisons: number; percentile: number;
  prev: Terminal | null; next: Terminal | null;
  gapToPrev: number | null; gapToNext: number | null; neighbors: Terminal[];
}
export interface SearchMiss { found: false; comparisons: number; suggestions: string[] }

export type Algorithm = 'quick' | 'insertion';
export type Distribution = 'random' | 'sorted' | 'reversed' | 'nearly_sorted';
export interface BenchmarkReq {
  source: 'random' | 'current'; size: number; distribution: Distribution;
  algorithms: Algorithm[]; repeat: number; seed: number;
}
export interface AlgoResult {
  algorithm: Algorithm; label: string; comparisons: number; moves: number;
  timeMs: number; complexity: string; stable: boolean;
}
export interface BenchmarkRes {
  size: number; distribution: Distribution; source: string; repeat: number;
  results: AlgoResult[]; consistent: boolean; matchesMaintained: boolean | null;
  preview: { position: number; name: string; throughput: number }[];
}
export interface ScalingRes {
  distribution: Distribution;
  series: { algorithm: Algorithm; label: string;
            points: { size: number; comparisons: number; moves: number; timeMs: number }[] }[];
  reference: { size: number; nLogN: number; nSquaredOver4: number }[];
}
export interface GrowthRes { items: (Terminal & { growthRank: number })[]; fastest: Terminal | null; excluded: number }
```

### 6.2 接口列表

| 方法 | 路径 | 请求 | 返回 data |
|---|---|---|---|
| GET | `/health` | — | `{status, version, count, capacity}` |
| GET | `/terminals` | — | `{total, totalThroughput, items: Terminal[]}` |
| POST | `/terminals` | `{name, throughput, lastYear?}` | `InsertResult` |
| POST | `/terminals/batch` | `{items: [...]}` | `BatchResult` |
| PUT | `/terminals` | `{name, throughput, lastYear?}` | `{item, oldRank, newRank, oldPosition, newPosition, comparisons, moves}` |
| DELETE | `/terminals?name=` | — | `{deleted, total, moves}` |
| GET | `/terminals/search?name=` | — | `SearchHit \| SearchMiss` |
| GET | `/terminals/suggest?q=` | — | `{items: {name, rank, throughput}[]}` |
| GET | `/growth?top=` | — | `GrowthRes` |
| POST | `/sort/benchmark` | `BenchmarkReq` | `BenchmarkRes` |
| POST | `/sort/scaling` | `{sizes, distribution, algorithms, repeat, seed}` | `ScalingRes` |
| POST | `/data/seed` · `/data/reset` | — | `{total}` |

错误码：`1001` 参数不合法，`1002` 名称重复，`1003` 表满，`1004` 实验参数越界，`2001` 码头不存在。`client.ts` 遇到 `code ≠ 0` 时抛出 `ApiError(code, message)`，由页面根据 code 给出友好的中文提示。查询参数一律用 `encodeURIComponent` 编码（名称是中文）。

### 6.3 Mock 模式（`api/mock.ts`）

- 启动时请求 `/health`（超时 1.5 s）；失败就进入 Mock 模式，顶栏显示橙色胶囊，并弹一次 toast"未检测到 C 后端，已切换到 Mock 模式"；之后每 15 s 在后台重新检测一次，检测到后端后提示是否切换回去；
- Mock 必须**实现和后端一样的算法和计数口径**（放在 `lib/algorithms.ts`，前端其他地方也可以复用）：
  - 顺序表用数组，`data[0]` 作哨兵；全序比较：吞吐量降序，相同时按名称的 UTF-8 字节序升序（用 `TextEncoder` 比较字节）；
  - 有序直接插入要生成同样的 `trace`；
  - 直接插入排序（教材版，已降序时比较 n−1 次、移动 0 次）、快速排序（三数取中）；
  - 规模实验在 Mock 中用 `performance.now()` 计时；
  - 示例数据和后端一致（12 个码头，见下表），数据存在 `localStorage`。

| 码头 | 本年（吨） | 去年（吨） |
|---|---|---|
| 宁波舟山港·北仑码头 | 98500000 | 91200000 |
| 上海港·洋山深水港区 | 86300000 | 80100000 |
| 青岛港·前湾码头 | 72400000 | 70900000 |
| 广州港·南沙码头 | 65800000 | 58700000 |
| 天津港·北疆码头 | 61200000 | 62500000 |
| 深圳港·盐田码头 | 57600000 | 55000000 |
| 厦门港·海沧码头 | 43900000 | 39800000 |
| 大连港·大窑湾码头 | 38700000 | 40200000 |
| 日照港·石臼码头 | 36500000 | 31900000 |
| 连云港·庙岭码头 | 29800000 | 27600000 |
| 北部湾港·钦州码头 | 27300000 | 21800000 |
| 烟台港·西港区码头 | 21600000 | 20900000 |

---

## 7. 体验细节

- 所有加载状态用 Skeleton（形状和真实内容一致），不要用全屏转圈；
- 表单回车提交；`Esc` 关闭弹窗；`/` 聚焦查询；
- 焦点环用 2px 的 `--sky` 外描边；对比度满足 WCAG AA；图标按钮带 `aria-label`；
- 响应式：≥ 1280px 时效果最佳；768–1279px 时侧栏收起成图标栏；< 768px 时侧栏变抽屉、卡片单列、可视化区域可以横向滚动；
- 数字一律用等宽字体；长名称省略显示，悬停显示全名；
- 页面标题同步到 `document.title`，例如 `排名榜单 · PortRank`。

---

## 8. 输出要求

1. 先给出完整目录树和 `package.json`（依赖版本写具体）；
2. 然后**按文件逐个给出完整代码**（每个文件第一行注释写路径），不能省略、不能写"其余类似"；
3. 最后给出：启动步骤（`pnpm i && pnpm dev`）、怎样连接 C 后端、怎样强制进入 Mock 模式（`VITE_FORCE_MOCK=true`），以及一张"课程需求 → 页面 / 组件"的对照表。

## 9. 自检清单

- [ ] 不启动后端时 `pnpm dev`，6 个页面都能完整操作（Mock 模式）
- [ ] 启动 C 后端后，状态胶囊变绿，数据来自后端
- [ ] 插入动画的每一步和后端返回的 `trace` 严格对应，计数一致
- [ ] 对比实验显示比较次数 / 移动次数 / 耗时，并显示一致性徽章；规模曲线带理论参考线
- [ ] 查询中文名称正常，并列名次显示正确
- [ ] 视觉统一：暗色海港主题、橙 / 青 / 蓝三色体系、等宽数字、毛玻璃卡片；没有默认样式的"裸"组件
- [ ] `pnpm build` 零 TypeScript 错误，ESLint 无报错

=== PROMPT 结束 ===

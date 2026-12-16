# Prompt：PortRank 前端修改 · 改为「按年份录入」（React）

> 使用方法：把「=== PROMPT 开始 ===」到「=== PROMPT 结束 ===」之间的全部内容，连同**现有的 frontend 代码**（或在 AI 编辑器里打开 frontend 目录）一起发给 AI 编码助手。
> 接口契约和[后端修改 Prompt 第 4 节](./04_后端修改Prompt_按年份录入.md)（v2）完全一致。

=== PROMPT 开始 ===

## 0. 背景与任务

我已经有一个「港口货物吞吐量统计与排名系统（PortRank）」的前端：React 18 + TypeScript + Vite + Tailwind + TanStack Query + Zustand + Framer Motion + Recharts，"深海港湾"暗色主题，包含 6 个页面（总览 / 数据录入 / 排名榜单 / 码头查询 / 算法实验室 / 增长榜），并且有一个 TS 版算法实现的 Mock 模式。

**目前的问题**：录入表单是"本年吞吐量 + 去年吞吐量"，年份不明确，也存不了多年的数据。

**这次的任务**：改成**按年份录入**。每条数据是"`年份 + 码头名称 + 吞吐量`"，后端按年份分别维护有序排名表。前端要提供全局年份切换、各年度的榜单、名次变化、任意两个年份的增长对比，以及码头的历年走势。

请**先通读现有代码**，在原有的结构、设计系统（Design Tokens、组件库、动效原则）上做增量修改。视觉风格保持一致，不要推倒重写。

---

## 1. 数据模型与类型（`api/types.ts`）

删除所有 `lastYear` 相关的字段和 UI，按下面的定义修改或新增：

```ts
export interface Terminal {
  year: number; position: number; rank: number;
  name: string; throughput: number; share: number;
  prevYear: number; prevThroughput: number | null; prevRank: number | null;
  rankChange: number | null; isNew: boolean; growthRate: number | null;
}
export interface YearSummary { year: number; count: number; totalThroughput: number }
export interface YearsRes { years: YearSummary[]; latest: number | null }

export interface TerminalsRes {
  year: number | null; total: number; totalThroughput: number;
  prevYearTotal: number | null; items: Terminal[];
}
export interface InsertReq { year: number; name: string; throughput: number }
export interface InsertResult {
  year: number; yearCreated: boolean; yearLookupComparisons: number;
  item: Terminal; insertPosition: number; lengthBefore: number;
  comparisons: number; moves: number; trace: TraceStep[]; traceTruncated: boolean;
}
export interface BatchResult {
  inserted: number; totalComparisons: number; totalMoves: number; yearsCreated: number[];
  byYear: { year: number; inserted: number; comparisons: number; moves: number; total: number }[];
  failed: { index: number; year: number; name: string; code: number; reason: string }[];
  results: { year: number; name: string; insertPosition: number; comparisons: number; moves: number }[];
}
export interface HistoryPoint { year: number; throughput: number; rank: number; total: number; growthRate: number | null }
export interface SearchHit {
  found: true; year: number; item: Terminal; total: number; comparisons: number;
  yearLookupComparisons: number; percentile: number;
  prev: Terminal | null; next: Terminal | null; gapToPrev: number | null; gapToNext: number | null;
  neighbors: Terminal[]; history: HistoryPoint[];
}
export interface SearchMiss { found: false; year: number | null; comparisons: number; suggestions: string[]; availableYears: number[] }

export interface GrowthItem {
  growthRank: number; name: string; fromThroughput: number; toThroughput: number;
  growthAbs: number; growthRate: number | null; cagr: number | null;
  fromRank: number; toRank: number; rankChange: number;
}
export interface GrowthRes {
  from: number; to: number; span: number; items: GrowthItem[]; fastest: GrowthItem | null;
  excluded: { onlyInFrom: string[]; onlyInTo: string[] };
}
export interface TrendRes {
  years: number[]; totals: YearSummary[];
  series: { name: string; points: { year: number; throughput: number | null; rank: number | null }[] }[];
}
// BenchmarkReq 增加可选字段 year；BenchmarkRes 增加 year: number | null
```

## 2. 接口变化（`api/client.ts` + `api/hooks.ts`）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/years` | **新增** `useYears()` |
| DELETE | `/years?year=` | **新增** 删除整个年份 |
| GET | `/terminals?year=` | `useTerminals(year)`，queryKey 里带上 year |
| POST | `/terminals` | 请求体 `{year, name, throughput}` |
| POST | `/terminals/batch` | 每条都带 year，最多 2000 条 |
| PUT | `/terminals` | `{year, name, throughput}` |
| DELETE | `/terminals?year=&name=` | |
| GET | `/terminals/search?name=&year=` | 返回值多了 `history`、`availableYears` |
| GET | `/terminals/suggest?q=&year=` | year 可选 |
| GET | `/growth?from=&to=&top=` | 返回 `GrowthRes`（结构变了） |
| GET | `/trend?top=&year=` 或 `?names=` | **新增** `useTrend()`，names 用逗号拼接后再 `encodeURIComponent` |
| POST | `/sort/benchmark` | source = current 时传 `year` |

- 新增错误码提示：`1005` →"年份需为 1900–2100 的整数"；`2002` →"该年份暂无数据"；`1002` 的提示文案改成"该年份已存在同名码头"。
- 任何写操作成功后，让 `['years']`、`['terminals', year]`、`['growth']`、`['trend']`、`['search']` 这些查询失效并重新获取。

---

## 3. 全局年份（新增，核心交互）

- Zustand 新增 `selectedYear: number | null`，并和 URL 查询参数 `?year=` 双向同步（刷新、分享后状态不丢）；首次加载时取 `/years` 返回的 `latest`；
- **顶栏年份切换器 `YearSwitcher`**：放在连接状态胶囊左边，样式是胶囊下拉：
  - 显示 `2025 年度 ▾`；展开后按年份倒序列出所有年份，每行写 `2025 · 13 个码头 · 6.70 亿吨`；当前年份用橙色指示条标出；
  - 两边各有一个 `‹ ›` 小箭头，用来切换到相邻的年份；键盘 `[` / `]` 也能切换；
  - 底部有"＋ 录入新年份数据"，点击后跳到录入页，并把年份输入框聚焦；
  - 删除年份放在年份下拉每一行的 `⋯` 菜单里，需要二次确认（"将删除 2021 年全部 12 条记录"）。
- **切换年份时的动效**：榜单行用 `name` 作为 key，配合 Framer Motion `layout`，切换年份时同一个码头**平滑移动到它在新年份的名次**；KPI 数字用 `NumberTicker` 滚动过渡。这是这次改版的视觉亮点，要做得顺滑。
- 还没有任何年份时，全站显示空状态，引导用户"载入示例数据"或"录入第一条年度数据"。

---

## 4. 各页面修改

### 4.1 数据录入 `/entry`

**单条录入表单**（字段顺序：年份 → 码头名称 → 吞吐量）：

- **年份**：组合输入框，下拉列出已有年份（倒序），也可以直接输入新的四位年份（1900–2100）。默认是 `selectedYear`；如果输入的年份还不存在，旁边显示一个青色徽章 `新年份`；
- **码头名称**：Combobox，联想来源是所有年份的名称（`suggest` 不传 year），**这样可以避免同一个码头在不同年份写成不同的名字**；
- **吞吐量（吨）**：保留原来的格式化预览（`= 3.05 亿吨`）；
- **实时提示卡**（名称和年份都填好后显示）：
  - 该码头在上一年有记录时：显示 `2024 年：2260 万吨 · 第 11 名`，以及预计同比增长 `▲ 35.0%`；
  - 该年份已经有同名码头时：显示橙色警告"该码头 2025 年数据已存在"，提交按钮变为不可用，并提供"去榜单编辑"的链接；
  - 码头完全是新的：显示"新码头，首次录入"。
- 提交成功后的 toast 文案：`已插入 2025 年度第 10 位`；如果新建了年份，再追加一句 `· 已新建 2025 年度顺序表`。

**插入过程可视化 `InsertionVisualizer`**：

- 卡片标题改为 `2025 年度顺序表 · 共 13 条`，数据来自所录入年份的那张表；
- 如果是新年份（`yearCreated = true`），先播放一段约 600ms 的前奏：一个"年份标签"按升序滑入年份时间轴，显示 `折半查找比较 k 次 → 插入年份索引第 p 位`，然后出现只有哨兵的空表，再接上原来的插入动画；
- 在可视化区域上方加一条细的**年份时间轴**（每个年份是一个小圆点，当前年份高亮），直观表现"两层顺序表"的结构：外层是按年份升序的索引，内层是按吞吐量降序的年度表；
- 伪代码面板顶部增加两行，和后端逻辑保持一致：
  ```text
  t = 折半查找年份索引(year);   // 不存在则有序插入新年份
  L = t.list;
  ```

**批量导入**（自动识别两种格式，并在文本框上方显示识别结果的徽章）：

- **长表格式**：`年份,码头名称,吞吐量`（可以带表头）；
- **宽表格式**：`码头名称,2021,2022,2023,2024,2025`，表头第一列是名称，其余列都是四位年份，空单元格表示该年没有数据。自动展开成长表；
- 预览表**按年份分组**，可以折叠，每组标题写 `2024 · 13 条 · 其中新码头 1 条`；用 ✗ 标出非法年份、同一年份内的重复记录，以及和已有数据冲突的记录；
- 导入结果卡：总成功数、新建的年份（徽章列表）、按年份统计的表格（成功条数 / 比较次数 / 移动次数）、失败列表，并保留"每条记录的比较次数"迷你柱状图（按年份分色）；
- 提供"下载模板"按钮，长表、宽表各一份 CSV。

### 4.2 总览 `/`

- 页面标题旁边显示 `2025 年度`；所有 KPI 都按 `selectedYear` 计算：
  - 码头数（副文本：`较 2024 年 +1`）；
  - 年度总吞吐量（副文本：同比 `▲ 7.5%`，用 `prevYearTotal` 计算）；
  - 榜首码头；
  - 增速最快（副文本：`2024 → 2025`）；
- **新增"历年总吞吐量"面积图**：x 轴是年份，面积用橙色渐变填充，点上显示数值，当前年份的点放大并加光晕；点击某个年份的点就切换到该年份；
- **新增"Top 5 排名走势"折线图（bump chart）**：用 `/trend?top=5`，y 轴是名次，并且**反转**（第 1 名在最上面），每个码头一条线，线尾标注码头名称；某年没有数据时线断开（`connectNulls={false}`）；悬停时只高亮这一条线，其余线变淡；
- Top 10 柱状图和份额环形图都改为显示当前年份的数据；
- 最近插入日志的每一条都带上年份标签。

### 4.3 排名榜单 `/ranking`

- 页面标题写 `2025 年度排名`，右侧也放一个年份切换器（和顶栏共享状态）；
- 列调整为：
  `名次` | `变化`（`▲2` 青色 / `▼1` 红色 / `—` 灰色 / `NEW` 橙色小徽章；上一年没有数据时整列隐藏）| `码头名称` | `2025 年吞吐量`（数字 + 行内条）| `份额` | `2024 年吞吐量` | `同比`；
- 列标题里的年份要根据 `selectedYear` 动态生成；
- 编辑弹窗显示年份（只读）和吞吐量；删除时的确认文案带上年份；
- 导出 CSV 时导出当前年份的数据（长表格式）。

### 4.4 码头查询 `/query`

- 搜索框右边加一个年份选择器：默认是"最新记录"，也可以选择具体年份；URL 同步 `?name=&year=`；
- 结果卡的名次显示 `#3 / 13 · 2025 年`；小指标里增加 `年份定位：折半查找 k 次`，和原来的 `顺序查找比较 n 次` 并列（Tooltip 里解释：年份索引有序，所以可以二分；年度表按吞吐量排序，按名称只能顺序查找）；
- **新增"历年记录"区块**：
  - 双轴组合图：柱子表示吞吐量（左轴，橙色渐变），折线表示名次（右轴，反转，青色），缺年的地方留空；
  - 下面是历年表格：年份 / 吞吐量 / 名次 / 总数 / 同比；当前查看的年份所在行高亮；点击某一行就切换到那一年的结果；
- 未命中但 `availableYears` 不为空时，显示："「xxx」在 2025 年没有记录，可以查看：`2023` `2024`"（胶囊，点击后切换年份重新查询）。

### 4.5 增长榜 `/growth`

- 顶部是对比控制条：`起始年份 ▾  ⇄  截止年份 ▾`（中间是交换按钮），旁边有快捷胶囊 `同比（上一年 → 本年）`、`近 3 年`、`全周期（最早 → 最新）`；如果 from ≥ to，就禁止查询并给出提示；
- "增速冠军"主卡：显示增长率；跨度大于 1 年时再显示年均复合增长率 `CAGR ▲ x%`；用两根细柱展示 `2024 → 2025` 的吞吐量对比，并显示名次变化 `第 11 → 第 10 名`；
- 发散条形图保持不变（正增长为青色，负增长为红色）；Tooltip 显示起止吞吐量、增长量、增长率、CAGR、名次变化；
- 列表里新增 `名次变化` 和 `CAGR` 列（跨度为 1 年时隐藏 CAGR 列）；
- 底部有一个可折叠的"未参与对比"区：`新出现的码头（仅 2025 有）`、`退出的码头（仅 2024 有）`，用胶囊列出；
- 页面说明文字改为："增长榜在副本上排序，不会改变任何年度的吞吐量排名"。

### 4.6 算法实验室 `/lab`

- "数据来源 · 当前榜单"改名为 `2025 年度数据`（跟随 `selectedYear`），并在旁边放一个小的年份下拉框，可以单独选择；
- 一致性徽章的文案改为 `✓ 与 2025 年度有序表一致`；
- 其他部分不变。

---

## 5. Mock 模式同步修改（`lib/algorithms.ts` + `api/mock.ts`）

- 数据结构改为两层：`years: { year: number; list: Terminal[] /* [0] 为哨兵 */ }[]`，按年份升序；
- 年份查找用**折半查找**，并统计比较次数；新年份用**有序直接插入**的方式插入年份数组；年度表的插入、删除、排名逻辑沿用原来的代码；
- 实现 v2 的全部接口，包括 `/years`、`/trend`、新的 `/growth` 和 `history`，字段、`null` 的处理规则、错误码都要和后端一致：
  - "上一年"指自然年 `year − 1`；
  - `rankChange = prevRank − rank`；
  - `cagr` 只在跨度大于 1 年时计算；
  - 年份范围 1900–2100；
- localStorage 的 key 升级为 `portrank:v2`；如果检测到旧的 `portrank:v1` 数据，就自动迁移：`throughput` 记入 2025 年，`lastYear > 0` 时记入 2024 年；迁移完成后弹一次 toast；
- 示例数据换成下表（和后端一致；一共 5 个年份、63 条记录；— 表示没有记录）：

| 码头 | 2021 | 2022 | 2023 | 2024 | 2025 |
|---|---|---|---|---|---|
| 宁波舟山港·北仑码头 | 79700000 | 84900000 | 87500000 | 91200000 | 98500000 |
| 上海港·洋山深水港区 | 70700000 | 73900000 | 78100000 | 80100000 | 86300000 |
| 青岛港·前湾码头 | 64100000 | 65600000 | 69200000 | 70900000 | 72400000 |
| 广州港·南沙码头 | 53100000 | 54500000 | 55900000 | 58700000 | 65800000 |
| 天津港·北疆码头 | 53700000 | 55200000 | 59500000 | 62500000 | 61200000 |
| 深圳港·盐田码头 | 45900000 | 49900000 | 53100000 | 55000000 | 57600000 |
| 厦门港·海沧码头 | 32900000 | 35800000 | 37500000 | 39800000 | 43900000 |
| 大连港·大窑湾码头 | 35000000 | 36400000 | 39300000 | 40200000 | 38700000 |
| 日照港·石臼码头 | 28900000 | 30100000 | 31000000 | 31900000 | 36500000 |
| 连云港·庙岭码头 | 23400000 | 24800000 | 25600000 | 27600000 | 29800000 |
| 北部湾港·钦州码头 | 18500000 | 19600000 | 20500000 | 21800000 | 27300000 |
| 烟台港·西港区码头 | 19200000 | 19900000 | 20400000 | 20900000 | 21600000 |
| 北部湾港·防城港码头 | — | — | 18000000 | 22600000 | 30500000 |

**seed 的插入顺序**：按年份升序，年度内按表格从上到下的顺序逐条有序插入。

---

## 6. 新增 / 修改的组件建议

| 组件 | 说明 |
|---|---|
| `components/year/YearSwitcher.tsx` | 顶栏年份胶囊下拉 + `‹ ›` + 快捷键 |
| `components/year/YearInput.tsx` | 录入表单里的年份组合输入框（已有年份 + 自由输入 + "新年份"徽章） |
| `components/year/YearTimeline.tsx` | 可视化区域上方的年份时间轴（两层顺序表的示意） |
| `components/year/YearRangePicker.tsx` | 增长榜的起止年份选择 + 交换 + 快捷胶囊 |
| `components/terminal/RankChange.tsx` | `▲2 / ▼1 / — / NEW` |
| `components/charts/TotalTrendArea.tsx` | 历年总吞吐量面积图 |
| `components/charts/RankBump.tsx` | 名次走势（y 轴反转） |
| `components/charts/HistoryCombo.tsx` | 吞吐量柱子 + 名次折线的双轴图 |
| `lib/csv.ts` | 增加长表 / 宽表的识别和互相转换，以及两份模板的生成 |
| `lib/format.ts` | 增加 `formatYear`、`formatRankChange`、`formatCagr` |

所有新组件都要沿用现有的 Design Tokens（橙 / 青 / 蓝三色体系、毛玻璃卡片、等宽数字、16px 圆角），不能出现没有样式的"裸"组件。

---

## 7. 输出要求

1. 先列出**改动文件清单**（新增 / 修改 / 删除）以及每个文件的改动要点；
2. 对每个新增或修改的文件，**给出修改后的完整代码**（不要只给 diff，不要省略），第一行注释写文件路径；没改动的文件不用输出；
3. 最后给出：验证步骤（Mock 模式和连接 C 后端两种情况都要有），以及一张"按年份录入需求 → 页面 / 组件"的对照表。

## 8. 自检清单

- [ ] 前端代码和 UI 里不再出现"去年吞吐量"这个输入项，也不再出现 `lastYear`（迁移逻辑除外）
- [ ] 顶栏可以切换年份，URL 里的 `?year=` 同步；切换年份时榜单行平滑重排
- [ ] 可以录入新年份；同一年份重复录入时，前端提前拦截，后端返回 409 时也能正确提示
- [ ] 批量导入能识别长表和宽表，并按年份分组预览
- [ ] 榜单显示名次变化和同比；增长榜支持任意两个年份对比，跨度大于 1 年时显示 CAGR
- [ ] 查询页显示历年双轴图和历年表格；未命中时给出有记录的年份
- [ ] Mock 模式和后端的行为一致；旧的 v1 本地数据能自动迁移
- [ ] `pnpm build` 零 TypeScript 错误，ESLint 无报错

=== PROMPT 结束 ===

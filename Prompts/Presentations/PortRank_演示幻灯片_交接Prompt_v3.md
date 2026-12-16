# PortRank 课堂演示 · 交接 Prompt（v3）

> 后续修改先按页 ID 定位，只读需要的区段。交付时仅回复新版本路径与变更点（≤ 5 行），不贴大段代码。

## 1. 现状

- 当前文件：`PortRank_演示幻灯片_v3.html`。9 页，单文件无外部依赖，1600×900 等比缩放。幻灯片版本 v3，展示的系统版本为 PortRank 2.0。
- 用途：课堂演示，只讲核心功能、数据结构与实现代码，不做客户汇报。
- 每次修改另存 HTML 和同版本交接 Prompt，在第 8 节追加记录；旧版不覆盖、不删除。
- `→`/空格/点击前进，`←` 后退，`O` 缩略图导航，`N` 备注，`F` 全屏，`Cmd+P` 导出。

## 2. 页面索引

| 页 | ID | 标题 | 额外步骤 |
|---|---|---|---:|
| 1 | s-cover | 封面 | 0 |
| 2 | s-arch | 核心功能演示 | 0 |
| 3 | s-ds | 两层顺序表 | 0 |
| 4 | s-year | 折半查找与新年份插入 | 0 |
| 5 | s-insert | 有序直接插入 | 3 |
| 6 | s-sort | 排序对比 | 0 |
| 7 | s-search | 历年查询与跨年增长 | 0 |
| 8 | s-api | 接口与旧数据迁移 | 0 |
| 9 | s-end | 课堂小结 | 0 |

## 3. 硬性约定

- `grep -n 'id="s-xxx"'` 定位 `<section class="slide …">`，不整文件重写。
- 版心上/左右/下间距 58/84/74，页脚约 y=826 以下。新增内容先检查高度和代码行宽。
- 代码块使用 `<pre class="code"><script type="text/plain">…</script></pre>`；原样写入，`data-hl` / `data-hl-steps` 行号从 1 开始。
- `data-step="0"` 进页显示；1–3 是前进步骤。只有 s-insert 保留分步。图标复用 `#i-xxx` 符号。

## 4. 动画和数据

- s-insert 原有动画：哨兵 → 比较后移 → 落位。年度内示例：[9850, 8630, 7240, 6580, 6120, 5760]，新值 7000（万吨，虚构），4 次比较、4 次移动、第 4 位。改数值须同步 HTML、脚本 `vals` / `NEW` 及固定阶段状态、文案；代码改行须同步 `data-hl-steps`。
- s-year 展示假设的年份数组；新建年份时年度表为空，第一条直接入第 1 位。s-insert 演示已有数据的年度，二者是不同情形。
- s-sort 的随机数据比较次数是历史实验样例，不标为 v3 重跑。

## 5. 常用组件

`.lesson`、`.lesson-body`、`.lesson-cols`、`.lesson-stack`、`.lesson-card`、`.codefig`；年度内插入沿用 `.id-*`、`.stats`。

## 6. 事实来源

- `backend/README.md`：年度容量、接口默认值、错误码、旧 CSV 迁移。不要写成“所有接口默认最新年”：榜单默认最新年；按名查找省略年份取该码头最近有记录年；写入须指定年份。
- `backend/include/common.h`、`backend/src/yearindex.c`、`seqlist.c`、`sort.c`、`search.c`：两层顺序表及算法。`router.c`、`storage.c`：接口和迁移细节。
- `frontend/src/components/viz/InsertionVisualizer.tsx`、`frontend/src/components/year/YearTimeline.tsx`、`frontend/src/api/mock.ts`：年份插入可视化与 Mock 兼容。

## 7. 自查

- 无头 Chrome 截图工具：`/private/var/folders/ml/yxqz3nmj1yq1rk601hmcwd840000gn/T/opencode/shots.mjs`（临时路径）；检查 `0 1 2 3 4.1 4.2@4400 4.3 5 6 7 8 ov`，页码从 0 开始。
- 确认无脚本错误、代码未裁切、正文不压页脚，插入三阶段与高亮一致，PDF 9 页且插入页打印最终状态。

## 8. 变更记录

- **v1**（2026-12-08）：16 页完整版，单张顺序表与排序实验。
- **v2**（2026-12-08）：精简为 9 页课堂演示，保留核心算法代码和年度化前的插入动画。
- **v3**（2026-12-08）：仍为 9 页，按年度录入重组内容；新增两层顺序表、年份折半查找与直接插入代码、历年查询/跨年增长，以及 API 2.0 和旧数据迁移。除年度内插入动画外，其他页面不分步。

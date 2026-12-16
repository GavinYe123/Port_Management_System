# PortRank 演示幻灯片 · 交接 Prompt（对应 v2）

> 用法：把本文件内容作为新会话的开场 Prompt，再附上修改需求。目标是让 AI 不必通读整个文件就能精确修改。
> 交付时只回复「新版本路径 + 变更点（≤ 5 行）」，不要贴大段代码。

## 1. 现状

- 幻灯片：`PortRank_演示幻灯片_v2.html`（单文件，无外部依赖；舞台固定 1600×900，随窗口等比缩放）
- 用途：**课堂演示**，只展示核心功能与实现代码（不是给客户做的汇报）
- 已完成：9 页 / 3 章；逐页截图验证通过，无 console error；`Cmd+P` 导出 9 页 PDF
- 交互：`→`/空格/点击 前进，`←` 后退，`O` 缩略图导航，`N` 演讲备注，`F` 全屏
- **版本规则**：每次修改另存为 `PortRank_演示幻灯片_v{N+1}.html`，旧版本保留，不覆盖、不删除；同时生成 `PortRank_演示幻灯片_交接Prompt_v{N+1}.md`，在第 8 节追加变更记录
- 源项目：`/Users/gavin/港口吞吐量排名系统`（后端 C11 + 前端 React 18，均已完成）。幻灯片内容的事实来源见第 6 节
- v1（16 页完整版）仍在同目录：已删的 7 页（目录 / 背景与目标 / 插入过程可视化 / 工程实践与测试 / 规模实验数据 / 总结与展望 / 前端页面与数据流）需要时从 v1 拷回

## 2. 页面索引（v2 行号，仅用于定位；改过之后以 `grep id` 为准）

| id | 行 | 标题 | 步数 | id | 行 | 标题 | 步数 |
|---|---|---|---:|---|---|---|---:|
| s-cover | 487–516 | 封面 | 0 | s-search | 770–846 | 查找、排名与增长榜 | 3 |
| s-arch | 518–557 | 总体架构 | 3 | s-mods | 847–941 | 后端关键函数地图 | 3 |
| s-ds | 558–627 | 数据结构设计 | 3 | s-api | 943–1002 | HTTP 接口 | 3 |
| s-insert | 629–704 | 有序直接插入（动画） | 3 | s-end | 1004–1021 | 谢谢观看 | 0 |
| s-sort | 706–768 | 排序对比实验 | 3 | | | | |

章节：`01 系统概览`（s-arch）· `02 数据结构与算法`（s-ds / s-insert / s-sort / s-search）· `03 系统实现`（s-mods / s-api）；封面与结尾无章节

文件分区：样式 7–432 · 背景 437–452 · 幻灯片 454–1023 · 页脚与备注 1025–1035 · 插入演示脚本 1039–1154 · 引擎 1155–1383

## 3. 硬性约定（破坏其中任何一条都会弄坏动画或排版）

1. **定位**：每页是 `<section class="slide" id="s-xxx">`。先 `grep -n 'id="s-xxx"'`，再只读该区段；不要整文件读取或重写。
2. **分步**：`data-step="N"`（N = 0…3）。0 = 进页即显示，其余按 `→` 逐步出现，同一步内按 DOM 顺序错峰。一页的最大 step 决定要按几次 `→`。
3. **代码块**：`<pre class="code"><script type="text/plain">…</script></pre>`，代码原样写入，不做 HTML 转义。高亮用 `data-hl="11-13"`（常亮）或 `data-hl-steps="1:5;2:7-15;3:16-20"`（随步骤切换），行号从 1 起。
4. **图标**：`<svg class="ic-s"><use href="#i-xxx"/></svg>`。可用符号：box plus sort search trend layers server db flask trophy chart shield code play check zap file lock cpu list term globe arrow gauge grid prev next replay。
5. **版心**：页内边距 上 58 / 左右 84 / 下 74；正文区高度约 615–658px（有无导语行不同）；页脚在 y ≈ 826 以下。新增内容前先估算高度。
6. **配色变量**：`--accent #ff8a3d`（主色 / 插入）、`--teal #2dd4bf`（快排 / 成功）、`--sky #38bdf8`（插入排序 / 信息）、`--text-1/2/3`、`--border / --border-strong`。数字用 `class="num"` 或 `class="mono"`（等宽 + tabular-nums）。
7. **动效数据**：数字滚动 `<span data-count="143466" data-dec="0" data-dur="1200">0</span>`；条形 `<i class="bar" style="--w:87.6%">`。
8. **演示数据两处同步**：第 4 页（s-insert）的 6 个数值同时写在 HTML 单元格（`.id-cell[data-v]`）和脚本 `vals=[…]` 里，改一处必须改另一处。

## 4. 数据脚本

- **插入演示**（1039–1154）：`vals=[9850,8630,7240,6580,6120,5760], NEW=7000`；状态函数 `toSentinel / toScanned / toPlaced`；步骤 1 哨兵 → 2 比较后移 → 3 落位。`go(n)` 向前推进时从上一阶段末尾继续，向后退则整段重放。
- v1 的规模曲线脚本已随 s-scale 一并删除；若恢复该页，需从 v1 拷回脚本（1600–1640）与 `#scalingChart` 样式。

## 5. 常用组件类名（改样式时 grep 这些）

`card tag fn chip stat stats brow bench verdict` · `mods mod fns` · `api errs tx steps` · `scol svis scells yoy` · `dcard marr formula rankchips` · `band node pipe arch-foot` · `cover mock mock-row` · `end-in end-chips` · `id-cap id-stage id-cell id-new id-arc id-bubble id-ptr id-ixrow ctable`

## 6. 事实来源（核对或重算内容时只读这些，不要重新通读源码）

- `backend/README.md`：13 个接口、错误码、计数规则、复杂度表
- `01_项目计划书.md`：需求、G1–G6 目标、数据结构设计
- `backend/src/seqlist.c`（105 行）、`sort.c`、`search.c`：算法原文
- 实测数据可复现（用临时数据文件，不改动项目）：
  ```sh
  cd backend && ./portrank --port 9123 --data "$(mktemp -d)/t.csv" &
  curl -sS -H 'Content-Type: application/json' \
    -d '{"source":"random","size":10000,"distribution":"random","algorithms":["quick","insertion"],"repeat":5,"seed":1}' \
    localhost:9123/api/sort/benchmark
  curl -sS -H 'Content-Type: application/json' \
    -d '{"sizes":[100,500,1000,2000,5000,10000,20000],"distribution":"random","algorithms":["quick","insertion"],"repeat":3,"seed":1}' \
    localhost:9123/api/sort/scaling
  ./build/test_core            # 15 项断言；build/asan/test_core 为 ASan + UBSan 版本
  ```
- 备注：榜单中的 12 个码头是后端内置的虚构演示数据。

## 7. 改完后的自查

1. 无头 Chrome 截图：脚本 `/private/var/folders/ml/yxqz3nmj1yq1rk601hmcwd840000gn/T/opencode/shots.mjs`（临时目录，可能已清理）。用法 `node shots.mjs <html> <outdir> <页码>[.<步数>][@额外等待ms]`，页码从 0 起，例如 `3.3@7000` = 第 4 页推进 3 步后多等 7 秒；`ov` 为缩略图，`5:notes` 为备注。整份 deck 一次跑完：`node shots.mjs <html> <outdir> 0 1.-1 2.-1 3.3@7000 4.-1 5.-1 6.-1 7.-1 8 ov`。脚本不在时，让 AI 用 Chrome `--remote-debugging-port` + CDP 重新写一个。
2. 检查项：9 页均无 console error；正文不压到页脚；分步数与 `data-step` 一致；插入演示三阶段状态正确。
3. 打印：`Cmd+P` → PDF，应为 9 页（`node pdf.mjs <html> <out.pdf>` 可自动验证页数，需在含 `shots/` 的目录下运行）。

## 8. 变更记录

- **v1**（2026-12-08）：首版。16 页 = 封面 / 目录 / 背景与目标 / 总体架构 / 数据结构 / 有序直接插入（可逐步播放的动画）/ 排序对比 / 查找与增长榜 / 后端函数地图 / HTTP 接口 / 前端页面与数据流 / 插入过程可视化 / 工程实践与测试 / 规模实验曲线 / 总结与展望 / 结尾。实测数据：n = 10,000 时快排 143,466 次比较、0.675 ms，插入排序 25,081,822 次、65.67 ms；n = 20,000 时约 317 倍 / 206 倍。
- **v2**（2026-12-08）：改为课堂演示版，16 页 → 9 页。删除目录、背景与目标、插入过程可视化、工程实践与测试、规模实验数据、总结与展望、前端页面与数据流共 7 页，以及规模曲线脚本和这 7 页的专属样式；章节由 4 章改为 3 章（01 系统概览 / 02 数据结构与算法 / 03 系统实现），页脚总数 09；结尾页标签改为本 deck 讲过的四项核心功能。保留页的正文、代码与分步均未改动；截图 9 页 + 缩略图通过，无 console error，PDF 9 页。

<!-- frontend/README.md -->
# PortRank 前端（React + TypeScript + Vite）

港口货物吞吐量统计与排名系统的前端：业务界面（录入、榜单、查询、增长榜）+ 算法演示（有序直接插入的逐步动画、快速排序与直接插入排序的对比实验）。

后端是 C 语言写的 HTTP JSON 服务（`http://localhost:8080/api`）。**后端没启动时前端会自动切换到 Mock 模式**，用 TypeScript 实现同样的算法和计数口径，可以单独演示。

## 启动

```sh
cd frontend
pnpm i
pnpm dev          # http://localhost:5173
```

其他脚本：

| 命令 | 作用 |
|---|---|
| `pnpm build` | `tsc --noEmit` + `vite build`，产物在 `dist/` |
| `pnpm preview` | 预览构建产物 |
| `pnpm typecheck` | 只做类型检查 |
| `pnpm lint` | ESLint（`@typescript-eslint` + `react-hooks` + `react-refresh` + `prettier`） |
| `pnpm format` / `pnpm format:check` | Prettier 格式化 / 检查 |

## 入场动画

打开页面时会播放一段约 2.9 秒的入场动画（夜幕码头 → 集装箱吊装 → PortRank 字标 → 画面像集装箱门一样向两侧拉开）：

- 点击任意处、按 `Esc` / `回车` / `空格` 可以跳过；
- 点侧栏左上角的 Logo 可以重播；
- 地址栏加 `?intro=0` 不播放（录屏、调试时用）；
- 系统开启「减少动态效果」时自动跳过。

## 连接 C 后端

1. 先把后端跑起来（默认监听 `0.0.0.0:8080`）：

   ```sh
   cd ../backend
   make && ./portrank
   ```

2. 前端不需要额外配置：开发服务器把 `/api` 代理到 `http://localhost:8080`，顶栏右上角的状态胶囊会变成绿色的 `● C 后端 · :8080`。

可用的环境变量（复制 `.env.example` 为 `.env` 后按需修改）：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `VITE_API_BASE` | `/api` | 接口基地址 |
| `VITE_BACKEND_ORIGIN` | `http://localhost:8080` | 开发服务器把 `/api` 代理到的后端地址 |
| `VITE_FORCE_MOCK` | `false` | 设为 `true` 时强制进入 Mock 模式 |

## 强制进入 Mock 模式

```sh
VITE_FORCE_MOCK=true pnpm dev
```

此时启动时不请求 `/health`，也不会每 15 秒探测后端；点击状态胶囊会提示"已通过 VITE_FORCE_MOCK 强制使用 Mock 模式"。

不设置这个变量时：

- 启动时请求 `/health`（超时 1.5 s），失败就进入 Mock 模式，弹一次提示；
- Mock 模式下每 15 秒在后台重新探测，检测到后端后弹提示，点「切换回去」才会切回后端；
- 已经连上后端后，如果某次请求遇到网络错误，会自动降级到 Mock。

Mock 数据保存在浏览器 `localStorage`（键 `portrank.mock.v1`），首次运行写入和后端一致的 12 个示例码头。

## 目录结构

```text
frontend/
├── index.html  package.json  vite.config.ts  tailwind.config.ts  postcss.config.js
├── tsconfig.json  .eslintrc.cjs  .prettierrc  .env.example
└── src/
    ├── main.tsx  App.tsx  router.tsx  vite-env.d.ts
    ├── styles/      tokens.css  globals.css
    ├── api/
    │   ├── types.ts        # 和后端契约一一对应的类型
    │   ├── errors.ts       # ApiError + 中文提示
    │   ├── client.ts       # fetch 封装、统一处理返回格式、自动降级到 Mock
    │   ├── mock.ts         # Mock 后端：TS 版顺序表 + 有序插入 + 两种排序 + 计数
    │   └── hooks.ts        # useTerminals / useInsert / useBatch / useSearch / useBenchmark ...
    ├── lib/         format.ts  csv.ts  cn.ts  algorithms.ts  validation.ts  routes.ts  useMediaQuery.ts  wave.ts
    ├── store/       useAppStore.ts
    ├── components/
    │   ├── layout/      AppShell  Sidebar  Topbar  OceanBackground  IntroSequence  LazyPage
    │   ├── ui/          Card  Button  Input  Segmented  Slider  Badge  Tooltip  Dialog  Skeleton  EmptyState  NumberTicker
    │   ├── terminal/    RankBadge  ThroughputBar  GrowthTag  TerminalForm  BatchImporter
    │   ├── viz/         InsertionVisualizer  ContainerCell  TracePlayer
    │   └── charts/      Top10Bar  ShareDonut  CompareBar  ScalingLine  GrowthDiverging  parts
    └── pages/       Dashboard  Entry  Ranking  Query  AlgoLab  Growth  NotFound
```

## 课程需求 → 页面 / 组件

| 课程需求 | 页面 | 关键组件 / 实现 |
|---|---|---|
| 顺序表存储（`data[0]` 哨兵、`length`） | 数据录入 `/entry` | `InsertionVisualizer` + `ContainerCell`（哨兵画成虚线框）、`lib/algorithms.ts` 的 `SeqList` |
| 有序直接插入（比较 / 后移 / 落位、计数） | 数据录入 `/entry` | `InsertionVisualizer`（按后端 `trace` 逐步回放）、`TracePlayer`（播放控制）、计数面板 + 伪代码高亮 |
| 批量录入（逐条有序插入、单条报错） | 数据录入 `/entry` → 批量导入 | `BatchImporter`（CSV 粘贴 / 拖拽、预览校验、结果卡 + 每条比较次数迷你柱状图） |
| 完整排序 + 对比实验 | 算法实验室 `/lab` | `CompareBar`（比较 / 移动 / 耗时）、一致性徽章、`useBenchmark` |
| 规模实验（验证 O(n²) 与 O(n log n)） | 算法实验室 `/lab` | `ScalingLine`（实测曲线 + `n·log₂n`、`n²/4` 理论参考线，可切换对数坐标） |
| 按名称查询（顺序查找、比较次数） | 码头查询 `/query` | 大搜索框 + 联想下拉、`SearchHit` 结果卡（超大名次、百分位圆环、邻居）、`Tooltip` 解释为什么是 O(n) |
| 排名榜单（并列同名次） | 排名榜单 `/ranking` | `RankBadge`（金 / 银 / 铜 + "并列"小标）、`ThroughputBar`、`GrowthTag` |
| 修改 / 删除（先删后插、前移） | 排名榜单 `/ranking` | 编辑 `Dialog`（toast「名次 5 → 2」，行用 `layout` 动画移动）、删除二次确认 |
| 增长榜（副本上排序，不改主榜） | 增长榜 `/growth` | `GrowthDiverging`（正负发散条形图）、`YearCompareBars`、增速冠军卡 |
| 排序结果正确性校验 | 算法实验室 `/lab` | 「两种排序结果逐项一致」「与维护中的有序表一致」徽章 |
| 数据持久化（Mock 侧） | 全局 | `api/mock.ts` 写 `localStorage`，启动时逐条有序插入恢复 |
| 前端降级（后端没启动也能演示） | 全局 | `api/client.ts` 连接探测 + 自动降级、`Topbar` 连接状态胶囊 |
| 视觉与动效 | 全局 | `styles/tokens.css`、`OceanBackground`、`NumberTicker`、Framer Motion `layout` |

## 自检清单

- [x] 不启动后端时 `pnpm dev`，6 个页面都能完整操作（Mock 模式）
- [x] 启动 C 后端后，状态胶囊变绿，数据来自后端
- [x] 插入动画的每一步和后端返回的 `trace` 严格对应，计数一致
- [x] 对比实验显示比较次数 / 移动次数 / 耗时，并显示一致性徽章；规模曲线带理论参考线
- [x] 查询中文名称正常，并列名次显示正确
- [x] 视觉统一：暗色海港主题、橙 / 青 / 蓝三色体系、等宽数字、毛玻璃卡片
- [x] `pnpm build` 零 TypeScript 错误，ESLint 无报错

# Prompt：PortRank 后端修改 · 改为「按年份录入」（C 语言）

> 使用方法：把「=== PROMPT 开始 ===」到「=== PROMPT 结束 ===」之间的全部内容，连同**现有的 backend 代码**（或在 AI 编辑器里打开 backend 目录）一起发给 AI 编码助手。
> 前端修改 Prompt 和这里**共用第 4 节的接口契约（v2）**，改字段时两边要同步。

=== PROMPT 开始 ===

## 0. 背景与任务

我已经有一个用 C11 写的「港口货物吞吐量统计与排名系统（PortRank）」后端：顺序表 + 有序直接插入 + 快速排序 / 插入排序对比 + 顺序查找，对外提供 HTTP JSON 服务（端口 8080），零第三方依赖。

**目前的问题**：每条记录只有"本年吞吐量 `throughput`"和"去年吞吐量 `lastYear`"两个字段，年份没有明确写出来，也没法存多年的数据。

**这次的任务**：改成**按年份录入**。每条数据是"`年份 + 码头名称 + 吞吐量`"，系统按年份分别维护各自的有序排名表，并支持任意两个年份之间的增长对比、码头历年走势查询。

请**先通读现有代码**，在原有架构（模块划分、错误码、返回格式、HTTP / JSON 模块、CLI、Makefile）的基础上做增量修改，不要推倒重写。有序直接插入、两种排序、计数口径、全序比较规则（吞吐量降序，相同时按名称 strcmp 升序）、并列名次规则**都保持不变**。

---

## 1. 数据结构调整（必须按这个来）

```c
#define MAXSIZE    2000     /* 每个年度顺序表的容量（不变） */
#define NAME_LEN   64
#define MAX_YEARS  64       /* 最多支持的年份数 */
#define YEAR_MIN   1900
#define YEAR_MAX   2100

/* 去掉 lastYear 字段；年份由所在的年度表决定 */
typedef struct {
    char      name[NAME_LEN];
    long long throughput;           /* 该年度吞吐量（吨） */
} Terminal;

typedef struct {                    /* 和原来一样：data[0] 作哨兵，有效元素存在 data[1..length] */
    Terminal data[MAXSIZE + 1];
    int      length;
} SeqList;

typedef struct {
    int      year;
    SeqList *list;                  /* 按需 malloc，保持栈 / 静态区占用小 */
} YearTable;

typedef struct {                    /* 年份索引：同样是顺序表，按年份【升序】排列 */
    YearTable items[MAX_YEARS];
    int       count;
} YearIndex;
```

**设计要点（请在代码注释和 README 里写清楚，这是课程的知识点）**

1. **两层顺序表**：外层 `YearIndex` 按年份升序；内层每个年份一张 `SeqList`，按吞吐量降序。
2. **年份定位用折半查找**：`YearIndex` 本身是有序的，所以 `yearindex_find(idx, year, &cmp)` 用**二分查找**，复杂度 O(log Y)，并返回比较次数。
3. **新建年份用有序直接插入**：录入一个还不存在的年份时，`yearindex_get_or_create` 先 `malloc` 一张空的 `SeqList`，再按年份升序把它直接插入到 `YearIndex` 中（从后往前比较、后移），和码头插入的思想一样。
4. **唯一性**：同一年份内名称唯一；同一个名称可以出现在多个年份中（这正是按年份录入的意义）。
5. 年度表删空后**保留这个年份**（count = 0），只有调用"删除年份"接口才会释放它。

---

## 2. 模块改动清单

| 文件 | 改动 |
|---|---|
| `include/common.h` | 按第 1 节修改结构体；新增 `MAX_YEARS / YEAR_MIN / YEAR_MAX`；新增错误码 `1005`、`2002` |
| `include/yearindex.h` + `src/yearindex.c`（**新增**） | `yearindex_init / free / find（折半） / get_or_create（有序插入） / delete_year / latest / list` |
| `src/seqlist.c` | 有序插入、删除、修改、排名的逻辑不变，只去掉和 `lastYear` 相关的代码 |
| `src/search.c` | 删除旧的 `growth_rate(lastYear)`；新增 `growth_between(idx, from, to, ...)`、`terminal_history(idx, name, ...)`、`trend_top(idx, baseYear, k, ...)` |
| `src/sort.c` | 算法不变；`generate_dataset` 不再生成 lastYear |
| `src/storage.c` | CSV 改成 `year,name,throughput`；兼容迁移旧格式（见第 5 节） |
| `src/router.c` | 按第 4 节改造全部接口，并新增 `/api/years`、`/api/trend` |
| `src/cli.c` | 菜单增加年份相关操作（见第 6 节） |
| `tests/test_core.c` | 更新、新增测试（见第 7 节） |
| `README.md` | 更新数据模型说明、curl 示例、两层顺序表示意图 |

### 2.1 关键函数签名

```c
int  yearindex_find(const YearIndex *idx, int year, long long *cmp);      /* 折半查找，返回下标（0-based），找不到返回 -1 */
YearTable *yearindex_get_or_create(YearIndex *idx, int year, int *created); /* 年份满了或 malloc 失败时返回 NULL */
int  yearindex_delete_year(YearIndex *idx, int year);                     /* 释放该年的 SeqList，后面的元素前移 */
int  yearindex_latest(const YearIndex *idx);                              /* 没有年份时返回 0 */

/* 增长对比：遍历 to 年的每条记录，在 from 年的表里顺序查找同名码头。复杂度 O(n·m)，注释里要说明 */
int  growth_between(const YearIndex *idx, int from, int to, GrowthItem out[], int cap,
                    int onlyFrom[], int *nOnlyFrom, int onlyTo[], int *nOnlyTo);

/* 码头历年记录：按年份升序遍历每一年，在该年的表里顺序查找 */
int  terminal_history(const YearIndex *idx, const char *name, HistoryPoint out[], int cap);
```

---

## 3. 业务规则

- **年份合法范围** 1900–2100，必须是整数，否则返回 `1005`；
- **"上一年"** 指自然年 `year − 1`。如果 `year − 1` 没有数据，或者这个码头在 `year − 1` 没有记录，那么 `prev*` 相关字段全部为 `null`；
- **增长率** `growthRate = (to − from) / from`，`from ≤ 0` 时为 `null`；
- **年均复合增长率** `cagr = (to / from)^(1 / (toYear − fromYear)) − 1`，只有跨度大于 1 年时才计算，否则为 `null`；
- **排名变化** `rankChange = prevRank − rank`：正数表示上升，负数表示下降，0 表示不变；上一年存在、但这个码头在上一年没有记录时，`isNew = true`；
- 接口里的 `year` 参数**可以不传**，默认取最新年份（`yearindex_latest`）；还没有任何年份时，列表类接口返回空数组，`year` 为 `null`。

---

## 4. 接口契约 v2（前后端共用，字段名必须一模一样）

统一返回格式不变：`{"code":0,"message":"ok","data":...}`。

**新增错误码**：`1005` 年份不合法（400）；`2002` 年份不存在（404）。其他错误码保持不变。

### 4.1 Terminal 对象（v2）

```json
{
  "year": 2025, "position": 3, "rank": 3,
  "name": "青岛港·前湾码头", "throughput": 72400000, "share": 0.108044,
  "prevYear": 2024, "prevThroughput": 70900000, "prevRank": 3,
  "rankChange": 0, "isNew": false, "growthRate": 0.021157
}
```

- 删除旧字段 `lastYear`；
- `share` 是在**同一年度内**计算的份额；
- `prevYear` 恒为 `year − 1`；该年没有数据时，`prevThroughput / prevRank / rankChange / growthRate` 都为 `null`，`isNew` 为 `false`。

### 4.2 年份

- `GET /api/years` →
  ```json
  {"years":[{"year":2021,"count":12,"totalThroughput":525100000}, ...],"latest":2025}
  ```
  `years` 按年份升序排列。
- `DELETE /api/years?year=2021` → `{"deletedYear":2021,"removedRecords":12,"years":[...]}`；年份不存在时返回 `2002`。

### 4.3 码头记录

| 方法 | 路径 | 请求 / 参数 | 返回 data |
|---|---|---|---|
| GET | `/api/terminals?year=` | year 可选 | `{"year":2025,"total":13,"totalThroughput":670100000,"prevYearTotal":623200000,"items":[Terminal...]}`（上一年没有数据时 `prevYearTotal` 为 `null`） |
| POST | `/api/terminals` | `{"year":2025,"name":"...","throughput":30500000}`（**year 必填**） | 原来的 InsertResult 再加上 `"year"`、`"yearCreated":bool`、`"yearLookupComparisons":n`（折半查找比较次数），`item` 是 v2 Terminal |
| POST | `/api/terminals/batch` | `{"items":[{"year":2024,"name":"...","throughput":...}, ...]}`，最多 2000 条 | 见下方 |
| PUT | `/api/terminals` | `{"year","name","throughput"}` | `{item, oldRank, newRank, oldPosition, newPosition, comparisons, moves}` |
| DELETE | `/api/terminals?year=&name=` | 两个参数都必填 | `{deleted, year, total, moves}` |

批量录入的返回值：

```json
{
  "inserted": 58, "totalComparisons": 310, "totalMoves": 205,
  "yearsCreated": [2021, 2022],
  "byYear": [{"year":2021,"inserted":12,"comparisons":66,"moves":40,"total":12}],
  "failed": [{"index":3,"year":2025,"name":"A","code":1002,"reason":"该年份已存在同名码头"}],
  "results": [{"year":2021,"name":"B","insertPosition":2,"comparisons":3,"moves":2}]
}
```

- 按数组顺序逐条插入（先 `get_or_create` 年份，再有序插入）；失败的条目跳过，全部处理完后只保存一次 CSV。

### 4.4 查询

`GET /api/terminals/search?name=<urlencoded>&year=`（year 可选，不传时取**该码头有记录的最新年份**）

命中：

```json
{
  "found": true, "year": 2025, "item": Terminal, "total": 13, "comparisons": 3,
  "yearLookupComparisons": 3, "percentile": 0.769231,
  "prev": Terminal, "next": Terminal, "gapToPrev": 13900000, "gapToNext": 6600000,
  "neighbors": [Terminal, ...],
  "history": [
    {"year":2021,"throughput":64100000,"rank":3,"total":12,"growthRate":null},
    {"year":2022,"throughput":65600000,"rank":3,"total":12,"growthRate":0.023401}
  ]
}
```

- `history` 按年份升序列出这个码头所有有记录的年份；其中 `growthRate` 是相对**自然上一年**的增长率，上一年没有记录时为 `null`。

未命中：

```json
{"found":false,"year":2025,"comparisons":13,"suggestions":["..."],"availableYears":[2023,2024]}
```

- `availableYears`：这个名称在其他年份存在时，列出那些年份；完全不存在时为空数组。

`GET /api/terminals/suggest?q=&year=`：传了 year 时只在该年份中匹配；不传时在所有年份中按名称去重，返回 `{name, rank, throughput, year}`，取该码头最新年份的数据，最多 8 条。

### 4.5 增长对比

`GET /api/growth?from=2024&to=2025&top=10`

- `to` 默认是最新年份，`from` 默认是 `to − 1`；
- 要求 `from < to`，并且两个年份都存在，否则返回 `1005` 或 `2002`。

```json
{
  "from": 2024, "to": 2025, "span": 1,
  "items": [{
    "growthRank": 1, "name": "北部湾港·防城港码头",
    "fromThroughput": 22600000, "toThroughput": 30500000,
    "growthAbs": 7900000, "growthRate": 0.349558, "cagr": null,
    "fromRank": 11, "toRank": 10, "rankChange": 1
  }],
  "fastest": { "...": "同上结构，没有时为 null" },
  "excluded": { "onlyInFrom": ["..."], "onlyInTo": ["..."] }
}
```

- 在**下标副本**上按增长率降序做插入排序，不改变任何年度表；
- `growthRate` 为 `null` 的码头排在最后；
- top 取值 1..2000，默认 10。

### 4.6 走势

`GET /api/trend?top=5&year=2025` 或 `GET /api/trend?names=<urlencoded，逗号分隔>`

```json
{
  "years": [2021, 2022, 2023, 2024, 2025],
  "totals": [{"year":2021,"count":12,"totalThroughput":525100000}],
  "series": [{"name":"宁波舟山港·北仑码头","points":[{"year":2021,"throughput":79700000,"rank":1}, ...]}]
}
```

- 用 `top` 时，取 `year` 年（默认最新年份）的前 top 名，top 取值 1..20；
- 某一年没有这个码头的记录时，`throughput` 和 `rank` 都为 `null`（不能省略这个点）；
- 名称本身不允许包含逗号，所以可以安全地用逗号分隔。

### 4.7 排序实验

- `POST /api/sort/benchmark`：`source = "current"` 时新增参数 `"year"`（默认最新年份），使用该年度表的数据；返回值中增加 `"year"` 字段；`matchesMaintained` 和该年度表比对；
- `POST /api/sort/scaling`：不变。

### 4.8 数据管理

- `POST /api/data/seed`：清空后载入第 8 节的多年份示例数据，返回 `{"years":5,"records":63}`；
- `POST /api/data/reset`：清空所有年份，返回 `{"years":0,"records":0}`；
- `GET /api/health`：返回值改为 `{"status","version":"2.0.0","years":5,"records":63,"capacityPerYear":2000}`。

---

## 5. 持久化与迁移

- 新格式 `data/terminals.csv`：表头是 `year,name,throughput`，按年份升序、年度内按名次顺序写出；写入时仍然先写 `.tmp` 再 `rename`；
- 启动加载：逐行 `get_or_create(year)` + `seqlist_ordered_insert`；
- **旧格式自动迁移**：如果表头是 `name,throughput,lastYear`：
  1. 先把原文件备份为 `terminals.legacy.bak.csv`；
  2. 每条记录的 `throughput` 记入 `--legacy-year` 指定的年份（命令行参数，默认 `2025`），`lastYear > 0` 时记入前一年；
  3. 用新格式保存，并在终端打印迁移结果。

---

## 6. CLI 菜单调整

```text
 当前年份：2025（共 5 个年份）
 1. 录入一条记录（年份 + 名称 + 吞吐量，有序直接插入）
 2. 批量录入（每行：年份 名称 吞吐量，空行结束）
 3. 显示当前年份排名榜（含名次变化 ▲▼ 和同比）
 4. 查询码头（当前年份排名 + 历年记录）
 5. 切换当前年份 / 列出所有年份
 6. 两个年份的增长对比
 7. 排序对比实验
 8. 规模实验
 9. 删除记录 / 删除整个年份
10. 载入示例数据
 0. 保存并退出
```

- 录入时如果是新年份，提示"已新建 2026 年度顺序表（折半查找比较 k 次，插入位置 p）"。

---

## 7. 测试更新（`make test`）

在原有测试基础上**删除和 lastYear 相关的用例**，然后新增下面这些：

1. 年份索引：乱序插入 2023、2021、2025、2022 后，count = 4，并且是升序；
2. 折半查找：命中 / 未命中都正确；Y = 64 时比较次数 ≤ ⌈log₂(Y+1)⌉；
3. 同一个名称可以录入不同年份；同一年份重复录入返回 `1002`；
4. 年份 1899 / 2101 被拒绝（`1005`）；年份满了（64 个）时被拒绝；
5. `growth_between`：增长率、CAGR、排名变化、`onlyInFrom` / `onlyInTo` 都正确，且不改变年度表；
6. `terminal_history`：中间缺年的码头，历史点正确，`growthRate` 只相对自然上一年计算；
7. Terminal v2 的 `prev*` 字段：上一年缺失时为 `null`，新进码头 `isNew = true`；
8. CSV 新格式能保存并原样加载回来；旧格式能正确迁移，并且生成备份文件；
9. 删除年份后，后面的年份前移，内存被释放（`make asan` 无泄漏）；
10. 原有的有序插入、两种排序一致性、并列名次等测试全部通过。

---

## 8. 多年份示例数据（虚构，仅用于演示；前端 Mock 使用同一份）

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

（— 表示该年没有记录。一共 5 个年份、63 条记录。这份数据刻意包含了名次交换，例如 2021 年天津港排在广州港前面，以及 2023 年才出现的新码头，方便演示名次变化和 `isNew`。）

**seed 的插入顺序**：按年份升序，年度内按表格从上到下的顺序逐条有序插入。

---

## 9. 输出要求

1. 先列出**改动文件清单**（新增 / 修改 / 删除）以及每个文件的改动要点；
2. 对每个新增或修改的文件，**给出修改后的完整代码**（不要只给 diff，不要省略），第一行注释写文件路径；没改动的文件不用输出；
3. 最后给出：编译和测试步骤、旧数据迁移说明、10 条以上覆盖新接口的 curl 示例（中文名称用 `--data-urlencode`），以及每条示例的期望输出要点。

## 10. 自检清单

- [ ] 代码里不再出现 `lastYear`（迁移逻辑中的旧表头解析除外）
- [ ] `make` 零警告；`make test`、`make asan` 全部通过
- [ ] 年份索引按升序维护，查找用折半查找，新建年份用有序直接插入
- [ ] 同名码头可以存在于多个年份；各年度的排名互不影响
- [ ] 不传 year 时默认取最新年份；所有可能为空的字段都输出 `null`，不会缺字段
- [ ] 旧 CSV 能自动迁移，迁移前生成备份

=== PROMPT 结束 ===

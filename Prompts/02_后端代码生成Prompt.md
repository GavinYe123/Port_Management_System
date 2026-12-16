# Prompt：港口货物吞吐量统计与排名系统 · 后端（C 语言）

> 使用方法：把下面「=== PROMPT 开始 ===」到「=== PROMPT 结束 ===」之间的全部内容直接发给 AI 编码助手（Cursor / Claude / Gemini / opencode 等）。
> 方括号 `[ ]` 里的内容可以按需修改。前端 Prompt 和这里**共用第 5 节的接口契约**，改字段时两边要同步。

=== PROMPT 开始 ===

## 0. 你的角色与目标

你是一名精通 C 语言和数据结构的资深后端工程师。请从零实现**「港口货物吞吐量统计与排名系统（PortRank）」的后端**。它是一门数据结构课程的大作业，重点是**顺序表、直接插入、排序对比、查找**。所以：

- 核心数据结构和算法必须**手写**，代码清晰、注释详细（用中文注释说明算法的每一步），方便老师批阅；
- 同时它还要作为一个 **HTTP JSON 服务**，供 React 前端调用；
- 代码要能直接编译运行，**不能留 TODO、不能省略任何代码**。

---

## 1. 技术约束（必须遵守）

- 语言标准：**C11**，用 `gcc` / `clang` 编译，开启 `-Wall -Wextra -Wpedantic -O2`，要求**零警告**；
- **零第三方依赖**：只能用 C 标准库 + POSIX（`<sys/socket.h>`、`<netinet/in.h>`、`<unistd.h>`、`<time.h>`、`<signal.h>`）；
- HTTP 服务、JSON 读写、URL 解码全部自己实现；
- 运行平台：macOS 和 Linux 必须能用。Windows 可以通过 `#ifdef _WIN32` 加 Winsock 适配（可选，有余力再做）；
- 单线程、阻塞式 accept 循环即可（一次处理一个请求，读完响应后关闭连接，`Connection: close`），这样不需要加锁；
- 全程 UTF-8，码头名称是中文。

---

## 2. 目录结构

```text
backend/
├── Makefile                 # 目标：all（默认）、test、run、clean
├── README.md                # 编译、运行、curl 示例
├── include/
│   ├── common.h             # 常量、Terminal / SeqList / SortStats 定义、错误码
│   ├── seqlist.h            # 顺序表操作
│   ├── sort.h               # 排序算法（插入排序、快速排序）+ 计数计时
│   ├── search.h             # 顺序查找、排名、增长率、联想
│   ├── storage.h            # CSV 持久化
│   ├── strbuf.h             # 动态字符串缓冲（拼 JSON 用）
│   ├── json.h               # 轻量 JSON 读写
│   ├── http_server.h        # Socket + HTTP/1.1 解析
│   ├── router.h             # 路由分发
│   └── cli.h                # 命令行菜单模式
├── src/
│   ├── main.c  seqlist.c  sort.c  search.c  storage.c
│   ├── strbuf.c  json.c  http_server.c  router.c  cli.c
├── tests/
│   └── test_core.c          # 用 assert 写的单元测试，不依赖网络
└── data/                    # 运行时自动创建 terminals.csv
```

可执行文件名为 `portrank`。用法：

```bash
./portrank                 # 启动 HTTP 服务，默认端口 8080
./portrank --port 9000     # 指定端口
./portrank --cli           # 命令行菜单模式（不启动 HTTP）
./portrank --data ./data/terminals.csv   # 指定数据文件
```

---

## 3. 数据结构（必须严格按这个定义）

```c
#define MAXSIZE        2000     /* 主顺序表容量 */
#define NAME_LEN       64       /* 名称最大字节数，含 '\0' */
#define BENCH_MAX_N    20000    /* 对比实验最大规模 */
#define TRACE_MAX      400      /* 插入轨迹最多记录的步数 */

typedef struct {
    char      name[NAME_LEN];   /* 码头名称，唯一 */
    long long throughput;       /* 本年吞吐量（吨），>= 0 */
    long long lastYear;         /* 去年吞吐量（吨），0 表示没有数据 */
} Terminal;

typedef struct {
    Terminal data[MAXSIZE + 1]; /* data[0] 为哨兵；有效元素存在 data[1..length] */
    int      length;
} SeqList;

typedef struct {
    long long comparisons;      /* 关键字比较次数 */
    long long moves;            /* 移动次数：对表中元素位置的写操作（后移 + 落位）；哨兵赋值不计 */
    double    timeMs;           /* 耗时（毫秒） */
} SortStats;

typedef enum { STEP_COMPARE, STEP_SHIFT, STEP_PLACE } StepType;
typedef struct { StepType type; int index; int to; } TraceStep; /* 插入过程轨迹 */
```

### 3.1 全序比较规则（所有排序、插入都要用这一个函数）

```c
/* 返回非 0 表示 a 应该排在 b 前面。每调用一次，stats->comparisons++（stats 可为 NULL）。
   规则：吞吐量大的在前；吞吐量相同时，名称按 strcmp 升序。 */
int terminal_before(const Terminal *a, const Terminal *b, SortStats *stats);
```

这样规定以后，排序结果是唯一的，快速排序（不稳定）和插入排序（稳定）的输出可以逐项比对。

### 3.2 排名规则（并列同名次）

`rank(i)` = 吞吐量**严格大于** `data[i].throughput` 的元素个数 + 1。由于表是降序的，只要从 i 往前跳过吞吐量相同的元素即可，例如 `1, 2, 2, 4`。

---

## 4. 模块与算法要求

### 4.1 `seqlist.c` 顺序表

```c
void seqlist_init(SeqList *L);
int  seqlist_ordered_insert(SeqList *L, const Terminal *e, SortStats *st,
                            TraceStep *trace, int traceCap, int *traceLen, int *truncated);
     /* 返回插入位置（1-based）；失败返回负的错误码 */
int  seqlist_find_index(const SeqList *L, const char *name, long long *cmp); /* 顺序查找，返回下标或 0 */
int  seqlist_delete(SeqList *L, const char *name, Terminal *out);            /* 后续元素前移 */
int  seqlist_update(SeqList *L, const Terminal *e, int *oldPos, int *newPos, SortStats *st); /* 删除 + 有序插入 */
int  seqlist_rank_at(const SeqList *L, int i);
```

**有序直接插入**必须严格按照教材的"直接插入"思想实现（哨兵 + 从后往前比较 + 后移）：

```text
if (L->length >= MAXSIZE) return ERR_FULL;
L->data[0] = *e;                              // 哨兵（不计入移动）
i = L->length;
while (terminal_before(&L->data[0], &L->data[i], st)) {   // 比较 +1；trace 记 COMPARE(i)
    L->data[i+1] = L->data[i];                // 后移，移动 +1；trace 记 SHIFT(i → i+1)
    i--;
}                                             // 到 i = 0 时和哨兵比较，结果为假，循环结束
L->data[i+1] = L->data[0];                    // 落位，移动 +1；trace 记 PLACE(i+1)
L->length++;
return i + 1;
```

- 注意：最后那次比较为假时也要记一条 COMPARE 轨迹（`index = i`，i 可能是 0，代表哨兵）；
- 轨迹超过 `traceCap` 时停止记录，并把 `*truncated` 置为 1；
- 名称重复检查、数据合法性检查放在调用方（router / cli）做，并在注释里说明原因：保持插入函数是纯粹的算法实现。

### 4.2 `sort.c` 排序与对比

```c
void insertion_sort(Terminal *r, int n, SortStats *st);  /* r[0] 哨兵，r[1..n] 为数据 */
void quick_sort(Terminal *r, int n, SortStats *st);      /* 同样对 r[1..n] 排序 */
int  terminals_equal_seq(const Terminal *a, const Terminal *b, int n); /* 逐项比对 name + throughput */
void generate_dataset(Terminal *r, int n, const char *distribution, unsigned seed);
double now_ms(void);                                     /* clock_gettime(CLOCK_MONOTONIC) */
```

- **直接插入排序**（教材版）：

  ```text
  for i = 2..n:
      if before(r[i], r[i-1]):            // 比较 +1
          r[0] = r[i]                     // 哨兵，不计移动
          r[i] = r[i-1]                   // 移动 +1
          j = i - 2
          while before(r[0], r[j]):       // 比较 +1（j = 0 时和哨兵比较，结果为假）
              r[j+1] = r[j]; j--          // 移动 +1
          r[j+1] = r[0]                   // 移动 +1
  ```

  这样输入已经降序时：比较 n−1 次，移动 0 次。
- **快速排序**：递归实现，**三数取中**选枢轴（取 low、mid、high，比较也要计数），分区用教材的"枢轴记录暂存 r[0]、两端交替填坑"写法，每次赋值记 1 次移动。子区间长度 < 2 时直接返回。
- **数据生成** `generate_dataset`：名称形如 `"码头-00042"`，吞吐量是 [1e5, 1e9] 内的随机整数（用固定种子的 LCG 或 xorshift，保证可复现），`lastYear` 在吞吐量 ±30% 内随机。distribution 有四种取值：
  - `random`：完全随机；
  - `sorted`：已经按规则降序（插入排序的最好情况）；
  - `reversed`：升序（插入排序的最坏情况）；
  - `nearly_sorted`：先降序，再随机交换约 5% 的元素对。
- **计时**：每种算法对同一份输入各复制一次，跑 `repeat` 次；比较 / 移动次数取第一次的值（每次都一样），耗时取平均值，保留 3 位小数。

### 4.3 `search.c` 查找、排名、增长率

```c
int    search_by_name(const SeqList *L, const char *name, long long *cmp);  /* 顺序查找 */
int    suggest_names(const SeqList *L, const char *q, int idx[], int cap);   /* 子串匹配（strstr），按排名先后，最多 cap 个 */
double growth_rate(const Terminal *t, int *valid);                          /* lastYear <= 0 时 valid = 0 */
int    growth_ranking(const SeqList *L, int outIdx[], int top);              /* 复制下标数组，按增长率降序插入排序，不改主表 */
```

### 4.4 `storage.c` CSV 持久化

- 格式：首行表头 `name,throughput,lastYear`，UTF-8；
- 每次修改（插入 / 批量 / 修改 / 删除 / seed / reset）后都要保存：先写 `terminals.csv.tmp`，再 `rename` 覆盖，保证原子性；`data/` 目录不存在时自动创建；
- 启动时读取文件，**逐条调用 `seqlist_ordered_insert` 恢复**（借此再次体现有序插入），跳过非法行并打印警告；
- 名称中不允许出现 `,`、`"`、换行、控制字符（校验时拒绝），所以 CSV 不需要处理转义。

### 4.5 `json.c` + `strbuf.c`

- `strbuf`：可自动扩容的字符串缓冲，提供 `sb_append`、`sb_appendf`（基于 `vsnprintf`）、`sb_append_json_string`（转义 `" \ \n \r \t` 和 < 0x20 的控制字符，UTF-8 多字节原样输出）；
- JSON 读取：实现一个**够用的轻量递归下降解析器**，支持对象、数组、字符串（包括 `\uXXXX` 转成 UTF-8，含代理对）、数字（整数和小数）、`true` / `false` / `null`。提供下面这些接口：

  ```c
  JsonValue *json_parse(const char *text, char *err, size_t errLen);
  JsonValue *json_get(const JsonValue *obj, const char *key);
  int  json_get_string(const JsonValue *obj, const char *key, char *out, size_t cap);
  int  json_get_ll(const JsonValue *obj, const char *key, long long *out);
  int  json_array_size(const JsonValue *arr);
  JsonValue *json_array_at(const JsonValue *arr, int i);
  void json_free(JsonValue *v);
  ```

  - 必须防御畸形输入：限制嵌套深度 ≤ 32，所有越界都返回错误，不能崩溃。

### 4.6 `http_server.c`

- `socket` → `setsockopt(SO_REUSEADDR)` → `bind(0.0.0.0:port)` → `listen` → 循环 `accept`；
- 启动时 `signal(SIGPIPE, SIG_IGN)`；收到 `SIGINT` 时打印提示并优雅退出；
- 读请求：先读到 `\r\n\r\n`，解析请求行（方法、路径、查询串）和头部（大小写不敏感地取 `Content-Length`），再按长度读完请求体；**请求头 ≤ 16 KB、请求体 ≤ 1 MB**，超出返回 413；
- 给 socket 设置 5 秒读超时（`SO_RCVTIMEO`），防止慢连接卡住单线程；
- URL 解码：`%XX` 和 `+`，用来解析中文 `name`；
- 每个响应都带上：

  ```text
  Content-Type: application/json; charset=utf-8
  Access-Control-Allow-Origin: *
  Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS
  Access-Control-Allow-Headers: Content-Type
  Connection: close
  ```

- `OPTIONS` 预检请求直接返回 204；
- 每个请求在终端打印一行彩色日志：`[17:42:01] POST /api/terminals 200 0.21ms`。

### 4.7 `router.c`

- 用一张路由表 `{method, path, handler}` 分发；路径不存在返回 404，方法不对返回 405；
- 统一返回格式：`{"code":0,"message":"ok","data":{...}}`；
- 错误码：

| code | HTTP | 含义 |
|---|---|---|
| 0 | 200 | 成功 |
| 1001 | 400 | 参数不合法（名称为空 / 超长 / 含非法字符、吞吐量为负或 > 1e13、JSON 解析失败） |
| 1002 | 409 | 名称已存在 |
| 1003 | 400 | 顺序表已满 |
| 1004 | 400 | 实验参数越界（size 不在 1..20000、repeat 不在 1..20、未知算法或分布） |
| 2001 | 404 | 码头不存在（用于删除、修改） |
| 4040 | 404 | 路由不存在 |
| 4050 | 405 | 方法不允许 |
| 4130 | 413 | 请求过大 |
| 5000 | 500 | 内部错误 |

- 名称校验：先去掉首尾空白，长度 1..63 字节，必须是合法 UTF-8，不能含 `, " \n \r` 和控制字符。

---

## 5. 接口契约（前后端共用，字段名必须一模一样）

**Terminal 对象**（所有返回码头数据的地方都用这个格式）：

```json
{ "position": 3, "rank": 3, "name": "青岛港·前湾码头", "throughput": 72400000, "lastYear": 70900000, "growthRate": 0.021157, "share": 0.1132 }
```

- `position` 是顺序表的物理下标（1-based），`rank` 是并列名次；
- `growthRate` 在 `lastYear <= 0` 时为 `null`，保留 6 位小数；
- `share` = 本码头吞吐量 / 总吞吐量，总量为 0 时为 0。

### 5.1 `GET /api/health`
```json
{"code":0,"message":"ok","data":{"status":"ok","version":"1.0.0","count":12,"capacity":2000}}
```

### 5.2 `GET /api/terminals`
```json
{"code":0,"message":"ok","data":{"total":12,"totalThroughput":639600000,"items":[Terminal, ...]}}
```

### 5.3 `POST /api/terminals` 单条有序插入
请求：`{"name":"北部湾港·防城港码头","throughput":30500000,"lastYear":26000000}`（`lastYear` 可以不传，默认 0）
响应：
```json
{"code":0,"message":"ok","data":{
  "item": Terminal,
  "insertPosition": 10,
  "lengthBefore": 12,
  "comparisons": 4,
  "moves": 4,
  "trace": [
    {"type":"compare","index":12,"result":true},
    {"type":"shift","from":12,"to":13},
    {"type":"compare","index":11,"result":true},
    {"type":"shift","from":11,"to":12},
    {"type":"compare","index":10,"result":true},
    {"type":"shift","from":10,"to":11},
    {"type":"compare","index":9,"result":false},
    {"type":"place","index":10}
  ],
  "traceTruncated": false
}}
```

### 5.4 `POST /api/terminals/batch` 批量录入
请求：`{"items":[{"name":"A","throughput":1,"lastYear":0}, ...]}`（最多 500 条）
响应：
```json
{"code":0,"message":"ok","data":{
  "inserted":3,
  "failed":[{"index":1,"name":"A","code":1002,"reason":"名称已存在"}],
  "results":[{"name":"B","insertPosition":2,"comparisons":3,"moves":2}],
  "totalComparisons":10,"totalMoves":6,"total":15
}}
```
逐条按数组顺序调用有序插入；失败的条目跳过，不影响后面的条目。全部处理完只保存一次 CSV。

### 5.5 `PUT /api/terminals` 修改
请求同 5.3（按 `name` 定位）。响应：`{"item":Terminal,"oldRank":5,"newRank":2,"oldPosition":5,"newPosition":2,"comparisons":4,"moves":4}`

### 5.6 `DELETE /api/terminals?name=<urlencoded>`
响应：`{"deleted":Terminal,"total":11,"moves":3}`（`moves` = 前移的元素个数）

### 5.7 `GET /api/terminals/search?name=<urlencoded>`
命中（HTTP 200）：
```json
{"code":0,"message":"ok","data":{
  "found":true,"item":Terminal,"total":12,"comparisons":3,
  "percentile":0.75,
  "prev":Terminal,"next":Terminal,
  "gapToPrev":13900000,"gapToNext":6600000,
  "neighbors":[Terminal, ...]
}}
```
- `prev` / `next` 是物理位置的前一个和后一个元素，不存在时为 `null`，对应的 gap 也为 `null`；
- `neighbors` 取 position−2 到 position+2 范围内存在的元素（包括自身）；
- `percentile` = (total − rank) / total。

未命中（同样 HTTP 200，方便前端处理）：`{"found":false,"comparisons":12,"suggestions":["青岛港·前湾码头"]}`（suggestions 用子串匹配，最多 5 个）

### 5.8 `GET /api/terminals/suggest?q=<urlencoded>`
`{"items":[{"name":"...","rank":3,"throughput":...}]}`，最多 8 条；q 为空时返回前 8 名。

### 5.9 `GET /api/growth?top=10`
```json
{"code":0,"message":"ok","data":{
  "items":[ Terminal + {"growthRank":1} ],
  "fastest": Terminal | null,
  "excluded": 2
}}
```
- `excluded` 是没有去年数据、不参加排名的码头数；
- top 取值 1..100，默认 10。

### 5.10 `POST /api/sort/benchmark`
请求：
```json
{"source":"random","size":2000,"distribution":"random","algorithms":["quick","insertion"],"repeat":5,"seed":20261204}
```
- `source = "current"` 时使用主表数据：先复制，再用 Fisher–Yates 按 seed 打乱（distribution 对它同样生效：`sorted` 表示不打乱）；此时忽略 size；
- 算法标识：`insertion`（直接插入排序）、`quick`（快速排序）。
响应：
```json
{"code":0,"message":"ok","data":{
  "size":2000,"distribution":"random","source":"random","repeat":5,
  "results":[
    {"algorithm":"quick","label":"快速排序","comparisons":25871,"moves":15012,"timeMs":0.142,"complexity":"O(n log n)","stable":false},
    {"algorithm":"insertion","label":"直接插入排序","comparisons":1002345,"moves":1004320,"timeMs":2.871,"complexity":"O(n²)","stable":true}
  ],
  "consistent":true,
  "matchesMaintained":null,
  "preview":[ {"position":1,"name":"码头-01234","throughput":999812345}, ... 前 10 条 ]
}}
```
- `matchesMaintained`：source = current 时，表示排序结果是否和主表逐项一致（true / false）；其他情况为 `null`。

### 5.11 `POST /api/sort/scaling`
请求：`{"sizes":[100,500,1000,2000,5000],"distribution":"random","algorithms":["quick","insertion"],"repeat":3,"seed":1}`（sizes 最多 10 个，每个 ≤ 20000）
响应：
```json
{"code":0,"message":"ok","data":{
  "distribution":"random",
  "series":[
    {"algorithm":"quick","label":"快速排序","points":[{"size":100,"comparisons":712,"moves":420,"timeMs":0.004}, ...]},
    {"algorithm":"insertion","label":"直接插入排序","points":[...]}
  ],
  "reference":[{"size":100,"nLogN":664.4,"nSquaredOver4":2500}, ...]
}}
```

### 5.12 `POST /api/data/seed` / `POST /api/data/reset`
- seed：清空后载入第 6 节的示例数据（逐条有序插入），返回 `{"total":12}`；
- reset：清空，返回 `{"total":0}`。

---

## 6. 示例数据（虚构，仅用于演示）

| 码头 | 本年吞吐量（吨） | 去年（吨） |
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

首次启动且数据文件不存在时，自动载入这份示例数据。

---

## 7. CLI 菜单模式（`--cli`）

```text
╔══════════════════════════════════════╗
║   PortRank 港口吞吐量统计与排名系统   ║
╚══════════════════════════════════════╝
 1. 录入一个码头（有序直接插入）
 2. 批量录入（每行：名称 吞吐量 去年吞吐量，空行结束）
 3. 显示排名榜
 4. 查询码头排名
 5. 排序对比实验（快速排序 vs 直接插入排序）
 6. 规模实验（输出表格）
 7. 增长最快码头榜
 8. 删除码头
 9. 载入示例数据
 0. 保存并退出
```

- 用 `fgets` 读输入，输入非法时要容错（不能死循环，也不能崩溃）；
- 表格输出时中文按显示宽度对齐：实现一个 `utf8_display_width`，CJK 字符算 2 列；
- 每次插入后打印"插入位置 / 比较次数 / 移动次数"，并把插入过程用文本画出来，例如：
  `[比较#12 真] → 后移 12→13 → [比较#11 假] → 落位 @12`。

---

## 8. 单元测试 `tests/test_core.c`（`make test`）

至少覆盖下面这些情况，每项都打印 `✔ 测试名`，全部通过后打印汇总：

1. 空表插入：位置 1，比较 1 次，移动 1 次；
2. 插入最大值：位置 1，比较 n+1 次，移动 n+1 次；插入最小值：位置 n+1，比较 1 次，移动 1 次；
3. 随机插入 1000 条后，整个表满足 `!terminal_before(data[i+1], data[i])`；
4. 并列名次：吞吐量为 100、90、90、80 → 名次 1、2、2、4；
5. 表满时返回 `ERR_FULL`；
6. 删除中间元素后，表仍然有序，length 减 1；
7. 修改后名次变化正确；
8. 四种分布 × n ∈ {1, 2, 3, 100, 5000}：快速排序和插入排序的结果逐项一致；
9. 插入排序在 `sorted` 分布下：比较 n−1 次，移动 0 次；
10. 顺序查找命中 / 未命中时的比较次数正确；
11. 增长榜不改变主表顺序；`lastYear = 0` 的码头被排除；
12. JSON：解析中文、`\u` 转义、畸形输入（不崩溃、返回错误）；
13. URL 解码 `%E9%9D%92%E5%B2%9B` → "青岛"；
14. CSV 保存后再加载，数据一致。

---

## 9. Makefile 与 README

- `make` 生成 `portrank`；`make test` 编译并运行测试；`make run` 启动服务；`make clean` 清理；
- 加一个 `make asan` 目标，用 `-fsanitize=address,undefined -g` 编译，用于自测；
- README 写清楚：编译方法、启动方法、全部接口的 curl 示例（包括中文名称的 `--data-urlencode` 用法）、算法复杂度说明表。

---

## 10. 输出要求

1. 先给出完整的目录树；
2. 然后**按文件逐个给出完整代码**（每个文件用代码块包住，第一行注释写文件路径），不能省略、不能写"同上"或"其余略"；
3. 最后给出：编译运行步骤、5 条以上的 curl 验证命令及期望输出、一张"需求 → 实现函数"的对照表；
4. 代码风格：函数不超过 80 行；所有 `malloc` 都要检查返回值并释放；没有魔法数字；中文注释说明每个算法的思路和复杂度。

## 11. 自检清单（交付前逐项确认）

- [ ] `make` 零警告；`make test` 全部通过；`make asan` 运行测试时没有报错
- [ ] 有序插入的写法是"哨兵 + 从后往前比较 + 后移"，比较 / 移动的计数口径和第 3 节一致
- [ ] 快速排序和插入排序都使用 `terminal_before`，结果逐项一致
- [ ] 中文名称可以插入、查询、删除（URL 编码）
- [ ] 所有响应都带 CORS 头，OPTIONS 返回 204
- [ ] 畸形 JSON、超大请求体、未知路由都不会导致崩溃
- [ ] 重启后数据恢复，且顺序正确

=== PROMPT 结束 ===

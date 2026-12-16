<!-- backend/README.md -->
# PortRank 2.0 · 按年份录入

一条业务记录由年份、码头名称和吞吐量（吨）组成。同一码头可以出现在多个年份，同年内名称唯一。支持 1900–2100 年、最多 64 张年度表，每年最多 2,000 条记录。名称去除首尾空白后为 1–63 个 UTF-8 字节，禁止逗号、双引号和控制字符；吞吐量为 0 到 10¹³ 的整数。

## 两层顺序表

```text
YearIndex（年份升序）        各年度独立的 SeqList（吞吐量降序）
[0] 2021  ────────────→  [0 哨兵][1 宁波舟山港…][2 上海港…] … [12]
[1] 2022  ────────────→  [0 哨兵][1 宁波舟山港…][2 上海港…] … [12]
[2] 2023  ────────────→  [0 哨兵][1 宁波舟山港…][2 上海港…] … [13]
```

外层用折半查找定位年份，比较次数按探测的中点计，耗时 O(log Y)。新建年份时按需分配年度表，从后向前移动较大的年份并插入目录项，耗时 O(Y)。内层保持哨兵直接插入，吞吐量相同时按名称字节序升序，同吨数并列同名次。查重单独进行。有序插入的每次关键字比较都计数，移动次数包含后移和最终落位；轨迹最多 400 步。

榜单份额和排序实验以所选年度为单位。查询不指定年份时使用该码头最近有记录的年份。同比和名次变化只比较自然上一年；跨年增长对比允许任意两个已存在的年份。两表同名匹配使用 O(n·m) 顺序查找，结果在独立的下标数组上按增长率插入排序。零基数的增长率为空，排在有效增长率之后。跨度超过一年且基数为正才计算 CAGR。走势以已登记年份为横轴，缺失记录保留空点。

## 编译、测试与启动

```sh
cd backend
make
make test
make asan
./portrank                        # HTTP 默认端口 8080
# 或进入交互菜单
./portrank --cli --data ./demo/terminals.csv
```

第一次使用不存在的文件会载入 2021–2025 年的 63 条示例。已有文件按实际记录恢复。删除某年的最后一条记录会保留该年份，只有删除年份或重置时才释放年度表。

## CSV 迁移

新表头为 `year,name,throughput`。输出按年份升序、年度内按排名排序，保存先写同目录的临时文件，成功后原子替换。空年度使用一行 `2026,,` 表示，重启后仍可选中。写入失败时，本次请求不会改变内存里的榜单。

启动检测到旧表头 `name,throughput,lastYear` 时，会在同目录保留原文件备份（例如 `terminals.legacy.bak.csv`），再把本年值迁入基准年、正的去年值迁入前一年。默认基准年是 2025。若数据实际对应 2024 年，请在**第一次迁移时**运行：

```sh
./portrank --legacy-year 2024 --data ./data/terminals.csv
```

同名备份若属于另一份文件，迁移会报错并保留原文件。迁移后再次启动直接读取新表头。只有旧表头而无记录的文件迁移后仍为空。

## curl 验证

在 `backend` 下以临时数据启动独立演示实例。以下写操作均作用于该实例。

```sh
./portrank --port 9080 --data "$(mktemp -d)/terminals.csv"
```

在另一终端按顺序执行。成功响应的 `code` 为 0，注释给出 `data` 中可核对的结果。

```sh
api=http://127.0.0.1:9080/api
json='Content-Type: application/json'

# 1. version=2.0.0，years=5，records=63，capacityPerYear=2000
curl -sS "$api/health"
# 2. latest=2025；各年条数依次为 12、12、13、13、13
curl -sS "$api/years"
# 3. 默认 2025，total=13，totalThroughput=670100000
curl -sS "$api/terminals"
# 4. 防城港在 2023 年首次出现，isNew=true，prevRank=null
curl -sSG "$api/terminals/search" --data-urlencode 'name=北部湾港·防城港码头' -d year=2023
# 5. 2022 年查询未命中，availableYears=[2023,2024,2025]
curl -sSG "$api/terminals/search" --data-urlencode 'name=北部湾港·防城港码头' -d year=2022
# 6. 跨年去重，返回钦州和防城港两个码头的 2025 年记录
curl -sSG "$api/terminals/suggest" --data-urlencode 'q=北部湾'
# 7. span=4，最多三项，cagr 有值；onlyInTo 含防城港
curl -sS "$api/growth?from=2021&to=2025&top=3"
# 8. 五个点，防城港在 2021、2022 年的吞吐量和名次均为 null
curl -sSG "$api/trend" --data-urlencode 'names=北部湾港·防城港码头'
# 9. 取 2024 年榜首宁波舟山港，返回它的五年走势
curl -sS "$api/trend?year=2024&top=1"
# 10. 新建 2026，insertPosition=1，comparisons=1，moves=1
curl -sS -H "$json" -d '{"year":2026,"name":"演示码头","throughput":100}' "$api/terminals"
# 11. 成功两条，重复项的 index=2、code=1002；yearsCreated=[2027]
curl -sS -H "$json" -d '{"items":[{"year":2027,"name":"演示码头","throughput":120},{"year":2026,"name":"二号码头","throughput":90},{"year":2026,"name":"演示码头","throughput":1}]}' "$api/terminals/batch"
# 12. 只修改 2026 年记录，二号码头从第 2 升至第 1
curl -sS -X PUT -H "$json" -d '{"year":2026,"name":"二号码头","throughput":110}' "$api/terminals"
# 13. year=2026，size=2，matchesMaintained=true；插入排序比较一次、移动零次
curl -sS -H "$json" -d '{"source":"current","year":2026,"distribution":"sorted","algorithms":["quick","insertion"],"repeat":2}' "$api/sort/benchmark"
# 14. 返回两种算法各两个规模的测量点
curl -sS -H "$json" -d '{"sizes":[10,100],"distribution":"random","algorithms":["quick","insertion"],"repeat":1}' "$api/sort/scaling"
# 15. 2027 年剩余 0 条；该年份仍存在
curl -sSG -X DELETE "$api/terminals" -d year=2027 --data-urlencode 'name=演示码头'
# 16. deletedYear=2027，removedRecords=0；最新年份回到 2026
curl -sS -X DELETE "$api/years?year=2027"
# 17. 清空后 years=0、records=0；此时 GET /terminals 的 year=null
curl -sS -X POST "$api/data/reset"
# 18. 恢复 5 个年份、63 条记录
curl -sS -X POST "$api/data/seed"
```

年份缺失（必填接口）、非整数或越界返回 HTTP 400 / `1005`。请求不存在的年份返回 HTTP 404 / `2002`。超出年份数或单年容量返回 `1003`。单条同年重名返回 HTTP 409 / `1002`。批量最多 2,000 条，按输入顺序处理，失败下标从 0 开始，成功条目一次保存。查询参数中的中文名称用 `--data-urlencode` 编码。

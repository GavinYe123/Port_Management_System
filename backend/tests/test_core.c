/* backend/tests/test_core.c */
#ifdef __APPLE__
#define _DARWIN_C_SOURCE /* macOS 的 stdlib.h 在此模式下公开 mkdtemp。 */
#endif
#include "common.h"
#include "yearindex.h"
#include "router.h"
#include <math.h>
#include "http_server.h"
#include "json.h"
#include "search.h"
#include "seqlist.h"
#include "sort.h"
#include "storage.h"

#include <assert.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

#define COUNT_OF(a) (sizeof(a) / sizeof((a)[0]))

static int insert(SeqList *list, const Terminal *item)
{
    return seqlist_ordered_insert(list, item, NULL, NULL, 0, NULL, NULL);
}

static void assert_sorted(const Terminal *rows, int n)
{
    for (int i = 1; i < n; ++i) assert(!terminal_before(&rows[i+1], &rows[i], NULL));
}

static void tie_fixture(SeqList *list)
{
    const Terminal rows[] = {{"丙", 90}, {"A", 100}, {"乙", 80}, {"丁", 90}};
    seqlist_init(list);
    for (size_t i = 0; i < COUNT_OF(rows); ++i) assert(insert(list, &rows[i]) > 0);
}

static void test_empty_insert(void)
{
    SeqList list;
    seqlist_init(&list);
    Terminal item = {"青岛", 10};
    SortStats stats = {0};
    TraceStep trace[2];
    int count, truncated;
    assert(seqlist_ordered_insert(&list, &item, &stats, trace, 2, &count, &truncated) == 1);
    assert(list.length == 1 && stats.comparisons == 1 && stats.moves == 1);
    assert(!truncated && count == 2);
    assert(trace[0].type == STEP_COMPARE && trace[0].index == 0 && !trace[0].to);
    assert(trace[1].type == STEP_PLACE && trace[1].index == 1);
}

static void test_extremes(void)
{
    SeqList list;
    tie_fixture(&list);
    int n = list.length, count, truncated;
    SortStats stats = {0};
    TraceStep trace[3];
    Terminal largest = {"最大", 200}, smallest = {"最小", 1};
    assert(seqlist_ordered_insert(&list, &largest, &stats, trace, 3, &count, &truncated) == 1);
    assert(stats.comparisons == n + 1 && stats.moves == n + 1);
    assert(count == 3 && truncated);
    assert(trace[0].type == STEP_COMPARE && trace[0].index == n && trace[0].to);
    assert(trace[1].type == STEP_SHIFT && trace[1].index == n && trace[1].to == n + 1);
    assert(trace[2].type == STEP_COMPARE && trace[2].index == n - 1 && trace[2].to);
    n = list.length;
    stats = (SortStats){0};
    assert(seqlist_ordered_insert(&list, &smallest, &stats, trace, 3, &count, &truncated) == n + 1);
    assert(stats.comparisons == 1 && stats.moves == 1 && count == 2 && !truncated);
    assert(!trace[0].to && trace[0].index == n && trace[1].index == n + 1);
}

static void test_random_insert(void)
{
    enum { N = 1000 };
    Terminal input[N + 1] = {0};
    SeqList list;
    seqlist_init(&list);
    generate_dataset(input, N, "random", 42);
    for (int i = 1; i <= N; ++i) assert(insert(&list, &input[i]) > 0);
    assert(list.length == N);
    assert_sorted(list.data, N);
}

static void test_ranks(void)
{
    SeqList list;
    tie_fixture(&list);
    int ranks[] = {1, 2, 2, 4};
    for (int i = 1; i <= list.length; ++i) assert(seqlist_rank_at(&list, i) == ranks[i-1]);
    assert(strcmp(list.data[2].name, list.data[3].name) < 0);
}

static void test_full(void)
{
    SeqList list;
    seqlist_init(&list);
    Terminal item = {0};
    for (int i = 1; i <= MAXSIZE; ++i) {
        snprintf(item.name, sizeof item.name, "码头-%04d", i);
        item.throughput = MAXSIZE - i;
        assert(insert(&list, &item) == i);
    }
    Terminal extra = {"多余", 0};
    assert(insert(&list, &extra) == ERR_FULL);
    assert(list.length == MAXSIZE && !strcmp(list.data[MAXSIZE].name, item.name));
}

static void test_delete(void)
{
    SeqList list;
    tie_fixture(&list);
    Terminal deleted;
    Terminal old = list.data[2], next = list.data[3];
    assert(seqlist_delete(&list, old.name, &deleted) == 2);
    assert(list.length == 3 && !strcmp(deleted.name, old.name));
    assert(deleted.throughput == old.throughput);
    assert(!strcmp(list.data[2].name, next.name));
    assert_sorted(list.data, list.length);
    assert(seqlist_delete(&list, "缺失码头", NULL) < 0 && list.length == 3);
}

static void test_update(void)
{
    SeqList list;
    tie_fixture(&list);
    Terminal updated = list.data[4];
    assert(seqlist_rank_at(&list, 4) == 4);
    updated.throughput = 250;
    SortStats stats = {0};
    int old_pos, new_pos;
    assert(seqlist_update(&list, &updated, &old_pos, &new_pos, &stats) == 0);
    assert(old_pos == 4 && new_pos == 1 && seqlist_rank_at(&list, new_pos) == 1);
    assert(!strcmp(list.data[new_pos].name, updated.name) && list.length == 4);
    assert(stats.moves == 4 && stats.comparisons == 4);
    assert_sorted(list.data, list.length);
}

static void test_sort_matrix(void)
{
    const char *distributions[] = {"random", "sorted", "reversed", "nearly_sorted"};
    const int sizes[] = {1, 2, 3, 100, 5000};
    for (size_t d = 0; d < COUNT_OF(distributions); ++d) {
        for (size_t s = 0; s < COUNT_OF(sizes); ++s) {
            int n = sizes[s];
            size_t bytes = ((size_t)n + 1) * sizeof(Terminal);
            Terminal *quick = calloc((size_t)n + 1, sizeof *quick);
            Terminal *insertion = malloc(bytes);
            assert(quick && insertion);
            generate_dataset(quick, n, distributions[d], 1729);
            memcpy(insertion, quick, bytes);
            for (int i = 1; i <= n; ++i) {
                long long volume = quick[i].throughput;
                assert(volume >= 100000 && volume <= 1000000000);
            }
            SortStats quick_stats = {0}, insert_stats = {0};
            quick_sort(quick, n, &quick_stats);
            insertion_sort(insertion, n, &insert_stats);
            assert(terminals_equal_seq(quick, insertion, n));
            assert_sorted(quick, n);
            free(insertion);
            free(quick);
        }
    }
}

static void test_best_case(void)
{
    enum { N = 100 };
    Terminal rows[N + 1] = {0};
    generate_dataset(rows, N, "sorted", 3);
    assert_sorted(rows, N);
    SortStats stats = {0};
    insertion_sort(rows, N, &stats);
    assert(stats.comparisons == N - 1 && stats.moves == 0);
}

static void test_search(void)
{
    SeqList list;
    tie_fixture(&list);
    long long comparisons = 0;
    assert(search_by_name(&list, list.data[3].name, &comparisons) == 3 && comparisons == 3);
    assert(search_by_name(&list, "缺失", &comparisons) == 0 && comparisons == list.length);
    int indices[2];
    assert(suggest_names(&list, "", indices, 2) == 2 && indices[0] == 1 && indices[1] == 2);
}

static void test_json(void)
{
    char error[128], out[NAME_LEN];
    const char *input = "{\"原文\":\"青岛\",\"转义\":\"\\u9752\\u5c9b\\ud83d\\udea2\","
                        "\"数组\":[true,false,null,1.25e-2],\"最大整数\":9223372036854775807}";
    JsonValue *v = json_parse(input, error, sizeof error);
    assert(v);
    assert(json_get_string(v, "原文", out, sizeof out) && !strcmp(out, "青岛"));
    assert(json_get_string(v, "转义", out, sizeof out) && !strcmp(out, "青岛🚢"));
    long long integer = 0;
    assert(json_get_ll(v, "最大整数", &integer) && integer == LLONG_MAX);
    JsonValue *array = json_get(v, "数组");
    assert(json_array_size(array) == 4 && json_array_at(array, 2) != NULL);
    assert(json_array_at(array, 4) == NULL);
    json_free(v);

    const char *bad[] = {"", "{", "[1,]", "\"\\ud800\"", "\"\\udc00\"", "\"\\u00x1\"",
                         "\"未结束", "1e", "01", "null true", "{\"x\":}\n", "[\"\\x\"]"};
    for (size_t i = 0; i < COUNT_OF(bad); ++i) {
        assert(json_parse(bad[i], error, sizeof error) == NULL);
        assert(error[0]);
    }
    enum { TOO_DEEP = 33 };
    char nested[2 * TOO_DEEP + 2];
    memset(nested, '[', TOO_DEEP);
    nested[TOO_DEEP] = '0';
    memset(nested + TOO_DEEP + 1, ']', TOO_DEEP);
    nested[sizeof nested - 1] = '\0';
    assert(json_parse(nested, error, sizeof error) == NULL);
}

static void test_url(void)
{
    char decoded[NAME_LEN];
    assert(url_decode("%E9%9D%92%E5%B2%9B", decoded, sizeof decoded));
    assert(!strcmp(decoded, "青岛"));
    assert(url_decode("A+B%2BC", decoded, sizeof decoded) && !strcmp(decoded, "A B+C"));
    assert(!url_decode("%0", decoded, sizeof decoded));
    assert(!url_decode("%ZZ", decoded, sizeof decoded));
    assert(!url_decode("%00", decoded, sizeof decoded));
    assert(!url_decode("abc", decoded, 3));
}

static void test_index(void)
{
    YearIndex idx = {0};
    int input[] = {2023, 2021, 2025, 2022}, expected[] = {2021, 2022, 2023, 2025}, years[MAX_YEARS];
    for (int i = 0; i < 4; i++)
        assert(yearindex_get_or_create(&idx, input[i], NULL));
    assert(yearindex_list(&idx, years) == 4 && !memcmp(expected, years, sizeof expected));
    assert(yearindex_delete_year(&idx, 2022) == 0 && idx.items[1].year == 2023);
    assert(yearindex_delete_year(&idx, 2022) == ERR_YEAR_MISSING);
    yearindex_free(&idx);
    for (int i = 0; i < MAX_YEARS; i++)
        assert(yearindex_get_or_create(&idx, YEAR_MIN + i, NULL));
    for (int i = -1; i <= MAX_YEARS; i++) {
        long long cmp;
        int found = yearindex_find(&idx, YEAR_MIN + i, &cmp);
        assert(found == (i < 0 || i == MAX_YEARS ? -1 : i) && cmp <= 7 && cmp > 0);
    }
    assert(!yearindex_get_or_create(&idx, 2100, NULL));
    yearindex_free(&idx);
    assert(!yearindex_get_or_create(&idx, 1899, NULL) && !yearindex_get_or_create(&idx, 2101, NULL));
}
static void test_growth(void)
{
    YearIndex idx = {0};
    SeqList *a = yearindex_get_or_create(&idx, 2020, NULL)->list;
    SeqList *b = yearindex_get_or_create(&idx, 2022, NULL)->list;
    SeqList *c = yearindex_get_or_create(&idx, 2023, NULL)->list;
    assert(insert(a, &(Terminal){"A", 10}) && insert(a, &(Terminal){"无基数", 0}) &&
           insert(a, &(Terminal){"退出", 30}));
    assert(insert(b, &(Terminal){"A", 40}) && insert(b, &(Terminal){"新进", 25}) &&
           insert(b, &(Terminal){"无基数", 5}));
    assert(insert(c, &(Terminal){"A", 60}));
    SeqList original_a = *a, original_b = *b;
    GrowthItem g[4];
    int left[4], right[4], nl, nr;
    assert(growth_between(&idx, 2020, 2022, g, 4, left, &nl, right, &nr) == 2);
    assert(g[0].rate == 3 && fabs(g[0].cagr - 1) < 1e-12 && g[0].hasCagr && !g[1].valid);
    assert(g[0].fromRank == 2 && g[0].toRank == 1);
    assert(nl == 1 && nr == 1 && !strcmp(a->data[left[0]].name, "退出") &&
           !strcmp(b->data[right[0]].name, "新进"));
    assert(!memcmp(&original_a, a, sizeof *a) && !memcmp(&original_b, b, sizeof *b));
    HistoryPoint h[MAX_YEARS];
    assert(terminal_history(&idx, "A", h, MAX_YEARS) == 3);
    assert(h[0].year == 2020 && !h[0].valid && !h[1].valid && h[2].valid && h[2].rate == 0.5);
    yearindex_free(&idx);
}
static void check_route(YearIndex *idx, const char *path, const char *method, const char *route, const char *query,
                        const char *body, int status, const char *expected)
{
    StrBuf out;
    sb_init(&out);
    assert(router_dispatch(idx, path, method, route, query, body, &out) == status);
    char err[128];
    JsonValue *v = json_parse(out.data, err, sizeof err);
    assert(v && strstr(out.data, expected));
    json_free(v);
    sb_free(&out);
}
static void test_routes(void)
{
    char root[] = "/tmp/portrank-api-XXXXXX", path[256];
    assert(mkdtemp(root));
    snprintf(path, sizeof path, "%s/terminals.csv", root);
    YearIndex idx = {0};
    check_route(&idx, path, "GET", "/api/terminals", "", "", 200, "\"year\":null");
    check_route(&idx, path, "POST", "/api/terminals", "", "{\"name\":\"A\",\"throughput\":1}", 400, "1005");
    check_route(&idx, path, "GET", "/api/terminals", "year=1899", "", 400, "1005");
    check_route(&idx, path, "GET", "/api/terminals", "year=2101", "", 400, "1005");
    check_route(&idx, path, "GET", "/api/terminals", "year=2024", "", 404, "2002");
    check_route(&idx, path, "POST", "/api/terminals", "", "{\"year\":2023,\"name\":\"A\",\"throughput\":10}", 200,
                "\"prevRank\":null");
    check_route(
        &idx, path, "POST", "/api/terminals/batch", "",
        "{\"items\":[{\"year\":2024,\"name\":\"A\",\"throughput\":20},{\"year\":2024,\"name\":\"B\","
        "\"throughput\":25},"
        "{\"year\":2024,\"name\":\"A\",\"throughput\":11},{\"year\":2022,\"name\":\"X\",\"throughput\":0}]}",
        200, "\"code\":1002");
    check_route(&idx, path, "GET", "/api/terminals/search", "name=B", "", 200, "\"isNew\":true");
    check_route(&idx, path, "GET", "/api/terminals/search", "name=X", "", 200, "\"year\":2022");
    check_route(&idx, path, "GET", "/api/terminals/search", "year=2024&name=X", "", 200,
                "\"availableYears\":[2022]");
    check_route(&idx, path, "GET", "/api/terminals/suggest", "q=A", "", 200, "\"year\":2024");
    check_route(&idx, path, "GET", "/api/trend", "names=X", "", 200,
                "\"year\":2024,\"throughput\":null,\"rank\":null");
    check_route(&idx, path, "GET", "/api/growth", "from=2023&to=2024", "", 200, "\"growthRate\":1.000000");
    check_route(&idx, path, "POST", "/api/sort/benchmark", "",
                "{\"source\":\"current\",\"year\":2023,\"distribution\":\"sorted\",\"algorithms\":[\"quick\"]}",
                200, "\"matchesMaintained\":true");
    check_route(&idx, "/", "DELETE", "/api/years", "year=2024", "", 500, "5000");
    assert(idx.count == 3);
    check_route(&idx, path, "PUT", "/api/terminals", "", "{\"year\":2024,\"name\":\"A\",\"throughput\":40}", 200,
                "\"newRank\":1");
    check_route(&idx, path, "DELETE", "/api/terminals", "year=2022&name=X", "", 200, "\"total\":0");
    check_route(&idx, path, "DELETE", "/api/years", "year=2022", "", 200, "\"removedRecords\":0");
    check_route(&idx, path, "POST", "/api/data/seed", "", "", 200, "\"records\":63");
    check_route(&idx, path, "POST", "/api/data/reset", "", "", 200, "\"years\":0");
    yearindex_free(&idx);
    assert(!unlink(path) && !rmdir(root));
}
static void test_storage(void)
{
    char root[] = "/tmp/portrank-csv-XXXXXX", path[256], backup[256];
    assert(mkdtemp(root));
    snprintf(path, sizeof path, "%s/terminals.csv", root);
    snprintf(backup, sizeof backup, "%s/terminals.legacy.bak.csv", root);
    YearIndex idx = {0}, copy = {0};
    assert(storage_load(&idx, path, 2025) == 0 && idx.count == 5);
    assert(yearindex_table(&idx, 2021)->length == 12 && yearindex_table(&idx, 2025)->length == 13);
    assert(yearindex_get_or_create(&idx, 2026, NULL));
    assert(!storage_save(&idx, path) && !storage_load(&copy, path, 2025));
    assert(copy.count == 6 && !yearindex_table(&copy, 2026)->length);
    for (int j = 0; j < idx.count; j++) {
        SeqList *a = idx.items[j].list, *b = copy.items[j].list;
        assert(a->length == b->length && terminals_equal_seq(a->data, b->data, a->length));
    }
    const char *old = "name,throughput,lastYear\n乙,1,2\n坏行,-1,0\n甲,8,0\n";
    FILE *f = fopen(path, "w");
    assert(f && fputs(old, f) >= 0 && !fclose(f));
    assert(!storage_load(&idx, path, 2010) && idx.count == 2);
    assert(yearindex_table(&idx, 2009)->length == 1 && yearindex_table(&idx, 2009)->data[1].throughput == 2);
    assert(yearindex_table(&idx, 2010)->length == 2 && yearindex_table(&idx, 2010)->data[1].throughput == 8);
    f = fopen(backup, "r");
    char bytes[256] = {0};
    assert(f && fread(bytes, 1, sizeof bytes, f) == strlen(old) && !strcmp(bytes, old) && !fclose(f));
    assert(!storage_load(&copy, path, 2025) && yearindex_latest(&copy) == 2010);
    yearindex_free(&idx);
    yearindex_free(&copy);
    assert(!unlink(backup) && !unlink(path) && !rmdir(root));
}

static void test_validation(void)
{
    char out[NAME_LEN], too_long[NAME_LEN + 1];
    memset(too_long, 'a', sizeof too_long - 1);
    too_long[sizeof too_long - 1] = '\0';
    assert(!normalize_name(too_long, out));
    too_long[NAME_LEN-1] = '\0';
    assert(normalize_name(too_long, out));
    assert(normalize_name("  青岛  ", out) && !strcmp(out, "青岛"));
    const char *bad[] = {"", "   ", "A,B", "A\"B", "A\nB", "A\177B", "\xc0\xaf", "\xed\xa0\x80"};
    for (size_t i = 0; i < COUNT_OF(bad); ++i) assert(!normalize_name(bad[i], out));
    assert(valid_volume(0) && valid_volume(MAX_VOLUME));
    assert(!valid_volume(-1) && !valid_volume(MAX_VOLUME + 1));
}

int main(void)
{
    const struct { const char *name; void (*run)(void);
    } tests[] = {{"空表插入与哨兵比较轨迹", test_empty_insert},
                 {"最大值、最小值的插入计数及截断轨迹", test_extremes},
                 {"随机插入 1000 条仍然有序", test_random_insert},
                 {"并列名次 1、2、2、4", test_ranks},
                 {"满表拒绝插入", test_full},
                 {"删除中间元素并前移", test_delete},
                 {"修改后重新插入并更新名次", test_update},
                 {"四种分布 × 五种规模，两种排序逐项一致", test_sort_matrix},
                 {"有序输入比较 n−1 次、移动 0 次", test_best_case},
                 {"顺序查找命中、未命中计数和联想顺序", test_search},
                 {"年度索引折半计数、有序插入、容量、释放与前移", test_index},
                 {"跨年增长、零基数、缺年历史与原表顺序", test_growth},
                 {"年度 API、跨年批量、走势与回滚", test_routes},
                 {"JSON 中文、代理对、整型精度和畸形输入", test_json},
                 {"中文 URL 解码及非法编码", test_url},
                 {"CSV 首次载入、保存恢复与非法行跳过", test_storage},
                 {"名称 UTF-8、字节长度和吞吐量边界", test_validation}};
    for (size_t i = 0; i < COUNT_OF(tests); ++i) {
        tests[i].run();
        printf("✔ %s\n", tests[i].name);
    }
    printf("共 %zu 项测试，全部通过。\n", COUNT_OF(tests));
    return 0;
}

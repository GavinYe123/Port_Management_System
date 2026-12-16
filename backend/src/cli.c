/* backend/src/cli.c */
#include "cli.h"
#include "yearindex.h"
#include "search.h"
#include "seqlist.h"
#include "sort.h"
#include "storage.h"
#include "strbuf.h"

#include <ctype.h>
#include <errno.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { LINE_CAP = 512, CLI_REPEATS = 3, DEFAULT_SIZE = 1000, DEFAULT_SEED = 1 };
typedef enum { LINE_END, LINE_OK, LINE_REJECTED } LineStatus;

static LineStatus read_line(const char *prompt, char line[LINE_CAP])
{
    fputs(prompt, stdout);
    fflush(stdout);
    /* 预填非零字节，fgets 写下的最后一个 NUL 标记真实输入长度，
       即使从管道读到了嵌入的 NUL，也能识别并拒绝整行。 */
    memset(line, 0xff, LINE_CAP);
    if (!fgets(line, LINE_CAP, stdin)) return LINE_END;
    size_t end = LINE_CAP - 1;
    while (line[end] != '\0') --end;
    if (end && line[end - 1] == '\n') --end;
    else if (end == LINE_CAP - 1) {
        /* 丢弃超长行的剩余部分，使下一次输入从完整的新行开始。 */
        int c;
        do { c = fgetc(stdin); } while (c != EOF && c != '\n');
        puts("输入行过长，请重新输入。");
        return LINE_REJECTED;
    }
    if (memchr(line, '\0', end)) {
        puts("输入行含有空字符，请重新输入。");
        return LINE_REJECTED;
    }
    if (end && line[end - 1] == '\r') --end;
    line[end] = '\0';
    return LINE_OK;
}

static char *trim(char *s)
{
    while (isspace((unsigned char)*s)) ++s;
    size_t n = strlen(s);
    while (n && isspace((unsigned char)s[n - 1])) --n;
    s[n] = '\0';
    return s;
}

static int parse_number(const char *text, long long min, long long max, long long *out)
{
    char *end;
    errno = 0;
    long long value = strtoll(text, &end, 10);
    if (errno || end == text || *end || value < min || value > max) return 0;
    *out = value;
    return 1;
}

static int ask_number(const char *prompt, long long min, long long max,
                      long long fallback, long long *out)
{
    char line[LINE_CAP];
    if (read_line(prompt, line) != LINE_OK) return 0;
    char *p = trim(line);
    if (!*p && fallback >= min && fallback <= max) {
        *out = fallback;
        return 1;
    }
    if (parse_number(p, min, max, out)) return 1;
    printf("请输入 %lld 到 %lld 之间的整数。\n", min, max);
    return 0;
}

static int ask_name(const char *prompt, char name[NAME_LEN])
{
    char line[LINE_CAP];
    if (read_line(prompt, line) != LINE_OK) return 0;
    if (normalize_name(line, name)) return 1;
    puts("名称须为 1–63 字节的 UTF-8，且不能含逗号、双引号或控制字符。");
    return 0;
}

int utf8_display_width(const char *text)
{
    int width = 0;
    while (*text) {
        unsigned cp = 0;
        size_t bytes = utf8_next(text, &cp);
        /* 宽字符包括汉字、假名、谚文、全角标点和常用 emoji；组合符不占列。 */
        int wide = (cp >= 0x1100 && cp <= 0x115f) ||
                   (cp >= 0x2e80 && cp <= 0xa4cf) ||
                   (cp >= 0xac00 && cp <= 0xd7a3) ||
                   (cp >= 0xf900 && cp <= 0xfaff) ||
                   (cp >= 0xfe10 && cp <= 0xfe6f) ||
                   (cp >= 0xff01 && cp <= 0xff60) ||
                   (cp >= 0xffe0 && cp <= 0xffe6) ||
                   (cp >= 0x1f300 && cp <= 0x1faff) ||
                   (cp >= 0x20000 && cp <= 0x3fffd);
        int combining = (cp >= 0x300 && cp <= 0x36f) ||
                        (cp >= 0xfe00 && cp <= 0xfe0f) || cp == 0x200d;
        width += combining ? 0 : wide ? 2 : 1;
        text += bytes ? bytes : 1;
    }
    return width;
}

static void print_column(const char *text, int width)
{
    printf("%s%*s", text, width - utf8_display_width(text), "");
}

static void print_right(const char *text, int width)
{
    printf("%*s%s", width - utf8_display_width(text), "", text);
}

static int name_column_width(const SeqList *list)
{
    int width = utf8_display_width("码头名称");
    for (int i = 1; i <= list->length; ++i) {
        int n = utf8_display_width(list->data[i].name);
        if (n > width) width = n;
    }
    return width;
}

static void print_trace(const TraceStep *trace, int length, int truncated)
{
    for (int i = 0; i < length; ++i) {
        if (i) fputs(" → ", stdout);
        TraceStep step = trace[i];
        switch (step.type) {
        case STEP_COMPARE: printf("[比较#%d %s]", step.index, step.to ? "真" : "假"); break;
        case STEP_SHIFT:   printf("后移 %d→%d", step.index, step.to); break;
        case STEP_PLACE:   printf("落位 @%d", step.index); break;
        }
    }
    if (truncated) printf(" …（仅显示前 %d 步）", TRACE_MAX);
    putchar('\n');
}

static int insert_one(SeqList *draft, const Terminal *item)
{
    /* 检查重复名称放在菜单层，避免把名称查找混入插入算法的比较计数。 */
    if (seqlist_find_index(draft, item->name, NULL)) {
        printf("跳过 %s：名称已存在。\n", item->name);
        return 0;
    }
    TraceStep trace[TRACE_MAX];
    SortStats stats = {0};
    int count = 0, truncated = 0;
    int pos = seqlist_ordered_insert(draft, item, &stats, trace, TRACE_MAX, &count, &truncated);
    if (pos < 0) {
        puts("顺序表已满。");
        return 0;
    }
    printf("%s：插入位置 %d，比较次数 %lld，移动次数 %lld\n",
           item->name, pos, stats.comparisons, stats.moves);
    print_trace(trace, count, truncated);
    return 1;
}

typedef struct {
    const char *distribution;
    unsigned seed;
    int repeat;
} Experiment;

static int experiment_options(Experiment *options)
{
    static const char *const distributions[] = {"random", "sorted", "reversed", "nearly_sorted"};
    long long dist, repeat, seed;
    if (!ask_number("分布 1 随机 / 2 已降序 / 3 逆序 / 4 基本有序 [1]：", 1, 4, 1, &dist) ||
        !ask_number("重复次数 1–20 [3]：", 1, BENCH_MAX_REPEAT, CLI_REPEATS, &repeat) ||
        !ask_number("随机种子 [1]：", 0, UINT_MAX, DEFAULT_SEED, &seed)) return 0;
    options->distribution = distributions[dist - 1];
    options->seed = (unsigned)seed;
    options->repeat = (int)repeat;
    return 1;
}

static void print_stats(int size, const char *label, const SortStats *stats)
{
    printf("%6d  ", size);
    print_column(label, utf8_display_width("直接插入排序"));
    printf("  %14lld  %14lld  %12.3f\n", stats->comparisons, stats->moves, stats->timeMs);
}

static void compare_sorts(const SeqList *source, int n, const Experiment *options)
{
    size_t bytes = ((size_t)n + 1) * sizeof(Terminal);
    Terminal *input = calloc((size_t)n + 1, sizeof *input);
    Terminal *quick = malloc(bytes);
    Terminal *insertion = malloc(bytes);
    if (!input || !quick || !insertion) {
        fputs("内存不足，无法创建实验数据。\n", stderr);
    } else {
        if (source) {
            memcpy(input, source->data, bytes);
            arrange_current(input, n, options->distribution, options->seed);
        } else {
            generate_dataset(input, n, options->distribution, options->seed);
        }
        SortStats q = {0}, ins = {0};
        int q_status = run_sort_benchmark(input, quick, n, "quick", options->repeat, &q);
        int i_status = run_sort_benchmark(input, insertion, n, "insertion", options->repeat, &ins);
        if (q_status || i_status) {
            fputs("排序实验参数无效。\n", stderr);
        } else {
            print_stats(n, "快速排序", &q);
            print_stats(n, "直接插入排序", &ins);
            printf("  两种算法排序结果%s。", terminals_equal_seq(quick, insertion, n) ? "一致" : "有差异");
            if (source) printf("与主表%s。", terminals_equal_seq(quick, source->data, n) ? "一致" : "有差异");
            putchar('\n');
        }
    }
    free(insertion);
    free(quick);
    free(input);
}

static void statistics_header(void)
{
    fputs("  规模  ", stdout);
    print_column("算法", utf8_display_width("直接插入排序"));
    fputs("  ", stdout);
    print_right("比较次数", 14);
    fputs("  ", stdout);
    print_right("移动次数", 14);
    fputs("  ", stdout);
    print_right("平均耗时 ms", 12);
    putchar('\n');
}

static void benchmark(const SeqList *list)
{
    long long source, n = list->length;
    if (!ask_number("数据来源 1 当前榜单 / 2 随机生成 [1]：", 1, 2, 1, &source)) return;
    if (source == 1 && !n) {
        puts("当前榜单为空，可选择随机生成。");
        return;
    }
    if (source == 2 && !ask_number("规模 n（1–20000）[1000]：", 1, BENCH_MAX_N, DEFAULT_SIZE, &n))
        return;
    Experiment options;
    if (!experiment_options(&options)) return;
    statistics_header();
    compare_sorts(source == 1 ? list : NULL, (int)n, &options);
}

static void scaling(void)
{
    static const int sizes[] = {100, 500, 1000, 2000, 5000, 10000};
    Experiment options;
    if (!experiment_options(&options)) return;
    statistics_header();
    for (size_t i = 0; i < sizeof sizes / sizeof sizes[0]; ++i)
        compare_sorts(NULL, sizes[i], &options);
}

static int ask_year(const char *prompt, int fallback)
{
    long long v;
    return ask_number(prompt, YEAR_MIN, YEAR_MAX, fallback, &v) ? (int)v : 0;
}
static int add_record(YearIndex *idx, int year, const Terminal *t)
{
    long long cmp;
    int created;
    YearTable *y = yearindex_lookup_or_create(idx, year, &created, &cmp);
    if (!y) {
        puts("年度表容量已满或内存不足。");
        return 0;
    }
    if (created)
        printf("已新建 %d 年度顺序表（折半查找比较 %lld 次，插入位置 %td）\n", year, cmp, y - idx->items + 1);
    return insert_one(y->list, t);
}
static int batch_input(YearIndex *idx, int *year)
{
    int added = 0;
    char line[LINE_CAP];
    puts("每行输入 年份 名称 吞吐量；空行结束。");
    for (;;) {
        LineStatus status = read_line("> ", line);
        if (status == LINE_END)
            break;
        if (status != LINE_OK)
            continue;
        char *first = trim(line);
        if (!*first)
            break;
        char *name = first + strcspn(first, " \t");
        if (!*name) {
            puts("缺少名称和吞吐量");
            continue;
        }
        *name++ = 0;
        name = trim(name);
        char *end = name + strlen(name);
        while (end > name && !isspace((unsigned char)end[-1]))
            --end;
        Terminal t = {0};
        long long y;
        if (end == name || !parse_number(end, 0, MAX_VOLUME, &t.throughput)) {
            puts("吞吐量无效");
            continue;
        }
        end[-1] = 0;
        if (!parse_number(first, YEAR_MIN, YEAR_MAX, &y) || !normalize_name(name, t.name)) {
            puts("年份或名称无效");
            continue;
        }
        if (add_record(idx, (int)y, &t)) {
            *year = (int)y;
            ++added;
        }
    }
    return added;
}
static void show_ranking(const YearIndex *idx, int year, const SeqList *list)
{
    SeqList *prior = yearindex_table(idx, year - 1);
    int width = name_column_width(list);
    printf("名次  ");
    print_column("码头名称", width);
    puts("  吞吐量（吨）  名次变化  同比");
    for (int i = 1; i <= list->length; i++) {
        const Terminal *t = &list->data[i];
        int rank = seqlist_rank_at(list, i), p = prior ? search_by_name(prior, t->name, NULL) : 0;
        printf("%4d  ", rank);
        print_column(t->name, width);
        printf("  %lld  ", t->throughput);
        if (!p) {
            puts(prior && prior->length ? "新进  —" : "—  —");
            continue;
        }
        int change = seqlist_rank_at(prior, p) - rank;
        printf("%s%d  ", change > 0 ? "▲" : change < 0 ? "▼" : "", abs(change));
        long long before = prior->data[p].throughput;
        if (before)
            printf("%+.2f%%\n", 100.0 * (t->throughput - before) / before);
        else
            puts("—");
    }
}
static void show_history(const YearIndex *idx, int year)
{
    char name[NAME_LEN];
    if (!ask_name("码头名称：", name))
        return;
    HistoryPoint h[MAX_YEARS];
    int n = terminal_history(idx, name, h, MAX_YEARS), found = 0;
    for (int i = 0; i < n; i++) {
        if (h[i].year == year)
            found = 1;
        printf("%d%s  %lld 吨  第 %d/%d 名\n", h[i].year, h[i].year == year ? "（当前）" : "", h[i].throughput,
               h[i].rank, h[i].total);
    }
    if (!found)
        puts("当前年份无记录。");
}
static void show_growth(const YearIndex *idx, int year)
{
    int a = ask_year("起始年份：", year - 1);
    if (!a)
        return;
    int b = ask_year("结束年份：", year);
    if (!b)
        return;
    GrowthItem items[MAXSIZE];
    int l[MAXSIZE], r[MAXSIZE], nl, nr;
    int n = growth_between(idx, a, b, items, MAXSIZE, l, &nl, r, &nr);
    if (n < 0) {
        puts("请选择两个已存在的年份，起始年须早于结束年。");
        return;
    }
    SeqList *list = yearindex_table(idx, b);
    for (int i = 0; i < n; i++) {
        printf("%d  %s  ", i + 1, list->data[items[i].b].name);
        if (items[i].valid)
            printf("%+.2f%%\n", items[i].rate * 100);
        else
            puts("—");
    }
    printf("仅在 %d 年出现 %d 条，仅在 %d 年出现 %d 条。\n", a, nl, b, nr);
}
static int mutate(YearIndex *idx, int *year, int op)
{
    if (op == 10) {
        if (storage_seed(idx))
            return 0;
        *year = yearindex_latest(idx);
        return 1;
    }
    if (op == 2)
        return batch_input(idx, year);
    if (op == 1) {
        Terminal t = {0};
        int y = ask_year("录入年份：", *year);
        if (!y || !ask_name("名称：", t.name) || !ask_number("吞吐量（吨）：", 0, MAX_VOLUME, -1, &t.throughput))
            return 0;
        if (!add_record(idx, y, &t))
            return 0;
        *year = y;
        return 1;
    }
    long long mode;
    if (!ask_number("1 删除单条 / 2 删除整个年份：", 1, 2, -1, &mode))
        return 0;
    int y = ask_year("年份：", *year);
    SeqList *list = yearindex_table(idx, y);
    if (!list) {
        puts("年份不存在");
        return 0;
    }
    if (mode == 2) {
        yearindex_delete_year(idx, y);
        if (y == *year)
            *year = yearindex_latest(idx);
        return 1;
    }
    char name[NAME_LEN];
    if (!ask_name("名称：", name))
        return 0;
    if (seqlist_delete(list, name, NULL) >= 0)
        return 1;
    puts("码头不存在");
    return 0;
}
int cli_run(YearIndex *idx, const char *path)
{
    int year = yearindex_latest(idx);
    static const SeqList empty = {0};
    for (;;) {
        printf("\n当前年份：");
        if (year)
            printf("%d", year);
        else
            printf("无");
        printf("（共 %d 个年份）\n", idx->count);
        puts("1 录入记录   2 批量录入   3 当前年份排名   4 查询历年记录\n"
             "5 列出/切换年份   6 两年增长对比   7 排序对比   8 规模实验\n"
             "9 删除记录/年份   10 载入示例数据   0 保存并退出");
        long long op;
        if (!ask_number("选择：", 0, 10, -1, &op)) {
            if (feof(stdin) || ferror(stdin))
                return ferror(stdin) ? 1 : 0;
            continue;
        }
        if (!op)
            return storage_save(idx, path);
        SeqList *list = yearindex_table(idx, year);
        if (op == 3)
            show_ranking(idx, year, list ? list : &empty);
        else if (op == 4)
            show_history(idx, year);
        else if (op == 5) {
            for (int j = 0; j < idx->count; j++)
                printf("%d 年  %d 条\n", idx->items[j].year, idx->items[j].list->length);
            int y = ask_year("切换到年份：", year);
            if (yearindex_table(idx, y))
                year = y;
            else
                puts("年份不存在");
        } else if (op == 6)
            show_growth(idx, year);
        else if (op == 7)
            benchmark(list ? list : &empty);
        else if (op == 8)
            scaling();
        else {
            YearIndex draft;
            int next = year;
            if (yearindex_clone(&draft, idx)) {
                puts("内存不足");
                continue;
            }
            if (mutate(&draft, &next, (int)op)) {
                if (storage_save(&draft, path))
                    perror("保存失败，本次修改已撤销");
                else {
                    yearindex_free(idx);
                    *idx = draft;
                    year = next;
                    puts("已保存");
                    continue;
                }
            }
            yearindex_free(&draft);
        }
    }
}

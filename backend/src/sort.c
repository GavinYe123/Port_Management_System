/* backend/src/sort.c — 插入排序、三数取中快速排序和可复现实验。 */
#ifndef _POSIX_C_SOURCE
#define _POSIX_C_SOURCE 200809L
#endif
#include "sort.h"
#include <stdint.h>
#include <stdio.h>
#include <string.h>
#include <time.h>

double now_ms(void)
{
    struct timespec t;
    if (clock_gettime(CLOCK_MONOTONIC, &t) != 0) return 0.0;
    return t.tv_sec * 1000.0 + t.tv_nsec / 1000000.0;
}

void insertion_sort(Terminal *r, int n, SortStats *st)
{
    SortStats measured = {0};
    double start = now_ms();
    for (int i = 2; i <= n; ++i) {
        /* 前缀已有序。新记录与尾项比较一次；顺序正确就无需写表。 */
        if (!terminal_before(&r[i], &r[i - 1], &measured)) continue;
        r[0] = r[i];
        r[i] = r[i - 1];
        ++measured.moves;
        int j = i - 2;
        /* 哨兵与自身的比较结果为假。只移动严格落后的元素，保持稳定。 */
        while (terminal_before(&r[0], &r[j], &measured)) {
            r[j + 1] = r[j];
            ++measured.moves;
            --j;
        }
        r[j + 1] = r[0];
        ++measured.moves;
    }
    /* 最好 O(n)，平均与最坏 O(n²)，仅使用 0 号位置作为暂存。 */
    measured.timeMs = now_ms() - start;
    if (st) *st = measured;
}

static int median_index(const Terminal *r, int low, int high, SortStats *st)
{
    /* 只交换候选下标，取三者排序后的中间下标；关键字比较全部计数。 */
    int a = low, b = low + (high - low) / 2, c = high;
    if (terminal_before(&r[b], &r[a], st)) {
        int tmp = a;
        a = b;
        b = tmp;
    }
    if (terminal_before(&r[b], &r[c], st)) return b;
    return terminal_before(&r[a], &r[c], st) ? c : a;
}

static int partition(Terminal *r, int low, int high, SortStats *st)
{
    /* 暂存枢轴。把原首项移入枢轴原位，留下 low 处的第一个空位。 */
    int pivot = median_index(r, low, high, st);
    r[0] = r[pivot];
    if (pivot != low) {
        r[pivot] = r[low];
        ++st->moves;
    }
    while (low < high) {
        /* 从右找应排在枢轴前的项填左坑；从左找应排在枢轴后的项填右坑。 */
        while (low < high && !terminal_before(&r[high], &r[0], st)) --high;
        if (low < high) {
            r[low++] = r[high];
            ++st->moves;
        }
        while (low < high && !terminal_before(&r[0], &r[low], st)) ++low;
        if (low < high) {
            r[high--] = r[low];
            ++st->moves;
        }
    }
    r[low] = r[0];
    ++st->moves;
    return low;
}

static void quick_range(Terminal *r, int low, int high, SortStats *st)
{
    /* 分区后只递归较短一侧，另一侧在本层继续。即使分区不均衡，
       递归栈也不超过 O(log n)；平均时间 O(n log n)，最坏 O(n²)。 */
    while (low < high) {
        int p = partition(r, low, high, st);
        if (p - low < high - p) {
            quick_range(r, low, p - 1, st);
            low = p + 1;
        } else {
            quick_range(r, p + 1, high, st);
            high = p - 1;
        }
    }
}

void quick_sort(Terminal *r, int n, SortStats *st)
{
    SortStats measured = {0};
    double start = now_ms();
    quick_range(r, 1, n, &measured);
    measured.timeMs = now_ms() - start;
    if (st) *st = measured;
}

int terminals_equal_seq(const Terminal *a, const Terminal *b, int n)
{
    for (int i = 1; i <= n; ++i) {
        if (a[i].throughput != b[i].throughput || strcmp(a[i].name, b[i].name) != 0)
            return 0;
    }
    return 1;
}

/* 32 位 LCG 具有固定的回绕规则。在不同平台相同种子生成相同序列。
   用乘法高位映射到 [0, bound)，避免直接取低位导致规律性过强。 */
static uint32_t random_below(uint32_t *state, uint32_t bound)
{
    *state = *state * UINT32_C(1664525) + UINT32_C(1013904223);
    return (uint32_t)(((uint64_t)*state * bound) >> 32);
}

static void swap_records(Terminal *a, Terminal *b)
{
    Terminal tmp = *a;
    *a = *b;
    *b = tmp;
}

void arrange_current(Terminal *r, int n, const char *distribution, unsigned seed)
{
    uint32_t state = seed;
    if (strcmp(distribution, "random") == 0) {
        /* Fisher–Yates：从尚未定下位置的前 i 项随机挑一项放在末尾。 */
        for (int i = n; i > 1; --i) {
            int j = 1 + (int)random_below(&state, (uint32_t)i);
            swap_records(&r[i], &r[j]);
        }
    } else if (strcmp(distribution, "reversed") == 0) {
        for (int i = 1; i <= n / 2; ++i) swap_records(&r[i], &r[n + 1 - i]);
    } else if (strcmp(distribution, "nearly_sorted") == 0 && n > 1) {
        const int pairs_per_twenty = 20;  /* 约 n/20 对，且每对内下标一定不同。 */
        int pairs = n < pairs_per_twenty ? 1 : n / pairs_per_twenty;
        for (int k = 0; k < pairs; ++k) {
            int i = 1 + (int)random_below(&state, (uint32_t)n);
            int j = 1 + (int)random_below(&state, (uint32_t)(n - 1));
            if (j >= i) ++j;
            swap_records(&r[i], &r[j]);
        }
    }
    /* sorted 输入本来就已降序。 */
}

void generate_dataset(Terminal *r, int n, const char *distribution, unsigned seed)
{
    const uint32_t minimum = 100000, maximum = 1000000000;
    uint32_t state = seed;
    r[0] = (Terminal){0};
    for (int i = 1; i <= n; ++i) {
        snprintf(r[i].name, sizeof r[i].name, "码头-%05d", i);
        r[i].throughput = minimum + random_below(&state, maximum - minimum + 1);
    }
    if (strcmp(distribution, "random") != 0) {
        quick_sort(r, n, NULL);
        arrange_current(r, n, distribution, state);
    }
}

int run_sort_benchmark(const Terminal *input, Terminal *sorted, int n,
                       const char *algorithm, int repeat, SortStats *st)
{
    if (n < 0 || n > BENCH_MAX_N || repeat < 1 || repeat > BENCH_MAX_REPEAT)
        return ERR_BENCH;
    void (*sort)(Terminal *, int, SortStats *);
    if (strcmp(algorithm, "quick") == 0) sort = quick_sort;
    else if (strcmp(algorithm, "insertion") == 0) sort = insertion_sort;
    else return ERR_BENCH;

    double elapsed = 0;
    for (int i = 0; i < repeat; ++i) {
        /* 复制和生成输入所用时间不计入实验；每次排序接收完全相同的输入。 */
        memcpy(sorted, input, (size_t)(n + 1) * sizeof *sorted);
        SortStats run;
        sort(sorted, n, &run);
        if (i == 0) *st = run;
        elapsed += run.timeMs;
    }
    st->timeMs = elapsed / repeat;
    return 0;
}

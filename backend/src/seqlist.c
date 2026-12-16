/* backend/src/seqlist.c — 哨兵直接插入、删除、更新及排名。 */
#include "seqlist.h"
#include <string.h>

int terminal_before(const Terminal *a, const Terminal *b, SortStats *stats)
{
    if (stats) ++stats->comparisons;
    if (a->throughput != b->throughput) return a->throughput > b->throughput;
    return strcmp(a->name, b->name) < 0;
}

void seqlist_init(SeqList *L)
{
    memset(L, 0, sizeof *L);
}

static void record_step(TraceStep *trace, int cap, int *length, int *truncated,
                        StepType type, int index, int to)
{
    if (!trace) return;
    if (*length < cap) {
        trace[(*length)++] = (TraceStep){type, index, to};
    } else if (truncated) {
        *truncated = 1;
    }
}

int seqlist_ordered_insert(SeqList *L, const Terminal *e, SortStats *st,
                           TraceStep *trace, int traceCap, int *traceLen, int *truncated)
{
    int recorded = 0;
    if (st) *st = (SortStats){0};
    if (traceLen) *traceLen = 0;
    if (truncated) *truncated = 0;
    if (L->length >= MAXSIZE) return ERR_FULL;

    /* 调用方负责名称查重、校验；此处只统计教材插入算法本身的工作量。 */
    L->data[0] = *e;
    int i = L->length;
    for (;;) {
        /* 从尾部向前，每次比较都留下轨迹；哨兵与自身比较时自然停下。 */
        int before = terminal_before(&L->data[0], &L->data[i], st);
        record_step(trace, traceCap, &recorded, truncated, STEP_COMPARE, i, before);
        if (!before) break;
        L->data[i + 1] = L->data[i];
        if (st) ++st->moves;
        record_step(trace, traceCap, &recorded, truncated, STEP_SHIFT, i, i + 1);
        --i;
    }
    /* 第 i 个元素留在原位，新元素填入 i+1。最坏 O(n)，额外空间 O(1)。 */
    L->data[i + 1] = L->data[0];
    if (st) ++st->moves;
    record_step(trace, traceCap, &recorded, truncated, STEP_PLACE, i + 1, 0);
    if (traceLen) *traceLen = recorded;
    ++L->length;
    return i + 1;
}

int seqlist_find_index(const SeqList *L, const char *name, long long *cmp)
{
    /* 名称不是主排序键，从第一项依次检查；至多比较 n 次。 */
    if (cmp) *cmp = 0;
    for (int i = 1; i <= L->length; ++i) {
        if (cmp) ++*cmp;
        if (strcmp(L->data[i].name, name) == 0) return i;
    }
    return 0;
}

static void erase_at(SeqList *L, int position)
{
    /* 顺序表不能留下空洞。被删元素之后的所有记录依次前移一格，O(n)。 */
    for (int i = position; i < L->length; ++i) L->data[i] = L->data[i + 1];
    --L->length;
}

int seqlist_delete(SeqList *L, const char *name, Terminal *out)
{
    int pos = seqlist_find_index(L, name, NULL);
    if (!pos) return ERR_NOT_FOUND;
    int moves = L->length - pos;
    if (out) *out = L->data[pos];
    erase_at(L, pos);
    return moves;
}

int seqlist_update(SeqList *L, const Terminal *e, int *oldPos, int *newPos, SortStats *st)
{
    int pos = seqlist_find_index(L, e->name, NULL);
    if (!pos) return ERR_NOT_FOUND;
    Terminal updated = *e;  /* 调用方即使传入表内记录，删除前也已备份新值。 */
    erase_at(L, pos);
    int inserted = seqlist_ordered_insert(L, &updated, st, NULL, 0, NULL, NULL);
    if (oldPos) *oldPos = pos;
    if (newPos) *newPos = inserted;
    return 0;
}

int seqlist_rank_at(const SeqList *L, int i)
{
    if (i < 1 || i > L->length) return 0;
    /* 同一吞吐量相邻；组首下标就是严格大于本组的记录数加一。 */
    while (i > 1 && L->data[i - 1].throughput == L->data[i].throughput) --i;
    return i;
}

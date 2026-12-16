/* backend/src/search.c — 查找与稳定的增长率下标排行。 */
#include "search.h"
#include "yearindex.h"
#include <math.h>
#include "seqlist.h"
#include <string.h>

int search_by_name(const SeqList *L, const char *name, long long *cmp)
{
    return seqlist_find_index(L, name, cmp);
}

int suggest_names(const SeqList *L, const char *q, int idx[], int cap)
{
    /* 顺着主表筛选子串命中，自然按吞吐量次序返回。名称长度有上限，总计 O(n)。 */
    int count = 0;
    for (int i = 1; i <= L->length && count < cap; ++i) {
        if (strstr(L->data[i].name, q)) idx[count++] = i;
    }
    return count;
}

int terminal_history(const YearIndex *idx, const char *name, HistoryPoint out[], int cap)
{
    int n = 0;
    for (int i = 0; i < idx->count && n < cap; i++) {
        YearTable y = idx->items[i];
        int pos = search_by_name(y.list, name, NULL);
        if (!pos)
            continue;
        HistoryPoint p = {.year = y.year,
                          .rank = seqlist_rank_at(y.list, pos),
                          .total = y.list->length,
                          .throughput = y.list->data[pos].throughput};
        if (n && out[n - 1].year == y.year - 1 && out[n - 1].throughput > 0) {
            p.valid = 1;
            p.rate = (double)(p.throughput - out[n - 1].throughput) / out[n - 1].throughput;
        }
        out[n++] = p;
    }
    return n;
}
int trend_top(const YearIndex *idx, int baseYear, int k, const char *names[])
{
    SeqList *list = yearindex_table(idx, baseYear);
    int n = list && list->length < k ? list->length : k;
    if (!list)
        return 0;
    for (int i = 0; i < n; i++)
        names[i] = list->data[i + 1].name;
    return n;
}
/* 用整数商和余数精确比较两个增长倍数，避免交叉乘积溢出或浮点舍入。 */
static int faster_growth(long long an, long long ad, long long bn, long long bd)
{
    if (!ad || !bd)
        return ad > 0 && !bd;
    int reversed = 0;
    for (;;) {
        long long aq = an / ad, bq = bn / bd;
        if (aq != bq) return reversed ? aq < bq : aq > bq;
        long long ar = an % ad, br = bn % bd;
        if (!ar || !br) return reversed ? ar < br : ar > br;
        an = ad;
        ad = ar;
        bn = bd;
        bd = br;
        reversed = !reversed;
    }
}

int growth_between(const YearIndex *idx, int from, int to, GrowthItem out[], int cap, int onlyFrom[],
                   int *nOnlyFrom, int onlyTo[], int *nOnlyTo)
{
    SeqList *a = yearindex_table(idx, from), *b = yearindex_table(idx, to);
    int matched[MAXSIZE + 1] = {0}, n = 0;
    *nOnlyFrom = *nOnlyTo = 0;
    if (from >= to)
        return ERR_YEAR;
    if (!a || !b)
        return ERR_YEAR_MISSING;
    /* 跨年同名匹配 O(n·m)，对结果下标做稳定插入，原始榜单只读。 */
    for (int j = 1; j <= b->length; j++) {
        int i = search_by_name(a, b->data[j].name, NULL);
        if (!i) {
            onlyTo[(*nOnlyTo)++] = j;
            continue;
        }
        matched[i] = 1;
        long long x = a->data[i].throughput, y = b->data[j].throughput;
        GrowthItem g = {.a = i,
                        .b = j,
                        .fromRank = seqlist_rank_at(a, i),
                        .toRank = seqlist_rank_at(b, j),
                        .valid = x > 0,
                        .hasCagr = x > 0 && to - from > 1};
        if (g.valid)
            g.rate = (double)(y - x) / x;
        if (g.hasCagr)
            g.cagr = pow((double)y / x, 1.0 / (to - from)) - 1;
        int k = n;
        while (k && faster_growth(y, x, b->data[out[k - 1].b].throughput, a->data[out[k - 1].a].throughput)) {
            if (k < cap)
                out[k] = out[k - 1];
            --k;
        }
        if (k < cap)
            out[k] = g;
        if (n < cap)
            ++n;
    }
    for (int i = 1; i <= a->length; i++)
        if (!matched[i])
            onlyFrom[(*nOnlyFrom)++] = i;
    return n;
}

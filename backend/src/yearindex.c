/* backend/src/yearindex.c */
#include "yearindex.h"
#include <stdlib.h>
#include <string.h>
void yearindex_init(YearIndex *idx)
{
    *idx = (YearIndex){0};
}
void yearindex_free(YearIndex *idx)
{
    for (int i = 0; i < idx->count; i++)
        free(idx->items[i].list);
    yearindex_init(idx);
}
int yearindex_find(const YearIndex *idx, int year, long long *cmp)
{
    /* 每次探测一个中点，候选区间至少缩小一半，O(log Y)。 */
    int lo = 0, hi = idx->count - 1;
    if (cmp)
        *cmp = 0;
    while (lo <= hi) {
        int mid = lo + (hi - lo) / 2, value = idx->items[mid].year;
        if (cmp)
            ++*cmp;
        if (value == year)
            return mid;
        if (value < year)
            lo = mid + 1;
        else
            hi = mid - 1;
    }
    return -1;
}
SeqList *yearindex_table(const YearIndex *idx, int year)
{
    int i = yearindex_find(idx, year, NULL);
    return i < 0 ? NULL : idx->items[i].list;
}
YearTable *yearindex_lookup_or_create(YearIndex *idx, int year, int *created, long long *comparisons)
{
    if (created)
        *created = 0;
    int i = yearindex_find(idx, year, comparisons);
    if (i >= 0)
        return &idx->items[i];
    if (year < YEAR_MIN || year > YEAR_MAX || idx->count == MAX_YEARS)
        return NULL;
    SeqList *list = calloc(1, sizeof *list);
    if (!list)
        return NULL;
    /* 从尾向前后移较大的年份，只移动目录项，年度记录留在原位。 */
    i = idx->count++;
    while (i > 0 && idx->items[i - 1].year > year) {
        idx->items[i] = idx->items[i - 1];
        --i;
    }
    idx->items[i] = (YearTable){year, list};
    if (created)
        *created = 1;
    return &idx->items[i];
}
YearTable *yearindex_get_or_create(YearIndex *idx, int year, int *created)
{
    return yearindex_lookup_or_create(idx, year, created, NULL);
}
int yearindex_delete_year(YearIndex *idx, int year)
{
    int i = yearindex_find(idx, year, NULL);
    if (i < 0)
        return ERR_YEAR_MISSING;
    free(idx->items[i].list);
    --idx->count;
    memmove(idx->items + i, idx->items + i + 1, (size_t)(idx->count - i) * sizeof(YearTable));
    idx->items[idx->count] = (YearTable){0};
    return 0;
}
int yearindex_latest(const YearIndex *idx)
{
    return idx->count ? idx->items[idx->count - 1].year : 0;
}
int yearindex_list(const YearIndex *idx, int years[])
{
    for (int i = 0; i < idx->count; i++)
        years[i] = idx->items[i].year;
    return idx->count;
}
int yearindex_clone(YearIndex *dst, const YearIndex *src)
{
    yearindex_init(dst);
    for (int i = 0; i < src->count; i++) {
        YearTable *copy = yearindex_get_or_create(dst, src->items[i].year, NULL);
        if (!copy) {
            yearindex_free(dst);
            return -1;
        }
        *copy->list = *src->items[i].list;
    }
    return 0;
}

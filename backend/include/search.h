/* backend/include/search.h — 顺序查找、子串联想与增长率排行。 */
#ifndef PORTRANK_SEARCH_H
#define PORTRANK_SEARCH_H

#include "common.h"

int search_by_name(const SeqList *L, const char *name, long long *cmp);
int suggest_names(const SeqList *L, const char *q, int idx[], int cap);
typedef struct {
    int year, rank, total, valid;
    long long throughput;
    double rate;
} HistoryPoint;
typedef struct {
    int a, b, fromRank, toRank;
    double rate, cagr;
    int valid, hasCagr;
} GrowthItem;
int growth_between(const YearIndex *idx, int from, int to, GrowthItem out[], int cap, int onlyFrom[],
                   int *nOnlyFrom, int onlyTo[], int *nOnlyTo);
int terminal_history(const YearIndex *idx, const char *name, HistoryPoint out[], int cap);
int trend_top(const YearIndex *idx, int baseYear, int k, const char *names[]);
#endif

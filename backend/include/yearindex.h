/* backend/include/yearindex.h */
#ifndef PORTRANK_YEARINDEX_H
#define PORTRANK_YEARINDEX_H
#include "common.h"
void yearindex_init(YearIndex *idx);
void yearindex_free(YearIndex *idx);
int yearindex_find(const YearIndex *idx, int year, long long *cmp);
YearTable *yearindex_get_or_create(YearIndex *idx, int year, int *created);
YearTable *yearindex_lookup_or_create(YearIndex *idx, int year, int *created, long long *comparisons);
int yearindex_delete_year(YearIndex *idx, int year);
int yearindex_latest(const YearIndex *idx);
int yearindex_list(const YearIndex *idx, int years[]);
SeqList *yearindex_table(const YearIndex *idx, int year);
int yearindex_clone(YearIndex *dst, const YearIndex *src);
#endif

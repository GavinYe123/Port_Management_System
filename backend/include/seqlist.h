/* backend/include/seqlist.h — 顺序表的有序维护与并列名次。 */
#ifndef PORTRANK_SEQLIST_H
#define PORTRANK_SEQLIST_H

#include "common.h"

void seqlist_init(SeqList *L);
int seqlist_ordered_insert(SeqList *L, const Terminal *e, SortStats *st,
                           TraceStep *trace, int traceCap, int *traceLen, int *truncated);
int seqlist_find_index(const SeqList *L, const char *name, long long *cmp);
/* 删除成功返回前移次数；修改成功返回 0。找不到记录时均返回 ERR_NOT_FOUND。 */
int seqlist_delete(SeqList *L, const char *name, Terminal *out);
int seqlist_update(SeqList *L, const Terminal *e, int *oldPos, int *newPos, SortStats *st);
int seqlist_rank_at(const SeqList *L, int i);

#endif

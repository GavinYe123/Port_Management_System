/* backend/include/sort.h — 教材排序与可复现的计时实验。 */
#ifndef PORTRANK_SORT_H
#define PORTRANK_SORT_H

#include "common.h"

void insertion_sort(Terminal *r, int n, SortStats *st);
void quick_sort(Terminal *r, int n, SortStats *st);
int terminals_equal_seq(const Terminal *a, const Terminal *b, int n);
void generate_dataset(Terminal *r, int n, const char *distribution, unsigned seed);
/* 当前主表已经有序。先由调用方复制数据，再对副本应用所选分布。 */
void arrange_current(Terminal *r, int n, const char *distribution, unsigned seed);
double now_ms(void);
/* input、sorted 分别指向两个 n+1 大小的缓冲区；成功后 sorted 保存排序结果。 */
int run_sort_benchmark(const Terminal *input, Terminal *sorted, int n,
                       const char *algorithm, int repeat, SortStats *st);

#endif

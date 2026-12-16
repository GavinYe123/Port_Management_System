/* backend/include/common.h — 课程数据结构、容量与业务错误码。 */
#ifndef PORTRANK_COMMON_H
#define PORTRANK_COMMON_H

#define YEAR_MIN 1900
#define YEAR_MAX 2100
#define MAX_YEARS 64
#define MAXSIZE 2000
#define NAME_LEN 64
#define BENCH_MAX_N 20000
#define TRACE_MAX 400
#define MAX_VOLUME 10000000000000LL
#define BENCH_MAX_REPEAT 20

typedef struct {
    char name[NAME_LEN];    /* UTF-8 名称唯一，含字符串结束符。 */
    long long throughput;   /* 本年货物吞吐量，单位为吨。 */
} Terminal;

typedef struct {
    Terminal data[MAXSIZE + 1];  /* 0 号位置是哨兵，正式记录从 1 开始。 */
    int length;
} SeqList;

/* 外层按年份升序，内层按吞吐量降序；每个年度表独立拥有堆内存。 */
typedef struct {
    int year;
    SeqList *list;
} YearTable;
typedef struct {
    YearTable items[MAX_YEARS];
    int count;
} YearIndex;

typedef struct {
    long long comparisons;  /* 关键字比较函数的调用次数。 */
    long long moves;        /* 写入正式记录位置的次数。 */
    double timeMs;          /* 毫秒。 */
} SortStats;

typedef enum { STEP_COMPARE, STEP_SHIFT, STEP_PLACE } StepType;
typedef struct {
    StepType type;
    int index;  /* 比较/落位下标或后移的起点。 */
    int to;     /* 比较结果（0 或 1）或后移终点。 */
} TraceStep;

enum {
    ERR_INVALID = -1001,
    ERR_DUPLICATE = -1002,
    ERR_FULL = -1003,
    ERR_BENCH = -1004,
    ERR_YEAR = -1005,
    ERR_YEAR_MISSING = -2002,
    ERR_NOT_FOUND = -2001
};

int terminal_before(const Terminal *a, const Terminal *b, SortStats *stats);
int normalize_name(const char *raw, char out[NAME_LEN]);
int valid_volume(long long value);

#endif

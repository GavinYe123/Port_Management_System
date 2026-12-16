/* backend/src/router.c */
#include "router.h"
#include "yearindex.h"
#include "http_server.h"
#include "json.h"
#include "search.h"
#include "seqlist.h"
#include "sort.h"
#include "storage.h"
#include <limits.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum {
    INTERNAL = -5000,
    ROUTE_MISSING = -4040,
    WRONG_METHOD = -4050,
    BATCH_MAX = MAXSIZE,
    SUGGEST_MAX = 8,
    MISS_MAX = 5,
    NEIGHBOR_RADIUS = 2,
    GROWTH_DEFAULT = 10,
    GROWTH_MAX = MAXSIZE,
    PREVIEW_MAX = 10,
    SCALE_MAX = 10,
    REPEAT_DEFAULT = 5
};

typedef struct {
    YearIndex *index;
    SeqList *list;
    int year;
    long long lookup;
    const JsonValue *body;
    const char *query;
    StrBuf *out;                /* 处理函数只构造 data，外层统一添加 code 和 message。 */
} Request;

static const struct {
    int error, status;
    const char *message;
} errors[] = {{0, 200, "ok"},
              {ERR_INVALID, 400, "参数不合法"},
              {ERR_DUPLICATE, 409, "该年份已存在同名码头"},
              {ERR_YEAR, 400, "年份不合法"},
              {ERR_YEAR_MISSING, 404, "年份不存在"},
              {ERR_FULL, 400, "顺序表已满"},
              {ERR_BENCH, 400, "实验参数不合法"},
              {ERR_NOT_FOUND, 404, "码头不存在"},
              {ROUTE_MISSING, 404, "路由不存在"},
              {WRONG_METHOD, 405, "方法不允许"},
              {INTERNAL, 500, "内部错误"}};

static size_t error_index(int error)
{
    for (size_t i = 0; i < sizeof errors / sizeof errors[0]; ++i)
        if (errors[i].error == error) return i;
    return sizeof errors / sizeof errors[0] - 1;
}

static long long total_throughput(const SeqList *list)
{
    long long total = 0;
    for (int i = 1; i <= list->length; ++i)
        total += list->data[i].throughput;
    return total;
}

/* 先按原始 & 分段，之后才解码；名称内经 %26 或 %3D 编码的字符属于值本身。 */
static int query_value(const char *query, const char *key, char **result)
{
    size_t k = strlen(key);
    *result = NULL;
    for (const char *p = query; *p; ) {
        size_t n = strcspn(p, "&");
        if (n >= k && memcmp(p, key, k) == 0 && (n == k || p[k] == '=')) {
            if (*result) {
                free(*result);
                *result = NULL;
                return ERR_INVALID;
            }
            size_t start = k + (n > k);
            char *value = malloc(n - start + 1);
            if (!value) return INTERNAL;
            memcpy(value, p + start, n - start);
            value[n - start] = '\0';
            if (!url_decode(value, value, n - start + 1)) {
                free(value);
                return ERR_INVALID;
            }
            *result = value;
        }
        p += n;
        if (*p) ++p;
    }
    return 0;
}

static int query_name(Request *req, const char *key, int optional, char name[NAME_LEN])
{
    char *raw;
    int error = query_value(req->query, key, &raw);
    if (error) return error;
    if (optional && (!raw || !*raw)) name[0] = '\0';
    else if (!raw || !normalize_name(raw, name)) error = ERR_INVALID;
    free(raw);
    return error;
}

static int query_int(Request *req, const char *key, int fallback, int min, int max, int err, int *out)
{
    char *raw;
    int rc = query_value(req->query, key, &raw);
    if (rc)
        return rc == ERR_INVALID ? err : rc;
    if (!raw) {
        *out = fallback;
        return 0;
    }
    long v = strtol(raw, NULL, 10);
    int ok = *raw && strspn(raw, "0123456789") == strlen(raw) && v >= min && v <= max;
    free(raw);
    if (!ok)
        return err;
    *out = (int)v;
    return 0;
}
static int body_year(const JsonValue *obj, int *year)
{
    long long n;
    if (!json_get_ll(obj, "year", &n) || n < YEAR_MIN || n > YEAR_MAX)
        return ERR_YEAR;
    *year = (int)n;
    return 0;
}
static SeqList empty_list;
static int select_year(Request *req, int year)
{
    req->year = year;
    int i = yearindex_find(req->index, year, &req->lookup);
    req->list = i < 0 ? &empty_list : req->index->items[i].list;
    return year && i < 0 ? ERR_YEAR_MISSING : 0;
}
static int select_query(Request *req, int required)
{
    int year = 0;
    int rc =
        query_int(req, "year", required ? 0 : yearindex_latest(req->index), YEAR_MIN, YEAR_MAX, ERR_YEAR, &year);
    if (rc || (required && !year))
        return rc ? rc : ERR_YEAR;
    return select_year(req, year);
}
static void append_number(StrBuf *out, int valid, long long number)
{
    if (valid)
        sb_appendf(out, "%lld", number);
    else
        sb_append(out, "null");
}
static void append_rate(StrBuf *out, int valid, double number)
{
    if (valid)
        sb_appendf(out, "%.6f", number);
    else
        sb_append(out, "null");
}
/* 已知全表总量时可重复利用。已删除条目的份额和名次采用删除前快照。 */
static void append_item(Request *req, int pos, long long total)
{
    StrBuf *out = req->out;
    SeqList *list = req->list;
    if (pos < 1 || pos > list->length) {
        sb_append(out, "null");
        return;
    }
    const Terminal *t = &list->data[pos];
    sb_appendf(out, "{\"position\":%d,\"rank\":%d,\"name\":", pos, seqlist_rank_at(list, pos));
    sb_append_json_string(out, t->name);
    int year = req->year;
    SeqList *prior = yearindex_table(req->index, year - 1);
    int prev = prior ? search_by_name(prior, t->name, NULL) : 0;
    long long value = prev ? prior->data[prev].throughput : 0;
    int rank = prev ? seqlist_rank_at(prior, prev) : 0;
    sb_appendf(out, ",\"year\":%d,\"throughput\":%lld,\"share\":%.17g,\"prevYear\":%d", year, t->throughput,
               total ? (double)t->throughput / total : 0.0, year - 1);
    sb_append(out, ",\"prevThroughput\":");
    append_number(out, prev, value);
    sb_append(out, ",\"prevRank\":");
    append_number(out, prev, rank);
    sb_append(out, ",\"rankChange\":");
    append_number(out, prev, rank - seqlist_rank_at(list, pos));
    sb_appendf(out, ",\"isNew\":%s,\"growthRate\":", prior && prior->length && !prev ? "true" : "false");
    append_rate(out, value > 0, value ? (double)(t->throughput - value) / value : 0.0);
    sb_append(out, "}");
}

static int health(Request *req)
{
    int records = 0;
    for (int i = 0; i < req->index->count; i++)
        records += req->index->items[i].list->length;
    sb_appendf(req->out,
               "{\"status\":\"ok\",\"version\":\"2.0.0\",\"years\":%d,\"records\":%d,\"capacityPerYear\":%d}",
               req->index->count, records, MAXSIZE);
    return 0;
}

static int terminals(Request *req)
{
    int rc = select_query(req, 0);
    if (rc)
        return rc;
    long long total = total_throughput(req->list);
    sb_append(req->out, "{\"year\":");
    append_number(req->out, req->year, req->year);
    SeqList *prior = yearindex_table(req->index, req->year - 1);
    sb_append(req->out, ",\"prevYearTotal\":");
    append_number(req->out, prior && prior->length, prior ? total_throughput(prior) : 0);
    sb_appendf(req->out, ",\"total\":%d,\"totalThroughput\":%lld,\"items\":[", req->list->length, total);
    for (int i = 1; i <= req->list->length; ++i) {
        if (i > 1)
            sb_append(req->out, ",");
        append_item(req, i, total);
    }
    sb_append(req->out, "]}");
    return 0;
}

static int read_terminal(const JsonValue *obj, Terminal *t)
{
    const char *name = json_string(json_get(obj, "name"));
    if (!name || !normalize_name(name, t->name) || !json_get_ll(obj, "throughput", &t->throughput) ||
        !valid_volume(t->throughput))
        return ERR_INVALID;
    return 0;
}

static int insert_terminal(Request *req, int *created, const JsonValue *obj, Terminal *item, SortStats *stats,
                           TraceStep *trace, int *len, int *truncated)
{
    int error = body_year(obj, &req->year);
    if (error)
        return error;
    error = read_terminal(obj, item);
    if (error)
        return error;
    YearTable *y = yearindex_lookup_or_create(req->index, req->year, created, &req->lookup);
    if (!y)
        return req->index->count == MAX_YEARS ? ERR_FULL : INTERNAL;
    SeqList *list = req->list = y->list;
    if (seqlist_find_index(list, item->name, NULL))
        return ERR_DUPLICATE;
    return seqlist_ordered_insert(list, item, stats, trace, trace ? TRACE_MAX : 0, len, truncated);
}

static void append_trace(StrBuf *out, const TraceStep steps[], int n)
{
    sb_append(out, "[");
    for (int i = 0; i < n; ++i) {
        if (i)
            sb_append(out, ",");
        const TraceStep *s = &steps[i];
        if (s->type == STEP_COMPARE)
            sb_appendf(out, "{\"type\":\"compare\",\"index\":%d,\"result\":%s}", s->index,
                       s->to ? "true" : "false");
        else if (s->type == STEP_SHIFT)
            sb_appendf(out, "{\"type\":\"shift\",\"from\":%d,\"to\":%d}", s->index, s->to);
        else
            sb_appendf(out, "{\"type\":\"place\",\"index\":%d}", s->index);
    }
    sb_append(out, "]");
}

static int insert_one(Request *req)
{
    Terminal t;
    SortStats st = {0};
    TraceStep trace[TRACE_MAX];
    int n = 0, truncated = 0, created = 0;
    int pos = insert_terminal(req, &created, req->body, &t, &st, trace, &n, &truncated);
    if (pos < 0)
        return pos;
    sb_appendf(req->out, "{\"year\":%d,\"yearCreated\":%s,\"yearLookupComparisons\":%lld,\"item\":", req->year,
               created ? "true" : "false", req->lookup);
    append_item(req, pos, total_throughput(req->list));
    sb_appendf(req->out,
               ",\"insertPosition\":%d,\"lengthBefore\":%d,\"comparisons\":%lld,\"moves\":%lld,\"trace\":", pos,
               req->list->length - 1, st.comparisons, st.moves);
    append_trace(req->out, trace, n);
    sb_appendf(req->out, ",\"traceTruncated\":%s}", truncated ? "true" : "false");
    return 0;
}

static int batch(Request *req)
{
    const JsonValue *items = json_get(req->body, "items");
    int count = json_array_size(items);
    if (count < 0 || count > BATCH_MAX)
        return ERR_INVALID;
    StrBuf failures;
    sb_init(&failures);
    int inserted = 0;
    struct {
        int count, created;
        SortStats stats;
    } years[YEAR_MAX - YEAR_MIN + 1] = {0};
    SortStats sums = {0};
    sb_append(req->out, "{\"results\":[");
    for (int i = 0; i < count; ++i) {
        const JsonValue *obj = json_array_at(items, i);
        Terminal t;
        SortStats st = {0};
        int created = 0;
        req->year = 0;
        int pos = insert_terminal(req, &created, obj, &t, &st, NULL, NULL, NULL);
        if (pos == INTERNAL) {
            sb_free(&failures);
            return INTERNAL;
        }
        if (pos < 0) {
            const char *raw = json_string(json_get(obj, "name"));
            if (i > inserted)
                sb_append(&failures, ",");
            sb_appendf(&failures, "{\"index\":%d,\"year\":", i);
            long long raw_year = 0;
            int has_year = json_get_ll(obj, "year", &raw_year);
            append_number(&failures, has_year, raw_year);
            sb_append(&failures, ",\"name\":");
            sb_append_json_string(&failures, raw ? raw : "");
            sb_appendf(&failures, ",\"code\":%d,\"reason\":\"%s\"}", -pos, errors[error_index(pos)].message);
        } else {
            if (inserted++)
                sb_append(req->out, ",");
            int k = req->year - YEAR_MIN;
            years[k].count++;
            years[k].created |= created;
            years[k].stats.comparisons += st.comparisons;
            years[k].stats.moves += st.moves;
            sb_appendf(req->out, "{\"year\":%d,\"name\":", req->year);
            sb_append_json_string(req->out, t.name);
            sb_appendf(req->out, ",\"insertPosition\":%d,\"comparisons\":%lld,\"moves\":%lld}", pos,
                       st.comparisons, st.moves);
            sums.comparisons += st.comparisons;
            sums.moves += st.moves;
        }
    }
    sb_appendf(req->out, "],\"inserted\":%d,\"totalComparisons\":%lld,\"totalMoves\":%lld,\"failed\":[", inserted,
               sums.comparisons, sums.moves);
    sb_append(req->out, failures.data ? failures.data : "");
    sb_append(req->out, "],\"yearsCreated\":[");
    int emitted = 0;
    for (int y = YEAR_MIN; y <= YEAR_MAX; y++)
        if (years[y - YEAR_MIN].created)
            sb_appendf(req->out, "%s%d", emitted++ ? "," : "", y);
    sb_append(req->out, "],\"byYear\":[");
    emitted = 0;
    for (int k = 0; k <= YEAR_MAX - YEAR_MIN; k++)
        if (years[k].count) {
            int y = k + YEAR_MIN;
            sb_appendf(req->out,
                       "%s{\"year\":%d,\"inserted\":%d,\"comparisons\":%lld,\"moves\":%lld,\"total\":%d}",
                       emitted++ ? "," : "", y, years[k].count, years[k].stats.comparisons, years[k].stats.moves,
                       yearindex_table(req->index, y)->length);
        }
    sb_append(req->out, "]}");
    int result = failures.failed ? INTERNAL : 0;
    sb_free(&failures);
    return result;
}

static int update(Request *req)
{
    Terminal t;
    SortStats st = {0};
    int y, error = body_year(req->body, &y);
    if (error || (error = select_year(req, y)))
        return error;
    error = read_terminal(req->body, &t);
    if (error)
        return error;
    int old = seqlist_find_index(req->list, t.name, NULL);
    if (!old)
        return ERR_NOT_FOUND;
    int rank = seqlist_rank_at(req->list, old), pos;
    error = seqlist_update(req->list, &t, &old, &pos, &st);
    if (error < 0)
        return error;
    sb_append(req->out, "{\"item\":");
    append_item(req, pos, total_throughput(req->list));
    sb_appendf(req->out,
               ",\"oldRank\":%d,\"newRank\":%d,\"oldPosition\":%d,\"newPosition\":%d,\"comparisons\":%lld,"
               "\"moves\":%lld}",
               rank, seqlist_rank_at(req->list, pos), old, pos, st.comparisons, st.moves);
    return 0;
}

static int delete_one(Request *req)
{
    int rc = select_query(req, 1);
    if (rc)
        return rc;
    char name[NAME_LEN];
    int error = query_name(req, "name", 0, name);
    if (error) return error;
    int pos = seqlist_find_index(req->list, name, NULL);
    if (!pos) return ERR_NOT_FOUND;
    sb_append(req->out, "{\"deleted\":");
    append_item(req, pos, total_throughput(req->list));
    int moves = seqlist_delete(req->list, name, NULL);
    sb_appendf(req->out, ",\"year\":%d,\"total\":%d,\"moves\":%d}", req->year, req->list->length, moves);
    return 0;
}

static int suggest(Request *req)
{
    char name[NAME_LEN];
    int error = query_name(req, "q", 1, name);
    if (error) return error;
    int year;
    error = query_int(req, "year", 0, YEAR_MIN, YEAR_MAX, ERR_YEAR, &year);
    if (error || (year && (error = select_year(req, year))))
        return error;
    const char *seen[SUGGEST_MAX];
    int count = 0;
    sb_append(req->out, "{\"items\":[");
    for (int j = req->index->count - 1; j >= 0 && count < SUGGEST_MAX; j--) {
        YearTable y = req->index->items[j];
        if (year && year != y.year)
            continue;
        for (int i = 1; i <= y.list->length && count < SUGGEST_MAX; i++) {
            Terminal *t = &y.list->data[i];
            if (!strstr(t->name, name))
                continue;
            int k = 0;
            while (k < count && strcmp(seen[k], t->name))
                ++k;
            if (k < count)
                continue;
            seen[count++] = t->name;
            sb_append(req->out, count > 1 ? ",{\"name\":" : "{\"name\":");
            sb_append_json_string(req->out, t->name);
            sb_appendf(req->out, ",\"year\":%d,\"rank\":%d,\"throughput\":%lld}", y.year,
                       seqlist_rank_at(y.list, i), t->throughput);
        }
    }
    sb_append(req->out, "]}");
    return 0;
}

static void append_miss(Request *req, const char *name, long long cmp)
{
    int idx[MISS_MAX], n = suggest_names(req->list, name, idx, MISS_MAX);
    sb_appendf(req->out, "{\"found\":false,\"comparisons\":%lld,\"suggestions\":[", cmp);
    for (int i = 0; i < n; ++i) {
        if (i) sb_append(req->out, ",");
        sb_append_json_string(req->out, req->list->data[idx[i]].name);
    }
    sb_append(req->out, "],\"year\":");
    append_number(req->out, req->year, req->year);
    sb_append(req->out, ",\"availableYears\":[");
    HistoryPoint points[MAX_YEARS];
    int count = terminal_history(req->index, name, points, MAX_YEARS);
    for (int j = 0; j < count; j++)
        sb_appendf(req->out, "%s%d", j ? "," : "", points[j].year);
    sb_append(req->out, "]}");
}

static int search(Request *req)
{
    char name[NAME_LEN];
    int error = query_name(req, "name", 0, name);
    if (error) return error;
    HistoryPoint points[MAX_YEARS];
    int count = terminal_history(req->index, name, points, MAX_YEARS), year;
    error = query_int(req, "year", count ? points[count - 1].year : yearindex_latest(req->index), YEAR_MIN,
                      YEAR_MAX, ERR_YEAR, &year);
    if (error || (error = select_year(req, year)))
        return error;
    long long cmp = 0;
    SeqList *list = req->list;
    int pos = search_by_name(list, name, &cmp);
    if (!pos) {
        append_miss(req, name, cmp);
        return 0;
    }
    long long total = total_throughput(list), v = list->data[pos].throughput;
    int n = list->length, rank = seqlist_rank_at(list, pos);
    sb_appendf(req->out, "{\"year\":%d,\"yearLookupComparisons\":%lld,\"history\":[", year, req->lookup);
    for (int j = 0; j < count; j++) {
        HistoryPoint h = points[j];
        sb_appendf(req->out,
                   "%s{\"year\":%d,\"throughput\":%lld,\"rank\":%d,\"total\":%d,\"growthRate\":", j ? "," : "",
                   h.year, h.throughput, h.rank, h.total);
        append_rate(req->out, h.valid, h.rate);
        sb_append(req->out, "}");
    }
    sb_appendf(req->out, "],\"found\":true,\"total\":%d,\"comparisons\":%lld,\"percentile\":%.17g,\"item\":", n,
               cmp, (double)(n - rank) / n);
    append_item(req, pos, total);
    sb_append(req->out, ",\"prev\":");
    append_item(req, pos - 1, total);
    sb_append(req->out, ",\"next\":");
    append_item(req, pos + 1, total);
    sb_append(req->out, ",\"gapToPrev\":");
    if (pos > 1) sb_appendf(req->out, "%lld", list->data[pos - 1].throughput - v);
    else sb_append(req->out, "null");
    sb_append(req->out, ",\"gapToNext\":");
    if (pos < n) sb_appendf(req->out, "%lld", v - list->data[pos + 1].throughput);
    else sb_append(req->out, "null");
    sb_append(req->out, ",\"neighbors\":[");
    int first = pos > NEIGHBOR_RADIUS ? pos - NEIGHBOR_RADIUS : 1;
    for (int i = first; i <= n && i <= pos + NEIGHBOR_RADIUS; ++i) {
        if (i > first) sb_append(req->out, ",");
        append_item(req, i, total);
    }
    sb_append(req->out, "]}");
    return 0;
}

static void append_years(Request *req, int details)
{
    sb_append(req->out, "[");
    for (int j = 0; j < req->index->count; j++) {
        YearTable y = req->index->items[j];
        if (j)
            sb_append(req->out, ",");
        if (details)
            sb_appendf(req->out, "{\"year\":%d,\"count\":%d,\"totalThroughput\":%lld}", y.year, y.list->length,
                       total_throughput(y.list));
        else
            sb_appendf(req->out, "%d", y.year);
    }
    sb_append(req->out, "]");
}
static int years(Request *req)
{
    int latest = yearindex_latest(req->index);
    sb_append(req->out, "{\"latest\":");
    append_number(req->out, latest, latest);
    sb_append(req->out, ",\"years\":");
    append_years(req, 1);
    sb_append(req->out, "}");
    return 0;
}
static int delete_year(Request *req)
{
    int rc = select_query(req, 1);
    if (rc)
        return rc;
    sb_appendf(req->out, "{\"deletedYear\":%d,\"removedRecords\":%d,\"years\":", req->year, req->list->length);
    yearindex_delete_year(req->index, req->year);
    append_years(req, 1);
    sb_append(req->out, "}");
    return 0;
}
static void growth_item(StrBuf *out, const SeqList *a, const SeqList *b, const GrowthItem *g, int rank)
{
    long long x = a->data[g->a].throughput, y = b->data[g->b].throughput;
    sb_appendf(out, "{\"growthRank\":%d,\"name\":", rank);
    sb_append_json_string(out, b->data[g->b].name);
    sb_appendf(out, ",\"fromThroughput\":%lld,\"toThroughput\":%lld,\"growthAbs\":%lld,", x, y, y - x);
    sb_appendf(out, "\"fromRank\":%d,\"toRank\":%d,\"rankChange\":%d,\"growthRate\":", g->fromRank, g->toRank,
               g->fromRank - g->toRank);
    append_rate(out, g->valid, g->rate);
    sb_append(out, ",\"cagr\":");
    append_rate(out, g->hasCagr, g->cagr);
    sb_append(out, "}");
}
static void excluded(StrBuf *out, const SeqList *list, const int ids[], int n)
{
    sb_append(out, "[");
    for (int i = 0; i < n; i++) {
        if (i)
            sb_append(out, ",");
        sb_append_json_string(out, list->data[ids[i]].name);
    }
    sb_append(out, "]");
}
static int growth(Request *req)
{
    int from, to, top;
    int rc = query_int(req, "to", yearindex_latest(req->index), YEAR_MIN, YEAR_MAX, ERR_YEAR, &to);
    if (!rc)
        rc = query_int(req, "from", to - 1, YEAR_MIN, YEAR_MAX, ERR_YEAR, &from);
    if (!rc)
        rc = query_int(req, "top", GROWTH_DEFAULT, 1, GROWTH_MAX, ERR_INVALID, &top);
    if (rc)
        return rc;
    if (from >= to || (to && from < YEAR_MIN))
        return ERR_YEAR;
    SeqList *a = yearindex_table(req->index, from), *b = yearindex_table(req->index, to);
    if (!a || !b)
        return ERR_YEAR_MISSING;
    GrowthItem items[MAXSIZE];
    int left[MAXSIZE], right[MAXSIZE], nl, nr;
    int n = growth_between(req->index, from, to, items, top, left, &nl, right, &nr);
    StrBuf *out = req->out;
    sb_appendf(out, "{\"from\":%d,\"to\":%d,\"span\":%d,\"items\":[", from, to, to - from);
    for (int j = 0; j < n; j++) {
        if (j)
            sb_append(out, ",");
        growth_item(out, a, b, items + j, j + 1);
    }
    sb_append(out, "],\"fastest\":");
    if (n && items[0].valid)
        growth_item(out, a, b, items, 1);
    else
        sb_append(out, "null");
    sb_append(out, ",\"excluded\":{\"onlyInFrom\":");
    excluded(out, a, left, nl);
    sb_append(out, ",\"onlyInTo\":");
    excluded(out, b, right, nr);
    sb_append(out, "}}");
    return 0;
}
static void trend_series(Request *req, const char *name, int emitted)
{
    if (emitted)
        sb_append(req->out, ",");
    sb_append(req->out, "{\"name\":");
    sb_append_json_string(req->out, name);
    sb_append(req->out, ",\"points\":[");
    for (int j = 0; j < req->index->count; j++) {
        YearTable y = req->index->items[j];
        int pos = search_by_name(y.list, name, NULL);
        sb_appendf(req->out, "%s{\"year\":%d,\"throughput\":", j ? "," : "", y.year);
        append_number(req->out, pos, pos ? y.list->data[pos].throughput : 0);
        sb_append(req->out, ",\"rank\":");
        append_number(req->out, pos, seqlist_rank_at(y.list, pos));
        sb_append(req->out, "}");
    }
    sb_append(req->out, "]}");
}
static int trend(Request *req)
{
    int top, rc = select_query(req, 0);
    if (!rc)
        rc = query_int(req, "top", 5, 1, 20, ERR_INVALID, &top);
    if (rc)
        return rc;
    char *names;
    rc = query_value(req->query, "names", &names);
    if (rc)
        return rc;
    sb_append(req->out, "{\"years\":");
    append_years(req, 0);
    sb_append(req->out, ",\"totals\":");
    append_years(req, 1);
    sb_append(req->out, ",\"series\":[");
    if (names) {
        int emitted = 0;
        for (char *p = names; p;) {
            char *next = strchr(p, ','), name[NAME_LEN];
            if (next)
                *next++ = 0;
            if (!normalize_name(p, name)) {
                rc = ERR_INVALID;
                break;
            }
            trend_series(req, name, emitted++);
            p = next;
        }
        free(names);
    } else {
        const char *selected[20];
        int n = trend_top(req->index, req->year, top, selected);
        for (int i = 0; i < n; i++)
            trend_series(req, selected[i], i);
    }
    sb_append(req->out, "]}");
    return rc;
}
static int seed(Request *req)
{
    if (storage_seed(req->index))
        return INTERNAL;
    sb_append(req->out, "{\"years\":5,\"records\":63}");
    return 0;
}
static int reset(Request *req)
{
    yearindex_free(req->index);
    sb_append(req->out, "{\"years\":0,\"records\":0}");
    return 0;
}

typedef struct {
    const char *id, *label, *complexity;
    int stable;
} Algorithm;

static const Algorithm algorithms[] = {
    {"quick", "快速排序", "O(n log n)", 0},
    {"insertion", "直接插入排序", "O(n²)", 1}
};
enum { ALGORITHM_COUNT = sizeof algorithms / sizeof algorithms[0] };

typedef struct {
    const char *distribution;
    const Algorithm *selected[ALGORITHM_COUNT];
    int count, repeat;
    unsigned seed;
} Experiment;

static int read_experiment(const JsonValue *obj, Experiment *exp)
{
    const char *dist = json_string(json_get(obj, "distribution"));
    if (!dist || (strcmp(dist, "random") && strcmp(dist, "sorted") &&
                  strcmp(dist, "reversed") && strcmp(dist, "nearly_sorted"))) return ERR_BENCH;
    exp->distribution = dist;
    long long repeat = REPEAT_DEFAULT, seed_value = 1;
    if ((json_get(obj, "repeat") && !json_get_ll(obj, "repeat", &repeat)) ||
        repeat < 1 || repeat > BENCH_MAX_REPEAT) return ERR_BENCH;
    if ((json_get(obj, "seed") && !json_get_ll(obj, "seed", &seed_value)) ||
        seed_value < 0 || seed_value > UINT_MAX) return ERR_BENCH;
    exp->repeat = (int)repeat;
    exp->seed = (unsigned)seed_value;
    const JsonValue *selected = json_get(obj, "algorithms");
    exp->count = json_array_size(selected);
    if (exp->count < 1 || exp->count > ALGORITHM_COUNT) return ERR_BENCH;
    for (int i = 0; i < exp->count; ++i) {
        const char *id = json_string(json_array_at(selected, i));
        const Algorithm *alg = NULL;
        for (int j = 0; id && j < ALGORITHM_COUNT; ++j)
            if (strcmp(id, algorithms[j].id) == 0) alg = &algorithms[j];
        if (!alg || (i && alg == exp->selected[0])) return ERR_BENCH;
        exp->selected[i] = alg;
    }
    return 0;
}

static void append_stats(StrBuf *out, const SortStats *st)
{
    sb_appendf(out, "\"comparisons\":%lld,\"moves\":%lld,\"timeMs\":%.3f",
               st->comparisons, st->moves, st->timeMs);
}

static void append_preview(StrBuf *out, const Terminal *sorted, int n)
{
    sb_append(out, "[");
    for (int i = 1; i <= n && i <= PREVIEW_MAX; ++i) {
        if (i > 1) sb_append(out, ",");
        sb_appendf(out, "{\"position\":%d,\"name\":", i);
        sb_append_json_string(out, sorted[i].name);
        sb_appendf(out, ",\"throughput\":%lld}", sorted[i].throughput);
    }
    sb_append(out, "]");
}

static int benchmark_results(Request *req, const Experiment *exp, Terminal *input, int n, int current)
{
    /* 三段连续空间分别存共同输入、当前结果、首种算法的结果。 */
    Terminal *sorted = input + n + 1, *reference = sorted + n + 1;
    int consistent = 1, matches = 1;
    for (int i = 0; i < exp->count; ++i) {
        const Algorithm *alg = exp->selected[i];
        SortStats st;
        int error = run_sort_benchmark(input, sorted, n, alg->id, exp->repeat, &st);
        if (error) return error;
        if (i == 0) memcpy(reference, sorted, ((size_t)n + 1) * sizeof *reference);
        else consistent = terminals_equal_seq(reference, sorted, n);
        if (current && !terminals_equal_seq(sorted, req->list->data, n)) matches = 0;
        if (i) sb_append(req->out, ",");
        sb_appendf(req->out, "{\"algorithm\":\"%s\",\"label\":\"%s\",\"complexity\":\"%s\",\"stable\":%s,",
                   alg->id, alg->label, alg->complexity, alg->stable ? "true" : "false");
        append_stats(req->out, &st);
        sb_append(req->out, "}");
    }
    sb_appendf(req->out, "],\"consistent\":%s,\"matchesMaintained\":%s,\"preview\":",
               consistent ? "true" : "false", current ? (matches ? "true" : "false") : "null");
    append_preview(req->out, reference, n);
    sb_append(req->out, "}");
    return 0;
}

static int benchmark(Request *req)
{
    Experiment exp;
    int error = read_experiment(req->body, &exp);
    if (error) return error;
    const char *source = json_string(json_get(req->body, "source"));
    if (!source || (strcmp(source, "current") && strcmp(source, "random"))) return ERR_BENCH;
    int current = strcmp(source, "current") == 0;
    int year = 0;
    if (current) {
        year = yearindex_latest(req->index);
        if (json_get(req->body, "year") && body_year(req->body, &year))
            return ERR_YEAR;
        if ((error = select_year(req, year)))
            return error;
    }
    long long size = req->list->length;
    if (!current && (!json_get_ll(req->body, "size", &size) || size < 1 || size > BENCH_MAX_N))
        return ERR_BENCH;
    int n = (int)size;
    Terminal *input = calloc(3 * ((size_t)n + 1), sizeof *input);
    if (!input) return INTERNAL;
    if (current) {
        memcpy(input, req->list->data, ((size_t)n + 1) * sizeof *input);
        arrange_current(input, n, exp.distribution, exp.seed);
    } else {
        generate_dataset(input, n, exp.distribution, exp.seed);
    }
    sb_append(req->out, "{\"year\":");
    append_number(req->out, year, year);
    sb_appendf(req->out, ",\"size\":%d,\"distribution\":\"%s\",\"source\":\"%s\",\"repeat\":%d,\"results\":[", n,
               exp.distribution, source, exp.repeat);
    error = benchmark_results(req, &exp, input, n, current);
    free(input);
    return error;
}

static void append_scaling(StrBuf *out, const Experiment *exp, const int sizes[], int count,
                           SortStats points[][SCALE_MAX])
{
    sb_appendf(out, "{\"distribution\":\"%s\",\"series\":[", exp->distribution);
    for (int a = 0; a < exp->count; ++a) {
        if (a) sb_append(out, ",");
        sb_appendf(out, "{\"algorithm\":\"%s\",\"label\":\"%s\",\"points\":[", exp->selected[a]->id, exp->selected[a]->label);
        for (int i = 0; i < count; ++i) {
            if (i) sb_append(out, ",");
            sb_appendf(out, "{\"size\":%d,", sizes[i]);
            append_stats(out, &points[a][i]);
            sb_append(out, "}");
        }
        sb_append(out, "]}");
    }
    sb_append(out, "],\"reference\":[");
    for (int i = 0; i < count; ++i) {
        double n = sizes[i];
        if (i) sb_append(out, ",");
        sb_appendf(out, "{\"size\":%d,\"nLogN\":%.3f,\"nSquaredOver4\":%.2f}", sizes[i], n * log2(n), n * n / 4);
    }
    sb_append(out, "]}");
}

static int scaling(Request *req)
{
    Experiment exp;
    int error = read_experiment(req->body, &exp);
    if (error) return error;
    const JsonValue *array = json_get(req->body, "sizes");
    int count = json_array_size(array), sizes[SCALE_MAX], largest = 0;
    if (count < 1 || count > SCALE_MAX) return ERR_BENCH;
    for (int i = 0; i < count; ++i) {
        long long n;
        if (!json_ll(json_array_at(array, i), &n) || n < 1 || n > BENCH_MAX_N) return ERR_BENCH;
        sizes[i] = (int)n;
        if (sizes[i] > largest) largest = sizes[i];
    }
    Terminal *input = calloc(2 * ((size_t)largest + 1), sizeof *input);
    if (!input) return INTERNAL;
    Terminal *sorted = input + largest + 1;
    SortStats points[ALGORITHM_COUNT][SCALE_MAX];
    for (int i = 0; i < count && !error; ++i) {
        generate_dataset(input, sizes[i], exp.distribution, exp.seed);
        for (int a = 0; a < exp.count && !error; ++a)
            error = run_sort_benchmark(input, sorted, sizes[i], exp.selected[a]->id, exp.repeat, &points[a][i]);
    }
    free(input);
    if (!error) append_scaling(req->out, &exp, sizes, count, points);
    return error;
}

typedef struct {
    const char *method, *path;
    int writes, requires_body;
    int (*handle)(Request *);
} Route;

static const Route routes[] = {{"GET", "/api/years", 0, 0, years},
                               {"DELETE", "/api/years", 1, 0, delete_year},
                               {"GET", "/api/trend", 0, 0, trend},
                               {"GET", "/api/health", 0, 0, health},
                               {"GET", "/api/terminals", 0, 0, terminals},
                               {"POST", "/api/terminals", 1, 1, insert_one},
                               {"POST", "/api/terminals/batch", 1, 1, batch},
                               {"PUT", "/api/terminals", 1, 1, update},
                               {"DELETE", "/api/terminals", 1, 0, delete_one},
                               {"GET", "/api/terminals/search", 0, 0, search},
                               {"GET", "/api/terminals/suggest", 0, 0, suggest},
                               {"GET", "/api/growth", 0, 0, growth},
                               {"POST", "/api/sort/benchmark", 0, 1, benchmark},
                               {"POST", "/api/sort/scaling", 0, 1, scaling},
                               {"POST", "/api/data/seed", 1, 0, seed},
                               {"POST", "/api/data/reset", 1, 0, reset}};

static const Route *lookup(const char *method, const char *path, int *error)
{
    *error = ROUTE_MISSING;
    for (size_t i = 0; i < sizeof routes / sizeof routes[0]; ++i) {
        if (strcmp(path, routes[i].path)) continue;
        *error = WRONG_METHOD;
        if (strcmp(method, routes[i].method) == 0) {
            *error = 0;
            return routes + i;
        }
    }
    return NULL;
}

static int error_response(StrBuf *response, int error)
{
    size_t i = error_index(error);
    sb_free(response);
    sb_init(response);
    sb_appendf(response, "{\"code\":%d,\"message\":\"%s\",\"data\":null}", -errors[i].error, errors[i].message);
    return errors[i].status;
}

int router_dispatch(YearIndex *list, const char *data_path, const char *method, const char *path,
                    const char *query, const char *body, StrBuf *response)
{
    int error;
    const Route *route = lookup(method, path, &error);
    if (!route) return error_response(response, error);
    JsonValue *parsed = NULL;
    if (*body || route->requires_body) {
        char message[128];
        parsed = json_parse(body, message, sizeof message);
        if (!json_is_object(parsed)) {
            json_free(parsed);
            return error_response(response, ERR_INVALID);
        }
    }
    /* 只在写操作中复制顺序表。校验、响应构造、原子保存均成功后才发布新表。 */
    YearIndex draft = {0};
    if (route->writes && yearindex_clone(&draft, list))
        error = INTERNAL;
    if (!error) {
        sb_append(response, "{\"code\":0,\"message\":\"ok\",\"data\":");
        Request req = {.index = route->writes ? &draft : list,
                       .list = &empty_list,
                       .body = parsed,
                       .query = query,
                       .out = response};
        error = route->handle(&req);
        sb_append(response, "}");
        if (response->failed)
            error = INTERNAL;
    }
    if (!error && route->writes) {
        if (storage_save(&draft, data_path))
            error = INTERNAL;
        else {
            yearindex_free(list);
            *list = draft;
            yearindex_init(&draft);
        }
    }
    yearindex_free(&draft);
    json_free(parsed);
    return error ? error_response(response, error) : 200;
}

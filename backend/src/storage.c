/* backend/src/storage.c — 名称校验、示例数据与 CSV 原子保存/恢复。 */
#ifdef __APPLE__
#define _DARWIN_C_SOURCE /* macOS 的 fcntl.h 在此模式下公开 O_NOFOLLOW。 */
#endif
#ifndef _POSIX_C_SOURCE
#define _POSIX_C_SOURCE 200809L
#endif
#include "storage.h"
#include "yearindex.h"
#include "seqlist.h"
#include "strbuf.h"
#include <errno.h>
#include <fcntl.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <unistd.h>

static const char csv_header[] = "year,name,throughput";
enum { CSV_LINE_CAP = 512 };

static const struct {
    const char *name;
    long long tons[5];
} examples[] = {
    {"宁波舟山港·北仑码头", {79700000, 84900000, 87500000, 91200000, 98500000}},
    {"上海港·洋山深水港区", {70700000, 73900000, 78100000, 80100000, 86300000}},
    {"青岛港·前湾码头", {64100000, 65600000, 69200000, 70900000, 72400000}},
    {"广州港·南沙码头", {53100000, 54500000, 55900000, 58700000, 65800000}},
    {"天津港·北疆码头", {53700000, 55200000, 59500000, 62500000, 61200000}},
    {"深圳港·盐田码头", {45900000, 49900000, 53100000, 55000000, 57600000}},
    {"厦门港·海沧码头", {32900000, 35800000, 37500000, 39800000, 43900000}},
    {"大连港·大窑湾码头", {35000000, 36400000, 39300000, 40200000, 38700000}},
    {"日照港·石臼码头", {28900000, 30100000, 31000000, 31900000, 36500000}},
    {"连云港·庙岭码头", {23400000, 24800000, 25600000, 27600000, 29800000}},
    {"北部湾港·钦州码头", {18500000, 19600000, 20500000, 21800000, 27300000}},
    {"烟台港·西港区码头", {19200000, 19900000, 20400000, 20900000, 21600000}},
    {"北部湾港·防城港码头", {-1, -1, 18000000, 22600000, 30500000}},
};

int storage_seed(YearIndex *idx)
{
    YearIndex next = {0};
    for (int k = 0; k < 5; k++) {
        YearTable *table = yearindex_get_or_create(&next, 2021 + k, NULL);
        if (!table) {
            yearindex_free(&next);
            return -1;
        }
        for (size_t i = 0; i < sizeof examples / sizeof examples[0]; i++) {
            if (examples[i].tons[k] < 0)
                continue;
            Terminal t = {.throughput = examples[i].tons[k]};
            strcpy(t.name, examples[i].name);
            seqlist_ordered_insert(table->list, &t, NULL, NULL, 0, NULL, NULL);
        }
    }
    yearindex_free(idx);
    *idx = next;
    return 0;
}

int valid_volume(long long value)
{
    return value >= 0 && value <= MAX_VOLUME;
}

static int unicode_space(unsigned cp)
{
    /* Unicode White_Space 的码点集合，包括中文输入中常见的全角空格。 */
    return (cp >= 9 && cp <= 13) || cp == 0x20 || cp == 0x85 || cp == 0xa0 ||
           cp == 0x1680 || (cp >= 0x2000 && cp <= 0x200a) ||
           cp == 0x2028 || cp == 0x2029 || cp == 0x202f || cp == 0x205f || cp == 0x3000;
}

int normalize_name(const char *raw, char out[NAME_LEN])
{
    const char *start = NULL, *end = NULL;
    for (const char *p = raw; *p;) {
        unsigned cp;
        size_t n = utf8_next(p, &cp);
        if (!n) return 0;
        if (!unicode_space(cp)) {
            if (!start) start = p;
            end = p + n;
        }
        p += n;
    }
    if (!start || end - start >= NAME_LEN) return 0;
    for (const char *p = start; p < end;) {
        unsigned cp;
        size_t n = utf8_next(p, &cp);
        if (cp == ',' || cp == '"' || cp < 0x20 || (cp >= 0x7f && cp <= 0x9f) ||
            cp == 0x2028 || cp == 0x2029) return 0;
        p += n;
    }
    size_t len = (size_t)(end - start);
    memmove(out, start, len);
    out[len] = '\0';
    return 1;
}

static int ensure_parents(char *path)
{
    /* path 是可写副本；依次建立各级父目录，保留当前进程的 umask。 */
    for (char *p = path + 1; *p; ++p) {
        if (*p != '/') continue;
        *p = '\0';
        int rc = mkdir(path, 0777);
        *p = '/';
        if (rc < 0 && errno != EEXIST) return -1;
    }
    return 0;
}

static FILE *open_temp(const char *path)
{
    /* 两个实例同时保存同一 CSV 时，不允许它们交叉写入同一个 .tmp。
       先申请 POSIX 写锁，再确认该描述符仍指向尚未 rename 的暂存文件。 */
    int fd = open(path, O_CREAT | O_WRONLY | O_NOFOLLOW | O_NONBLOCK, 0666);
    if (fd < 0) return NULL;
    struct flock lock = {.l_type = F_WRLCK, .l_whence = SEEK_SET};
    struct stat opened, named;
    FILE *file = NULL;
    if (fcntl(fd, F_SETLK, &lock) == 0 && fstat(fd, &opened) == 0 &&
        lstat(path, &named) == 0) {
        if (!S_ISREG(opened.st_mode) || opened.st_nlink != 1) errno = EINVAL;
        else if (opened.st_dev != named.st_dev || opened.st_ino != named.st_ino) errno = EAGAIN;
        else if (ftruncate(fd, 0) == 0) file = fdopen(fd, "w");
    }
    if (!file) {
        int saved_errno = errno;
        close(fd);
        errno = saved_errno;
    }
    return file;
}

static int write_csv(const YearIndex *L, FILE *file)
{
    if (fprintf(file, "%s\n", csv_header) < 0) return -1;
    for (int j = 0; j < L->count; j++) {
        YearTable y = L->items[j];
        /* 空名称不可能是业务记录，用两列空字段持久化保留的空年份。 */
        if (!y.list->length && fprintf(file, "%d,,\n", y.year) < 0)
            return -1;
        for (int i = 1; i <= y.list->length; i++) {
            const Terminal *t = &y.list->data[i];
            if (fprintf(file, "%d,%s,%lld\n", y.year, t->name, t->throughput) < 0)
                return -1;
        }
    }
    if (fflush(file) < 0) return -1;
    return fsync(fileno(file));
}

int storage_save(const YearIndex *L, const char *path)
{
    static const char suffix[] = ".tmp";
    size_t len = strlen(path);
    if (!len || len > SIZE_MAX - sizeof suffix || path[len - 1] == '/') {
        errno = EINVAL;
        return -1;
    }
    char *tmp = malloc(len + sizeof suffix);
    if (!tmp) return -1;
    memcpy(tmp, path, len);
    memcpy(tmp + len, suffix, sizeof suffix);
    int rc = ensure_parents(tmp);
    if (rc == 0) {
        FILE *file = open_temp(tmp);
        rc = -1;
        if (file) {
            /* 内容已 flush、fsync，继续持锁到原子替换完成。 */
            if (write_csv(L, file) == 0) rc = rename(tmp, path);
            int saved_errno = errno;
            if (rc != 0) unlink(tmp);
            fclose(file);
            errno = saved_errno;
        }
    }
    int saved_errno = errno;
    free(tmp);
    errno = saved_errno;
    return rc;
}

static int read_csv_line(FILE *file, char line[CSV_LINE_CAP], int *bad)
{
    /* 即使遇到超长行或嵌入 NUL，也消耗到换行，防止截断后半段被当成新记录。 */
    size_t n = 0;
    int c;
    *bad = 0;
    while ((c = fgetc(file)) != EOF && c != '\n') {
        if (c == 0 || n + 1 >= CSV_LINE_CAP) *bad = 1;
        else line[n++] = (char)c;
    }
    if (n > 0 && line[n - 1] == '\r') --n;
    line[n] = '\0';
    return c != EOF || n != 0 || *bad;
}

static int csv_volume(const char *s, long long *out)
{
    if (!*s) return 0;
    for (const char *p = s; *p; ++p)
        if (*p < '0' || *p > '9') return 0;
    errno = 0;
    *out = strtoll(s, NULL, 10);
    return errno == 0 && valid_volume(*out);
}

static int restore_item(YearIndex *idx, int year, const Terminal *t)
{
    YearTable *y = yearindex_get_or_create(idx, year, NULL);
    if (!y)
        return idx->count == MAX_YEARS ? 0 : -1;
    if (!t)
        return 1;
    if (seqlist_find_index(y->list, t->name, NULL))
        return 0;
    return seqlist_ordered_insert(y->list, t, NULL, NULL, 0, NULL, NULL) > 0;
}

static int restore_row(YearIndex *idx, char *line, int legacy)
{
    char *second = strchr(line, ',');
    if (!second)
        return 0;
    *second++ = 0;
    char *third = strchr(second, ',');
    if (!third)
        return 0;
    *third++ = 0;
    Terminal t = {0};
    long long value;
    if (!legacy) {
        if (!csv_volume(line, &value) || value < YEAR_MIN || value > YEAR_MAX)
            return 0;
        if (!*second && !*third)
            return restore_item(idx, (int)value, NULL);
        if (!normalize_name(second, t.name) || !csv_volume(third, &t.throughput))
            return 0;
        return restore_item(idx, (int)value, &t);
    }
    if (!normalize_name(line, t.name) || !csv_volume(second, &t.throughput) || !csv_volume(third, &value))
        return 0;
    if (value && legacy == YEAR_MIN) {
        errno = ERANGE;
        return -1;
    }
    int ok = restore_item(idx, legacy, &t);
    if (ok != 1 || !value)
        return ok;
    t.throughput = value;
    return restore_item(idx, legacy - 1, &t);
}

/* 在同一目录保留旧文件的硬链接，再原子替换原路径。重试只接受同一份备份。 */
static int backup_legacy(const char *path)
{
    size_t n = strlen(path);
    char *backup = malloc(n + sizeof ".legacy.bak.csv");
    if (!backup)
        return -1;
    strcpy(backup, path);
    if (n >= 4 && !strcmp(backup + n - 4, ".csv"))
        backup[n - 4] = 0;
    strcat(backup, ".legacy.bak.csv");
    int rc = link(path, backup);
    if (rc < 0 && errno == EEXIST) {
        struct stat a, b;
        if (!stat(path, &a) && !lstat(backup, &b) && a.st_dev == b.st_dev && a.st_ino == b.st_ino)
            rc = 0;
    }
    free(backup);
    return rc;
}

int storage_load(YearIndex *idx, const char *path, int legacy_year)
{
    if (legacy_year < YEAR_MIN || legacy_year > YEAR_MAX) {
        errno = EINVAL;
        return -1;
    }
    YearIndex next = {0};
    FILE *file = fopen(path, "r");
    int rc = 0, legacy = 0, bad = 0;
    if (!file) {
        if (errno != ENOENT)
            return -1;
        rc = storage_seed(&next);
        if (!rc)
            rc = storage_save(&next, path);
    } else {
        char line[CSV_LINE_CAP];
        int got = read_csv_line(file, line, &bad);
        const char *header = !strncmp(line, "\xef\xbb\xbf", 3) ? line + 3 : line;
        legacy = !strcmp(header, "name,throughput,lastYear");
        if (!got || bad || (!legacy && strcmp(header, csv_header))) {
            errno = EINVAL;
            rc = -1;
        }
        for (int row = 2; !rc && read_csv_line(file, line, &bad); row++) {
            int valid = bad ? 0 : restore_row(&next, line, legacy ? legacy_year : 0);
            if (!valid)
                fprintf(stderr, "警告：跳过 CSV 第 %d 行\n", row);
            if (valid < 0)
                rc = -1;
        }
        if (ferror(file))
            rc = -1;
        if (fclose(file))
            rc = -1;
        if (!rc && legacy) {
            rc = backup_legacy(path);
            if (!rc)
                rc = storage_save(&next, path);
            if (!rc)
                fprintf(stderr, "已备份并迁移 %s，共 %d 个年份（基准年 %d）。\n", path, next.count, legacy_year);
        }
    }
    if (rc)
        yearindex_free(&next);
    else {
        yearindex_free(idx);
        *idx = next;
    }
    return rc;
}

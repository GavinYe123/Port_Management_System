/* backend/src/strbuf.c */
#include "strbuf.h"

#include <stdarg.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { INITIAL_CAPACITY = 64 };

/* 容量按倍数增长，追加单字节的均摊复杂度为 O(1)。计入末尾的 NUL。 */
static int reserve(StrBuf *b, size_t extra)
{
    if (b->failed)
        return 0;
    if (extra >= SIZE_MAX - b->len) {
        b->failed = 1;
        return 0;
    }
    size_t needed = b->len + extra + 1;
    if (needed <= b->cap)
        return 1;
    size_t cap = b->cap ? b->cap : INITIAL_CAPACITY;
    while (cap < needed)
        cap = cap > SIZE_MAX / 2 ? needed : cap * 2;
    char *new_data = realloc(b->data, cap);
    if (!new_data) {
        b->failed = 1;
        return 0;
    }
    b->data = new_data;
    b->cap = cap;
    return 1;
}

void sb_init(StrBuf *b)
{
    *b = (StrBuf){0};
    if (reserve(b, 0))
        b->data[0] = '\0';
}

void sb_free(StrBuf *b)
{
    free(b->data);
    *b = (StrBuf){0};
}

void sb_append_bytes(StrBuf *b, const char *bytes, size_t len)
{
    if (reserve(b, len)) {
        memcpy(b->data + b->len, bytes, len);
        b->len += len;
        b->data[b->len] = '\0';
    }
}

void sb_append(StrBuf *b, const char *text)
{
    sb_append_bytes(b, text, strlen(text));
}

void sb_appendf(StrBuf *b, const char *format, ...)
{
    if (b->failed)
        return;
    va_list args, count_args;
    va_start(args, format);
    va_copy(count_args, args);
    int len = vsnprintf(NULL, 0, format, count_args);
    va_end(count_args);
    if (len < 0) {
        b->failed = 1;
    } else if (reserve(b, (size_t)len)) {
        int written = vsnprintf(b->data + b->len, b->cap - b->len, format, args);
        if (written == len)
            b->len += (size_t)len;
        else
            b->failed = 1;
    }
    va_end(args);
}

void sb_append_json_string(StrBuf *b, const char *s)
{
    static const char special[] = "\"\\\n\r\t\b\f";
    static const char escapes[] = "\"\\nrtbf";
    sb_append(b, "\"");
    for (const char *p = s; *p && !b->failed; ++p) {
        const char *match = strchr(special, *p);
        if (match) {
            char escape[2] = {'\\', escapes[match - special]};
            sb_append_bytes(b, escape, sizeof escape);
        } else if ((unsigned char)*p < 0x20) {
            sb_appendf(b, "\\u%04x", (unsigned)(unsigned char)*p);
        } else {
            sb_append_bytes(b, p, 1);
        }
    }
    sb_append(b, "\"");
}

size_t utf8_next(const char *s, unsigned *codepoint)
{
    const unsigned char *p = (const unsigned char *)s;
    size_t width;
    unsigned cp, minimum;
    if (*p == 0)
        return 0;
    if (*p < 0x80) {
        width = 1; cp = *p; minimum = 0;
    } else if ((*p & 0xe0) == 0xc0) {
        width = 2; cp = *p & 0x1f; minimum = 0x80;
    } else if ((*p & 0xf0) == 0xe0) {
        width = 3; cp = *p & 0x0f; minimum = 0x800;
    } else if ((*p & 0xf8) == 0xf0) {
        width = 4; cp = *p & 0x07; minimum = 0x10000;
    } else {
        return 0;
    }
    /* 逐字节验延续位；即使输入在多字节字符中间结束，也不会越过 NUL。 */
    for (size_t i = 1; i < width; ++i) {
        if ((p[i] & 0xc0) != 0x80)
            return 0;
        cp = (cp << 6) | (p[i] & 0x3f);
    }
    if (cp < minimum || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff))
        return 0;
    if (codepoint)
        *codepoint = cp;
    return width;
}

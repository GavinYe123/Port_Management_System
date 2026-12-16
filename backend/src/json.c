/* backend/src/json.c */
#include "json.h"
#include "strbuf.h"

#include <errno.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { MAX_DEPTH = 32 };
typedef enum {
    J_OBJECT, J_ARRAY, J_STRING, J_NUMBER, J_TRUE, J_FALSE, J_NULL
} JsonType;

struct JsonValue {
    JsonType type;
    /* 键和标量保存解码后的字节长度，避免把含有 \u0000 的键当作其他字段。 */
    char *key, *text;
    size_t key_len, text_len;
    int count;
    JsonValue *first, *next;
};

typedef struct {
    const char *pos;
    const char *problem;
} Parser;

void json_free(JsonValue *v)
{
    /* 横向链表迭代释放，只沿容器层级递归；最大调用深度受 MAX_DEPTH 限制。 */
    while (v) {
        JsonValue *next = v->next;
        json_free(v->first);
        free(v->key);
        free(v->text);
        free(v);
        v = next;
    }
}

static void skip_space(Parser *p)
{
    while (*p->pos == ' ' || *p->pos == '\t' || *p->pos == '\n' || *p->pos == '\r')
        ++p->pos;
}

static int hex_quad(Parser *p, unsigned *out)
{
    unsigned n = 0;
    for (int i = 0; i < 4; ++i) {
        char c = *p->pos;
        if (c >= '0' && c <= '9')
            n = (n << 4) | (unsigned)(c - '0');
        else if (c >= 'a' && c <= 'f')
            n = (n << 4) | (unsigned)(c - 'a' + 10);
        else if (c >= 'A' && c <= 'F')
            n = (n << 4) | (unsigned)(c - 'A' + 10);
        else
            return 0;
        ++p->pos;
    }
    *out = n;
    return 1;
}

static int append_unicode(Parser *p, StrBuf *b)
{
    unsigned cp, low;
    if (!hex_quad(p, &cp))
        return 0;
    /* UTF-16 的高代理只允许与低代理结对，再合成为一个 Unicode 码点。 */
    if (cp >= 0xd800 && cp <= 0xdbff) {
        if (strncmp(p->pos, "\\u", 2) != 0)
            return 0;
        p->pos += 2;
        if (!hex_quad(p, &low) || low < 0xdc00 || low > 0xdfff)
            return 0;
        cp = 0x10000 + ((cp - 0xd800) << 10) + (low - 0xdc00);
    } else if (cp >= 0xdc00 && cp <= 0xdfff) {
        return 0;
    }
    /* 从低位向前填充延续字节，最后写入携带长度信息的首字节。 */
    size_t n = cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
    static const unsigned leading[] = {0, 0, 0xc0, 0xe0, 0xf0};
    unsigned char bytes[4];
    for (size_t i = n - 1; i > 0; --i) {
        bytes[i] = (unsigned char)(0x80 | (cp & 0x3f));
        cp >>= 6;
    }
    bytes[0] = (unsigned char)(leading[n] | cp);
    sb_append_bytes(b, (const char *)bytes, n);
    return 1;
}

static int append_escape(Parser *p, StrBuf *b)
{
    static const char keys[] = "\"\\/bfnrt";
    static const char chars[] = "\"\\/\b\f\n\r\t";
    if (!*p->pos)
        return 0;
    char c = *p->pos++;
    if (c == 'u')
        return append_unicode(p, b);
    const char *match = strchr(keys, c);
    if (!match)
        return 0;
    sb_append_bytes(b, chars + (match - keys), 1);
    return 1;
}

static char *parse_string(Parser *p, size_t *length)
{
    StrBuf b;
    sb_init(&b);
    ++p->pos; /* 调用方已确认开引号。 */
    while (*p->pos != '"' && !b.failed) {
        if ((unsigned char)*p->pos < 0x20)
            break;
        if (*p->pos == '\\') {
            ++p->pos;
            if (!append_escape(p, &b))
                goto fail;
        } else {
            size_t width = utf8_next(p->pos, NULL);
            if (!width)
                goto fail;
            sb_append_bytes(&b, p->pos, width);
            p->pos += width;
        }
    }
    if (!b.failed && *p->pos == '"') {
        ++p->pos;
        *length = b.len;
        return b.data;
    }
fail:
    p->problem = b.failed ? "内存不足" : "字符串编码或转义错误";
    sb_free(&b);
    return NULL;
}

static int digit(char c)
{
    return c >= '0' && c <= '9';
}

static int parse_number(Parser *p, JsonValue *v)
{
    const char *start = p->pos;
    if (*p->pos == '-')
        ++p->pos;
    if (!digit(*p->pos))
        return 0;
    /* 整数部分单独处理 0，禁止 01 等前导零。小数点和指数后均须有数字。 */
    if (*p->pos == '0')
        ++p->pos;
    else
        while (digit(*p->pos))
            ++p->pos;
    if (*p->pos == '.') {
        ++p->pos;
        if (!digit(*p->pos))
            return 0;
        while (digit(*p->pos))
            ++p->pos;
    }
    if (*p->pos == 'e' || *p->pos == 'E') {
        ++p->pos;
        if (*p->pos == '+' || *p->pos == '-')
            ++p->pos;
        if (!digit(*p->pos))
            return 0;
        while (digit(*p->pos))
            ++p->pos;
    }
    /* 保留原词法表示，读取 64 位整数时不经 double，避免舍入。 */
    v->type = J_NUMBER;
    v->text_len = (size_t)(p->pos - start);
    v->text = malloc(v->text_len + 1);
    if (!v->text) {
        p->problem = "内存不足";
        return 0;
    }
    memcpy(v->text, start, v->text_len);
    v->text[v->text_len] = '\0';
    return 1;
}

static JsonValue *parse_value(Parser *p, int depth);

static int parse_container(Parser *p, JsonValue *v, int depth)
{
    if (depth >= MAX_DEPTH) {
        p->problem = "嵌套超过 32 层";
        return 0;
    }
    v->type = *p->pos++ == '{' ? J_OBJECT : J_ARRAY;
    char close = v->type == J_OBJECT ? '}' : ']';
    skip_space(p);
    if (*p->pos == close) {
        ++p->pos;
        return 1;
    }
    /* 尾指针始终指向下一节点的连接点，追加每项只需 O(1)。 */
    JsonValue **tail = &v->first;
    for (;;) {
        char *key = NULL;
        size_t key_len = 0;
        if (v->type == J_OBJECT) {
            if (*p->pos != '"' || !(key = parse_string(p, &key_len)))
                return 0;
            skip_space(p);
            if (*p->pos != ':') {
                free(key);
                return 0;
            }
            ++p->pos;
        }
        JsonValue *child = parse_value(p, depth + 1);
        if (!child) {
            free(key);
            return 0;
        }
        child->key = key;
        child->key_len = key_len;
        *tail = child;
        tail = &child->next;
        if (v->count == INT_MAX)
            return 0;
        ++v->count;
        skip_space(p);
        if (*p->pos == close) {
            ++p->pos;
            return 1;
        }
        if (*p->pos != ',')
            return 0;
        ++p->pos;
        skip_space(p);
    }
}

static int parse_literal(Parser *p, JsonValue *v)
{
    static const struct { const char *word; JsonType type; } words[] = {
        {"true", J_TRUE}, {"false", J_FALSE}, {"null", J_NULL}
    };
    for (size_t i = 0; i < sizeof words / sizeof words[0]; ++i) {
        size_t n = strlen(words[i].word);
        if (strncmp(p->pos, words[i].word, n) == 0) {
            p->pos += n;
            v->type = words[i].type;
            return 1;
        }
    }
    return 0;
}

static JsonValue *parse_value(Parser *p, int depth)
{
    skip_space(p);
    JsonValue *v = calloc(1, sizeof *v);
    if (!v) {
        p->problem = "内存不足";
        return NULL;
    }
    int ok;
    if (*p->pos == '{' || *p->pos == '[') {
        ok = parse_container(p, v, depth);
    } else if (*p->pos == '"') {
        v->type = J_STRING;
        v->text = parse_string(p, &v->text_len);
        ok = v->text != NULL;
    } else if (digit(*p->pos) || *p->pos == '-') {
        ok = parse_number(p, v);
    } else {
        ok = parse_literal(p, v);
    }
    if (!ok) {
        json_free(v);
        return NULL;
    }
    return v;
}

JsonValue *json_parse(const char *text, char *err, size_t errLen)
{
    const char *start = text ? text : "";
    Parser p = {start, "JSON 格式错误"};
    JsonValue *v = parse_value(&p, 0);
    skip_space(&p);
    if (v && *p.pos) {
        p.problem = "根节点后有多余字符";
        json_free(v);
        v = NULL;
    }
    if (err && errLen) {
        if (v)
            err[0] = '\0';
        else
            snprintf(err, errLen, "%s（字节 %zu）", p.problem, (size_t)(p.pos - start));
    }
    return v;
}

int json_is_object(const JsonValue *v)
{
    return v && v->type == J_OBJECT;
}

JsonValue *json_get(const JsonValue *obj, const char *key)
{
    if (!json_is_object(obj) || !key)
        return NULL;
    size_t n = strlen(key);
    for (JsonValue *v = obj->first; v; v = v->next)
        if (v->key_len == n && memcmp(v->key, key, n) == 0)
            return v;
    return NULL;
}

const char *json_string(const JsonValue *v)
{
    return v && v->type == J_STRING && !memchr(v->text, 0, v->text_len) ? v->text : NULL;
}

int json_get_string(const JsonValue *obj, const char *key, char *out, size_t cap)
{
    JsonValue *v = json_get(obj, key);
    if (!out || !json_string(v) || v->text_len >= cap)
        return 0;
    memcpy(out, v->text, v->text_len + 1);
    return 1;
}

int json_ll(const JsonValue *v, long long *out)
{
    if (!out || !v || v->type != J_NUMBER)
        return 0;
    char *end;
    errno = 0;
    long long value = strtoll(v->text, &end, 10);
    if (errno || *end)
        return 0;
    *out = value;
    return 1;
}

int json_get_ll(const JsonValue *obj, const char *key, long long *out)
{
    return json_ll(json_get(obj, key), out);
}

int json_array_size(const JsonValue *arr)
{
    return arr && arr->type == J_ARRAY ? arr->count : -1;
}

JsonValue *json_array_at(const JsonValue *arr, int i)
{
    if (i < 0 || i >= json_array_size(arr))
        return NULL;
    JsonValue *v = arr->first;
    while (i-- > 0)
        v = v->next;
    return v;
}

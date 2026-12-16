/* backend/include/json.h */
#ifndef PORTRANK_JSON_H
#define PORTRANK_JSON_H

#include <stddef.h>

typedef struct JsonValue JsonValue;

/* 根节点拥有整个语法树；查询得到的子节点和字符串在 json_free 时一起释放。 */
JsonValue *json_parse(const char *text, char *err, size_t errLen);
void json_free(JsonValue *v);
int json_is_object(const JsonValue *v);
JsonValue *json_get(const JsonValue *obj, const char *key);
int json_get_string(const JsonValue *obj, const char *key, char *out, size_t cap);
int json_get_ll(const JsonValue *obj, const char *key, long long *out);
/* 内含 NUL 的合法 JSON 字符串无法用 C 字符串交付，返回 NULL。 */
const char *json_string(const JsonValue *v);
/* 只提取十进制整数字面量；小数、指数及溢出均返回 0。 */
int json_ll(const JsonValue *v, long long *out);
int json_array_size(const JsonValue *arr);
JsonValue *json_array_at(const JsonValue *arr, int i);

#endif

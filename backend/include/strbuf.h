/* backend/include/strbuf.h */
#ifndef PORTRANK_STRBUF_H
#define PORTRANK_STRBUF_H

#include <stddef.h>

typedef struct {
    char *data;
    size_t len, cap;
    int failed;
} StrBuf;

/* failed 会保留首次分配/格式化失败；释放后可以重新初始化。 */
void sb_init(StrBuf *b);
void sb_free(StrBuf *b);
void sb_append_bytes(StrBuf *b, const char *bytes, size_t len);
void sb_append(StrBuf *b, const char *text);
void sb_appendf(StrBuf *b, const char *format, ...);
void sb_append_json_string(StrBuf *b, const char *s);

/* 读取 NUL 结尾字符串的首个 UTF-8 码点，返回字节数，结束或非法时返回 0。 */
size_t utf8_next(const char *s, unsigned *codepoint);

#endif

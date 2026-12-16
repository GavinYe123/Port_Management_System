/* backend/include/http_server.h */
#ifndef PORTRANK_HTTP_SERVER_H
#define PORTRANK_HTTP_SERVER_H

#include <stddef.h>
#include "common.h"

/* 解码单个查询参数。拒绝截断、非法百分号编码与编码后的 NUL。 */
int url_decode(const char *src, char *dst, size_t cap);
int http_serve(int port, YearIndex *list, const char *data_path);

#endif

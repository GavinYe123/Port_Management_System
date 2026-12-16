/* backend/include/router.h */
#ifndef PORTRANK_ROUTER_H
#define PORTRANK_ROUTER_H

#include "common.h"
#include "strbuf.h"

/* 路径不含查询串，query 保留百分号编码。返回 HTTP 状态，正文写入 response。 */
int router_dispatch(YearIndex *list, const char *data_path, const char *method, const char *path,
                    const char *query, const char *body, StrBuf *response);

#endif

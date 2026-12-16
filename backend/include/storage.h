/* backend/include/storage.h — 示例数据和原子 CSV 存储。 */
#ifndef PORTRANK_STORAGE_H
#define PORTRANK_STORAGE_H

#include "common.h"

/* 成功为 0，文件读写失败为 -1 并设置 errno。首次启动会建立示例文件。 */
int storage_load(YearIndex *L, const char *path, int legacy_year);
int storage_save(const YearIndex *L, const char *path);
int storage_seed(YearIndex *L);

#endif

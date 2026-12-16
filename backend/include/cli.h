/* backend/include/cli.h */
#ifndef PORTRANK_CLI_H
#define PORTRANK_CLI_H

#include "common.h"

int cli_run(YearIndex *list, const char *data_path);
int utf8_display_width(const char *text);

#endif

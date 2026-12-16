/* backend/src/main.c */
#include "cli.h"
#include "yearindex.h"
#include "http_server.h"
#include "storage.h"
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

enum { DEFAULT_PORT = 8080, MAX_PORT = 65535 };

static int parse_port(const char *text)
{
    char *end;
    if (!*text || strspn(text, "0123456789") != strlen(text))
        return 0;
    errno = 0;
    long port = strtol(text, &end, 10);
    return !errno && !*end && port > 0 && port <= MAX_PORT ? (int)port : 0;
}

static void usage(FILE *out)
{
    fputs("用法：portrank [--port 1..65535] [--data CSV路径] [--cli] [--legacy-year 年份]\n", out);
}

int main(int argc, char **argv)
{
    YearIndex list = {0};
    const char *path = "data/terminals.csv";
    int port = DEFAULT_PORT, cli = 0, legacy = 2025;
    for (int i = 1; i < argc; ++i) {
        if (strcmp(argv[i], "--help") == 0) {
            usage(stdout);
            return EXIT_SUCCESS;
        } else if (!strcmp(argv[i], "--legacy-year") && i + 1 < argc) {
            legacy = parse_port(argv[++i]);
            if (legacy < YEAR_MIN || legacy > YEAR_MAX) {
                usage(stderr);
                return EXIT_FAILURE;
            }
        } else if (strcmp(argv[i], "--cli") == 0) {
            cli = 1;
        } else if (strcmp(argv[i], "--data") == 0 && i + 1 < argc && argv[i + 1][0]) {
            path = argv[++i];
        } else if (strcmp(argv[i], "--port") == 0 && i + 1 < argc) {
            port = parse_port(argv[++i]);
            if (port) continue;
            usage(stderr);
            return EXIT_FAILURE;
        } else {
            usage(stderr);
            return EXIT_FAILURE;
        }
    }
    if (storage_load(&list, path, legacy) != 0) {
        perror(path);
        return EXIT_FAILURE;
    }
    int result = cli ? cli_run(&list, path) : http_serve(port, &list, path);
    yearindex_free(&list);
    return result == 0 ? EXIT_SUCCESS : EXIT_FAILURE;
}

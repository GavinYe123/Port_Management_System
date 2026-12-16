/* backend/src/http_server.c */
#define _POSIX_C_SOURCE 200809L
#include "http_server.h"
#include "router.h"
#include "sort.h"
#include "strbuf.h"

#include <errno.h>
#include <netinet/in.h>
#include <poll.h>
#include <signal.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <time.h>
#include <unistd.h>

enum {
    HEADER_LIMIT = 16 * 1024, BODY_LIMIT = 1024 * 1024,
    SOCKET_TIMEOUT = 5, LISTEN_BACKLOG = 32, REPLY_HEADER_SIZE = 512,
    DRAIN_IDLE_MS = 100, DRAIN_LIMIT_MS = 500, DRAIN_CHUNK = 8192
};

typedef struct {
    char head[HEADER_LIMIT + 1];
    const char *method, *path, *query;
    char *body;
    size_t content_length;
    int has_length, expect_continue;
} Request;

static volatile sig_atomic_t stopping, listening_fd = -1;

static int hex_value(char c)
{
    if (c >= '0' && c <= '9') return c - '0';
    if (c >= 'a' && c <= 'f') return c - 'a' + 10;
    if (c >= 'A' && c <= 'F') return c - 'A' + 10;
    return -1;
}

int url_decode(const char *src, char *dst, size_t cap)
{
    if (!src || !dst || !cap)
        return 0;
    size_t n = 0;
    while (*src) {
        unsigned char c = (unsigned char)*src++;
        if (c == '%') {
            int hi = hex_value(*src);
            if (hi < 0)
                return 0;
            int lo = hex_value(*++src);
            if (lo < 0)
                return 0;
            c = (unsigned char)(hi * 16 + lo);
            ++src;
        } else if (c == '+') {
            c = ' ';
        }
        if (!c || n == cap - 1)
            return 0;
        dst[n++] = (char)c;
    }
    dst[n] = '\0';
    return 1;
}

static ssize_t receive(int fd, void *buf, size_t size)
{
    ssize_t n;
    do {
        if (stopping)
            return -1;
        n = recv(fd, buf, size, 0);
    } while (n < 0 && errno == EINTR);
    return n;
}

static int send_all(int fd, const char *s, size_t size)
{
    while (size && !stopping) {
        ssize_t n = send(fd, s, size, 0);
        if (n < 0 && errno == EINTR)
            continue;
        if (n <= 0)
            return 0;
        s += n;
        size -= (size_t)n;
    }
    return size == 0;
}

/* 保留跨接收块的最后三个字节，每个位置只检查常数次，总时间 O(头长度)。 */
static int read_head(int fd, char *head, size_t *header_size, size_t *total)
{
    *total = 0;
    while (*total < HEADER_LIMIT) {
        size_t old = *total;
        ssize_t n = receive(fd, head + old, HEADER_LIMIT - old);
        if (n <= 0)
            return 400;
        *total += (size_t)n;
        for (size_t i = old > 3 ? old - 3 : 0; i + 4 <= *total; ++i) {
            if (memcmp(head + i, "\r\n\r\n", 4) == 0) {
                *header_size = i + 4;
                if (memchr(head, 0, *header_size))
                    return 400;
                head[i + 2] = '\0'; /* 保留最后一行的 CRLF，后接空串。 */
                return 200;
            }
        }
    }
    return 413;
}

/* RFC 的 token 字符集也用于方法名和头字段名。 */
static int valid_token(const char *s)
{
    if (!*s)
        return 0;
    for (; *s; ++s) {
        int alnum = (*s >= 'a' && *s <= 'z') || (*s >= 'A' && *s <= 'Z') ||
                    (*s >= '0' && *s <= '9');
        if (!alnum && !strchr("!#$%&'*+-.^_\x60|~", *s))
            return 0;
    }
    return 1;
}

static int request_line(Request *r, char *line)
{
    char *target = strchr(line, ' ');
    if (!target)
        return 400;
    *target++ = '\0';
    char *version = strchr(target, ' ');
    if (!version)
        return 400;
    *version++ = '\0';
    if ((!valid_token(line)) ||
        (strcmp(version, "HTTP/1.1") && strcmp(version, "HTTP/1.0")))
        return 400;
    if (*target != '/' && (strcmp(line, "OPTIONS") || strcmp(target, "*")))
        return 400;
    for (const unsigned char *p = (const unsigned char *)target; *p; ++p)
        if (*p <= 0x20 || *p == 0x7f)
            return 400;
    char *q = strchr(target, '?');
    if (q)
        *q++ = '\0';
    r->method = line;
    r->path = target;
    r->query = q ? q : "";
    return 200;
}

static int set_length(Request *r, const char *s)
{
    if (r->has_length || !*s)
        return 400;
    size_t n = 0;
    for (; *s; ++s) {
        if (*s < '0' || *s > '9')
            return 400;
        /* 中间值最多是 BODY_LIMIT * 10 + 9，长度字段本身再长也不溢出。 */
        n = n * 10 + (size_t)(*s - '0');
        if (n > BODY_LIMIT)
            return 413;
    }
    r->has_length = 1;
    r->content_length = n;
    return 200;
}

static int header_field(Request *r, char *line)
{
    char *value = strchr(line, ':');
    if (!value)
        return 400;
    *value++ = '\0';
    if (!valid_token(line))
        return 400;
    for (const unsigned char *p = (const unsigned char *)value; *p; ++p)
        if ((*p < 0x20 && *p != '\t') || *p == 0x7f)
            return 400;
    while (*value == ' ' || *value == '\t')
        ++value;
    char *end = value + strlen(value);
    while (end > value && (end[-1] == ' ' || end[-1] == '\t'))
        *--end = '\0';
    if (strcasecmp(line, "Content-Length") == 0)
        return set_length(r, value);
    /* 本服务按定长报文读取，请求的边界必须唯一。 */
    if (strcasecmp(line, "Transfer-Encoding") == 0)
        return 400;
    if (strcasecmp(line, "Expect") == 0 && strcasecmp(value, "100-continue") == 0)
        r->expect_continue = 1;
    return 200;
}

static int parse_head(Request *r)
{
    char *line = r->head;
    char *end = strstr(line, "\r\n");
    if (!end)
        return 400;
    *end = '\0';
    int status = request_line(r, line);
    line = end + 2;
    while (status == 200 && *line) {
        end = strstr(line, "\r\n");
        if (!end)
            return 400;
        *end = '\0';
        status = header_field(r, line);
        line = end + 2;
    }
    return status;
}

static int read_request(int fd, Request *r)
{
    size_t header_size, received;
    int status = read_head(fd, r->head, &header_size, &received);
    if (status != 200)
        return status;
    status = parse_head(r);
    if (status != 200 || !r->content_length)
        return status;
    r->body = malloc(r->content_length + 1);
    if (!r->body)
        return 500;
    /* 同一 TCP 块可以跨过头部末尾，先复用已读的正文。 */
    size_t used = received - header_size;
    if (used > r->content_length)
        used = r->content_length;
    memcpy(r->body, r->head + header_size, used);
    if (r->expect_continue && used < r->content_length) {
        static const char interim[] = "HTTP/1.1 100 Continue\r\n\r\n";
        if (!send_all(fd, interim, sizeof interim - 1))
            return 400;
    }
    while (used < r->content_length) {
        ssize_t n = receive(fd, r->body + used, r->content_length - used);
        if (n <= 0)
            return 400;
        used += (size_t)n;
    }
    r->body[used] = '\0';
    return memchr(r->body, 0, used) ? 400 : 200;
}

static const char *reason(int status)
{
    switch (status) {
    case 200: return "OK";
    case 204: return "No Content";
    case 400: return "Bad Request";
    case 404: return "Not Found";
    case 405: return "Method Not Allowed";
    case 409: return "Conflict";
    case 413: return "Payload Too Large";
    default:  return "Internal Server Error";
    }
}

static const char *error_body(int status)
{
    switch (status) {
    case 400: return "{\"code\":1001,\"message\":\"HTTP 请求格式错误\",\"data\":null}";
    case 413: return "{\"code\":4130,\"message\":\"请求过大\",\"data\":null}";
    default:  return "{\"code\":5000,\"message\":\"内部错误\",\"data\":null}";
    }
}

static void respond(int fd, int status, const char *body)
{
    char head[REPLY_HEADER_SIZE];
    size_t len = strlen(body);
    /* 204 的正文由状态码界定，HTTP 要求省略 Content-Length。 */
    char length[64] = "";
    if (status != 204)
        snprintf(length, sizeof length, "Content-Length: %zu\r\n", len);
    int n = snprintf(head, sizeof head,
        "HTTP/1.1 %d %s\r\nContent-Type: application/json; charset=utf-8\r\n"
        "Access-Control-Allow-Origin: *\r\n"
        "Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS\r\n"
        "Access-Control-Allow-Headers: Content-Type\r\nConnection: close\r\n%s\r\n",
        status, reason(status), length);
    if (n > 0 && (size_t)n < sizeof head && send_all(fd, head, (size_t)n))
        send_all(fd, body, len);
}

static void log_request(const Request *r, int status, double elapsed)
{
    time_t now = time(NULL);
    struct tm local;
    char stamp[16] = "--:--:--";
    if (localtime_r(&now, &local))
        strftime(stamp, sizeof stamp, "%H:%M:%S", &local);
    const char *color = status < 400 ? "\033[32m" : "\033[31m";
    printf("[%s] %s %s %s%d\033[0m %.2fms\n", stamp, r->method ? r->method : "-",
           r->path ? r->path : "-", color, status, elapsed);
    fflush(stdout);
}

/* 长度被拒绝时，客户端可能仍在发送请求。先送出响应与 FIN，再短暂读走
   待收字节，避免带未读数据的 close 触发 TCP 重置、截断已发出的 413 正文。 */
static void finish_rejected_request(int fd)
{
    if (shutdown(fd, SHUT_WR) < 0)
        return;
    double deadline = now_ms() + DRAIN_LIMIT_MS;
    struct pollfd peer = {.fd = fd, .events = POLLIN};
    char discard[DRAIN_CHUNK];
    while (!stopping && now_ms() < deadline) {
        if (poll(&peer, 1, DRAIN_IDLE_MS) <= 0 || recv(fd, discard, sizeof discard, 0) <= 0)
            break;
    }
}

static void handle_client(int fd, YearIndex *list, const char *data_path)
{
    double start = now_ms();
    Request req = {0};
    struct timeval timeout = {.tv_sec = SOCKET_TIMEOUT, .tv_usec = 0};
    int status = 500;
    if (setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &timeout, sizeof timeout) == 0 &&
        setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &timeout, sizeof timeout) == 0)
        status = read_request(fd, &req);
    int rejected_framing = status == 400 || status == 413;
    StrBuf response;
    sb_init(&response);
    const char *body = error_body(status);
    if (response.failed) {
        status = 500;
        body = error_body(status);
    } else if (status == 200) {
        if (strcmp(req.method, "OPTIONS") == 0)
            status = 204;
        else
            status = router_dispatch(list, data_path, req.method, req.path, req.query,
                                     req.body ? req.body : "", &response);
        if (response.failed)
            status = 500;
        body = response.failed ? error_body(status) : response.data;
    }
    if (!stopping) {
        respond(fd, status, body);
        log_request(&req, status, now_ms() - start);
        if (rejected_framing)
            finish_rejected_request(fd);
    }
    sb_free(&response);
    free(req.body);
}

static void stop_server(int sig)
{
    (void)sig;
    int saved_errno = errno;
    stopping = 1;
    /* close 为异步信号安全函数，也能覆盖“检查标志之后、调用 accept 之前”的时间窗。 */
    if (listening_fd >= 0) {
        close((int)listening_fd);
        listening_fd = -1;
    }
    errno = saved_errno;
}

int http_serve(int port, YearIndex *list, const char *data_path)
{
    struct sigaction interrupt = {0};
    interrupt.sa_handler = stop_server;
    sigemptyset(&interrupt.sa_mask);
    stopping = 0;
    if (signal(SIGPIPE, SIG_IGN) == SIG_ERR || sigaction(SIGINT, &interrupt, NULL) < 0) {
        perror("signal");
        return 1;
    }
    int fd = socket(AF_INET, SOCK_STREAM, 0);
    if (fd < 0) {
        perror("socket");
        return 1;
    }
    int reuse = 1;
    struct sockaddr_in addr = {0};
    addr.sin_family = AF_INET;
    addr.sin_addr.s_addr = htonl(INADDR_ANY);
    addr.sin_port = htons((unsigned short)port);
    if (setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &reuse, sizeof reuse) < 0 ||
        bind(fd, (struct sockaddr *)&addr, sizeof addr) < 0 ||
        listen(fd, LISTEN_BACKLOG) < 0) {
        perror("启动监听失败");
        close(fd);
        return 1;
    }
    listening_fd = fd;
    printf("PortRank 已启动 http://127.0.0.1:%d （Ctrl+C 退出）\n", port);
    fflush(stdout);
    int result = 0;
    while (!stopping) {
        int client = accept(fd, NULL, NULL);
        if (client < 0) {
            if (stopping || errno == EINTR || errno == ECONNABORTED)
                continue;
            perror("accept");
            result = 1;
            break;
        }
        handle_client(client, list, data_path);
        close(client);
    }
    if (listening_fd >= 0) {
        listening_fd = -1;
        close(fd);
    }
    if (stopping)
        puts("\n收到 SIGINT，PortRank 已退出。");
    return result;
}

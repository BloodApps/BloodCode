// What the downloader needs from the system and std does not do, like posix.rs and win32.rs.
// Files are written and read back past the cache where the system allows it, so that the check
// after a download sees what is on the drive. A failure is the negated error code of the system.
#define _GNU_SOURCE
#define _FILE_OFFSET_BITS 64
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define PAGE 4096
#define BLOCK (4 << 20)

#ifdef _WIN32

#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <winioctl.h>
#include <malloc.h>

typedef HANDLE File;
static int fill_up(File f, uint64_t bytes);

static int64_t last_error(void) { DWORD e = GetLastError(); return -(int64_t)(e ? e : ERROR_GEN_FAILURE); }

static wchar_t *wide(const uint8_t *s, size_t len) {
    if (memchr(s, 0, len)) return NULL;
    int n = MultiByteToWideChar(CP_UTF8, 0, (const char *)s, (int)len, NULL, 0);
    wchar_t *w = malloc(((size_t)n + 1) * sizeof(wchar_t));
    if (!w) return NULL;
    MultiByteToWideChar(CP_UTF8, 0, (const char *)s, (int)len, w, n);
    w[n] = 0;
    return w;
}

static File open_file(const wchar_t *path, DWORD access, DWORD create, DWORD flags) {
    return CreateFileW(path, access, FILE_SHARE_READ | FILE_SHARE_WRITE | FILE_SHARE_DELETE, NULL, create, flags, NULL);
}

// Returns the handle, or a negated error code.
static int64_t open_raw(const uint8_t *path, size_t len, int write, File *f) {
    wchar_t *w = wide(path, len);
    if (!w) return -(int64_t)ERROR_INVALID_NAME;
    *f = open_file(w, write ? GENERIC_WRITE : GENERIC_READ, OPEN_EXISTING, FILE_FLAG_NO_BUFFERING);
    int64_t r = *f == INVALID_HANDLE_VALUE ? last_error() : 0;
    free(w);
    return r;
}

static void close_file(File f) { CloseHandle(f); }

static int64_t read_part(File f, uint8_t *buf, size_t len, uint64_t off) {
    OVERLAPPED at = {0};
    at.Offset = (DWORD)off;
    at.OffsetHigh = (DWORD)(off >> 32);
    DWORD n = 0;
    if (!ReadFile(f, buf, (DWORD)len, &n, &at)) return GetLastError() == ERROR_HANDLE_EOF ? 0 : last_error();
    return n;
}

static int64_t write_part(File f, const uint8_t *buf, size_t len, uint64_t off) {
    OVERLAPPED at = {0};
    at.Offset = (DWORD)off;
    at.OffsetHigh = (DWORD)(off >> 32);
    DWORD n = 0;
    if (!WriteFile(f, buf, (DWORD)len, &n, &at)) return last_error();
    return n ? (int64_t)n : -(int64_t)ERROR_WRITE_FAULT;
}

static uint8_t *page_buffer(void) { return _aligned_malloc(BLOCK, PAGE); }
static void free_buffer(uint8_t *b) { _aligned_free(b); }

int64_t br_sync(int64_t handle);

// Makes the file `bytes` long, creating it when it is missing. Sparse, so that writing far into it
// does not fill what is before with zeros first.
int64_t br_set_len(const uint8_t *path, size_t len, uint64_t bytes, int32_t sync) {
    wchar_t *w = wide(path, len);
    if (!w) return -(int64_t)ERROR_INVALID_NAME;
    File f = open_file(w, GENERIC_WRITE, OPEN_ALWAYS, FILE_ATTRIBUTE_NORMAL);
    free(w);
    if (f == INVALID_HANDLE_VALUE) return last_error();
    DWORD got = 0;
    DeviceIoControl(f, FSCTL_SET_SPARSE, NULL, 0, NULL, 0, &got, NULL);
    FILE_END_OF_FILE_INFO end;
    end.EndOfFile.QuadPart = (LONGLONG)bytes;
    int64_t r = SetFileInformationByHandle(f, FileEndOfFileInfo, &end, sizeof end) ? 0 : last_error();
    if (!r && sync && !FlushFileBuffers(f)) r = last_error();
    CloseHandle(f);
    return r;
}

static int64_t sync_file(File f) { return FlushFileBuffers(f) ? 0 : last_error(); }

// A file of `bytes` that is gone when it is released or the process ends. Below 0 without room.
int64_t br_reserve(const uint8_t *path, size_t len, uint64_t bytes) {
    wchar_t *w = wide(path, len);
    if (!w) return -1;
    File f = CreateFileW(w, GENERIC_WRITE, 0, NULL, CREATE_ALWAYS, FILE_FLAG_DELETE_ON_CLOSE, NULL);
    free(w);
    if (f == INVALID_HANDLE_VALUE) return -1;
    if (fill_up(f, bytes)) return (int64_t)(intptr_t)f;
    CloseHandle(f);
    return -1;
}

void br_release(int64_t handle) { CloseHandle((HANDLE)(intptr_t)handle); }

// The text of an error code, like Rust writes it.
uint64_t br_error(int64_t code, uint8_t *out, size_t cap) {
    wchar_t w[256];
    DWORD n = FormatMessageW(FORMAT_MESSAGE_FROM_SYSTEM | FORMAT_MESSAGE_IGNORE_INSERTS, NULL, (DWORD)-code, 0, w, 256, NULL);
    while (n && w[n - 1] <= L' ') n--;
    char text[800];
    int k = WideCharToMultiByte(CP_UTF8, 0, w, (int)n, text, sizeof text - 40, NULL, NULL);
    k += snprintf(text + k, sizeof text - (size_t)k, " (os error %lld)", (long long)-code);
    size_t used = (size_t)k < cap ? (size_t)k : cap;
    memcpy(out, text, used);
    return used;
}

int32_t br_is_full(int64_t code) { return -code == ERROR_DISK_FULL || -code == ERROR_HANDLE_DISK_FULL; }

void br_below_normal(void) { SetPriorityClass(GetCurrentProcess(), BELOW_NORMAL_PRIORITY_CLASS); }

// Starts this program again as `download <job> --own`, without handles of the app and outside its
// process group. True when that worked.
int32_t br_start_alone(const uint8_t *job, size_t len) {
    static wchar_t exe[32768];
    DWORD n = GetModuleFileNameW(NULL, exe, 32768);
    wchar_t *path = wide(job, len);
    if (!n || n >= 32768 || !path) { free(path); return 0; }
    size_t size = wcslen(exe) + wcslen(path) + 64;
    wchar_t *line = malloc(size * sizeof(wchar_t));
    if (!line) { free(path); return 0; }
    _snwprintf(line, size, L"\"%ls\" \"download\" \"%ls\" \"--own\"", exe, path);
    STARTUPINFOW si = {0};
    si.cb = sizeof si;
    PROCESS_INFORMATION pi;
    BOOL ok = CreateProcessW(NULL, line, NULL, NULL, FALSE, CREATE_NO_WINDOW | CREATE_NEW_PROCESS_GROUP, NULL, NULL, &si, &pi);
    free(line);
    free(path);
    if (!ok) return 0;
    CloseHandle(pi.hProcess);
    CloseHandle(pi.hThread);
    return 1;
}

#else

#include <errno.h>
#include <fcntl.h>
#include <sys/resource.h>
#include <unistd.h>

typedef int File;
static int fill_up(File f, uint64_t bytes);

static int64_t last_error(void) { return -(int64_t)errno; }

static char *ended(const uint8_t *s, size_t len) {
    if (memchr(s, 0, len)) { errno = EINVAL; return NULL; }
    char *c = malloc(len + 1);
    if (!c) return NULL;
    memcpy(c, s, len);
    c[len] = 0;
    return c;
}

static int64_t open_raw(const uint8_t *path, size_t len, int write, File *f) {
    char *c = ended(path, len);
    if (!c) return last_error();
    int flags = (write ? O_WRONLY : O_RDONLY) | O_CLOEXEC;
#ifdef O_DIRECT
    *f = open(c, flags | O_DIRECT);
    if (*f < 0) *f = open(c, flags);
#else
    *f = open(c, flags);
#endif
    int64_t r = *f < 0 ? last_error() : 0;
    free(c);
    return r;
}

static void close_file(File f) { close(f); }

static int64_t read_part(File f, uint8_t *buf, size_t len, uint64_t off) {
    ssize_t n;
    do n = pread(f, buf, len, (off_t)off); while (n < 0 && errno == EINTR);
    return n < 0 ? last_error() : n;
}

static int64_t write_part(File f, const uint8_t *buf, size_t len, uint64_t off) {
    ssize_t n;
    do n = pwrite(f, buf, len, (off_t)off); while (n < 0 && errno == EINTR);
    if (n == 0) return -(int64_t)EIO;
    return n < 0 ? last_error() : n;
}

static uint8_t *page_buffer(void) { void *b = NULL; return posix_memalign(&b, PAGE, BLOCK) ? NULL : b; }
static void free_buffer(uint8_t *b) { free(b); }

static int64_t sync_file(File f) {
#ifdef F_FULLFSYNC
    if (fcntl(f, F_FULLFSYNC) == 0) return 0;
#endif
    return fsync(f) ? last_error() : 0;
}

int64_t br_set_len(const uint8_t *path, size_t len, uint64_t bytes, int32_t sync) {
    char *c = ended(path, len);
    if (!c) return last_error();
    int f = open(c, O_WRONLY | O_CREAT | O_CLOEXEC, 0666);
    int64_t r = f < 0 ? last_error() : 0;
    free(c);
    if (r) return r;
    if (ftruncate(f, (off_t)bytes)) r = last_error();
    if (!r && sync) r = sync_file(f);
    close(f);
    return r;
}

// A file of `bytes` without a name, so that the system frees it even when the process is killed.
int64_t br_reserve(const uint8_t *path, size_t len, uint64_t bytes) {
    char *c = ended(path, len);
    if (!c) return -1;
    int f = open(c, O_WRONLY | O_CREAT | O_TRUNC | O_CLOEXEC, 0666);
    if (f >= 0) unlink(c);
    free(c);
    if (f < 0) return -1;
    if (fill_up(f, bytes)) return f;
    close(f);
    return -1;
}

void br_release(int64_t handle) { close((int)handle); }

uint64_t br_error(int64_t code, uint8_t *out, size_t cap) {
    char text[300];
    int k = snprintf(text, sizeof text, "%s (os error %lld)", strerror((int)-code), (long long)-code);
    size_t used = (size_t)k < cap ? (size_t)k : cap;
    memcpy(out, text, used);
    return used;
}

int32_t br_is_full(int64_t code) { return -code == ENOSPC; }

void br_below_normal(void) { setpriority(PRIO_PROCESS, 0, 10); }

// Only Windows needs this: the app starts the downloader detached.
int32_t br_start_alone(const uint8_t *job, size_t len) {
    (void)job;
    (void)len;
    return 0;
}

#endif

// Writes `bytes` that no file system can store in less room.
static int fill_up(File f, uint64_t bytes) {
    uint64_t noise[512], x = 0x9e3779b97f4a7c15u;
    for (uint64_t at = 0; at < bytes; at += sizeof noise) {
        for (int i = 0; i < 512; i++) {
            x ^= x << 13;
            x ^= x >> 7;
            x ^= x << 17;
            noise[i] = x;
        }
        if (write_part(f, (const uint8_t *)noise, sizeof noise, at) != (int64_t)sizeof noise) return 0;
    }
    return 1;
}

// An open file with a buffer that is aligned as reading and writing past the cache needs it.
typedef struct { File file; uint8_t *buf; } Disk;

int64_t br_open(const uint8_t *path, size_t len, int32_t write) {
    Disk *d = malloc(sizeof *d);
    if (!d) return -1;
    d->buf = page_buffer();
    int64_t r = d->buf ? open_raw(path, len, write, &d->file) : -1;
    if (r) {
        if (d->buf) free_buffer(d->buf);
        free(d);
        return r;
    }
    return (int64_t)(intptr_t)d;
}

void br_close(int64_t handle) {
    Disk *d = (Disk *)(intptr_t)handle;
    close_file(d->file);
    free_buffer(d->buf);
    free(d);
}

// Writes whole pages, with zeros after `len`. `len` is at most BLOCK.
int64_t br_write(int64_t handle, uint64_t off, const uint8_t *data, size_t len) {
    Disk *d = (Disk *)(intptr_t)handle;
    if (len > BLOCK) return -1;
    size_t whole = (len + PAGE - 1) / PAGE * PAGE;
    memcpy(d->buf, data, len);
    memset(d->buf + len, 0, whole - len);
    for (size_t done = 0; done < whole;) {
        int64_t n = write_part(d->file, d->buf + done, whole - done, off + done);
        if (n < 0) return n;
        done += (size_t)n;
    }
    return 0;
}

// Returns how many of the `len` bytes are there. `len` is at most BLOCK.
int64_t br_read(int64_t handle, uint64_t off, uint8_t *out, size_t len) {
    Disk *d = (Disk *)(intptr_t)handle;
    if (len > BLOCK) return -1;
    size_t whole = (len + PAGE - 1) / PAGE * PAGE, got = 0;
    while (got < whole) {
        int64_t n = read_part(d->file, d->buf + got, whole - got, off + got);
        if (n < 0) return n;
        got += (size_t)n;
        if (n == 0 || n % PAGE) break;
    }
    if (got > len) got = len;
    memcpy(out, d->buf, got);
    return (int64_t)got;
}

int64_t br_sync(int64_t handle) { return sync_file(((Disk *)(intptr_t)handle)->file); }

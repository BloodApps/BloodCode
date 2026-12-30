// The display language of the system, for catalogue.blood.
//
// Linux says it in `LANG` and friends, which the Blood code reads, so only Windows and macOS are
// asked here. Both functions write a tag such as "de-CH" to `out` and answer its length, or 0 when
// they cannot tell.

#include <stddef.h>
#include <stdint.h>

#if defined(_WIN32)

#include <windows.h>

uint64_t br_language(uint8_t *out, size_t cap) {
    ULONG count = 0;
    WCHAR list[1024];
    ULONG size = sizeof list / sizeof list[0];
    // The display language of Windows comes first in the list. Tags are ASCII.
    if (!GetUserPreferredUILanguages(MUI_LANGUAGE_NAME, &count, list, &size) || count == 0) return 0;
    size_t length = 0;
    while (length < cap && list[length] != 0) {
        out[length] = (uint8_t)list[length];
        length++;
    }
    return length;
}

#elif defined(__APPLE__)

#include <CoreFoundation/CoreFoundation.h>

uint64_t br_language(uint8_t *out, size_t cap) {
    // The languages from System Settings, the preferred one first.
    CFArrayRef list = CFLocaleCopyPreferredLanguages();
    if (list == NULL) return 0;
    size_t length = 0;
    char tag[64];
    if (CFArrayGetCount(list) > 0 &&
        CFStringGetCString((CFStringRef)CFArrayGetValueAtIndex(list, 0), tag, sizeof tag, kCFStringEncodingUTF8)) {
        while (length < cap && tag[length] != 0) {
            out[length] = (uint8_t)tag[length];
            length++;
        }
    }
    CFRelease(list);
    return length;
}

#else

uint64_t br_language(uint8_t *out, size_t cap) {
    (void)out, (void)cap;
    return 0;
}

#endif

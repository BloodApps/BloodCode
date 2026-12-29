#include <stddef.h>
#include <stdint.h>

uint64_t br_byte_sum(const uint8_t *data, size_t len) {
    uint64_t sum = 0;
    for (size_t i = 0; i < len; i++) sum += data[i];
    return sum;
}

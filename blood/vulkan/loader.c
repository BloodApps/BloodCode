// Opens the Vulkan library at run time and passes each call on under the name br_vk_<call>.
// Linking to Vulkan instead would stop the program from starting on computers without it.
// Only for 64-bit systems: there a handle has the size of a uint64_t, and Vulkan uses the normal
// calling convention everywhere.
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#else
#include <dlfcn.h>
#endif

_Static_assert(sizeof(void *) == 8, "handles must fit in a uint64_t");

// CALL(result, name, parameters, arguments), with the parameters of vk<name> in their order.
#define CALLS(CALL) \
    CALL(int32_t, EnumerateInstanceVersion, (uint32_t *version), (version)) \
    CALL(int32_t, EnumerateInstanceExtensionProperties, (const char *layer, uint32_t *count, void *list), (layer, count, list)) \
    CALL(int32_t, CreateInstance, (const void *info, const void *allocator, uint64_t *instance), (info, allocator, instance)) \
    CALL(void, DestroyInstance, (uint64_t instance, const void *allocator), (instance, allocator)) \
    CALL(int32_t, EnumeratePhysicalDevices, (uint64_t instance, uint32_t *count, uint64_t *list), (instance, count, list)) \
    CALL(void, GetPhysicalDeviceProperties, (uint64_t card, void *out), (card, out)) \
    CALL(void, GetPhysicalDeviceMemoryProperties, (uint64_t card, void *out), (card, out)) \
    CALL(void, GetPhysicalDeviceQueueFamilyProperties, (uint64_t card, uint32_t *count, void *list), (card, count, list)) \
    CALL(void, GetPhysicalDeviceFeatures2, (uint64_t card, void *out), (card, out)) \
    CALL(int32_t, EnumerateDeviceExtensionProperties, (uint64_t card, const char *layer, uint32_t *count, void *list), (card, layer, count, list)) \
    CALL(int32_t, CreateDevice, (uint64_t card, const void *info, const void *allocator, uint64_t *device), (card, info, allocator, device)) \
    CALL(void, DestroyDevice, (uint64_t device, const void *allocator), (device, allocator)) \
    CALL(int32_t, DeviceWaitIdle, (uint64_t device), (device)) \
    CALL(void, GetDeviceQueue, (uint64_t device, uint32_t family, uint32_t index, uint64_t *queue), (device, family, index, queue)) \
    CALL(int32_t, CreateBuffer, (uint64_t device, const void *info, const void *allocator, uint64_t *buffer), (device, info, allocator, buffer)) \
    CALL(void, DestroyBuffer, (uint64_t device, uint64_t buffer, const void *allocator), (device, buffer, allocator)) \
    CALL(void, GetBufferMemoryRequirements, (uint64_t device, uint64_t buffer, void *out), (device, buffer, out)) \
    CALL(uint64_t, GetBufferDeviceAddress, (uint64_t device, const void *info), (device, info)) \
    CALL(int32_t, AllocateMemory, (uint64_t device, const void *info, const void *allocator, uint64_t *memory), (device, info, allocator, memory)) \
    CALL(void, FreeMemory, (uint64_t device, uint64_t memory, const void *allocator), (device, memory, allocator)) \
    CALL(int32_t, BindBufferMemory, (uint64_t device, uint64_t buffer, uint64_t memory, uint64_t offset), (device, buffer, memory, offset)) \
    CALL(int32_t, MapMemory, (uint64_t device, uint64_t memory, uint64_t offset, uint64_t size, uint32_t flags, uint64_t *address), (device, memory, offset, size, flags, address)) \
    CALL(int32_t, CreateShaderModule, (uint64_t device, const void *info, const void *allocator, uint64_t *shader), (device, info, allocator, shader)) \
    CALL(void, DestroyShaderModule, (uint64_t device, uint64_t shader, const void *allocator), (device, shader, allocator)) \
    CALL(int32_t, CreatePipelineLayout, (uint64_t device, const void *info, const void *allocator, uint64_t *layout), (device, info, allocator, layout)) \
    CALL(void, DestroyPipelineLayout, (uint64_t device, uint64_t layout, const void *allocator), (device, layout, allocator)) \
    CALL(int32_t, CreateComputePipelines, (uint64_t device, uint64_t cache, uint32_t count, const void *infos, const void *allocator, uint64_t *list), (device, cache, count, infos, allocator, list)) \
    CALL(void, DestroyPipeline, (uint64_t device, uint64_t pipeline, const void *allocator), (device, pipeline, allocator)) \
    CALL(int32_t, CreateCommandPool, (uint64_t device, const void *info, const void *allocator, uint64_t *pool), (device, info, allocator, pool)) \
    CALL(void, DestroyCommandPool, (uint64_t device, uint64_t pool, const void *allocator), (device, pool, allocator)) \
    CALL(int32_t, AllocateCommandBuffers, (uint64_t device, const void *info, uint64_t *list), (device, info, list)) \
    CALL(int32_t, BeginCommandBuffer, (uint64_t commands, const void *info), (commands, info)) \
    CALL(int32_t, EndCommandBuffer, (uint64_t commands), (commands)) \
    CALL(int32_t, ResetCommandBuffer, (uint64_t commands, uint32_t flags), (commands, flags)) \
    CALL(void, CmdCopyBuffer, (uint64_t commands, uint64_t from, uint64_t to, uint32_t count, const void *regions), (commands, from, to, count, regions)) \
    CALL(void, CmdFillBuffer, (uint64_t commands, uint64_t to, uint64_t offset, uint64_t size, uint32_t value), (commands, to, offset, size, value)) \
    CALL(void, CmdBindPipeline, (uint64_t commands, uint32_t kind, uint64_t pipeline), (commands, kind, pipeline)) \
    CALL(void, CmdPushConstants, (uint64_t commands, uint64_t layout, uint32_t stages, uint32_t offset, uint32_t size, const void *bytes), (commands, layout, stages, offset, size, bytes)) \
    CALL(void, CmdDispatch, (uint64_t commands, uint32_t x, uint32_t y, uint32_t z), (commands, x, y, z)) \
    CALL(void, CmdPipelineBarrier, (uint64_t commands, uint32_t from, uint32_t to, uint32_t flags, uint32_t count, const void *barriers, uint32_t buffer_count, const void *buffers, uint32_t image_count, const void *images), (commands, from, to, flags, count, barriers, buffer_count, buffers, image_count, images)) \
    CALL(int32_t, CreateFence, (uint64_t device, const void *info, const void *allocator, uint64_t *fence), (device, info, allocator, fence)) \
    CALL(void, DestroyFence, (uint64_t device, uint64_t fence, const void *allocator), (device, fence, allocator)) \
    CALL(int32_t, WaitForFences, (uint64_t device, uint32_t count, const uint64_t *fences, uint32_t all, uint64_t timeout), (device, count, fences, all, timeout)) \
    CALL(int32_t, ResetFences, (uint64_t device, uint32_t count, const uint64_t *fences), (device, count, fences)) \
    CALL(int32_t, QueueSubmit, (uint64_t queue, uint32_t count, const void *submits, uint64_t fence), (queue, count, submits, fence))

#define FORWARD(result, name, parameters, arguments) \
    static result(*vk_##name) parameters; \
    result br_vk_##name parameters { return vk_##name arguments; }
CALLS(FORWARD)

static void *library;

static void *find(const char *name) {
#ifdef _WIN32
    return (void *)GetProcAddress((HMODULE)library, name);
#else
    return dlsym(library, name);
#endif
}

static void open_library(void) {
#ifdef _WIN32
    library = (void *)LoadLibraryA("vulkan-1.dll");
#else
#ifdef __APPLE__
    // MoltenVK reads these when it loads. The last 0 keeps a value that is already set.
    setenv("MVK_CONFIG_USE_METAL_ARGUMENT_BUFFERS", "0", 0);
    setenv("MVK_CONFIG_LOG_LEVEL", "1", 0);
#define IN(folder) folder "libvulkan.1.dylib", folder "libvulkan.dylib", folder "libMoltenVK.dylib"
    static const char *const names[] = {IN("@executable_path/"), IN("/opt/homebrew/lib/"), IN("/usr/local/lib/"), IN("")};
#else
    static const char *const names[] = {"libvulkan.so.1", "libvulkan.so"};
#endif
    for (size_t i = 0; !library && i < sizeof names / sizeof *names; i++) library = dlopen(names[i], RTLD_NOW);
#endif
}

// Returns how many calls the library lacks, or -1 without a library. Call it before the others.
int32_t br_vk_load(void) {
    if (!library) open_library();
    if (!library) return -1;
    int32_t missing = 0;
#define FIND(result, name, parameters, arguments) \
    vk_##name = (result(*) parameters)find("vk" #name); \
    missing += !vk_##name;
    CALLS(FIND)
    return missing;
}

// A number that no other opened card of this process has.
uint64_t br_vk_new_id(void) {
    static _Atomic uint64_t last;
    return ++last;
}

// Memory at an address that Blood keeps as a number: structs that point to each other, and the
// part of a graphics card's memory that the processor sees.
uint64_t br_vk_allocate(uint64_t size) { return (uint64_t)calloc(1, size); }
void br_vk_free(uint64_t address) { free((void *)address); }
void br_vk_write(uint64_t to, const void *from, size_t size) { memcpy((void *)to, from, size); }
void br_vk_read(void *to, size_t size, uint64_t from) { memcpy(to, (const void *)from, size); }

// Input methods on X11 (ibus, fcitx5) through the XIM protocol and libxcb-imdkit.
// Keys go to the input method first. It gives them back, or sends text.
#include <xcb-imdkit/imclient.h>
#include <xcb-imdkit/encoding.h>
UI_LINUX_DEP_LIB("xcb-imdkit");

typedef struct { xcb_xim_t *im; xcb_xic_t ic; bool ready, focused; UiImeCursor cur;
                 xcb_key_press_event_t back[32]; uint32_t back_n, back_i; } BrXim;
static BrXim g_xim; // one window per process is enough for the test
static xcb_window_t g_xim_win;

static char *br_xim_utf8(xcb_xim_t *im, const char *s, uint32_t n, size_t *out_n) {
    if (xcb_xim_get_encoding(im) != XCB_XIM_UTF8_STRING) return xcb_compound_text_to_utf8(s, n, out_n);
    char *r = malloc((size_t)n + 1u);
    if (r) { memcpy(r, s, n); r[n] = 0; *out_n = n; }
    return r;
}
static void br_xim_back(xcb_xim_t *im, xcb_xic_t ic, xcb_key_press_event_t *e, void *d) {
    (void)im; (void)ic; (void)d;
    if (g_xim.back_n < 32u) g_xim.back[g_xim.back_n++] = *e;
}
static void br_xim_commit(xcb_xim_t *im, xcb_xic_t ic, uint32_t flag, char *str, uint32_t len,
                          uint32_t *sym, size_t nsym, void *d) {
    (void)ic; (void)flag; (void)sym; (void)nsym;
    LinuxShell *s = d; size_t n = 0u; char *u = br_xim_utf8(im, str, len, &n);
    if (!u) return;
    pthread_mutex_lock(&s->mu);
    if (n > 0u) (void)ui_linux_ime_queue_commit_locked(s, (const uint8_t *)u, (uint32_t)n, s->ime_preedit.len > 0u, mono_ns());
    pthread_mutex_unlock(&s->mu);
    free(u);
}
static void br_xim_set_preedit(LinuxShell *s, const char *u, size_t n, uint32_t caret_chars) {
    size_t c = 0u;
    while (c < n && caret_chars > 0u) { c++; while (c < n && ((uint8_t)u[c] & 0xC0u) == 0x80u) c++; caret_chars--; }
    pthread_mutex_lock(&s->mu);
    if (n == 0u) ui_ime_buf_clear(&s->ime_preedit); else (void)ui_ime_buf_set(&s->ime_preedit, (const uint8_t *)u, n);
    (void)ui_linux_push_locked(s, (HostEvent){ .kind = UI_EV_PREEDIT, .a = (int32_t)c, .b = (int32_t)c, .t_ns = mono_ns() });
    pthread_mutex_unlock(&s->mu);
}
// Input methods in use send the whole preedit each time; a partial change would need a splice.
static void br_xim_draw(xcb_xim_t *im, xcb_xic_t ic, xcb_im_preedit_draw_fr_t *f, void *d) {
    (void)ic;
    size_t n = 0u;
    char *u = (f->status & 1u) ? NULL : br_xim_utf8(im, (const char *)f->preedit_string, f->length_of_preedit_string, &n);
    br_xim_set_preedit(d, u ? u : "", n, f->caret);
    free(u);
}
static void br_xim_done(xcb_xim_t *im, xcb_xic_t ic, void *d) { (void)im; (void)ic; br_xim_set_preedit(d, "", 0u, 0u); }

static void br_xim_sync(LinuxShell *s) {
    if (!g_xim.ready) return;
    bool on = g_xim.cur.active != 0u && s->focused;
    if (on != g_xim.focused) {
        if (on) xcb_xim_set_ic_focus(g_xim.im, g_xim.ic); else xcb_xim_unset_ic_focus(g_xim.im, g_xim.ic);
        g_xim.focused = on;
    }
    if (on) {
        float e = effective_scale(s);
        xcb_point_t p = { .x = (int16_t)(g_xim.cur.x * e), .y = (int16_t)((g_xim.cur.y + g_xim.cur.h) * e) };
        xcb_xim_nested_list l = xcb_xim_create_nested_list(g_xim.im, XCB_XIM_XNSpotLocation, &p, NULL);
        xcb_xim_set_ic_values(g_xim.im, g_xim.ic, NULL, NULL, XCB_XIM_XNPreeditAttributes, &l, NULL);
        free(l.data);
    }
}
static void br_xim_ic(xcb_xim_t *im, xcb_xic_t ic, void *d) { (void)im; g_xim.ic = ic; g_xim.ready = ic != 0; br_xim_sync(d); }
static void br_xim_opened(xcb_xim_t *im, void *d) {
    uint32_t style = XCB_IM_PreeditCallbacks | XCB_IM_StatusNothing;
    xcb_xim_create_ic(im, br_xim_ic, d, XCB_XIM_XNInputStyle, &style,
        XCB_XIM_XNClientWindow, &g_xim_win, XCB_XIM_XNFocusWindow, &g_xim_win, NULL);
}
static void br_xim_gone(xcb_xim_t *im, void *d) { (void)im; (void)d; g_xim.ready = g_xim.focused = false; }

static void br_xim_start(LinuxShell *s, int screen) {
    xcb_compound_text_init();
    g_xim_win = s->xwin; g_xim.im = xcb_xim_create(s->xcb, screen, NULL);
    if (!g_xim.im) return;
    static const xcb_xim_im_callback cb = { .forward_event = br_xim_back, .commit_string = br_xim_commit,
        .preedit_draw = br_xim_draw, .preedit_done = br_xim_done, .disconnected = br_xim_gone };
    xcb_xim_set_im_callback(g_xim.im, &cb, s);
    xcb_xim_set_use_compound_text(g_xim.im, true); xcb_xim_set_use_utf8_string(g_xim.im, true);
    xcb_xim_open(g_xim.im, br_xim_opened, true, s);
}
static void br_xim_stop(void) {
    if (!g_xim.im) return;
    if (g_xim.ready) xcb_xim_destroy_ic(g_xim.im, g_xim.ic, NULL, NULL);
    xcb_xim_close(g_xim.im); xcb_xim_destroy(g_xim.im); g_xim = (BrXim){ 0 };
}
UI_LINUX_INTERNAL uint64_t br_xim_cursor(LinuxShell *s, UiImeCursor c) { g_xim.cur = c; br_xim_sync(s); return g_xim.ready; }

// The next event for the window: first keys the input method gave back, then the server's.
static xcb_generic_event_t *br_xim_next(LinuxShell *s) {
    for (;;) {
        if (g_xim.back_i < g_xim.back_n) {
            xcb_key_press_event_t *e = malloc(sizeof(xcb_generic_event_t));
            if (!e) return NULL;
            memset(e, 0, sizeof(xcb_generic_event_t));
            *e = g_xim.back[g_xim.back_i++]; e->response_type &= 0x7Fu;
            if (g_xim.back_i == g_xim.back_n) g_xim.back_i = g_xim.back_n = 0u;
            return (xcb_generic_event_t *)e;
        }
        xcb_generic_event_t *ev = xcb_poll_for_event(s->xcb);
        if (!ev || !g_xim.im) return ev;
        if (xcb_xim_filter_event(g_xim.im, ev)) { free(ev); continue; }
        uint8_t t = ev->response_type & 0x7Fu;
        if (g_xim.ready && g_xim.focused && (t == XCB_KEY_PRESS || t == XCB_KEY_RELEASE)
            && xcb_xim_forward_event(g_xim.im, g_xim.ic, (xcb_key_press_event_t *)ev)) { free(ev); continue; }
        return ev;
    }
}

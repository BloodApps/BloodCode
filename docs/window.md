# The window in Blood

`blood/window` is a small chat window. It tests whether BloodCode's own window can be written in Blood, with Blood's window library `ui` ([issue #45](https://github.com/BloodApps/BloodCode/issues/45)). The app does not use it.

**Result:** `ui` 0.0.30 can carry a chat window, on Linux only with our patch. The whole app needs much more, see [What `ui` lacks](#what-ui-lacks-for-the-whole-app).

How to build and check it: [Building from source](building.md#blood-code).

This page uses two words on purpose:

- **Tested**: we ran it. On Linux that was Ubuntu 24.04 with Xvfb, sway and Weston. The CPU did the drawing (Mesa llvmpipe). We also ran the window on one PC with a real graphics card, CachyOS and KDE, see [Speed](#speed).
- **Read**: we only found it in the source code of `ui`. It can be wrong. We read the Windows part less closely.

## What works

Tested on Linux, with the patch:

| Part | X11 | Wayland |
|---|---|---|
| Latin, Arabic, Hebrew, mixed directions, Chinese, Japanese, Korean, Thai, Hindi | yes | yes |
| Colour emoji, also skin tones, families, flags and keycaps | yes | yes |
| Scrolling through 5,000 messages | yes | yes |
| Writing, sending, copy and paste | yes | yes |
| Input methods | yes, with fcitx5 and ibus | yes, with a small test input method in sway |
| Typing without an input method | yes | yes |

Known faults on Linux:

- Wrapped Arabic text has the right order but starts at the left edge.
- Tall marks of some fonts are slightly cut off.
- Emoji fonts in the COLRv1 format stay without colour. Noto Color Emoji with bitmaps works.
- An input method that stops while you type can take the last few keys with it. The window goes on, and connects again when the input method is back.

On KDE with Wayland, the window has a normal title bar and all sample texts look right. Not tested on Linux: GNOME, input methods on KDE, a real pinyin engine.

On Windows Server 2025 the program is built and started in CI, on GitHub's machines. macOS is [left out of CI for now](https://github.com/BloodApps/BloodApps.github.io/issues/44), so the macOS column below holds only for a run of `blood/check.sh` on a Mac. Nobody has looked at the window on these two systems yet.

What `blood/check.sh` proves on each system, and what nobody checks automatically:

| Check | Linux | macOS | Windows |
|---|---|---|---|
| The window opens, 60 frames reach it, a text is sent | X11 and Wayland | yes | yes |
| Latin, Arabic and Chinese are in the picture, Chinese is not boxes | yes | yes | yes |
| Arabic letters are joined, right-to-left order, coloured emoji | yes | yes | no, `ui` cannot do it yet |
| Typing on the keyboard, copy and paste | X11 | no | no |
| Input methods | no, tried by hand | no | no |
| Scrolling | only in tests without a window | same | same |

## The patch

`blood/ui.sh` downloads `ui` at a fixed commit, applies `blood/ui-patch/ui.patch` and adds the files in `blood/ui-patch/files/`. Without the patch, `ui` 0.0.30 on Linux draws Arabic, Hebrew and mixed text in the wrong order and shows boxes for Chinese, Japanese, Korean, Thai and Hindi (tested). It draws colour emoji by itself. We did not try its input methods without the patch.

| Part | What it does |
|---|---|
| `br_shape.h` | Orders mixed text (FriBidi), finds a font for each character (Fontconfig), loads colour emoji |
| `br_xim.h` | Input methods on X11, through the XIM protocol and `libxcb-imdkit` |
| `text-input-unstable-v3-*` | Generated files of the Wayland protocol for input methods |
| `ui.patch` | Connects these files to `ui`, sends the Wayland requests at the right time, and keeps fast typing on X11 from losing keys |

If the headers of `libxcb-imdkit` are missing, `ui` still compiles, but without input methods on X11. `blood/ui.sh` prints a note in that case.

`libxcb-imdkit` 1.0.6 has faults of its own. It frees memory twice when it reconnects by itself, so `br_xim.h` reconnects instead. It also loses about 80 bytes for each key event, which we cannot fix from outside.

We chose a patch over a copy of `ui` (6.9 MB, 238 files) and over a fork (a second repository to look after). The price is upkeep: a new release of `ui` can break the patch, and then we have to repair it. If `ui` takes over these changes, the patch can go. Nobody has offered them yet.

## What `ui` lacks for the whole app

Mostly **read**, not tested, and read in `ui` 0.0.26. Only fractional scaling on Linux was checked again in 0.0.30. The Linux column is `ui` with our patch. "Part" means that something is there but not enough for the app.

| Feature | Linux | macOS | Windows |
|---|---|---|---|
| Arabic and mixed text | yes, tested | yes | wrong order, probably |
| Colour emoji | yes, tested | yes | no |
| Input methods | yes, tested | yes | yes |
| Bold, italic, code and links in one paragraph | no | no | no |
| Code with coloured words | no | no | no |
| Scrolling sideways, for code and tables | no | no | no |
| Tables | part | part | part |
| Selecting text across messages | no | no | no |
| Long chats | part | part | part |
| Text field with several lines, undo | part | yes | not checked |
| Dropping files into the window | no | no | no |
| Copying and pasting pictures and files | no | yes | yes |
| File dialogs, opening links and folders | no | yes | yes |
| Notifications | no | yes | no |
| Screen readers | no | yes | yes |
| Our own title bar | no | yes | part |
| Minimising and focusing the window from code | no | no | no |
| Window icon while running | no | not checked | part |
| Overlays for PC Runner | part | part | part |
| Fractional scaling | yes on Wayland, tested at 150 % in sway | yes | yes |
| Embedded browser and page preview | no | no | no |
| Playing video, creating video | no | no | no |
| Microphone | no | no | no |
| Reduced motion setting | no | no | no |
| Trash, keeping the PC awake, single instance | none found | none found | none found |

These parts are there on all three systems: menus, dialogs, tabs, tooltips, pictures, light and dark theme, and shortcuts.

The largest gaps are the embedded browser, video, and rich text that you can select. Video creation runs JavaScript that a model wrote, so it needs a browser or a JavaScript engine in any case.

What we would do next. The sizes are rough guesses in lines of code:

| Order | Work | Issue | Size |
|---|---|---|---|
| 1 | No late frames while scrolling | [#81](https://github.com/BloodApps/BloodCode/issues/81) | unknown |
| 2 | Windows: colour emoji and right-to-left text | [#82](https://github.com/BloodApps/BloodCode/issues/82) | 300 to 600 |
| 3 | Title bar on GNOME with Wayland. `ui` draws none and GNOME offers none (read). Until then, start the window with `WAYLAND_DISPLAY=` to use X11. Also check smooth scrolling on Linux, which `ui` has had since 0.0.28 | [#83](https://github.com/BloodApps/BloodCode/issues/83) | 700 to 1,400 |
| 4 | Our own line breaking: Chinese rules, right alignment, bold and links, selecting across messages. Also COLRv1 emoji and marks that are cut off | [#84](https://github.com/BloodApps/BloodCode/issues/84) | 1,700 to 3,400 |
| 5 | Screen readers on Linux | [#85](https://github.com/BloodApps/BloodCode/issues/85) | 1,500 to 2,500 |
| 6 | Text field with several lines | [#46](https://github.com/BloodApps/BloodCode/issues/46) | 300 to 600 |

## Plan for screen readers on Linux

`ui` describes every button, message and field in a tree, and macOS and Windows pass it on. On Linux that part is switched off and sends only a few signals (read). So Orca, the usual screen reader, sees nothing.

The plan is a bridge in C to AT-SPI2, the interface that screen readers use on Linux:

1. Ask the session bus for the address of the accessibility bus and connect with `libdbus-1`.
2. Keep a copy of the tree from `blood_ui_a11y_update`. Translate its 14 roles.
3. Answer questions about the app and its parts: `Application`, `Accessible`, `Component`, `Cache`.
4. Pass actions back to `ui`, such as pressing a button or moving the focus.
5. Send signals for focus, changes and new messages.
6. Add `Value`, `Text` and `EditableText`. The tree has no caret and no selection, so this also needs a change in the Blood code of `ui`.

After step 5 a screen reader can read messages and press buttons. The text field needs step 6. Look at `accesskit-c` before step 1: it could save about half of the C code, but it is one more library in Rust, and we have not checked its licence or size.

To test it without a screen: start the window in its own `dbus-run-session` with `at-spi-bus-launcher`, read the tree with `busctl`, and press Send through `Action.DoAction`. Then try Orca by hand on GNOME and KDE.

## wgpu-native

On Linux, `ui` draws through [wgpu-native](https://github.com/gfx-rs/wgpu-native), a library in Rust. macOS and Windows do not need it.

**Decision of the maintainer, 2026-12-29: `wgpu-native` may stay on Linux for now.**

Reasons:

- Our own renderer with Vulkan would take 3,000 to 4,500 lines of C, by our estimate, and work at each release of `ui` that changes the drawing.
- The licence is MIT or Apache 2.0.
- `wgpu-native` is linked into the program, so users need no extra file. It adds about 7 MB. The whole window program has 8.5 MB.
- `blood/ui.sh` pins the version and its SHA-256. That proves the file does not change. It does not prove what is inside: it is a finished binary that we do not build ourselves.

We decide again if one of these happens:

- It is too slow on a real graphics card.
- It takes too much memory, see [Speed](#speed). The documentation of `ui` says that it reserves blocks of 128 MB and 64 MB. A build of our own with one changed setting should need less. We have not tried it.
- `ui` replaces it.

All drawing goes through the functions `ui_gpu_*` in `ui_linux.h`, so another renderer can take its place later.

## Speed

Measured with `ui` 0.0.26, with 5,000 messages, half of them as long as an answer of a model, 1,200 frames of scrolling, a window of 900 × 640 and 4 CPU cores. Here the CPU did the drawing:

| Desktop | Middle | Slowest 1% start at |
|---|---|---|
| X11 (Xvfb) | 8 to 11 ms | 13 to 16 ms |
| Wayland (sway) | 19 ms | 25 ms |

60 pictures per second allow 16.7 ms for each. In sway the CPU also drew the desktop, and the measurement failed there. The program used about 180 MB of memory. `ui` keeps the shapes of texts up to 512 bytes. Our patch raises this to 2,048 bytes, because shaping long texts again for each frame took several milliseconds. A single text above that is still slow, so a long answer has to be split into paragraphs.

On real graphics (CachyOS, KDE on Wayland, screen with 240 Hz), the same measurement gave:

| Graphics | Desktop | Runs | Middle | Slowest 1% start at | Runs that passed |
|---|---|---|---|---|---|
| AMD Radeon 610M, in the processor. The window picks it by itself | Wayland | 8 | 4 to 12 ms | 9 to 25 ms | 6 |
| | XWayland | 3 | 11 ms | 12 to 20 ms | 2 |
| NVIDIA GeForce RTX 5080, driver 620.85.02 | Wayland | 8 | 4 or 21 ms | 14 or 22 ms | 4 |
| | XWayland | 3 | 4 to 10 ms | 7 to 11 ms | 3 |

So with the graphics that the window picks, the middle was always faster than 60 pictures per second, but in some runs single frames were late.

The RTX 5080 on Wayland had two states. In the first runs it only reached 48 pictures per second, and shortly after, 240. In the slow state the card ran at a low clock, and the program waited for the desktop and for the next picture buffer, not for our code. On this PC the desktop itself draws on the AMD graphics, so each picture has to be copied. That may be the cause, but we have not proven it.

The program used 71 to 139 MB of graphics memory on the AMD graphics and 213 MB on the RTX 5080. Drawing on the graphics in the processor leaves the memory of the large card to the models.

To measure on your PC:

```sh
blood/check.sh
blood/build/bin/window --measure
```

It scrolls for 1,200 frames, prints the times and closes. `frame us` is the time from one picture to the next in microseconds, `p50` is the middle and `p99` is where the slowest 1% start. The program ends with an error if `p99` is above 17,500. Frames wait for the screen, so about 16,700 is normal at 60 Hz. `work us` includes that wait.

## Open points

- On Wayland, the first key of a new keyboard got lost in one test with `wtype`. We do not know yet if the cause is `wtype`, `ui` or our patch.
- Single late frames, and the slow state of the RTX 5080 on Wayland ([#81](https://github.com/BloodApps/BloodCode/issues/81)).
- Input methods need a try on a normal GNOME or KDE desktop, with a real pinyin engine.
- In a field with mixed directions, the selection is one rectangle and can mark the wrong letters (read).
- Before we ship this program we need the licence notices of `ui`, `wgpu-native` and the Rust libraries in it, FriBidi, xcb-imdkit and the Wayland protocol.
- Blood is young. Each release can change what this page says.

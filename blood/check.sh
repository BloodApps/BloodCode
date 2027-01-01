#!/usr/bin/env bash
# Runs every check of the Blood code, the same way in CI and by hand.
# Needs Clang with lld: 19 or newer on Linux (or set BLOOD_WINDOW_CC), 16 or newer elsewhere (or set BLOOD_CC).
# The comparison with the engine needs Rust.
set -euo pipefail
cd "$(dirname "$0")"
PATH="$(./setup.sh):$PATH"
# Blood unpacks the Windows build of AWS-LC, a zip file, with `tar`. In Git Bash that is GNU tar,
# which reads no zip, so the tar of Windows itself comes first, and nothing else of its folder.
case "$(uname -s)" in
  MINGW* | MSYS*)
    wintar=$(mktemp -d)
    cp "$(cygpath -S)/tar.exe" "$wintar/"
    PATH="$wintar:$PATH" ;;
esac
# On Linux ui.sh made a wrapper that knows where wgpu-native is.
if [ -x build/cc/clang ]; then export BLOOD_CC="$PWD/build/cc/clang"; fi

# The workspace first: the checks of the single files below then reuse its results, which is much faster.
blood check
# Blood silently skips files outside the packages in `members`, unless they are named.
for file in $(find . -path ./build -prune -o -name '*.blood' ! -name package.blood ! -name workspace.blood -print); do
  blood check "${file#./}" >/dev/null || { echo "blood/${file#./} has an error or is in no package of workspace.blood" >&2; exit 1; }
done
# A package without its own `caps` gets every right. Deeper `caps` belong to a dependency.
for manifest in $(find . -path ./build -prune -o -name package.blood -print); do
  grep -q '^    caps:' "$manifest" || { echo "blood/${manifest#./} has no caps" >&2; exit 1; }
done
# Raw memory stays in one package.
if grep -rl --include='*.blood' --exclude-dir=build --exclude-dir=vulkan 'std\.Unsafe' .; then
  echo "Only blood/vulkan may use std.Unsafe" >&2; exit 1
fi
# Only our packages: ui is checked by its own project.
ours=$(sed '/^ *\/\//d' workspace.blood | tr -d '\r\n' | sed 's/.*members: *\[\([^]]*\)\].*/\1/' | tr ',' '\n' | tr -d ' "' | grep -v '^build/deps/' | tr '\n' ' ')
[ -n "$ours" ] || { echo "Cannot read our packages from workspace.blood" >&2; exit 1; }
blood lint $ours
kernels/avx512/build.sh

# The device tests of blood/sound need a sound server. With `pulseaudio` installed they get
# private, throwaway ones that no real speaker or microphone is part of.
sound=skipped
sound_dir=
sound_pids=
cleanup_sound() {
  local status=$?
  # A failed test leaves its null devices behind, which matters only on a server of your own.
  if [ "$sound" = yours ]; then
    { pactl list modules short | awk '/_name=br_/ { print $1 }' | sort -rn | while read -r module; do
      pactl unload-module "$module" || true
    done; } || true
  fi
  # SIGKILL, because a test may have left a server frozen.
  for pid in $sound_pids; do kill -9 "$pid" 2>/dev/null || true; done
  if [ -n "$sound_dir" ]; then rm -rf "$sound_dir"; fi
  if [ -n "${wintar:-}" ]; then rm -rf "$wintar"; fi
  exit "$status"
}
trap cleanup_sound EXIT
# start_sound_server NAME: a server on the socket $sound_dir/NAME/socket, its process in $!.
start_sound_server() {
  local dir="$sound_dir/$1"
  mkdir -p "$dir"
  HOME="$dir" XDG_RUNTIME_DIR="$dir" XDG_CONFIG_HOME="$dir" pulseaudio -n --daemonize=no \
    --exit-idle-time=-1 --disable-shm=yes --use-pid-file=no \
    -L "module-native-protocol-unix auth-anonymous=1 socket=$dir/socket" \
    -L module-rescue-streams -L "module-null-sink sink_name=br_$1" >"$dir/log" 2>&1 &
  sound_pids="$sound_pids $!"
  disown "$!" # no "Killed" message at the end
  for _ in $(seq 50); do
    PULSE_SERVER="unix:$dir/socket" pactl info >/dev/null 2>&1 && return
    sleep 0.1
  done
  cat "$dir/log" >&2
  echo "pulseaudio did not start" >&2
  exit 1
}
if [ "$(uname -s)" = Linux ] && command -v pactl >/dev/null; then
  if command -v pulseaudio >/dev/null; then
    sound=private
    sound_dir=$(mktemp -d)
    start_sound_server main
  elif pactl info >/dev/null 2>&1; then
    sound=yours
  fi
fi

case "$sound" in
  private) PULSE_SERVER="unix:$sound_dir/main/socket" BR_SOUND_REQUIRE=1 BR_SOUND_PRIVATE=1 blood test $ours ;;
  yours) BR_SOUND_REQUIRE=1 blood test $ours ;;
  skipped) blood test $ours ;;
esac
if [ "$sound" = private ]; then
  # One more server, for the tests that need it to themselves, the last of which kills it.
  start_sound_server kill
  PULSE_SERVER="unix:$sound_dir/kill/socket" BR_SOUND_ALONE=1 blood test sound -k "too many streams"
  PULSE_SERVER="unix:$sound_dir/kill/socket" BR_SOUND_KILL_PID="$!" blood test sound -k "frozen or killed"
fi
if [ "$(uname -s)" = Linux ]; then
  PULSE_SERVER=unix:/nonexistent blood test sound -k "no sound server"
fi
case "$sound" in
  private) echo "Sound: device tests ran against private PulseAudio servers" ;;
  yours) echo "Sound: device tests ran against your sound server; SKIPPED the default device and dead server tests (they need pulseaudio)" ;;
  skipped) echo "Sound: device tests SKIPPED (they need Linux, pactl and a sound server or pulseaudio)" ;;
esac

# Only a build compiles the C code and links, so build and run every `main`.
# `blood map` prints "// file - namespace" above each one.
programs=$(blood map '*.main' --kind fn | tr -d '\r' | sed -n 's|^// .* ||p')
[ -n "$programs" ] || { echo "No programs found in blood/" >&2; exit 1; }
case "$(uname -s)" in MINGW* | MSYS*) exe=.exe ;; *) exe= ;; esac
mkdir -p build/bin
has() { local tool; for tool in "$@"; do command -v "$tool" >/dev/null || return 1; done; }

# Ends a program that hangs, and what it started.
limited() {
  # macOS has no `timeout`.
  if ! has timeout; then perl -e 'alarm 120; exec @ARGV' "$@"; return; fi
  local code=0; timeout 120 "$@" || code=$?
  [ "$code" != 124 ] || echo "Stopped after 120 seconds: $*" >&2
  return "$code"
}
# Types, pastes and copies in the window like a person. Runs in its own X11 desktop.
type_and_paste() {
  "$1" --expect "abc مرحبا" & local window=$! id
  # Only a window that is on the screen can take the focus: without --onlyvisible, xdotool may
  # find it a moment earlier and windowfocus fails with BadMatch.
  id=$(xdotool search --sync --onlyvisible --name '^BloodCode$' | head -n 1)
  xdotool windowfocus --sync "$id" type "abc "
  printf مرحبا | xclip -selection clipboard
  xdotool key ctrl+v ctrl+a ctrl+c
  sleep 1
  local copied; copied=$(xclip -o -selection clipboard)
  [ "$copied" = "abc مرحبا" ] || { echo "Copying and pasting in the window gave: $copied" >&2; kill "$window"; return 1; }
  xdotool key Return
  wait "$window"
}
# Runs the window in its own X11 and its own Wayland desktop that nobody sees.
on_both_desktops() {
  echo "X11:"
  WAYLAND_DISPLAY= limited xvfb-run -a -s "-screen 0 1280x800x24" "$1" --check
  WAYLAND_DISPLAY= limited xvfb-run -a -s "-screen 0 1280x800x24" bash -euo pipefail -c "$(declare -f type_and_paste); type_and_paste \"\$1\"" bash "$1"
  echo "Wayland:"
  local run code=0; run=$(mktemp -d)
  XDG_RUNTIME_DIR="$run" weston --backend=headless --socket=bloodcode --idle-time=0 >"$run/log" 2>&1 & local weston=$!
  for _ in $(seq 50); do [ -S "$run/bloodcode" ] && break; sleep 0.1; done
  DISPLAY= XDG_RUNTIME_DIR="$run" WAYLAND_DISPLAY=bloodcode limited "$1" --check || { code=$?; cat "$run/log" >&2; }
  kill "$weston" 2>/dev/null || true; wait "$weston" 2>/dev/null || true; rm -rf "$run"
  return "$code"
}
for program in $programs; do
  out="build/bin/$program$exe"
  blood build "$program.main" -o "$out"
  if [ "$program" != window ]; then limited "$out" </dev/null
  elif has xvfb-run weston xdotool xclip; then on_both_desktops "$out"
  elif [ "$(uname -s)" = Linux ] && [ -n "${CI:-}" -o -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then echo "Cannot test the window: install xvfb, weston, xdotool and xclip, or run this on a desktop" >&2; exit 1
  else limited "$out" --check; fi
done
# The same program must start on a CPU without AVX-512. `qemu-user` can pretend to be one.
if [ "$(uname -s)" = Linux ]; then
  if command -v qemu-x86_64 >/dev/null; then qemu-x86_64 -cpu Haswell build/bin/kernels.bench
  else echo "Skipped the run without AVX-512, because qemu-x86_64 is not installed"; fi
fi
./compare-files.sh

rust="${BLOOD_RUST_ENGINE:-$PWD/../engine/target/debug/blood-engine$exe}"
if [ -n "${BLOOD_RUST_ENGINE:-}" ] || [ -f "$rust" ]; then
  # A folder that does not exist, so that models on this PC change nothing.
  BLOOD_MODELS=no-models "build/bin/engine.compare$exe" "$rust" "$PWD/build/bin/engine$exe"
elif [ -n "${CI:-}" ]; then
  echo "BLOOD_RUST_ENGINE is not set" >&2; exit 1
else
  echo "Skipped the comparison with the Rust engine: build it with cargo build in engine/, or set BLOOD_RUST_ENGINE"
fi
echo "All Blood checks passed"

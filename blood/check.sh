#!/usr/bin/env bash
# Runs every check of the Blood code, the same way in CI and by hand.
# Tests and programs need Clang 16 or newer with lld. Blood finds it itself, or set BLOOD_CC.
# The comparison with the engine needs Rust.
set -euo pipefail
cd "$(dirname "$0")"
PATH="$(./setup.sh):$PATH"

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
blood check
blood lint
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
  private) PULSE_SERVER="unix:$sound_dir/main/socket" BR_SOUND_REQUIRE=1 BR_SOUND_PRIVATE=1 blood test ;;
  yours) BR_SOUND_REQUIRE=1 blood test ;;
  skipped) blood test ;;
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
for program in $programs; do
  blood build "$program.main" -o "build/bin/$program$exe"
  "build/bin/$program$exe" </dev/null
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

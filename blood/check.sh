#!/usr/bin/env bash
# Runs every check of the Blood code, the same way in CI and by hand.
# Needs Clang with lld: 19 or newer on Linux (or set BLOOD_WINDOW_CC), 16 or newer elsewhere (or set BLOOD_CC).
set -euo pipefail
cd "$(dirname "$0")"
PATH="$(./setup.sh):$PATH"
# On Linux ui.sh made a wrapper that knows where wgpu-native is.
if [ -x build/cc/clang ]; then export BLOOD_CC="$PWD/build/cc/clang"; fi

# Blood silently skips files outside the packages in `members`, unless they are named.
for file in $(find . -path ./build -prune -o -name '*.blood' ! -name package.blood ! -name workspace.blood -print); do
  blood check "${file#./}" >/dev/null || { echo "blood/${file#./} has an error or is in no package of workspace.blood" >&2; exit 1; }
done
# A package without its own `caps` gets every right. Deeper `caps` belong to a dependency.
for manifest in $(find . -path ./build -prune -o -name package.blood -print); do
  grep -q '^    caps:' "$manifest" || { echo "blood/${manifest#./} has no caps" >&2; exit 1; }
done
blood check
# Only our packages: ui is checked by its own project.
ours=$(sed -n 's/.*members: \["\(.*\)",$/\1/p' workspace.blood | sed 's/", "/ /g')
[ -n "$ours" ] || { echo "Cannot read our packages from workspace.blood" >&2; exit 1; }
blood lint $ours
blood test $ours

# Only a build compiles the C code and links, so build and run every `main`.
# `blood map` prints "// file - namespace" above each one.
programs=$(blood map '*.main' --kind fn | tr -d '\r' | sed -n 's|^// .* ||p')
[ -n "$programs" ] || { echo "No programs found in blood/" >&2; exit 1; }
case "$(uname -s)" in MINGW* | MSYS*) exe=.exe ;; *) exe= ;; esac
mkdir -p build/bin

# Ends a program that hangs. macOS has no `timeout`.
limited() {
  "$@" & local pid=$!
  ( for _ in $(seq 120); do sleep 1; kill -0 "$pid" 2>/dev/null || exit 0; done
    echo "Stopped after 120 seconds: $*" >&2; kill "$pid" ) &
  local code=0; wait "$pid" || code=$?
  return "$code"
}
# Runs a program in its own X11 and its own Wayland desktop that nobody sees.
on_both_desktops() {
  echo "X11:"
  WAYLAND_DISPLAY= limited xvfb-run -a -s "-screen 0 1280x800x24" "$@"
  echo "Wayland:"
  local run; run=$(mktemp -d)
  XDG_RUNTIME_DIR="$run" weston --backend=headless --socket=bloodrunner --idle-time=0 >"$run/log" 2>&1 & local weston=$!
  local code=0 i
  for i in $(seq 50); do [ -S "$run/bloodrunner" ] && break; sleep 0.1; done
  DISPLAY= XDG_RUNTIME_DIR="$run" WAYLAND_DISPLAY=bloodrunner limited "$@" || code=$?
  kill "$weston"; wait "$weston" 2>/dev/null || true; rm -rf "$run"
  return "$code"
}
for program in $programs; do
  out="build/bin/$program$exe"
  blood build "$program.main" -o "$out"
  if [ "$program" != window ]; then limited "$out"
  elif command -v xvfb-run >/dev/null && command -v weston >/dev/null; then on_both_desktops "$out" --check
  elif [ "$(uname -s)" = Linux ] && [ -z "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then echo "Cannot test the window: install xvfb and weston, or run this on a desktop" >&2; exit 1
  else limited "$out" --check; fi
done
echo "All Blood checks passed"

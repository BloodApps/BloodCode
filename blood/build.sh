#!/usr/bin/env bash
# Builds one Blood program with the pinned compiler.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
COMMIT=3ceccbd2d0a57d43bf6d45a197fdc90d553eddf2
SEED_SHA256=ad7067b6cb3024abcdb5f7c6b1dd121839690b82f2645e1a1051a260145ca822
RUNTIME_SHA256=b46bfbc68f268cec4dd4fd26ea4fe9772cf435adc4cfe4d52c75d0a9ffe91ae0

die() { echo "$*" >&2; exit 1; }
usage() { die "Usage: blood/build.sh [-o OUTPUT] MAIN.blood [linker arguments, e.g. -lz]"; }

out=
if [ "${1:-}" = -o ]; then
  [ $# -ge 2 ] && [ -n "$2" ] || usage
  out=$2
  shift 2
fi
case "${1:-}" in ''|-*) usage ;; esac
main=$1
shift
# A second -o would reach the linker and move the program away.
for arg in "$@"; do case "$arg" in -o*) usage ;; esac; done

[ "$(uname -s)" = Linux ] && [ "$(uname -m)" = x86_64 ] || die "Run this on x86_64 Linux."
[ -f "$main" ] || die "Input file not found: $main"
command -v opt-18 >/dev/null || die "opt-18 not found: install the package llvm-18"
command -v llc-18 >/dev/null || die "llc-18 not found: install the package llvm-18"
command -v clang-18 >/dev/null || die "clang-18 not found: install the package clang-18"

compiler="$ROOT/build/compiler-$COMMIT"
mkdir -p "$compiler"
if [ -z "$out" ]; then
  mkdir -p "$ROOT/build/bin"
  out="$ROOT/build/bin/$(basename "$main" .blood)"
fi
work="$(mktemp -d "$ROOT/build/tmp.XXXXXX")"
trap 'rm -rf "$work"' EXIT

check() { echo "$2  $1" | sha256sum -c --status -; }
fetch() {
  local file="$compiler/$1" sum=$2
  if [ -e "$file" ]; then
    check "$file" "$sum" || die "Wrong checksum, delete the file and try again: $file"
    return
  fi
  command -v curl >/dev/null || die "curl not found: install the package curl"
  echo "Downloading $1"
  curl -fsSL --retry 3 -o "$work/$1" "https://raw.githubusercontent.com/jkindrix/blood/$COMMIT/bootstrap/$1" || die "Download failed: $1"
  check "$work/$1" "$sum" || die "Download failed its checksum: $1"
  # Before the move, so that a parallel build never sees a seed it cannot run.
  [ "$1" != seed ] || chmod +x "$work/$1"
  mv -f "$work/$1" "$file"
}
fetch seed "$SEED_SHA256"
fetch libblood_runtime_blood.a "$RUNTIME_SHA256"
runtime="$compiler/libblood_runtime_blood.a"

# The compiler reads BLOOD_* variables and ~/.blood, so it gets a clean environment.
# Its cache hides warnings on a second build, hence --no-cache.
# It reports type errors in imported modules only as warnings, so every warning is an error.
# It runs mkdir -p $HOME/.blood/cache without quotes, so it gets HOME=. inside $work.
case "$main" in /*) source=$main ;; *) source=$PWD/$main ;; esac
if ! (cd "$work" && env -i PATH="$PATH" HOME=. BLOOD_RUST_RUNTIME="$runtime" \
  "$compiler/seed" build --emit llvm-ir --no-cache --build-dir blood -o main.ll "$source") >"$work/log" 2>&1 ||
  grep -q '^warning' "$work/log"; then
  cat "$work/log" >&2
  die "Build failed: $main"
fi

# strip: the compiler writes broken debug information, which can make opt abort.
opt-18 '-passes=strip,default<O3>' "$work/main.ll" -o "$work/main.bc"
llc-18 -O3 -filetype=obj -relocation-model=pic "$work/main.bc" -o "$work/main.o"
# muldefs: the program and the runtime define some of the same symbols.
# -rdynamic: dlsym must find Blood functions that are used as C callbacks.
clang-18 "$work/main.o" "$runtime" -Wl,-z,muldefs -rdynamic -pie -o "$work/main" -lm -ldl -lpthread "$@"
mv -fT "$work/main" "$out"
echo "Done: $out"

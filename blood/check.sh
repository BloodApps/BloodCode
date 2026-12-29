#!/usr/bin/env bash
# Runs every check of the Blood code, the same way in CI and by hand.
# Tests and programs need Clang 16 or newer with lld. Blood finds it itself, or set BLOOD_CC.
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
blood check
blood lint
kernels/avx512/build.sh
blood test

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

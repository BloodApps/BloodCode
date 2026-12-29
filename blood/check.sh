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
  "build/bin/$program$exe"
done
# The same program must start on a CPU without AVX-512. `qemu-user` can pretend to be one.
if [ "$(uname -s)" = Linux ] && command -v qemu-x86_64 >/dev/null; then qemu-x86_64 -cpu Haswell build/bin/kernels.bench; fi
echo "All Blood checks passed"

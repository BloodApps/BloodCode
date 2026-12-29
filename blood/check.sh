#!/usr/bin/env bash
# Runs every check of the Blood code, the same way in CI and by hand.
# Tests and programs need Clang 16 or newer with lld. Blood finds it itself, or set BLOOD_CC.
set -euo pipefail
cd "$(dirname "$0")"
PATH="$(./setup.sh):$PATH"

# Blood silently skips a package that is missing in `members`, unless it is named,
# and gives a package without `caps` every right.
for manifest in $(find . -path ./build -prune -o -name package.blood -print); do
  package="${manifest%/package.blood}"
  blood check "${package#./}"
  grep -q '^ *caps:' "$manifest" || { echo "blood/${manifest#./} has no caps" >&2; exit 1; }
done
blood check
blood lint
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
echo "All Blood checks passed"

#!/usr/bin/env bash
# Compiles the kernels once more, for CPUs with AVX-512, into the library that the package `kernels` links.
# Run it before `blood build` or `blood test` of anything that uses the kernels. `blood` must be on the PATH.
#
# Clang's name for the CPU and the check at run time belong together:
# `cascadelake` is AVX-512 with F, CD, BW, DQ, VL and VNNI, and `std.cpu.has_avx512_vnni()` asks for just these.
# What else Clang allows for this CPU (AES, PKU and others) it never uses on its own.
# A CPU with only some of them, like Skylake-X without VNNI, uses the AVX2 kernels, as does every other CPU.
#
# Only Linux has the library. On Windows Blood cannot build one yet, so the AVX2 kernels run on every CPU there.
set -euo pipefail
[ "$(uname -s)" = Linux ] || exit 0
cd "$(dirname "$0")/../.."
mkdir -p kernels/lib
BLOOD_CPU=cascadelake blood build kernels.avx512 --emit staticlib --rt-prefix br_avx512 -o "$PWD/kernels/lib/libbr_kernels_avx512.a"

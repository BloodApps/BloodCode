#!/usr/bin/env bash
# Runs shaders of the engine in Rust and in Blood and compares the output bit by bit, the same way
# in CI and by hand. Needs a Vulkan driver, Rust, and BLOOD_GLSLANG with the full path of glslang.
set -euo pipefail
cd "$(dirname "$0")"
[ -x "${BLOOD_GLSLANG:-}" ] || { echo "Set BLOOD_GLSLANG to the full path of glslang 16.6.0" >&2; exit 1; }
PATH="$(BLOOD_NO_WINDOW=1 ./setup.sh):$PATH"

# Nothing of an earlier run may be left if Rust fails.
folder=build/compare
rm -rf "$folder"
mkdir -p "$folder" build/bin
cargo run --quiet --locked --manifest-path compare/reference/Cargo.toml -- "$folder"
blood build compare.main -o build/bin/compare
build/bin/compare "$folder"
echo "Blood and Rust agree"

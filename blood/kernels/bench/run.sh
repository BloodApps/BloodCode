#!/usr/bin/env bash
# Compares the speed of the Blood kernels with the Rust ones: blood/kernels/bench/run.sh [rounds]
# Both take turns, and the best time counts, so that other work on the machine disturbs little.
set -euo pipefail
cd "$(dirname "$0")/../.."
PATH="$(./setup.sh):$PATH"
kernels/avx512/build.sh
mkdir -p build/bin
blood build kernels.bench.main -o build/bin/kernels.bench
cargo build --release --locked --manifest-path golden/Cargo.toml

for ((i = 0; i < ${1:-8}; i++)); do
  golden/target/release/golden bench | sed 's/^/rust /'
  build/bin/kernels.bench kernels | sed 's/^/blood /'
  for threads in 1 2 4; do BLOOD_THREADS=$threads build/bin/kernels.bench products | sed 's/^/blood /'; done
done | awk '
  { key = $1 " " $2; if (!(key in best) || $3 + 0 < best[key] + 0) best[key] = $3 }
  $1 == "rust" && !seen[$2]++ { names[++count] = $2 }
  function column(key) { return key in best ? sprintf("%12.1f %4.0f %%", best[key], 100 * rust / best[key]) : sprintf("%19s", "") }
  END {
    printf "%-24s %12s %12s %6s %12s\n", "ns for each vector", "Rust", "Blood AVX2", "", "Blood AVX-512"
    for (i = 1; i <= count; i++) {
      name = names[i]; rust = best["rust " name]; wide = name; sub("/", "_avx512/", wide)
      printf "%-24s %12.1f %s %s\n", name, rust, column("blood " name), column("blood " wide)
    }
  }'

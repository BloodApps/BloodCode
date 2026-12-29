#!/usr/bin/env bash
# Runs the Rust code of the engine and the Blood code on the same files. Both must print the same.
# blood/check.sh calls this. By hand it needs Rust, and `blood` in the PATH.
set -euo pipefail
cd "$(dirname "$0")"

case "$(uname -s)" in MINGW* | MSYS*) exe=.exe ;; *) exe= ;; esac
mkdir -p build/bin build/vocab
sed -n '/^fn is_mark/,/^}/p; /^pub fn unicode_category/,/^}/p' ../engine/src/posix.rs > build/category.rs
rustc --edition 2021 -O compare_files/reference/main.rs -o "build/bin/reference$exe"
blood build compare_files.main -o "build/bin/compare_files$exe"

# Files with only the vocabulary of a real model, from this commit of llama.cpp.
commit=4855beff56b2e741b77ff71b808f42189af8df03
while read -r sha256 name; do
  file="build/vocab/$name"
  if [ ! -f "$file" ]; then
    curl -fsSL --retry 3 -o "$file.new" "https://raw.githubusercontent.com/ggml-org/llama.cpp/$commit/models/$name"
    if command -v sha256sum >/dev/null; then sum=$(sha256sum < "$file.new"); else sum=$(shasum -a 256 < "$file.new"); fi
    [ "${sum%% *}" = "$sha256" ] || { echo "$name does not match its checksum in blood/compare-files.sh" >&2; exit 1; }
    mv "$file.new" "$file"
  fi
  echo "../vocab/$name"
done > build/vocab.txt <<'FILES'
63ed952ff338996cf0bdf24a7b10015124273f75c6dc9bb427356aa3f67ec62c ggml-vocab-qwen35.gguf
97272e430d53bc7688f52d5e0ad8ea8f163ede9f1bbd1694feaa504797d5d96e ggml-vocab-llama-bpe.gguf
58b1ba0b57f3b4d7c468ba4ffd91ad85190346a3d7ad7e71d1cabaae8a14bb65 ggml-vocab-gemma-4.gguf
16c3724582d59aa8bf84711894e833f916ee46a31d80e21312759c48bf8d0e69 ggml-vocab-llama-spm.gguf
FILES

rm -rf build/compare_files
"build/bin/reference$exe" make build/compare_files
cd build/compare_files

# compare COMMAND LIST: both programs know the command and get a file with one path per line, or for
# `characters` one splitting rule per line.
compare() {
  for program in reference compare_files; do
    if ! "../bin/$program$exe" "$1" "$2" > "../$program.txt"; then
      echo "$program $1 crashed. The last file it finished: $(grep -a '^== ' "../$program.txt" | tail -n 1)" >&2
      exit 1
    fi
  done
  if ! cmp -s ../reference.txt ../compare_files.txt; then
    echo "$1 differs. - is Rust, + is Blood:" >&2
    diff -a -U 3 ../reference.txt ../compare_files.txt | cut -c 1-300 | head -n 40 >&2 || true
    exit 1
  fi
  echo "Rust and Blood agree: $1, $(grep -c '' "$2") entries of $2"
}

for command in dump describe check; do
  compare "$command" list.txt
  compare "$command" ../vocab.txt
done
# Both sides must know the same characters, or this only compares two versions of Unicode.
unicode=$(sed -n 's/.* for Unicode \([0-9.]*[0-9]\)\..*/\1/p' ../../tokenizer/letter_cases.blood)
rust_unicode=$("../bin/reference$exe" unicode | tr -d '\r')
if [ "$unicode" = "$rust_unicode" ]; then
  compare characters rules.txt
else
  echo "Skipped the comparison of all characters: Blood has Unicode $unicode, this Rust has $rust_unicode"
fi
compare tokens vocabularies.txt
compare tokens ../vocab.txt

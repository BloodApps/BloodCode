#!/usr/bin/env bash
# Builds and runs the programs in blood/tests and compares their output.
# Files in a test folder:
#   main.blood       the program; it runs inside the test folder
#   expected.txt     its exact stdout
#   exit             its exit code, if not 0
#   link             extra linker arguments
#   build-error.txt  instead of expected.txt: the build must fail and print this text
set -euo pipefail
ROOT="$(cd "$(dirname "$0")" && pwd)"
BUILD_SECONDS=600
RUN_SECONDS=30

mkdir -p "$ROOT/build"
work="$(mktemp -d "$ROOT/build/tmp.XXXXXX")"
trap 'rm -rf "$work"' EXIT
trap 'exit 130' INT

# Prints why the test failed and returns 1.
run_test() {
  local dir="$ROOT/tests/$1" want=0 code=0 link=() text
  [ -n "$1" ] && [ -d "$dir" ] || { echo "no such test"; return 1; }
  [ -f "$dir/main.blood" ] || { echo "main.blood is missing"; return 1; }
  if [ -f "$dir/build-error.txt" ]; then
    [ ! -e "$dir/expected.txt" ] && [ ! -e "$dir/exit" ] || { echo "build-error.txt does not go with expected.txt or exit"; return 1; }
    text=$(cat "$dir/build-error.txt")
    [ -n "$text" ] || { echo "build-error.txt is empty"; return 1; }
  else
    [ -f "$dir/expected.txt" ] || { echo "expected.txt or build-error.txt is missing"; return 1; }
  fi
  if [ -e "$dir/exit" ]; then
    want=$(cat "$dir/exit")
    [[ $want =~ ^(0|[1-9][0-9]{0,2})$ ]] || { echo "exit must hold one number"; return 1; }
  fi
  if [ -e "$dir/link" ]; then read -r -d '' -a link <"$dir/link" || true; fi

  rm -f "$work/program"
  (cd "$dir" && exec timeout -k 5 "$BUILD_SECONDS" "$ROOT/build.sh" -o "$work/program" main.blood ${link[@]+"${link[@]}"}) >"$work/build" 2>&1 </dev/null || code=$?
  if [ -f "$dir/build-error.txt" ]; then
    [ "$code" -ne 0 ] || { echo "the build should fail, but it worked"; return 1; }
    [[ $(cat "$work/build") == *"$text"* ]] || { echo "the build failed without the text in build-error.txt"; cat "$work/build"; return 1; }
    return 0
  fi
  [ "$code" -eq 0 ] || { echo "build failed (exit code $code)"; cat "$work/build"; return 1; }

  # The braces also catch what bash itself prints about a crash.
  { (cd "$dir" && exec timeout -k 5 "$RUN_SECONDS" "$work/program") >"$work/stdout" </dev/null || code=$?; } 2>"$work/stderr"
  # timeout gives 124, or 137 when it had to use SIGKILL.
  if [ "$code" -eq 124 ] || [ "$code" -eq 137 ]; then
    echo "stopped after $RUN_SECONDS seconds (exit code $code)"
  elif [ "$code" -eq "$want" ] && cmp -s "$dir/expected.txt" "$work/stdout"; then
    return 0
  else
    [ "$code" -eq "$want" ] || echo "exit code $code, expected $want"
    diff -a -u --label expected --label actual "$dir/expected.txt" "$work/stdout" || true
  fi
  if [ -s "$work/stderr" ]; then echo "stderr:"; cat "$work/stderr"; fi
  return 1
}

if [ $# -eq 0 ]; then
  for dir in "$ROOT"/tests/*/; do
    [ -d "$dir" ] || { echo "No tests in $ROOT/tests" >&2; exit 1; }
    set -- "$@" "$(basename "$dir")"
  done
fi

failed=0
for name in "$@"; do
  if run_test "$name" >"$work/report"; then
    echo "ok   $name"
  else
    failed=$((failed + 1))
    echo "FAIL $name"
    sed 's/^/     /' "$work/report"
  fi
done
echo "$(($# - failed)) passed, $failed failed"
[ "$failed" -eq 0 ]

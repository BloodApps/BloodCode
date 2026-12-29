#!/bin/sh
# BloodRunner launcher: without words it opens the app, with words it is the terminal command.
self="$0"
while [ -L "$self" ]; do
  to="$(readlink "$self")"
  case "$to" in /*) self="$to" ;; *) self="$(dirname "$self")/$to" ;; esac
done
contents="$(cd "$(dirname "$self")/../.." && pwd -P)"
[ $# -gt 0 ] || exec open "$(dirname "$contents")"
export ELECTRON_RUN_AS_NODE=1
exec "$contents/MacOS/BloodRunner" "$contents/Resources/app/dist/main/cli.js" "$@"

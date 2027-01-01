#!/bin/bash
set -u
printf '\n  Uninstalling BloodCode...\n'
say() { printf '  %s\n' "$*"; }

# The app was called BloodRunner. What an install under that name left goes too.
data="$HOME/Library/Application Support/BloodCode"
olddata="$HOME/Library/Application Support/BloodRunner"
[ -e "$data" ] || data="$olddata"
models="$data/models"
app="${BLOOD_INSTALL_DIR:-/Applications/BloodCode.app}"
[ -e "$app" ] || [ -n "${BLOOD_INSTALL_DIR:-}" ] || app="$HOME/Applications/BloodCode.app"

is_app() { [ -d "$1" ] && [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$1/Contents/Info.plist" 2>/dev/null)" = io.github.bloodapps.bloodrunner ]; }
ours() {
  [ -f "$1/manifest.json" ] && grep -q '"repo"' "$1/manifest.json" && grep -q '"revision"' "$1/manifest.json" && grep -q '"sha256"' "$1/manifest.json"
}
unfinished() {
  for p in "$1"/*.part.sums "$1"/*.part.sha; do [ -f "$p" ] && return 0; done
  return 1
}
names() {
  ours "$1" && grep -o '"file": *"[^"/]*"' "$1/manifest.json" | sed 's/^"file": *"//; s/"$//'
  for p in "$1"/*.part.sums "$1"/*.part.sha; do
    [ -f "$p" ] && basename "${p%.part.*}"
  done
}
clear_model() {
  list="$(names "$1")"
  ours "$1" && rm -f "$1/manifest.json" "$1/manifest.json.tmp" "$1/manifest.json.new"
  printf '%s\n' "$list" | while IFS= read -r n; do
    case "$n" in ''|.|..) continue ;; esac
    for e in '' .sums .sha .part .part.sums .part.sha; do rm -f "$1/$n$e"; done
    [ "$n" = drafter.bin ] && rm -f "$1"/dense/* 2>/dev/null
  done
  for p in "$1"/start-*.bin "$1"/start-*.new "$1"/start-*.tmp; do
    n="${p##*/start-}"
    case "${n%.*}" in *[!0-9a-f]*|'') ;; *) rm -f "$p" ;; esac
  done
  for n in expert-usage opening; do rm -f "$1/$n.bin" "$1/$n.new" "$1/$n.tmp"; done
  tidy "$1/dense"
  tidy "$1"
  tidy "$(dirname "$1")"
}
tidy() {
  [ -d "$1" ] || return 0
  [ "$(ls -A "$1" 2>/dev/null)" = .DS_Store ] && rm -f "$1/.DS_Store"
  rmdir "$1" 2>/dev/null
  return 0
}
model_dirs() {
  [ -d "$1" ] || return 0
  find "$1" -mindepth 2 -maxdepth 2 -type d 2>/dev/null | while IFS= read -r f; do
    if ours "$f" || unfinished "$f"; then printf '%s\n' "$f"; fi
  done
}

custom=""
if [ -f "$data/settings.json" ]; then
  custom="$(plutil -extract modelsDir raw -o - "$data/settings.json" 2>/dev/null)" || custom=""
  case "$custom" in /*) ;; *) custom="" ;; esac
fi
# A stored folder under the old name may have moved since.
case "$custom" in
  */BloodRunner/*) [ -d "$custom" ] || custom="${custom%%/BloodRunner/*}/BloodCode/${custom#*/BloodRunner/}" ;;
esac
[ "$custom" = "$models" ] && custom=""

for l in /opt/homebrew/bin/bloodcode /usr/local/bin/bloodcode "$HOME/.local/bin/bloodcode"; do
  if [ -L "$l" ] && [ "$(readlink "$l")" = "$app/Contents/Resources/bin/bloodcode" ]; then rm -f "$l" 2>/dev/null || say "Could not remove $l."; fi
done

for l in /opt/homebrew/bin/bloodrunner /usr/local/bin/bloodrunner "$HOME/.local/bin/bloodrunner"; do
  if [ -L "$l" ]; then case "$(readlink "$l")" in *.app/Contents/Resources/bin/bloodrunner) rm -f "$l" 2>/dev/null || say "Could not remove $l." ;; esac; fi
done
for old in /Applications/BloodRunner.app "$HOME/Applications/BloodRunner.app"; do
  if [ "$old" != "$app" ] && is_app "$old"; then rm -rf "$old" 2>/dev/null || say "Could not remove $old. Drag it to the Trash."; fi
done

if is_app "$app"; then
  if pgrep -f "$app/Contents/" >/dev/null 2>&1; then
    say 'Closing BloodCode...'
    pkill -f "$app/Contents/" 2>/dev/null
    sleep 2
    pkill -9 -f "$app/Contents/" 2>/dev/null
  fi
  rm -rf "$app" 2>/dev/null
  if [ -e "$app" ]; then say "Could not remove $app. Drag it to the Trash."; else say "Removed $app"; fi
elif [ -e "$app" ]; then
  say "$app is not BloodCode, so it was left alone."
fi

oldmodels=""
[ "$olddata" != "$data" ] && oldmodels="$olddata/models"
loaded="$(model_dirs "$models"; [ -n "$oldmodels" ] && model_dirs "$oldmodels"; [ -n "$custom" ] && model_dirs "$custom")"
found=""
{ [ -e "$data" ] || [ -n "$loaded" ]; } && found=1
if [ -n "$found" ]; then
  printf '\n  Your downloaded models, chats and settings are still on this Mac:\n'
  [ -e "$data" ] && say "  $data"
  [ "$olddata" != "$data" ] && [ -e "$olddata" ] && say "  $olddata"
  printf '%s\n' "$loaded" | while IFS= read -r t; do [ -n "$t" ] && say "  $t"; done
  [ -n "$custom" ] && say "Other files in $custom are kept."
fi
answer=n
if [ -n "$found" ] && ( exec </dev/tty ) 2>/dev/null; then
  printf '  Delete them too? This cannot be undone. [y/N] ' >/dev/tty
  read -r answer </dev/tty || answer=n
fi
case "$answer" in
  y|Y|yes|YES)
    printf '%s\n' "$loaded" | while IFS= read -r t; do [ -n "$t" ] && clear_model "$t"; done
    tidy "$models"
    for d in "$data" "$olddata"; do
      [ -d "$d" ] || continue
      find "$d" -mindepth 1 -maxdepth 1 ! -name models -exec rm -rf {} +
      tidy "$d/models"
      tidy "$d"
    done
    rm -f "$HOME/Library/Application Support/bloodrunner-panic.json" "$HOME/Library/Preferences/io.github.bloodapps.bloodrunner.plist"
    rm -rf "$HOME/Library/Caches/io.github.bloodapps.bloodrunner" "$HOME/Library/Saved Application State/io.github.bloodapps.bloodrunner.savedState" "$HOME/Library/HTTPStorages/io.github.bloodapps.bloodrunner"
    say 'Deleted models, chats and settings.'
    [ -d "$models" ] && say "Files that are not from BloodCode were kept in $models" ;;
  *) [ -n "$found" ] && say 'Kept them. Reinstalling picks them up again.' ;;
esac
say 'BloodCode was removed.'
echo

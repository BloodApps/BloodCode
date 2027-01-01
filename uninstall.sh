#!/bin/sh
set -u
printf '\n  Uninstalling BloodCode...\n'
say() { printf '  %s\n' "$*"; }

share="${XDG_DATA_HOME:-$HOME/.local/share}"
dir="${BLOOD_INSTALL_DIR:-$share/BloodCode/app}"
if [ -x "$dir/bloodcode" ] && [ -d "$dir/resources/app" ]; then
  for p in $(pgrep -f "$dir/" 2>/dev/null); do [ "$p" = "$$" ] || [ "$p" = "$PPID" ] || kill "$p" 2>/dev/null; done
  sleep 1
  rm -rf "$dir"
elif [ -e "$dir" ]; then
  say "$dir is not a BloodCode install, so it was left alone."
fi
rm -f "$HOME/.local/bin/bloodcode" "$share/applications/bloodcode.desktop" "$share/icons/hicolor/256x256/apps/bloodcode.png"
desk="$(xdg-user-dir DESKTOP 2>/dev/null || echo "$HOME/Desktop")"
rm -f "$desk/bloodcode.desktop"
command -v update-desktop-database >/dev/null 2>&1 && update-desktop-database "$share/applications" >/dev/null 2>&1
if [ -f /etc/apparmor.d/bloodcode ]; then
  say 'Removing the AppArmor rule (needs sudo)...'
  sudo sh -c 'apparmor_parser -R /etc/apparmor.d/bloodcode 2>/dev/null; rm -f /etc/apparmor.d/bloodcode' || say 'Could not remove /etc/apparmor.d/bloodcode; delete it with sudo if you like.'
fi
# The app was called BloodRunner. What an install under that name left goes too.
old="$share/BloodRunner/app"
if [ -x "$old/bloodrunner" ] && [ -d "$old/resources/app" ]; then
  for p in $(pgrep -f "$old/" 2>/dev/null); do [ "$p" = "$$" ] || [ "$p" = "$PPID" ] || kill "$p" 2>/dev/null; done
  [ -e "$old/models" ] || rm -rf "$old"
fi
if [ -f "$HOME/.local/bin/bloodrunner" ] && grep -q '^# BloodRunner launcher' "$HOME/.local/bin/bloodrunner"; then
  rm -f "$HOME/.local/bin/bloodrunner" "$share/applications/bloodrunner.desktop" "$share/icons/hicolor/256x256/apps/bloodrunner.png" "$desk/bloodrunner.desktop"
fi
config="${XDG_CONFIG_HOME:-$HOME/.config}"
data="$config/BloodCode"
[ -f "$data/settings.json" ] || data="$config/BloodRunner"
targets="$config/BloodCode
$share/BloodCode
$config/BloodRunner
$share/BloodRunner"

ours() {
  [ -f "$1/manifest.json" ] && grep -q '"repo"' "$1/manifest.json" && grep -q '"revision"' "$1/manifest.json" && grep -q '"sha256"' "$1/manifest.json"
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
  rmdir "$1/dense" 2>/dev/null
  rmdir "$1" 2>/dev/null
  rmdir "$(dirname "$1")" 2>/dev/null
}

custom=""
if [ -f "$data/settings.json" ]; then
  custom="$(sed -n 's/.*"modelsDir": *"\([^"]*\)".*/\1/p' "$data/settings.json" | head -1)"
fi
# A stored folder under the old name may have moved since.
case "$custom" in
  */BloodRunner/*) [ -d "$custom" ] || custom="${custom%%/BloodRunner/*}/BloodCode/${custom#*/BloodRunner/}" ;;
esac
loaded=""
if [ -n "$custom" ] && [ -d "$custom" ]; then
  loaded="$(find "$custom" -mindepth 2 -maxdepth 2 -type d 2>/dev/null | while IFS= read -r f; do
    if ours "$f"; then
      printf '%s\n' "$f"
      continue
    fi
    for p in "$f"/*.part.sums "$f"/*.part.sha; do
      if [ -f "$p" ]; then
        printf '%s\n' "$f"
        break
      fi
    done
  done)"
fi
shown="$targets"
[ -n "$loaded" ] && shown="$targets
$loaded"

found=""
echo "$shown" | while IFS= read -r t; do [ -n "$t" ] && [ -e "$t" ] && exit 1; done || found=1
if [ -n "$found" ]; then
  printf '\n  Your downloaded models, chats and settings are still on this computer:\n'
  echo "$shown" | while IFS= read -r t; do [ -n "$t" ] && [ -e "$t" ] && say "  $t"; done
  [ -n "$loaded" ] && say "Other files in $custom are kept."
fi
answer=n
if [ -n "$found" ] && ( exec </dev/tty ) 2>/dev/null; then
  printf '  Delete them too? This cannot be undone. [y/N] ' >/dev/tty
  read -r answer </dev/tty || answer=n
fi
case "$answer" in
  y|Y|yes|YES)
    echo "$targets" | while IFS= read -r t; do [ -n "$t" ] && [ -e "$t" ] && rm -rf "$t"; done
    echo "$loaded" | while IFS= read -r t; do [ -n "$t" ] && clear_model "$t"; done
    say 'Deleted models, chats and settings.' ;;
  *) [ -n "$found" ] && say 'Kept them. Reinstalling picks them up again.' ;;
esac
say 'BloodCode was removed.'
echo

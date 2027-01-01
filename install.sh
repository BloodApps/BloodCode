#!/bin/sh
set -eu

REPO="${BLOOD_REPO:-BloodApps/BloodRunner}"
BASE="${BLOOD_BASE_URL:-https://github.com/$REPO/releases/latest/download}"
GLSLANG_VERSION=16.6.0
NODE_VERSION=26.15.0
PAYLOAD_BYTES=0
PAYLOAD_SHA256=

say() { printf '  %s\n' "$*"; }
note() { printf '  \033[2m%s\033[0m\n' "$*"; }
warn() { printf '  \033[33m%s\033[0m\n' "$*"; }
die() { printf '\n  \033[31m%s\033[0m\n\n' "$*" >&2; exit 1; }
have() { command -v "$1" >/dev/null 2>&1; }
fetch() {
  if have curl; then curl -fsSL --retry 3 -o "$2" "$1"
  elif have wget; then wget -q -O "$2" "$1"
  else die "Please install curl first."; fi
}
sha256_of() {
  if have sha256sum; then sha256sum "$1" | cut -d' ' -f1; else shasum -a 256 "$1" | cut -d' ' -f1; fi
}
ask() {
  ( exec </dev/tty ) 2>/dev/null || return 1
  printf '  %s [Y/n] ' "$1" >/dev/tty
  read -r a </dev/tty || return 1
  case "$a" in n*|N*) return 1 ;; *) return 0 ;; esac
}

build_from_source() {
  have unzip || die "Building from source needs unzip. Install it (for example: sudo apt install unzip) and run this again."
  if ! have cc && ! have gcc; then
    die "Building from source needs a C toolchain. Install it and run this again:
    Ubuntu/Debian: sudo apt install build-essential
    Fedora:        sudo dnf install gcc
    Arch:          sudo pacman -S base-devel"
  fi
  tools="$tmp/tools"
  mkdir -p "$tools"

  if ! have cargo; then
    if [ -x "$HOME/.cargo/bin/cargo" ]; then
      PATH="$HOME/.cargo/bin:$PATH"
    else
      say "Installing Rust (rustup)..."
      fetch https://sh.rustup.rs "$tmp/rustup.sh"
      sh "$tmp/rustup.sh" -y --profile minimal --no-modify-path >/dev/null 2>&1
      PATH="$HOME/.cargo/bin:$PATH"
    fi
  fi

  if ! have node || [ "$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)" -lt 18 ]; then
    say "Downloading Node.js $NODE_VERSION for the build..."
    n="node-v$NODE_VERSION-linux-x64"
    fetch "https://nodejs.org/dist/v$NODE_VERSION/$n.tar.gz" "$tmp/node.tgz"
    fetch "https://nodejs.org/dist/v$NODE_VERSION/SHASUMS256.txt" "$tmp/node.sums"
    [ "$(sha256_of "$tmp/node.tgz")" = "$(grep " $n.tar.gz\$" "$tmp/node.sums" | cut -d' ' -f1)" ] || die "The Node.js download failed its checksum."
    mkdir -p "$tools/node"
    tar -xzf "$tmp/node.tgz" -C "$tools/node" --strip-components=1
    PATH="$tools/node/bin:$PATH"
  fi

  g="${BLOOD_GLSLANG:-}"
  if [ -z "$g" ]; then
    say "Downloading glslang $GLSLANG_VERSION for the build..."
    gf="glslang-$GLSLANG_VERSION-linux-x86_64-release.tar.gz"; gs=2c34071f56ecf39d16233294d3739cf43f981fd39080f2fd9dccb782101191ce
    fetch "https://github.com/KhronosGroup/glslang/releases/download/$GLSLANG_VERSION/$gf" "$tmp/glslang.tgz"
    [ "$(sha256_of "$tmp/glslang.tgz")" = "$gs" ] || die "The glslang download failed its checksum."
    mkdir -p "$tools/glslang"
    tar -xzf "$tmp/glslang.tgz" -C "$tools/glslang"
    g="$tools/glslang/bin/glslang"
  fi
  BLOOD_GLSLANG="$g"
  export PATH BLOOD_GLSLANG

  if [ -n "${BLOOD_SRC:-}" ]; then
    src="$BLOOD_SRC"
  else
    say "Downloading the source..."
    fetch "https://github.com/$REPO/archive/refs/heads/${BLOOD_BRANCH:-main}.tar.gz" "$tmp/src.tgz" || die "Could not download the source from https://github.com/$REPO"
    mkdir -p "$tmp/src"
    tar -xzf "$tmp/src.tgz" -C "$tmp/src" --strip-components=1
    src="$tmp/src"
  fi
  say "Building BloodCode. This takes a few minutes..."
  if ! BLOOD_ROOT="$src" BLOOD_OUT="$tmp/out" bash "$src/scripts/package-linux.sh" >"$tmp/build.log" 2>&1; then
    tail -40 "$tmp/build.log" >&2
    die "The build failed (the end of its log is above)."
  fi
  cp "$tmp/out/$asset" "$pkg"
  built=1
}

quoted() { printf "'"; printf '%s' "$1" | sed "s/'/'\\\\''/g"; printf "'"; }

# One command for both: without words it opens the app, with words it is the terminal command.
write_command() {
  app="$(quoted "$dir/bloodcode")"
  cli="$(quoted "$dir/resources/app/dist/main/cli.js")"
  cat >"$bin/bloodcode" <<EOF
#!/bin/sh
# BloodCode launcher
case "\${1:-}" in
  [!-]* | -h | -V | -y | --help | --version | --yes | --no-tui | --plan | --status | --stop | --write | --check | --background | \
  --output | --output=* | --model | --model=* | --variant | --variant=* | --context | --context=* | --port | --port=* | --idle | --idle=* | --name | --name=*)
    export ELECTRON_RUN_AS_NODE=1
    exec $app $cli "\$@"
    ;;
esac
exec $app$flags \${DISPLAY:+--ozone-platform=x11} "\$@"
EOF
  chmod 755 "$bin/bloodcode"
  command=bloodcode
  found="$(command -v bloodcode 2>/dev/null || true)"
  if [ -n "$found" ] && [ "$found" != "$bin/bloodcode" ]; then
    command="$bin/bloodcode"
    warn "Another bloodcode comes first on your PATH ($found). This one is: $command"
  fi
}

# The app was called BloodRunner. An install under that name is replaced; settings, chats and models
# are not touched here, the app moves them when it starts.
old_build() { [ -x "$1/bloodrunner" ] && [ -d "$1/resources/app" ]; }

remove_old_linux() {
  old="$share/BloodRunner/app"
  if old_build "$old" && [ "$old" != "$dir" ]; then
    if pgrep -f "$old/" >/dev/null 2>&1; then
      say "Closing the running BloodRunner..."
      pkill -f "$old/" 2>/dev/null || true
      sleep 2
      pkill -9 -f "$old/" 2>/dev/null || true
    fi
    if [ -e "$old/models" ]; then warn "The old BloodRunner folder holds models, so it was left alone: $old"
    else rm -rf "$old" "$old.old"; rmdir "$share/BloodRunner" 2>/dev/null || true; fi
  fi
  if [ -f "$bin/bloodrunner" ] && grep -q '^# BloodRunner launcher' "$bin/bloodrunner"; then rm -f "$bin/bloodrunner"; fi
  for f in "$share/applications/bloodrunner.desktop" "$desk/bloodrunner.desktop"; do
    if [ -f "$f" ] && grep -qx 'Name=BloodRunner' "$f"; then rm -f "$f"; fi
  done
  rm -f "$share/icons/hicolor/256x256/apps/bloodrunner.png"
  if [ -f /etc/apparmor.d/bloodrunner ] && [ -z "${BLOOD_NO_SUDO:-}" ] && have sudo && ask "Remove the AppArmor rule of the old BloodRunner? It may ask for your password."; then
    sudo sh -c 'apparmor_parser -R /etc/apparmor.d/bloodrunner 2>/dev/null; rm -f /etc/apparmor.d/bloodrunner' || warn "Could not remove /etc/apparmor.d/bloodrunner."
  fi
}

install_linux() {
  share="${XDG_DATA_HOME:-$HOME/.local/share}"
  dir="${BLOOD_INSTALL_DIR:-$share/BloodCode/app}"
  bin="$HOME/.local/bin"
  say "Unpacking..."
  mkdir -p "$tmp/x"
  tar -xzf "$pkg" -C "$tmp/x"
  [ -x "$tmp/x/BloodCode/bloodcode" ] || die "The download does not look like a BloodCode build."
  if ! "$tmp/x/BloodCode/resources/engine/blood-engine" simulate 6.8 16 272 45 13 >/dev/null 2>"$tmp/eng.err"; then
    die "The BloodCode engine cannot run on this Linux: $(head -1 "$tmp/eng.err")
  Update your distribution, or build from source with: curl -fsSL https://raw.githubusercontent.com/$REPO/main/install.sh | BLOOD_FROM_SOURCE=1 sh"
  fi
  if [ -e "$dir" ] && [ ! -x "$dir/bloodcode" ] && ! old_build "$dir" && [ -n "$(ls -A "$dir" 2>/dev/null)" ]; then
    die "$dir already exists and is not a BloodCode install. Pick another folder with BLOOD_INSTALL_DIR."
  fi
  if pgrep -f "$dir/" >/dev/null 2>&1; then
    say "Closing the running BloodCode..."
    pkill -f "$dir/" 2>/dev/null || true
    sleep 2
    pkill -9 -f "$dir/" 2>/dev/null || true
  fi
  mkdir -p "$(dirname "$dir")"
  if [ -e "$dir.old" ]; then
    [ -x "$dir.old/bloodcode" ] || old_build "$dir.old" || [ -z "${BLOOD_INSTALL_DIR:-}" ] || die "$dir.old is not a BloodCode folder. Move it away, then try again."
    rm -rf "$dir.old"
  fi
  if [ -e "$dir" ]; then mv "$dir" "$dir.old"; fi
  mv "$tmp/x/BloodCode" "$dir"
  rm -rf "$dir.old"

  flags=""
  if [ "$(cat /proc/sys/kernel/apparmor_restrict_unprivileged_userns 2>/dev/null || echo 0)" = 1 ]; then
    prof=/etc/apparmor.d/bloodcode
    if [ -f "$prof" ] && grep -qF "\"$dir/bloodcode\"" "$prof"; then
      :
    elif [ -z "${BLOOD_NO_SUDO:-}" ] && have sudo && { [ -x /usr/sbin/apparmor_parser ] || [ -x /sbin/apparmor_parser ]; } \
      && say "Your Linux blocks app sandboxes unless AppArmor has a rule for the app (VS Code and Chrome use the same rule)." \
      && ask "Add that rule for BloodCode now? It asks for your password once."; then
      printf 'abi <abi/4.0>,\ninclude <tunables/global>\n\nprofile bloodcode "%s/bloodcode" flags=(unconfined) {\n  userns,\n\n  include if exists <local/bloodcode>\n}\n' "$dir" >"$tmp/aa"
      if sudo install -m 644 "$tmp/aa" "$prof" && sudo apparmor_parser -r "$prof"; then
        say "Added the AppArmor rule."
      else
        flags=" --no-sandbox"
      fi
    else
      flags=" --no-sandbox"
    fi
    if [ -n "$flags" ]; then
      warn "BloodCode will run without Chromium's sandbox. Run this installer again and allow the AppArmor rule to turn it on."
    fi
  fi

  mkdir -p "$bin"
  write_command
  icons="$share/icons/hicolor/256x256/apps"
  apps="$share/applications"
  mkdir -p "$icons" "$apps"
  cp "$dir/resources/app/assets/icon.png" "$icons/bloodcode.png"
  cat >"$apps/bloodcode.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=BloodCode
GenericName=Local AI
Comment=Fast local AI for 8 GB GPUs
Exec="$bin/bloodcode"
Icon=$icons/bloodcode.png
Terminal=false
Categories=Development;Utility;
StartupWMClass=BloodCode
EOF
  have update-desktop-database && update-desktop-database "$apps" >/dev/null 2>&1 || true
  desk="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
  [ -n "$desk" ] || desk="$HOME/Desktop"
  if [ -d "$desk" ] && [ "$desk" != "$HOME" ]; then
    cp "$apps/bloodcode.desktop" "$desk/bloodcode.desktop"
    chmod 755 "$desk/bloodcode.desktop"
    have gio && gio set "$desk/bloodcode.desktop" metadata::trusted true >/dev/null 2>&1 || true
  fi
  remove_old_linux
  say "Added BloodCode to the app menu and the desktop."

  missing="$(ldd "$dir/bloodcode" 2>/dev/null | awk '/not found/{print $1}' | tr '\n' ' ')"
  if [ -n "$missing" ]; then
    warn "Some system libraries the app needs are missing: $missing"
    warn "Install them with your package manager (they come with any desktop Linux)."
  fi

  echo
  printf '  \033[32mInstalled to %s\033[0m\n' "$dir"
  say "Open it from the app menu, the desktop icon, or the bloodcode command."
  say "In a terminal it also manages models, settings and the local API. Start with: $command help"
  case ":$PATH:" in *":$bin:"*) ;; *) note "(~/.local/bin is not on your PATH yet; it will be after you log in again.)" ;; esac
  say "Uninstall any time with: sh \"$dir/uninstall.sh\""
  echo
  if [ -z "${BLOOD_NO_LAUNCH:-}" ] && { [ -n "${DISPLAY:-}" ] || [ -n "${WAYLAND_DISPLAY:-}" ]; }; then
    say "Opening BloodCode..."
    (cd "$HOME" && nohup "$bin/bloodcode" >/dev/null 2>&1 &)
  fi
}

mac_link() { [ -L "$1" ] && case "$(readlink "$1")" in *BloodCode*.app/Contents/Resources/bin/bloodcode) true ;; *) false ;; esac; }

link_command() {
  target="$1/Contents/Resources/bin/bloodcode"
  command=""
  [ -x "$target" ] || return 0
  to=""
  for d in /opt/homebrew/bin /usr/local/bin "$HOME/.local/bin"; do
    if mac_link "$d/bloodcode"; then to="$d"; break; fi
  done
  if [ -z "$to" ]; then
    for d in /opt/homebrew/bin /usr/local/bin; do
      case ":$PATH:" in *":$d:"*) [ -d "$d" ] && [ -w "$d" ] && { to="$d"; break; } ;; esac
    done
  fi
  [ -n "$to" ] || to="$HOME/.local/bin"
  if { [ -e "$to/bloodcode" ] || [ -L "$to/bloodcode" ]; } && ! mac_link "$to/bloodcode"; then
    command="$target"
    warn "$to/bloodcode is another program, so it was left alone. The command of BloodCode is: $command"
    return 0
  fi
  if ! { mkdir -p "$to" && ln -sfn "$target" "$to/bloodcode"; } 2>/dev/null; then
    command="$target"
    warn "Could not add bloodcode to $to. The command of BloodCode is: $command"
    return 0
  fi
  case ":$PATH:" in
    *":$to:"*) command=bloodcode ;;
    *) command="$to/bloodcode"; note "($to is not on your PATH. Add it to use bloodcode by its name.)" ;;
  esac
}

remove_old_macos() {
  for old in /Applications/BloodRunner.app "$HOME/Applications/BloodRunner.app"; do
    [ "$old" != "$1" ] && [ -d "$old" ] && ours "$old" || continue
    if pgrep -f "$old/Contents/" >/dev/null 2>&1; then
      say "Closing the running BloodRunner..."
      pkill -f "$old/Contents/" 2>/dev/null || true
      sleep 2
      pkill -9 -f "$old/Contents/" 2>/dev/null || true
    fi
    rm -rf "$old" 2>/dev/null || warn "Could not remove $old. Drag it to the Trash."
  done
  for d in /opt/homebrew/bin /usr/local/bin "$HOME/.local/bin"; do
    if [ -L "$d/bloodrunner" ]; then
      case "$(readlink "$d/bloodrunner")" in *.app/Contents/Resources/bin/bloodrunner) rm -f "$d/bloodrunner" 2>/dev/null || true ;; esac
    fi
  done
}

install_macos() {
  [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = 1 ] || die "BloodCode needs a Mac with Apple Silicon (M1 or newer). Intel Macs are not supported."
  [ "$(sw_vers -productVersion | cut -d. -f1)" -ge 13 ] || die "BloodCode needs macOS 13 or newer. Update macOS, then try again."
  say "Detected a Mac with Apple Silicon."
  tmp="$(mktemp -d)"
  trap 'hdiutil detach -quiet "$tmp/vol" 2>/dev/null; rm -rf "$tmp"' EXIT
  trap 'exit 130' INT TERM
  asset=BloodCode-macos-arm64.dmg
  pkg="$tmp/$asset"
  if [ -n "${BLOOD_DMG:-}" ]; then
    [ -f "$BLOOD_DMG" ] || die "$BLOOD_DMG does not exist."
    cp "$BLOOD_DMG" "$pkg"
    if [ -f "$BLOOD_DMG.sha256" ]; then cp "$BLOOD_DMG.sha256" "$tmp/sum"; fi
  else
    say "Downloading the latest release..."
    fetch "$BASE/$asset" "$pkg" || die "Could not download BloodCode. $REPO may have no release yet. Otherwise, check your connection and try again."
    fetch "$BASE/$asset.sha256" "$tmp/sum" || die "Could not download the checksum. Nothing was installed."
  fi
  if [ -f "$tmp/sum" ]; then
    [ "$(sha256_of "$pkg")" = "$(cut -d' ' -f1 "$tmp/sum")" ] || die "The download does not match its SHA-256 checksum. Nothing was installed."
    say "Checksum verified."
  fi
  mkdir -p "$tmp/vol"
  hdiutil attach -quiet -nobrowse -readonly -mountpoint "$tmp/vol" "$pkg" || die "The download could not be opened."
  ours() { [ "$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$1/Contents/Info.plist" 2>/dev/null)" = io.github.bloodapps.bloodrunner ]; }
  ours "$tmp/vol/BloodCode.app" || die "The download does not look like BloodCode."
  dest="${BLOOD_INSTALL_DIR:-/Applications/BloodCode.app}"
  if [ -z "${BLOOD_INSTALL_DIR:-}" ] && [ ! -w /Applications ]; then dest="$HOME/Applications/BloodCode.app"; fi
  mkdir -p "$(dirname "$dest")"
  if [ -e "$dest" ] && ! ours "$dest"; then die "$dest already exists and is not BloodCode. Move it away, then try again."; fi
  say "Installing..."
  ditto "$tmp/vol/BloodCode.app" "$tmp/BloodCode.app"
  if pgrep -f "$dest/Contents/" >/dev/null 2>&1; then
    say "Closing the running BloodCode..."
    pkill -f "$dest/Contents/" 2>/dev/null || true
    sleep 2
    pkill -9 -f "$dest/Contents/" 2>/dev/null || true
  fi
  if [ -e "$dest" ]; then mv "$dest" "$tmp/old.app"; fi
  mv "$tmp/BloodCode.app" "$dest" || { [ -e "$tmp/old.app" ] && mv "$tmp/old.app" "$dest"; die "Could not write to $(dirname "$dest")."; }
  echo
  printf '  \033[32mInstalled to %s\033[0m\n' "$dest"
  remove_old_macos "$dest"
  link_command "$dest"
  [ -z "$command" ] || say "In a terminal, start with: $command help"
  say "Uninstall any time with: bash \"$dest/Contents/Resources/uninstall.sh\""
  echo
  if [ -z "${BLOOD_NO_LAUNCH:-}" ]; then
    say "Opening BloodCode..."
    open "$dest" || true
  fi
}

printf '\n  \033[33mBloodCode\033[0m  fast local AI for 8 GB GPUs\n\n'

os="$(uname -s)"
arch="$(uname -m)"
case "$arch" in x86_64|amd64) arch=x64 ;; aarch64|arm64) arch=arm64 ;; esac
case "$os" in
  Linux) ;;
  Darwin)
    install_macos
    exit 0 ;;
  *) die "This installer is for Linux. On Windows, run this in PowerShell:
    irm https://raw.githubusercontent.com/$REPO/main/install.ps1 | iex" ;;
esac
asset="BloodCode-linux-$arch.tar.gz"
say "Detected Linux ($arch)."

if [ "$arch" != x64 ] && [ -z "${BLOOD_TARBALL:-}" ]; then
  die "ARM Linux is not supported yet: BloodCode's engine currently needs an Intel or AMD x86-64 CPU with AVX2."
fi

grep -qw avx2 /proc/cpuinfo || die "Your CPU has no AVX2. BloodCode needs an Intel Core 4th gen (Haswell) or newer, or any AMD Ryzen."
glibc="$(ldd --version 2>&1 | head -1 | grep -oE '[0-9]+\.[0-9]+$' || true)"
[ -n "$glibc" ] || die "BloodCode needs a glibc-based Linux (Ubuntu, Debian, Fedora, Arch, openSUSE and most others). Alpine is not supported."
if [ "$(printf '%s\n2.35\n' "$glibc" | sort -V | head -1)" != 2.35 ]; then
  die "Your Linux is too old (glibc $glibc). BloodCode needs glibc 2.35 or newer: Ubuntu 22.04+, Debian 12+, Fedora 36+."
fi
vk=no
for d in /usr/lib/x86_64-linux-gnu /usr/lib64 /usr/lib /lib/x86_64-linux-gnu; do
  if [ -e "$d/libvulkan.so.1" ]; then vk=yes; fi
done
icd=no
for d in /usr/share/vulkan/icd.d /etc/vulkan/icd.d /usr/local/share/vulkan/icd.d; do
  if ls "$d"/*.json >/dev/null 2>&1; then icd=yes; fi
done
if [ "$vk" = no ] || [ "$icd" = no ]; then
  warn "No Vulkan driver found. BloodCode needs one to use your GPU. Install it with:"
  if have apt-get; then warn "  sudo apt install libvulkan1 mesa-vulkan-drivers"
  elif have dnf; then warn "  sudo dnf install vulkan-loader mesa-vulkan-drivers"
  elif have pacman; then warn "  sudo pacman -S vulkan-icd-loader vulkan-radeon   (Intel: vulkan-intel)"
  elif have zypper; then warn "  sudo zypper install libvulkan1 libvulkan_radeon"
  fi
  note "NVIDIA cards get Vulkan from NVIDIA's own driver."
fi

tmp="$(mktemp -d 2>/dev/null || mktemp -d -t blood)"
trap 'rm -rf "$tmp"' EXIT
trap 'exit 130' INT TERM
pkg="$tmp/$asset"
want=""
built=""
local_pkg=""
self_pkg=""
if [ -n "${BLOOD_TARBALL:-}" ]; then
  [ -f "$BLOOD_TARBALL" ] || die "$BLOOD_TARBALL does not exist."
  cp "$BLOOD_TARBALL" "$pkg"
  if [ -f "$BLOOD_TARBALL.sha256" ]; then want="$(cut -d' ' -f1 "$BLOOD_TARBALL.sha256")"; fi
  local_pkg=1
  say "Installing from $BLOOD_TARBALL"
elif [ "$PAYLOAD_BYTES" -gt 0 ] && [ -z "${BLOOD_FROM_SOURCE:-}" ]; then
  [ -f "$0" ] || die "Run this installer with: sh BloodCode-linux-x64.run"
  [ "$(wc -c <"$0")" -gt "$PAYLOAD_BYTES" ] || die "This installer file is incomplete. Download it again."
  say "Checking the installer file..."
  tail -c "$PAYLOAD_BYTES" "$0" >"$pkg"
  [ "$(sha256_of "$pkg")" = "$PAYLOAD_SHA256" ] || die "This installer file is damaged or incomplete. Download it again."
  self_pkg=1
elif [ -z "${BLOOD_FROM_SOURCE:-}" ] && say "Downloading the latest release..." && fetch "$BASE/$asset" "$pkg" 2>/dev/null; then
  if fetch "$BASE/$asset.sha256" "$tmp/sum" 2>/dev/null; then want="$(cut -d' ' -f1 "$tmp/sum")"; fi
else
  if [ -z "${BLOOD_FROM_SOURCE:-}" ]; then say "There is no ready-made build for this computer yet, so it will be built from source."; fi
  build_from_source
fi
if [ -n "$want" ]; then
  [ "$(sha256_of "$pkg")" = "$want" ] || die "The download does not match its SHA-256 checksum. Nothing was installed."
  say "Checksum verified."
elif [ -n "$self_pkg" ]; then
  say "Installer file verified."
elif [ -n "$local_pkg" ]; then
  note "No $asset.sha256 next to it, so it was not checked against a checksum."
elif [ -z "$built" ]; then
  note "This release has no published checksum, so it was not verified."
fi

install_linux
exit 0

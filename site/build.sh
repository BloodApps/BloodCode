#!/usr/bin/env sh
# Builds the website of BloodCode: its own texts and pictures, with the menu, footer, theme, fonts, Bloody and the blood
# between the pages from BloodTheme (web/ there). Usage: site/build.sh [folder]
set -eu
BLOODTHEME=c2153f29e6632aa47d6455cf0e7c9317af4d0d34
cd "$(dirname "$0")/.."
template=$(mktemp -d)
git init -q "$template"
git -C "$template" fetch -q --depth 1 https://github.com/BloodApps/BloodTheme "$BLOODTHEME"
git -C "$template" checkout -q FETCH_HEAD
node site/build.mjs "$template" "${1:-_site}"
rm -rf "$template"

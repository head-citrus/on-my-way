#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "$0")"
project=$PWD
version=$(sed -n 's/.*"electron": "\([^"]*\)".*/\1/p' package.json)
case "$(uname -s)" in
  Darwin) platform=darwin; executable=Electron.app/Contents/MacOS/Electron ;;
  Linux) platform=linux; executable=electron ;;
  *) echo "Use start-windows.cmd on Windows." >&2; exit 1 ;;
esac
case "$(uname -m)" in
  x86_64) arch=x64 ;;
  arm64|aarch64) arch=arm64 ;;
  *) echo "Unsupported processor." >&2; exit 1 ;;
esac
runtime="${XDG_CACHE_HOME:-$HOME/.cache}/on-my-way/electron-$version-$platform-$arch"
if [[ ! -x "$runtime/$executable" ]]; then
  mkdir -p "$(dirname "$runtime")"
  staging=$(mktemp -d "$runtime.download.XXXXXX")
  trap 'rm -rf -- "$staging"' EXIT
  archive="electron-v$version-$platform-$arch.zip"
  release="https://github.com/electron/electron/releases/download/v$version"
  echo "Downloading Electron $version for the first launch…"
  curl -fsSL --retry 2 -o "$staging/$archive" "$release/$archive"
  curl -fsSL --retry 2 -o "$staging/SHASUMS256.txt" "$release/SHASUMS256.txt"
  (cd "$staging" && awk -v file="$archive" '$2 == file || $2 == "*" file { print }' SHASUMS256.txt | shasum -a 256 -c)
  unzip -q "$staging/$archive" -d "$staging/runtime"
  if [[ ! -x "$runtime/$executable" ]]; then
    mv "$staging/runtime" "$runtime"
  fi
  rm -rf -- "$staging"
  trap - EXIT
fi
exec "$runtime/$executable" "$project" "$@"

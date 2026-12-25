#!/bin/sh
# Install a prebuilt markx CLI from GitHub Releases. No Go toolchain required.
set -eu

version="${MARKX_VERSION:-v0.2.0}"
repo="${MARKX_REPO:-netscenery/markx}"
dest="${MARKX_INSTALL_DIR:-$HOME/.local/bin}"

os=$(uname -s | tr '[:upper:]' '[:lower:]')
arch=$(uname -m)
case "$os" in
  darwin) goos=darwin ;;
  linux) goos=linux ;;
  *)
    echo "install-markx: unsupported OS '$os'. Download a Windows build from https://github.com/$repo/releases/tag/$version" >&2
    exit 1
    ;;
esac
case "$arch" in
  arm64|aarch64) goarch=arm64 ;;
  x86_64|amd64) goarch=amd64 ;;
  *)
    echo "install-markx: unsupported architecture '$arch'" >&2
    exit 1
    ;;
esac

name="markx-${goos}-${goarch}"
url="https://github.com/${repo}/releases/download/${version}/${name}"
mkdir -p "$dest"
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
curl -fsSL "$url" -o "$tmp"
install -m 755 "$tmp" "$dest/markx"
echo "Installed $dest/markx ($version, $name)"
echo "Add $dest to PATH if it is not already there."

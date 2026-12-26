#!/usr/bin/env bash
# Build and package the Wails desktop app for one platform. Wails cannot
# cross-compile a CGO+webview binary, so this runs on a native runner per target
# (see .github/workflows/release-desktop.yml) and is invoked once per matrix entry.
#
# Output lands in <repo>/dist/ with stable, platform-keyed names:
#   macOS:   MarkX-darwin-<arch>.zip
#   Windows: MarkX-windows-<arch>-installer.exe
#   Linux:   MarkX-linux-<arch>.tar.gz
#
# Usage: desktop/scripts/desktop-build.sh <os/arch> <version>
#   e.g. desktop/scripts/desktop-build.sh darwin/arm64 v0.2.0
set -euo pipefail

PLATFORM="${1:?usage: desktop-build.sh <os/arch> <version>}"
VERSION="${2:?usage: desktop-build.sh <os/arch> <version>}"
VERSION="${VERSION#v}"
VERSION="${VERSION#desktop-}"

os="${PLATFORM%/*}"
arch="${PLATFORM#*/}"

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DESKTOP="$ROOT/desktop"
APPNAME="MarkX"
BINNAME="markx"
WAILS_JSON="$DESKTOP/wails.json"

ORIGINAL_WAILS_JSON="$(mktemp)"
cp "$WAILS_JSON" "$ORIGINAL_WAILS_JSON"
restore_wails_json() {
  mv "$ORIGINAL_WAILS_JSON" "$WAILS_JSON"
}
trap restore_wails_json EXIT

node -e '
  const fs = require("fs");
  const path = process.argv[1];
  const version = process.argv[2];
  const json = JSON.parse(fs.readFileSync(path, "utf8"));
  json.info = json.info || {};
  json.info.productVersion = version;
  fs.writeFileSync(path, JSON.stringify(json, null, 2) + "\n");
' "$WAILS_JSON" "$VERSION"

cd "$DESKTOP"

build_args=(-clean -trimpath -platform "$PLATFORM")
if [[ "$os" == windows ]]; then
  build_args+=(-nsis)
fi
if [[ "$os" == linux ]]; then
  if pkg-config --exists webkit2gtk-4.1 && ! pkg-config --exists webkit2gtk-4.0; then
    build_args+=(-tags webkit2_41)
  fi
fi

echo "==> wails build ${build_args[*]}"
wails build "${build_args[@]}"

mkdir -p "$ROOT/dist"

case "$os" in
darwin)
  # Wails names the bundle after outputfilename (markx.app); repackage it as
  # MarkX.app. Ad-hoc sign the copy so Gatekeeper is less likely to call a
  # downloaded build "damaged". This is still not a Developer ID signature;
  # users may need:
  #   xattr -cr /Applications/MarkX.app
  staging=$(mktemp -d)
  app="$staging/${APPNAME}.app"
  cp -R "build/bin/${BINNAME}.app" "$app"
  codesign --force --deep -s - "$app"
  ditto -c -k --keepParent "$app" "$ROOT/dist/${APPNAME}-darwin-${arch}.zip"
  rm -rf "$staging"
  ;;
windows)
  installer=$(ls build/bin/*installer*.exe 2>/dev/null | head -n1 || true)
  if [[ -z "$installer" ]]; then
    echo "no NSIS installer found in build/bin" >&2
    ls -la build/bin >&2 || true
    exit 1
  fi
  cp "$installer" "$ROOT/dist/${APPNAME}-windows-${arch}-installer.exe"
  ;;
linux)
  tar -czf "$ROOT/dist/${APPNAME}-linux-${arch}.tar.gz" -C build/bin "$BINNAME"
  ;;
*)
  echo "unsupported os: $os" >&2
  exit 1
  ;;
esac

echo "==> packaged into dist/:"
ls -la "$ROOT/dist"

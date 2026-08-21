#!/usr/bin/env sh
# Cross-compile static markx binaries for every platform dsh runs on.
#
# This script needs Go locally (the BUILD machine); the produced binaries need
# NO Go toolchain at runtime — they are static single files, so a deployment
# machine only needs Node (which dsh already brings) plus one binary from
# integrations/dsh/dist/.
#
# Usage:  integrations/dsh/scripts/build.sh
# Output: integrations/dsh/dist/markx-<os>-<arch>[.exe]

set -eu

cd "$(dirname "$0")/../../.."   # repository root
OUT="integrations/dsh/dist"
mkdir -p "$OUT"

# Keep GOCACHE out of the way if the caller has not set one (offline builds).
: "${GOCACHE:=$(go env GOCACHE)}"

build() {
  os="$1"
  arch="$2"
  ext="${3:-}"
  out="$OUT/markx-${os}-${arch}${ext}"
  echo "building ${os}/${arch} -> ${out}"
  CGO_ENABLED=0 GOOS="$os" GOARCH="$arch" \
    go build -trimpath -ldflags="-s -w" -o "$out" ./cmd/markx
}

build darwin amd64
build darwin arm64
build linux amd64
build linux arm64
build windows amd64 .exe
build windows arm64 .exe

echo "done -> $OUT"

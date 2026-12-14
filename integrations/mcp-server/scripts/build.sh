#!/usr/bin/env sh
# Cross-compile static markx binaries into every host plugin's server/dist/.
#
# The MCP server (integrations/mcp-server/server.mjs) resolves the markx
# engine in this order:
#   1. $MARKX_BINARY, when set to a non-empty string,
#   2. a platform build beside the server (server/dist/markx-<os>-<arch>[.exe],
#      then the server/ root),
#   3. a `markx` on PATH.
#
# This script populates step 2 for every plugin under integrations/ that
# ships a server/, so a deployment machine needs NO Go toolchain and NO markx
# on PATH — just Node (which every target host already brings) plus the
# binary for its platform.
#
# NOTE: cross-compilation requires a Go toolchain whose vendor directory is
# populated for the target platform. Go 1.26+ vendors only the host platform
# by default, so cross-compiling from a single machine may fail with
# "package vendor/golang.org/x/sys/cpu is not in std". When that happens,
# either:
#   - build on each target platform natively (go build -o markx ./cmd/markx),
#     then place the binary in the plugin's server/dist/ with the platform
#     name (markx-<os>-<arch>[.exe]), or
#   - set GOFLAGS=-mod=mod and ensure the module cache is populated, or
#   - rely on the PATH fallback: install markx on the deployment machine.
#
# Usage:  integrations/mcp-server/scripts/build.sh
# Output: integrations/<host>/server/dist/markx-<os>-<arch>[.exe]

set -eu

cd "$(dirname "$0")/../../.."   # repository root

# Keep GOCACHE out of the way if the caller has not set one (offline builds).
: "${GOCACHE:=$(go env GOCACHE)}"

# Every plugin directory that ships a server/ (and therefore an MCP server).
PLUGIN_DIRS="codex cursor grok antigravity"

build() {
  os="$1"
  arch="$2"
  ext="${3:-}"
  name="markx-${os}-${arch}${ext}"
  for plugin in $PLUGIN_DIRS; do
    out="integrations/${plugin}/server/dist/${name}"
    [ -d "integrations/${plugin}/server" ] || continue
    echo "building ${os}/${arch} -> ${out}"
    if ! CGO_ENABLED=0 GOOS="$os" GOARCH="$arch" \
      go build -trimpath -ldflags="-s -w" -o "$out" ./cmd/markx; then
      echo "  skipped ${os}/${arch}; build natively on the target or rely on the PATH fallback" >&2
      rm -f "$out"
    fi
  done
}

build darwin amd64
build darwin arm64
build linux amd64
build linux arm64
build windows amd64 .exe
build windows arm64 .exe

echo "done"

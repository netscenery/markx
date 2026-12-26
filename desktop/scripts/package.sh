#!/usr/bin/env bash
# Local convenience wrapper around desktop-build.sh.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
VERSION="${VERSION:-}"
PLATFORM="${PLATFORM:-}"

if [[ -z "$VERSION" ]]; then
  if git -C "$ROOT" describe --tags --abbrev=0 >/dev/null 2>&1; then
    VERSION="$(git -C "$ROOT" describe --tags --abbrev=0)"
  else
    VERSION="v0.2.0"
  fi
fi

if [[ -z "$PLATFORM" ]]; then
  case "$(uname -s)" in
    Darwin)
      case "$(uname -m)" in
        arm64) PLATFORM="darwin/arm64" ;;
        x86_64) PLATFORM="darwin/amd64" ;;
        *) echo "unsupported macOS architecture: $(uname -m)" >&2; exit 1 ;;
      esac
      ;;
    Linux)
      case "$(uname -m)" in
        aarch64|arm64) PLATFORM="linux/arm64" ;;
        x86_64) PLATFORM="linux/amd64" ;;
        *) echo "unsupported Linux architecture: $(uname -m)" >&2; exit 1 ;;
      esac
      ;;
    MINGW*|MSYS*|CYGWIN*|Windows_NT)
      case "$(uname -m)" in
        aarch64|arm64) PLATFORM="windows/arm64" ;;
        *) PLATFORM="windows/amd64" ;;
      esac
      ;;
    *)
      echo "unsupported OS: $(uname -s)" >&2
      exit 1
      ;;
  esac
fi

exec "$ROOT/desktop/scripts/desktop-build.sh" "$PLATFORM" "$VERSION"

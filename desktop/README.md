# MarkX desktop editor

The desktop editor is a Wails app around the React viewer in `packages/viewer`. Release packages are built on GitHub-hosted runners by [`.github/workflows/release-desktop.yml`](../.github/workflows/release-desktop.yml). The packages are unsigned: they are not Developer ID signed or notarized on macOS, and they are not Authenticode signed on Windows. The first open takes an extra confirmation.

## Download

Get the packages from the [latest GitHub release](https://github.com/netscenery/markx/releases/latest):

- macOS Apple Silicon: `MarkX-darwin-arm64.zip`
- macOS Intel: `MarkX-darwin-amd64.zip`
- Windows: `MarkX-windows-amd64-installer.exe`
- Linux: `MarkX-linux-amd64.tar.gz`

If a published release does not yet include `MarkX-darwin-amd64.zip`, build that package locally (see [Build locally](#build-locally)).

Open [`examples/quickstart.md`](../examples/quickstart.md) after the first launch to try the outline, comments, and PDF or Word export.

### macOS

Unzip the archive and drag `MarkX.app` to Applications. The package is unsigned, so the first launch needs an extra confirmation. Use one of these steps:

1. Right-click `MarkX.app` and choose **Open**, then confirm **Open**.
2. Or open **System Settings → Privacy & Security** and choose **Open Anyway**.
3. Optional: if macOS still says the app cannot be opened, or reports that it is damaged, clear the quarantine attribute:

```sh
xattr -dr com.apple.quarantine /Applications/MarkX.app
```

Then open `MarkX.app` again. Code signing and notarization are deferred; these first-launch steps stay required until that work lands.

### Windows

Run `MarkX-windows-amd64-installer.exe`. If SmartScreen appears, choose **More info → Run anyway**. The app uses the WebView2 runtime; current Windows 10 and Windows 11 installs usually already have it.

### Linux

The Linux build needs GTK 3 and WebKit2GTK 4.1:

```sh
sudo apt install libgtk-3-0 libwebkit2gtk-4.1-0
tar -xzf MarkX-linux-amd64.tar.gz
./markx
```

## Distribution and updates

Desktop packages are published on GitHub Releases next to the CLI binaries. Download the archive for your OS and architecture, then replace the previous app when a newer release is out. Check `SHA256SUMS-desktop` on the same release if you want to verify the download.

MarkX does not auto-update yet. A later release may add an in-app update check that still downloads these same GitHub Release packages. Until then, watch the [releases page](https://github.com/netscenery/markx/releases) or rebuild from a tag.

macOS Developer ID signing and notarization, and Windows Authenticode signing, stay deferred. Distribution continues to use unsigned packages plus the first-launch steps above.

## Build on GitHub

Push a `v*` tag, or run the **Release desktop** workflow from the Actions tab. To attach packages to an existing release such as `v0.2.0`, start the workflow manually and fill in that tag.

Wails cannot cross-compile a CGO/WebKit binary, so the workflow builds each package on a native runner:

- macOS Apple Silicon: `macos-15`, `darwin/arm64`
- macOS Intel: `macos-15-intel`, `darwin/amd64`
- Windows: `windows-latest`, `windows/amd64`, NSIS installer
- Linux: `ubuntu-24.04`, `linux/amd64`

Artifact names stay `MarkX-<os>-<arch>` plus the platform suffix (`.zip`, `-installer.exe`, or `.tar.gz`).

## Build locally

Install Go, Node, and the Wails v2.12 CLI, then from the repository root:

```sh
go install github.com/wailsapp/wails/v2/cmd/wails@v2.12.0
desktop/scripts/desktop-build.sh darwin/arm64 v0.2.0
```

Use `darwin/amd64` on an Intel Mac, or `windows/amd64` / `linux/amd64` on those systems. Packages are written to `dist/`. Linux local builds need `libgtk-3-dev` and either `libwebkit2gtk-4.0-dev` or `libwebkit2gtk-4.1-dev`.

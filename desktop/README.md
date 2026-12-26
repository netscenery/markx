# MarkX desktop editor

The desktop editor is a Wails app around the React viewer in `packages/viewer`. Release packages are built on GitHub-hosted runners by [`.github/workflows/release-desktop.yml`](../.github/workflows/release-desktop.yml), the same native-runner approach Swallow uses. The packages are unsigned: they are not Developer ID signed or notarized on macOS, and they are not Authenticode signed on Windows. The first open takes an extra confirmation.

## Download

Get the packages from the [latest GitHub release](https://github.com/netscenery/markx/releases/latest):

- macOS: `MarkX-darwin-arm64.zip`
- Windows: `MarkX-windows-amd64-installer.exe`
- Linux: `MarkX-linux-amd64.tar.gz`

### macOS

Unzip the archive and drag `MarkX.app` to Applications. If Gatekeeper blocks the first launch, right-click the app and choose **Open**, or allow it in **System Settings → Privacy & Security**. If macOS says the app is damaged, clear the quarantine attribute:

```sh
xattr -cr /Applications/MarkX.app
```

### Windows

Run `MarkX-windows-amd64-installer.exe`. If SmartScreen appears, choose **More info → Run anyway**. The app uses the WebView2 runtime; current Windows 10 and Windows 11 installs usually already have it.

### Linux

The Linux build needs GTK 3 and WebKit2GTK 4.1:

```sh
sudo apt install libgtk-3-0 libwebkit2gtk-4.1-0
tar -xzf MarkX-linux-amd64.tar.gz
./markx
```

## Build on GitHub

Push a `v*` tag, or run the **Release desktop** workflow from the Actions tab. To attach packages to an existing release such as `v0.2.0`, start the workflow manually and fill in that tag.

Wails cannot cross-compile a CGO/WebKit binary, so the workflow builds each package on a native runner:

- macOS: `macos-15`, `darwin/arm64`
- Windows: `windows-latest`, `windows/amd64`, NSIS installer
- Linux: `ubuntu-24.04`, `linux/amd64`

## Build locally

Install Go, Node, and the Wails v2.12 CLI, then from the repository root:

```sh
go install github.com/wailsapp/wails/v2/cmd/wails@v2.12.0
desktop/scripts/desktop-build.sh darwin/arm64 v0.2.0
```

Use `windows/amd64` or `linux/amd64` on those systems. Packages are written to `dist/`. Linux local builds need `libgtk-3-dev` and either `libwebkit2gtk-4.0-dev` or `libwebkit2gtk-4.1-dev`.

# dsh-markx

A DeepSeek Harness plugin that gives the model **structured access to Markdown
files** via the [MarkX](../..) engine, so it can search and modify documents
without reading or rewriting whole files.

## Why it saves tokens

Plain Markdown workflows make the model `read` the whole file and then `edit`
by reproducing exact old/new text. `dsh-markx` replaces both with structure:

- `markx_outline` returns only the document title, section headings, and their
  stable **section ids** — a few lines instead of the whole file.
- `markx_read` returns one section's heading and body text by id — not the whole
  file, and not its child subsections — plus the **block ids** inside it.
- `markx_links` / `markx_diagnostics` list references and structural problems
  without grepping the source.
- `markx_edit` applies operations addressed by section/block id and returns a
  compact diff plus the new outline — the model never reproduces surrounding
  text.

## Tools

| Tool | Purpose | Key inputs |
|---|---|---|
| `markx_outline` | Document structure + section ids | `path` |
| `markx_read` | One section's text + its block ids (or the whole file) | `path`, `section_id?` |
| `markx_links` | All links with internal/external/broken status | `path` |
| `markx_diagnostics` | Broken links, hard-coded section numbers, duplicate headings, … | `path` |
| `markx_edit` | Structure-aware edits by id, returns a diff plus post-edit link/anchor diagnostics | `path`, `operations[]`, `write?` |

`markx_edit` operation types:

- `section.rename` (`section_id`, `title`)
- `section.move` (`section_id`, `parent_id?`, `after_section_id?`, `level?`)
- `section.insert` (`parent_id?`, `after_section_id?`, `title`, `content?`, `level?`)
- `section.delete` (`section_id`)
- `section.replace_content` (`section_id`, `content`)
- `block.insert` (`section_id`, `after_block_id?`, `content`)
- `block.replace` (`block_id`, `content`)
- `block.delete` (`block_id`)

Section ids come from `markx_outline`; block ids come from `markx_read` (the
`blocks` list, also rendered under the section text). Set `write: true` to
publish the edited document; the default returns a preview diff without touching
the file.

## Writes stay inside the harness's filesystem policy

`markx_edit` never lets the subprocess write. The CLI runs with `--emit-source`
and returns the complete edited document; the plugin then publishes those bytes
through `ctx.fs`, exactly like the built-in `write` tool:

- the sandbox backend fences the path by the session's mode (a refusal reads as
  the familiar `[sandbox: file access denied under <mode> mode]`),
- the target is resolved and versioned **before** the edit is computed, so a file
  that changed underneath the operation fails with a re-read hint instead of
  silently discarding that change,
- a composition without `ctx.fs` refuses the write instead of escaping the
  policy — the preview still works.

The markx tools do not record filesystem observations, so a later `edit` on the
same file still requires reading it with the built-in tools first.

## Install

The plugin needs two things: the `markx` Go binary, and the plugin package
installed into a dsh profile.

### 1. Build the markx binary

```sh
# from the markx repository root
go build -o markx ./cmd/markx
```

Either put `markx` on `PATH`, drop the build beside the plugin as
`dist/markx-<os>-<arch>[.exe]` (the plugin finds it without any configuration),
or set `binaryPath` to an absolute path in the bundle config below.

### 1b. Deploy without a Go toolchain on the target

The binary is the only Go artifact; the plugin's JavaScript needs nothing but
Node (which dsh brings). markx is pure Go (no cgo), so you can cross-compile
static, single-file binaries once on any machine that has Go and ship them to
machines that do not:

```sh
integrations/dsh/scripts/build.sh
```

This writes six static binaries into `integrations/dsh/dist/` (darwin, linux,
and windows, each on amd64 and arm64; windows uses `.exe`). The target machine
needs none of `go`, `glibc`, or a Go runtime. The file names are exactly what the
plugin looks for, so copying the matching binary into the installed package's
`dist/` is enough — no `binaryPath` needed. `dist/` is git-ignored in general,
but `.gitignore` re-includes `integrations/dsh/dist/`: the six files are
committed alongside the JavaScript so a plain git install ships them too.

`package.json` lists `dist/*` in `files`, so an npm tarball carries the same six
platform binaries (`npm pack --dry-run` lists them; about 18 MB compressed,
45 MB unpacked). Either way — npm, git or a tarball — the plugin finds
`dist/markx-<os>-<arch>[.exe]` beside itself and needs neither Go nor a `markx` on
`PATH`.

For release automation, the same matrix is a one-line GitHub Actions step
(`CGO_ENABLED=0 GOOS=… GOARCH=… go build -trimpath -ldflags="-s -w"`).

### 2. Install the plugin into a profile

From this directory's parent (`integrations/`):

```sh
dsh plugin --profile <name> add ./dsh
```

`dsh plugin` forwards to pnpm in the profile directory, so the argument is
resolved relative to YOUR shell's cwd — pass an absolute path when in doubt. It
appends `dsh-markx` to the profile's `dsh.profile.bundles` because
`package.json` declares `dsh.bundle`. Verify without booting:

```sh
dsh --profile <name> --dump-config   # shows a "# == dsh-markx" layer
dsh --profile <name>
```

The plugin ships as plain ESM JavaScript (no build step), so it installs from a
git checkout or tarball without a `prepare` script or build allowlist.

### 3. Install from the DSH Discover tab

DSH ships no central plugin index: nothing is searchable until a user adds an
index source, and that list is stored per profile. To install MarkX that way,
on each DSH profile:

1. Open **Plugins → Experimental plugins** and enable **Custom plugin index**
   (`@deepseek-ai/dsh-experimental-plugin-market-bundle`). This adds the
   **Discover** tab next to **Installed**.
2. In **Discover**, choose **Add index source** and paste:

   ```
   https://fastly.jsdelivr.net/gh/netscenery/markx@main/integrations/dsh/market/index.json
   ```

   If that edge is unreachable, use
   `https://gcore.jsdelivr.net/gh/netscenery/markx@main/integrations/dsh/market/index.json`.
   Do not use `raw.githubusercontent.com` or the default `cdn.jsdelivr.net`
   edge: some networks reset connections to them (`fetch failed: read
   ECONNRESET`).
3. Find the **MarkX** card, open it, and choose **Install**. The confirmation
   names the source: the Git repository `netscenery/markx`, pinned to the
   commit in `market/index.json`, directory `integrations/dsh`. It installs
   only on a DSH version inside `engines.dsh` (`>=0.2.2-rc.5 <0.4.0`).

Adding an index source needs no account or login, but every machine and every
profile must add the URL itself — one user's source list does not reach
anyone else. Installation clones the Git repository over
`https://github.com/netscenery/markx`; if that host is unreachable, export
`HTTPS_PROXY`/`HTTP_PROXY` (DSH gathers them at start-up and passes them to
git, pnpm and other subprocesses).

### 4. Publish to the DSH plugin index

The Discover tab (the experimental
`@deepseek-ai/dsh-experimental-plugin-market-bundle`) reads *custom plugin
indexes*. `market/index.json` is a format-1 index for this bundle, and
`market/icon.svg` is its icon. It is served through jsDelivr from this
repository:

```
https://fastly.jsdelivr.net/gh/netscenery/markx@main/integrations/dsh/market/index.json
```

(alternate edge: `https://gcore.jsdelivr.net/gh/netscenery/markx@main/integrations/dsh/market/index.json`).

`raw.githubusercontent.com` serves the same file
(`https://raw.githubusercontent.com/netscenery/markx/main/integrations/dsh/market/index.json`),
but some networks reset connections to that host, and the default
`cdn.jsdelivr.net` edge can do the same — use one of the jsDelivr edges above
when that happens. `icon.svg` resolves relative to whichever index URL is used.

How the index describes the version (edit these when cutting a release):

- `versions[0].source` is a git source:
  `{"type":"git","url":"https://github.com/netscenery/markx","commit":"<40-hex>","path":"integrations/dsh"}`.
  `commit` is the commit that contains the bundle (`package.json`, `index.js`,
  `dist/`); bump it after a release. To publish on npm instead, replace the
  source with `{"type":"npm"}` after `npm publish`.
- `versions[0].engines.dsh` repeats the package's `engines.dsh`; DSH checks it
  again at install time.
- `publishTimestamp` is UTC Unix time in seconds.

`icon.svg` is resolved relative to the index URL. DSH also accepts a Git index
source
(`git+https://github.com/netscenery/markx.git?path=integrations/dsh/market/index.json&ref=main`),
but a Git-sourced index needs an inline `data:` icon or an absolute HTTPS icon
URL instead of the relative file.

## Configuration

The bundle row accepts three fields:

| Field | Default | Description |
|---|---|---|
| `binaryPath` | auto-detected | The `markx` executable: a `PATH` name or an absolute path. When unset, the plugin uses `dist/markx-<os>-<arch>[.exe]` beside the package, then the package root, then a `markx` on `PATH`. |
| `timeoutMs` | `15000` | Cooperative tool-call timeout budget; the caller's abort signal is forwarded to the process tree. |
| `maxReadChars` | `40000` | Cap on the text one `markx_read` returns; a longer whole-file read is truncated with a note to read sections by id. |

Override in the profile's `cordis.patch.yml` (later layers win), only when the
binary lives somewhere the auto-detection does not cover:

```yaml
- id: markx
  name: dsh-markx
  config:
    binaryPath: /absolute/path/to/markx
```

## How it works

Each tool runs one `markx agent` invocation as a foreground subprocess through
`ctx.subprocess` (never `ctx.shell`), with the path as a plain argv element and
the edit operations as batch stdin. The Go side resolves the path to an
absolute path so section ids are stable across calls, parses with the MarkX
engine, and emits compact JSON — one actionable line on stderr when it fails. A
missing binary fails the first call, not plugin load.

Section ids come from two sources:

- **`.md` files** — ids are derived from the file path and heading text, so they
  are stable for unchanged headings. Re-run `markx_outline` after an edit that
  moves or renames headings.
- **`.mx` files** — ids are the embedded `<!-- markx:sec:… -->` markers, and
  `markx_edit` preserves them across edits: operations are mapped from embedded
  to derived ids, and after the edit the mirror is reconciled back so unchanged
  and renamed/moved sections keep their stable ids, while inserted sections get
  a fresh id that is then embedded on write. Both the written markers and the
  returned outline/diff use the embedded ids. Line numbers reported for a `.mx`
  file (`start_line`, diagnostics) count the marker-stripped text, not the raw
  file.

## Requirements

- A dsh profile built on `@deepseek-ai/dsh-base` (provides `ctx.tools`,
  `ctx.subprocess`, `ctx.systemPrompt`, and — for writes — `ctx.fs`).
- DSH `>=0.2.2-rc.5 <0.4.0`, declared in `package.json` `engines.dsh` (verified
  on 0.2.2-rc.5 and 0.3.0-rc.2); DSH refuses to install the bundle on a runtime
  outside that range.
- A `markx` binary built from this repository at a revision that supports
  `markx agent --emit-source`.
- Node >= 22.19 or >= 24, matching dsh.

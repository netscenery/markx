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
  file, and not its child subsections.
- `markx_links` / `markx_diagnostics` list references and structural problems
  without grepping the source.
- `markx_edit` applies operations addressed by section/block id and returns a
  compact diff plus the new outline — the model never reproduces surrounding
  text.

## Tools

| Tool | Purpose | Key inputs |
|---|---|---|
| `markx_outline` | Document structure + section ids | `path` |
| `markx_read` | One section's text (or the whole file) | `path`, `section_id?` |
| `markx_links` | All links with internal/external/broken status | `path` |
| `markx_diagnostics` | Broken links, hard-coded section numbers, duplicate headings, … | `path` |
| `markx_edit` | Structure-aware edits by id, returns a diff | `path`, `operations[]`, `write?` |

`markx_edit` operation types:

- `section.rename` (`section_id`, `title`)
- `section.move` (`section_id`, `parent_id?`, `after_section_id?`, `level?`)
- `section.insert` (`parent_id?`, `after_section_id?`, `title`, `content?`, `level?`)
- `section.delete` (`section_id`)
- `section.replace_content` (`section_id`, `content`)
- `block.insert` (`section_id`, `after_block_id?`, `content`)
- `block.replace` (`block_id`, `content`)
- `block.delete` (`block_id`)

Set `write: true` to promote the draft back to the file; the default returns a
preview diff without writing.

## Install

The plugin needs two things: the `markx` Go binary, and the plugin package
installed into a dsh profile.

### 1. Build the markx binary

```sh
# from the markx repository root
go build -o markx ./cmd/markx
```

Put `markx` on `PATH`, or set `binaryPath` to its absolute path in the bundle
config below.

### 2. Install the plugin into a profile

From this directory's parent (`integrations/`):

```sh
dsh plugin --profile <name> add ./dsh
```

`dsh plugin` forwards to pnpm in the profile directory and appends `dsh-markx`
to the profile's `dsh.profile.bundles` because `package.json` declares
`dsh.bundle`. Verify without booting:

```sh
dsh --profile <name> --dump-config   # shows a "# == dsh-markx" layer
dsh --profile <name>
```

The plugin ships as plain ESM JavaScript (no build step), so it installs from a
git checkout or tarball without a `prepare` script or build allowlist.

## Configuration

The bundle row accepts two fields:

| Field | Default | Description |
|---|---|---|
| `binaryPath` | `markx` | The `markx` executable: a `PATH` name or an absolute path. |
| `timeoutMs` | `15000` | Cooperative tool-call timeout budget; `markx` forwards the caller's abort signal to the process tree. |

Override in the profile's `cordis.patch.yml` (later layers win):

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
engine, and emits compact JSON. A missing binary fails the first call, not
plugin load.

Section ids come from two sources:

- **`.md` files** — ids are derived from the file path and heading text, so they
  are stable for unchanged headings. Re-run `markx_outline` after an edit that
  moves or renames headings.
- **`.mx` files** — ids are the embedded `<!-- markx:sec:… -->` markers, and
  `markx_edit` preserves them across edits: operations are mapped from embedded
  to derived ids, and after the edit the mirror is reconciled back so unchanged
  and renamed/moved sections keep their stable ids, while inserted sections get
  a fresh id that is then embedded on write. Both the written markers and the
  returned outline/diff use the embedded ids.

## Requirements

- A dsh profile built on `@deepseek-ai/dsh-base` (provides `ctx.tools`,
  `ctx.subprocess`, `ctx.systemPrompt`).
- Node >= 22.19 or >= 24, matching dsh.

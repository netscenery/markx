# MarkX

**English** | [简体中文](README.zh-CN.md)

[![Official MCP Registry](https://img.shields.io/badge/MCP%20Registry-io.github.netscenery%2Fmarkx-0A7B83)](https://registry.modelcontextprotocol.io/)
[![netscenery/markx MCP server](https://glama.ai/mcp/servers/netscenery/markx/badges/score.svg)](https://glama.ai/mcp/servers/netscenery/markx)

MarkX has two core surfaces on one deterministic engine: Markdown in, a Mirror JSON document model out. AI is optional and is not part of the parser.

## Try a sample

Open [`examples/quickstart.md`](examples/quickstart.md) in the desktop app. It is a long spec with headings, tables, a code block, and Mermaid diagrams. The same document with optional section IDs is [`examples/quickstart.mx`](examples/quickstart.mx).

To try the MCP server, start it in a clone of this repository and ask the client to outline the sample:

```sh
npx -y markx-mcp
```

Then call `markx_outline` with `path` set to `examples/quickstart.md`, and `markx_read` with one returned section id. More files are listed in [`examples/README.md`](examples/README.md).

## Desktop editor

MarkX is a structured cross-platform desktop Markdown editor for macOS, Windows, and Linux (Wails + React), built for long-lived specs, PRDs, and technical docs.

- Standard `.md` stays clean and portable; optional `.mx` files embed stable section IDs as `<!-- markx:sec:... -->` comments
- 100% offline, without AI
- Rendered and source editing
- Live outline, with collapse, expand, and jump-to-section
- Section change view after the open file is reloaded from disk
- Live reload when another tool writes the open file, keeping the current section in view and leaving unsaved local edits untouched until you choose to reload
- Local section comments stored on this machine
- Optional auto heading numbering that does not mutate source Markdown
- Structural diagnostics for broken links, duplicate headings, unstable anchors, and hard-coded `"see section 3.2"` references
- Impact preview before moving or deleting sections
- Export to numbered Markdown, HTML, PDF, and Word (`.docx`)

![MarkX editor showing the outline and a document page](docs/images/editor-prd.png)

## Coding-agent toolkit

The same pure-Go deterministic Mirror JSON engine powers `markx_outline`, `markx_read`, `markx_links`, `markx_diagnostics`, and `markx_edit` for Cursor, Codex, Grok Build, DeepSeek Harness, and Antigravity. Each tool returns one section or applies one structural edit, so the model does not read or rewrite the whole file.

Counts use `tiktoken` (`cl100k_base`). The baseline is a numbered whole-file read. MarkX is one `markx_outline` plus one `markx_read`.

| Document | Size | Whole-file read | Outline + one section | Ratio |
| --- | --- | ---: | ---: | ---: |
| [Kubernetes Deployment](https://kubernetes.io/docs/concepts/workloads/controllers/deployment/) | 68 KB, 39 sections | 20,701 | 3,954 | 5.2× |
| [Node.js ESM docs](https://nodejs.org/api/esm.html) | 50 KB, 47 sections | 17,422 | 4,718 | 3.7× |
| Internal design doc | 258 KB, 5,296 lines, 181 sections | 100,680 | 19,935 | 5.1× |

Editing 1 paragraph in the Kubernetes doc costs 7,440 tokens with MarkX, versus 36,751 for a whole-file rewrite or 20,748 for a whole-file patch. Gains show up on long documents when a task touches a few sections. Files around 20 KB are similar either way.

## Install

### Any MCP client (`npx`)

The npm package `markx-mcp` starts the stdio server and already includes the `markx` binaries for macOS, Linux, and Windows (amd64 and arm64). The target machine needs Node 18+; it does not need Docker, Go, or a repo clone. Relative tool paths resolve against the client's working directory.

```sh
npx -y markx-mcp
```

Cursor (`mcp.json`):

```json
{
  "mcpServers": {
    "markx": {
      "command": "npx",
      "args": ["-y", "markx-mcp"]
    }
  }
}
```

Codex (ChatGPT):

```sh
codex mcp add markx -- npx -y markx-mcp
```

If a bundled binary is missing for the current OS/arch, the server falls back to `markx` on `PATH` or `MARKX_BINARY`.

### Desktop editor

Download an unsigned desktop package from the [latest release](https://github.com/netscenery/markx/releases/latest):

- macOS Apple Silicon: `MarkX-darwin-arm64.zip`
- macOS Intel: `MarkX-darwin-amd64.zip`
- Windows: `MarkX-windows-amd64-installer.exe`
- Linux: `MarkX-linux-amd64.tar.gz`

These packages are built on GitHub-hosted runners. They are not Developer ID signed or notarized, and they are not Authenticode signed on Windows. If a release does not yet list the Intel zip, build it with `desktop/scripts/desktop-build.sh darwin/amd64 <version>`.

On macOS, unzip the archive, drag `MarkX.app` to Applications, then use one of these first-launch steps:

1. Right-click `MarkX.app` and choose **Open**, then confirm **Open**.
2. Or open **System Settings → Privacy & Security** and choose **Open Anyway**.
3. Optional: if macOS still blocks the app, clear the quarantine attribute:

```sh
xattr -dr com.apple.quarantine /Applications/MarkX.app
```

On Windows, SmartScreen may ask you to confirm with More info → Run anyway. Linux needs GTK 3 and WebKit2GTK 4.1. Packaging, first-launch, and the update plan are in [`desktop/README.md`](desktop/README.md).

To rebuild the packages, push a `v*` tag or run the **Release desktop** workflow.

### DeepSeek Harness

The plugin is published as [`dsh-markx`](https://www.npmjs.com/package/dsh-markx) and already includes the `markx` binaries, so the target machine does not need Go:

```sh
dsh plugin --profile <name> add dsh-markx
```

It is listed in [awesome-dsh-plugin](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/blob/main/data/plugins/netscenery__markx--integrations-dsh.yml) as `netscenery/markx#dsh` (category `docs`). Discover can also add this index directly:

```text
https://fastly.jsdelivr.net/gh/netscenery/markx@main/integrations/dsh/market/index.json
```

Backup edge: `https://gcore.jsdelivr.net/gh/netscenery/markx@main/integrations/dsh/market/index.json`. Step-by-step: [`integrations/dsh/README.md`](integrations/dsh/README.md).

### MCP Registry

MarkX is listed on the [Official MCP Registry](https://registry.modelcontextprotocol.io/) as [`io.github.netscenery/markx`](https://registry.modelcontextprotocol.io/v0.1/servers?search=markx) (version `0.2.1`, status `active`) and on [Glama](https://glama.ai/mcp/servers/netscenery/markx). It is also catalogued on [AskOpenSource](https://askopensource.com/tools/netscenery/markx/).

The published `0.2.1` registry record lists both the npm package `markx-mcp` (`npx`, `stdio`) and the OCI image `ghcr.io/netscenery/markx-mcp:0.2.1` (`stdio`). Prefer `npx -y markx-mcp`. Docker remains an alternative. Mount the directory that holds your Markdown files, because relative tool paths resolve against the server working directory:

```sh
docker run -i --rm -v "$PWD:/work" -w /work ghcr.io/netscenery/markx-mcp:0.2.1
```

### Cursor

The `npx` snippet above is enough for Cursor's MCP config. To install the plugin (skill + MCP server) instead:

```sh
curl -fsSL https://raw.githubusercontent.com/netscenery/markx/main/scripts/install-markx.sh | sh
git clone --depth 1 https://github.com/netscenery/markx.git
mkdir -p ~/.cursor/plugins/local
cp -R markx/integrations/cursor ~/.cursor/plugins/local/markx
```

The script installs a prebuilt `markx` into `~/.local/bin`. Add that directory to `PATH`, then enable MarkX in Cursor's plugins panel and trust it so the MCP server attaches. Windows builds are `markx-windows-amd64.exe` and `markx-windows-arm64.exe` on the [v0.2.0 release](https://github.com/netscenery/markx/releases/tag/v0.2.0). See [`integrations/cursor/README.md`](integrations/cursor/README.md).

### Codex (ChatGPT)

The `codex mcp add markx -- npx -y markx-mcp` command above registers the stdio server. To install the plugin instead:

```sh
codex plugin marketplace add /path/to/markx/integrations
codex plugin add markx@markx
```

### Grok Build

```sh
grok plugin marketplace add /path/to/markx/integrations
grok plugin install markx --trust
```

### Antigravity

```sh
agy plugin install integrations/antigravity
```

The other four hosts do not commit a `markx` binary. Install one with `scripts/install-markx.sh`, put it on `PATH`, or set `MARKX_BINARY`. Building from source still works: `go build -o markx ./cmd/markx`. `integrations/mcp-server/scripts/build.sh` writes platform binaries into each plugin's `server/dist/`.

### CLI

```sh
curl -fsSL https://raw.githubusercontent.com/netscenery/markx/main/scripts/install-markx.sh | sh
markx parse docs/design.md
markx inspect docs/design.md
markx validate docs/design.md
markx outline docs/design.md
markx read docs/design.md --section sec_...
markx links docs/design.md
markx diagnostics docs/design.md
markx convert docs/design.md --to pdf --out docs/design.pdf
markx convert docs/design.md --to docx --backend builtin
```

PDF and DOCX export use the built-in offline converter by default. Pass `--backend pandoc` when Pandoc is installed and you want that converter instead.

`outline`, `read`, `links`, and `diagnostics` print the same compact JSON as `markx agent --op ...`. `markx edit` remains the Editing API command (`--ops` JSON file, draft Markdown). Compact JSON edits stay on `markx agent --op edit --path <file>`.

To build from source instead: `go build -o markx ./cmd/markx`.

## Why MarkX?

Markdown is portable, but most Markdown tools only render text. Long-lived documents need more structure:

- stable section identity
- block ranges and hashes
- document outlines
- explicit link resolution
- diagnostics for broken links and English phrases such as "section 3.2"
- an editor preview of what a section move or delete will touch
- safe draft, preview, and promote editing workflows

MarkX provides the deterministic document model underneath those features. The agent tools do not yet build a knowledge graph between sections, and the outline currently returns the full heading tree in one call.

## Measured on long files

The hero table uses `tiktoken` `cl100k_base`. The baseline is a numbered whole-file read, the shape an agent read tool returns. MarkX is one `markx_outline` plus one `markx_read`, pretty-printed the way the MCP server returns JSON.

The same measurement on shorter files in this repository:

| Document | Size | Whole-file read | Outline + one section | Ratio |
| --- | --- | ---: | ---: | ---: |
| This repository's PRD | 30 KB, 59 sections | 8,747 | 6,110 | 1.4× |

On the 22 KB editor plan in this repository, outline plus one section is 5,136 tokens against a 5,617-token whole-file read.

## Core Idea

```text
Markdown source
  -> deterministic parser
  -> Mirror JSON
  -> viewer / editor / CLI / integrations
  -> optional AI semantic layer
```

Standard `.md` stays clean and portable. MarkX also provides optional enhanced structured Markdown: `.mx` files embed stable section IDs as `<!-- markx:sec:... -->` comments. Writing that syntax is optional.

## Mirror JSON

Mirror JSON is the durable structure produced by MarkX. It contains:

- document metadata
- sections with stable IDs
- blocks with source ranges
- links
- diagnostics
- hashes for change detection

Example shape:

```json
{
  "schema_version": 1,
  "engine": "markx",
  "document": {},
  "sections": [],
  "blocks": [],
  "links": [],
  "diagnostics": []
}
```

## Repository layout

```text
core/                 Go parser, mirror model, editing API
cmd/markx/            CLI
desktop/              Desktop editor (Wails)
packages/viewer/      React editor used by the desktop app
integrations/         Host plugins (DeepSeek Harness, Codex, Cursor, Grok Build, Antigravity)
examples/             Sample Markdown and .mx documents
docs/                 Product requirements and design notes
```

## Editing API

MarkX exposes a structure-aware Editing API in `core.ApplyEdits`. It accepts clean Markdown source plus a list of edit operations, then returns draft Markdown, a draft Mirror JSON model, and a structured diff. The API does not write files by default.

The CLI wrapper can generate a draft from JSON operations:

```bash
markx edit docs/design.md --ops edits.json --out docs/design.draft.md --diff-out draft.diff.json
```

Example operation:

```json
[
  {
    "type": "section.rename",
    "section_id": "sec_...",
    "title": "New Section Title"
  }
]
```

Supported operation types:

- `section.rename`
- `section.move`
- `section.insert`
- `section.delete`
- `block.insert`
- `block.replace`
- `block.delete`

Use `--in-place` to promote the draft back to the source Markdown file.

## Optional Semantic Layer

The semantic layer is separate from the base parser. It consumes Markdown source plus Mirror JSON and produces a semantic reference graph. The base parser never silently links ambiguous natural-language references.

```bash
markx semantic docs/design.md --out design.semantic.json
```

Use `--link` to apply the built-in deterministic heuristic linker:

```bash
markx semantic docs/design.md --link --out design.semantic.json
```

Use `--drift-from` to verify whether previously linked targets changed:

```bash
markx semantic docs/design.md --drift-from design.semantic.json
```

AI integrations can implement the `core.SemanticLinker` interface. The request shape is intentionally small: one reference, its sentence context, and candidate target sections.

## Design Principles

- Deterministic first.
- No AI in the parser.
- Source Markdown remains portable.
- Section numbers and headings are presentation, not identity.
- Stable IDs live in the mirror model.
- AI should handle ambiguity; tools should handle structure.

## Agent Plugins

MarkX ships an out-of-tree plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) under [`integrations/dsh/`](integrations/dsh/). It registers `markx_outline`, `markx_read`, `markx_links`, `markx_diagnostics`, and `markx_edit` — so an LLM navigates and edits Markdown by section/block id instead of reading and rewriting whole files, which is the token saving.

The plugin is a plain-JavaScript bundle that shells out to `markx agent` (a compact JSON helper added to the CLI). Reads happen in that subprocess; a write does not — `markx_edit` asks the CLI for the complete edited document (`--emit-source`) and publishes it through the harness filesystem seam, so the model's write stays subject to the same sandbox, approval, and staleness rules as the built-in `write` tool. See [`integrations/dsh/README.md`](integrations/dsh/README.md) for install and usage.

Install commands are in [Install](#install). DeepSeek Harness can install the published npm package, and the same plugin is listed in awesome-dsh-plugin. A profile can also add the MarkX Discover index directly: enable **Plugins → Experimental plugins → Custom plugin index**, then **Discover → Add index source** → `https://fastly.jsdelivr.net/gh/netscenery/markx@main/integrations/dsh/market/index.json` (backup edge: `https://gcore.jsdelivr.net/gh/netscenery/markx@main/integrations/dsh/market/index.json`).

## Codex, Cursor, Grok Build, and Antigravity Plugins

The same five tools ship as plugins for [Codex](integrations/codex/), [Cursor](integrations/cursor/), [Grok Build](integrations/grok/), and [Antigravity](integrations/antigravity/) under `integrations/`. All four share one dependency-free MCP stdio server (`integrations/mcp-server/`) that spawns `markx agent`, so the tool surface stays identical across hosts. Each plugin bundles the server, a skill or rule that tells the host when to use the tools, and a marketplace index where the host supports one. See [`integrations/README.md`](integrations/README.md) for the install matrix and per-host instructions.

## License

MarkX is licensed under the Apache License 2.0. This covers the core engine, CLI, Mirror JSON and `.mx` specifications, host plugins, viewer, and desktop editor. See [LICENSE](LICENSE).

## Contributing

Contributions are welcome under the Apache 2.0 license. Please open an issue before submitting large changes. Use the [bug report](.github/ISSUE_TEMPLATE/bug_report.yml) or [feature request](.github/ISSUE_TEMPLATE/feature_request.yml) templates so the report includes the surface, platform, and reproduction steps.

## Documentation

See [docs/PRD.md](docs/PRD.md) for the product requirements document. Sample files are in [examples/](examples/). Desktop packaging and first-open steps are in [desktop/README.md](desktop/README.md). Privacy and terms for the plugins are in [PRIVACY.md](PRIVACY.md) and [TERMS.md](TERMS.md). The Chinese overview is [README.zh-CN.md](README.zh-CN.md).

## Listed on

[![MarkX MCP server](https://mcprush.com/badge/markx-mcp/card.svg)](https://mcprush.com/to/markx-mcp?ref=badge)

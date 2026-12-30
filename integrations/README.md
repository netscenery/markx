# MarkX integrations

MarkX is a deterministic Markdown engine that parses documents into sections
and blocks with stable ids. These integrations give AI coding hosts the
`markx_*` tool suite so Markdown documents are navigated and edited by
structure — by section id — instead of whole-file reads and rewrites. That
structure-aware round trip is the token saving.

## Host plugins

| Host | Directory | Manifest | Install |
| --- | --- | --- | --- |
| DeepSeek Harness (dsh) | `dsh/` | `package.json` + `cordis.patch.yml` | local add, or add the Discover index source — see `dsh/README.md` |
| Codex | `codex/` | `plugin.json` + `.mcp.json` | `codex plugin marketplace add <repo>/integrations && codex plugin add markx@markx` |
| Cursor | `cursor/` | `.cursor-plugin/plugin.json` + `mcp.json` | copy to `~/.cursor/plugins/local/markx` |
| Grok Build | `grok/` | `plugin.json` + `.mcp.json` | `grok plugin marketplace add <repo>/integrations && grok plugin install markx --trust` |
| Antigravity | `antigravity/` | `plugin.json` + `mcp_config.json` | `agy plugin install integrations/antigravity` |

The dsh plugin registers the tools natively through the Cordis `ctx.tools`
seam. The other four hosts share one implementation: a dependency-free MCP
stdio server (`mcp-server/`) that each plugin bundles and starts.

DSH has no central plugin index. The dsh bundle is listed through the index at
`dsh/market/index.json`: each DSH profile enables **Plugins → Experimental
plugins → Custom plugin index** and adds the index URL under **Discover → Add
index source**. The URL and the step-by-step are in `dsh/README.md`.

## Shared MCP server

Any MCP client can start the published server with `npx -y markx-mcp` (Node 18+,
bundled `markx` binaries, no Docker, Go, or clone). Cursor uses `"command": "npx"`
and `"args": ["-y", "markx-mcp"]`. Codex (ChatGPT): `codex mcp add markx -- npx -y markx-mcp`.
Docker (`ghcr.io/netscenery/markx-mcp`) remains an alternative. Details:
[`mcp-server/README.md`](mcp-server/README.md).

`mcp-server/server.mjs` is the single source of truth for the five tools
(`markx_outline`, `markx_read`, `markx_links`, `markx_diagnostics`,
`markx_edit`). Each host plugin carries a copy under its `server/` directory;
regenerate them after editing the source:

```sh
cp integrations/mcp-server/server.mjs integrations/<host>/server/server.mjs
```

Each host starts that server with `node`. Cursor fills in `${CURSOR_PLUGIN_ROOT}`,
Grok fills in `${CLAUDE_PLUGIN_ROOT}` (the same directory as `GROK_PLUGIN_ROOT`), and Antigravity fills in `${PLUGIN_ROOT}`.
Codex runs it with `cwd` set to the installed plugin root. None of the launch
commands go through a shell.

The server spawns the MarkX Go CLI (`markx agent`) as a plain argv subprocess
and resolves the binary in this order:

1. `$MARKX_BINARY`, when set to a non-empty string,
2. a platform build beside the server (`server/dist/markx-<os>-<arch>[.exe]`),
3. a `markx` on `PATH`.

## Marketplace indexes

Two marketplace indexes live at the `integrations/` root so one `marketplace
add` covers both hosts that use them:

- `.agents/plugins/marketplace.json` — Codex index (points at `codex/`).
- `.grok-plugin/marketplace.json` — Grok Build index (points at `grok/`).

## Building the markx binaries

`mcp-server/scripts/build.sh` cross-compiles static markx binaries into every
plugin's `server/dist/`, so a deployment machine needs no Go toolchain and no
markx on PATH — just Node, which every target host already brings.

```sh
integrations/mcp-server/scripts/build.sh
```

Go 1.26+ vendors only the host platform by default, so cross-compiling from a
single machine may skip some targets; the script skips those gracefully. Build
natively on each platform (`go build -o markx ./cmd/markx`) or rely on the
PATH fallback when that happens.

## Tool usage

Across every host, the guidance is the same:

- Handle Markdown files (`.md` / `.mx`) with the `markx_*` tools by default —
  do NOT use file read/edit/shell tools on Markdown unless the task needs
  something MarkX cannot do.
- `markx_outline` first for structure and section ids; `markx_read` one
  section by id (never read a whole Markdown file); `markx_links` /
  `markx_diagnostics` for references and structural problems; `markx_edit` to
  change the document by section/block id, with `write` set only when the
  change should be published.
- Section ids derive from the file path and heading text, so re-run
  `markx_outline` after inserting, moving, or renaming headings, and after any
  write.

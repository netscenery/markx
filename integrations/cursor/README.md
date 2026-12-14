# MarkX for Cursor

Structured Markdown editing for Cursor, powered by the MarkX engine. Gives
Cursor the `markx_*` tool suite so `.md` / `.mx` documents are navigated and
edited by section id instead of whole-file reads and rewrites.

## What it provides

- **MCP server** (`server/server.mjs`) exposing five tools:
  `markx_outline`, `markx_read`, `markx_links`, `markx_diagnostics`,
  `markx_edit`.
- **Skill** (`skills/markx/SKILL.md`) that tells Cursor when and how to use
  them.

## Install

Cursor loads plugins from `.cursor-plugin/plugin.json`. Install locally:

```sh
mkdir -p ~/.cursor/plugins/local
cp -R integrations/cursor ~/.cursor/plugins/local/markx
```

Then enable the plugin in Cursor's plugins panel and trust it so its MCP
server attaches. The server path uses `${CURSOR_PLUGIN_ROOT}`, so the same
config works wherever Cursor installs the plugin.

## markx binary

The MCP server resolves the `markx` engine in this order:

1. `$MARKX_BINARY`, when set to a non-empty string,
2. a platform build shipped beside the server (`server/dist/markx-<os>-<arch>[.exe]`),
3. a `markx` on `PATH`.

Build one with `go build -o markx ./cmd/markx` from the MarkX repository, or
run `integrations/mcp-server/scripts/build.sh` to produce the cross-compiled
set. If none resolves, the first tool call fails with an actionable message.

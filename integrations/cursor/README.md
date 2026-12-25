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

Cursor loads plugins from `.cursor-plugin/plugin.json`. Install a prebuilt `markx`, then copy the plugin:

```sh
curl -fsSL https://raw.githubusercontent.com/netscenery/markx/main/scripts/install-markx.sh | sh
git clone --depth 1 https://github.com/netscenery/markx.git
mkdir -p ~/.cursor/plugins/local
cp -R markx/integrations/cursor ~/.cursor/plugins/local/markx
```

Add `~/.local/bin` to `PATH` if needed. Then enable the plugin in Cursor's plugins panel and trust it so its MCP server attaches. The server path uses `${CURSOR_PLUGIN_ROOT}`, so the same config works wherever Cursor installs the plugin.

Privacy and terms: [PRIVACY.md](../../PRIVACY.md), [TERMS.md](../../TERMS.md).

## markx binary

The MCP server resolves the `markx` engine in this order:

1. `$MARKX_BINARY`, when set to a non-empty string,
2. a platform build shipped beside the server (`server/dist/markx-<os>-<arch>[.exe]`),
3. a `markx` on `PATH`.

The install script above puts a release build on `PATH`. To build from source instead: `go build -o markx ./cmd/markx`, or run `integrations/mcp-server/scripts/build.sh` to produce the cross-compiled set. If none resolves, the first tool call fails with an actionable message.

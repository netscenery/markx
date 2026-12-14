# MarkX for Antigravity

Structured Markdown editing for Antigravity, powered by the MarkX engine.
Gives Antigravity the `markx_*` tool suite so `.md` / `.mx` documents are
navigated and edited by section id instead of whole-file reads and rewrites.

## What it provides

- **MCP server** (`server/server.mjs`) exposing five tools:
  `markx_outline`, `markx_read`, `markx_links`, `markx_diagnostics`,
  `markx_edit`.
- **Rule** (`rules/AGENTS.md`) that tells Antigravity when and how to use
  them.
- **Skill** (`skills/markx/SKILL.md`) with the same guidance.

## Install

Validate and install the plugin:

```sh
agy plugin validate --strict integrations/antigravity
agy plugin install integrations/antigravity
```

The plugin's `mcp_config.json` attaches the MCP server when the plugin is
enabled; `${PLUGIN_ROOT}` is expanded by Antigravity at load time.

## markx binary

The MCP server resolves the `markx` engine in this order:

1. `$MARKX_BINARY`, when set to a non-empty string,
2. a platform build shipped beside the server (`server/dist/markx-<os>-<arch>[.exe]`),
3. a `markx` on `PATH`.

Build one with `go build -o markx ./cmd/markx` from the MarkX repository, or
run `integrations/mcp-server/scripts/build.sh` to produce the cross-compiled
set. If none resolves, the first tool call fails with an actionable message.

# MarkX for Grok Build

Structured Markdown editing for Grok Build, powered by the MarkX engine.
Gives Grok Build the `markx_*` tool suite so `.md` / `.mx` documents are
navigated and edited by section id instead of whole-file reads and rewrites.

## What it provides

- **MCP server** (`server/server.mjs`) exposing five tools:
  `markx_outline`, `markx_read`, `markx_links`, `markx_diagnostics`,
  `markx_edit`.
- **Skill** (`skills/markx/SKILL.md`) that tells Grok Build when and how to
  use them.

## Install

Add the local marketplace and install the plugin:

```sh
grok plugin marketplace add /path/to/markx/integrations
grok plugin install markx --trust
```

`--trust` is required so the plugin's `.mcp.json` servers attach to the
session. The server path uses `${CLAUDE_PLUGIN_ROOT}`, which Grok sets to the
installed plugin directory. Validate before publishing:

```sh
grok plugin validate integrations/grok
```

## markx binary

The MCP server resolves the `markx` engine in this order:

1. `$MARKX_BINARY`, when set to a non-empty string,
2. a platform build shipped beside the server (`server/dist/markx-<os>-<arch>[.exe]`),
3. a `markx` on `PATH`.

Build one with `go build -o markx ./cmd/markx` from the MarkX repository, or
run `integrations/mcp-server/scripts/build.sh` to produce the cross-compiled
set. If none resolves, the first tool call fails with an actionable message.

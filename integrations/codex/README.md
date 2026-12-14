# MarkX for Codex

Structured Markdown editing for Codex, powered by the MarkX engine. Gives
Codex the `markx_*` tool suite so `.md` / `.mx` documents are navigated and
edited by section id instead of whole-file reads and rewrites.

## What it provides

- **MCP server** (`server/server.mjs`) exposing five tools:
  `markx_outline`, `markx_read`, `markx_links`, `markx_diagnostics`,
  `markx_edit`.
- **Skill** (`skills/markx/SKILL.md`) that tells Codex when and how to use
  them.

## Install

From the repository root, add the local marketplace and install the plugin:

```sh
codex plugin marketplace add /path/to/markx/integrations
codex plugin add markx@markx
```

Or install from a published marketplace once one exists:

```sh
codex plugin marketplace add netscenery/markx
codex plugin add markx@markx
```

## markx binary

The MCP server resolves the `markx` engine in this order:

1. `$MARKX_BINARY`, when set to a non-empty string,
2. a platform build shipped beside the server (`server/dist/markx-<os>-<arch>[.exe]`),
3. a `markx` on `PATH`.

Build one with `go build -o markx ./cmd/markx` from the MarkX repository, or
run `integrations/mcp-server/scripts/build.sh` to produce the cross-compiled
set. If none resolves, the first tool call fails with an actionable message.

# markx-mcp

[![Official MCP Registry](https://img.shields.io/badge/MCP%20Registry-io.github.netscenery%2Fmarkx-0A7B83)](https://registry.modelcontextprotocol.io/)
[![netscenery/markx MCP server](https://glama.ai/mcp/servers/netscenery/markx/badges/score.svg)](https://glama.ai/mcp/servers/netscenery/markx)

A dependency-free MCP (Model Context Protocol) stdio server that exposes the
MarkX structured-Markdown tool suite. It is the shared engine behind the
Codex, Cursor, Grok Build, and Antigravity plugins under `integrations/`.

## Why

Reading and editing Markdown by whole files burns tokens and loses structure.
MarkX parses a document into sections and blocks with stable ids, so an agent
can navigate and change a document by id:

- `markx_outline` — document structure + section ids (call first)
- `markx_read` — one section's text + its block ids
- `markx_links` — every link with internal / external / broken status
- `markx_diagnostics` — broken links, hard-coded numbers, duplicate headings
- `markx_edit` — structure-aware edits by section/block id

Each tool is backed by the MarkX Go CLI (`markx agent`), spawned as a plain
argv subprocess — never a shell — so no quoting exists.

## Tools

| Tool | Purpose |
| --- | --- |
| `markx_outline` | Document structure + section ids. Call FIRST for any Markdown task. |
| `markx_read` | One section's text + its block ids by section id (or whole file, capped). |
| `markx_links` | Every link with internal / external / broken status. |
| `markx_diagnostics` | Broken links, hard-coded section numbers, duplicate headings, structural problems. |
| `markx_edit` | Structure-aware edits by section/block id; `write: true` publishes the change. The result includes post-edit link and heading-anchor diagnostics. |

## Install

Any MCP client can start the server with Node 18+ and no Docker, Go, or repo clone:

```sh
npx -y markx-mcp
```

The published package bundles `markx` binaries for macOS arm64/x64, Linux
x64/arm64, and Windows x64/arm64. Relative tool paths resolve against the
client's working directory.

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

Docker remains an alternative. Mount the directory that holds your Markdown
files, because relative tool paths resolve against the server working directory:

```sh
docker run -i --rm -v "$PWD:/work" -w /work ghcr.io/netscenery/markx-mcp:0.2.0
```

The same server is published as [`io.github.netscenery/markx`](https://registry.modelcontextprotocol.io/v0.1/servers?search=markx)
on the Official MCP Registry (version `0.2.0`, status `active`) and listed on
[Glama](https://glama.ai/mcp/servers/netscenery/markx). The published `0.2.0`
record currently points at the OCI image; this repository's `server.json` also
lists the npm package for the next registry publish.

## markx binary resolution

The server locates the `markx` engine lazily, in this order:

1. `$MARKX_BINARY`, when set to a non-empty string,
2. a platform build placed beside the server
   (`dist/markx-<os>-<arch>[.exe]`, then the server directory itself),
3. a `markx` on `PATH`.

Resolution is lazy: a missing binary fails the first tool call with an
actionable message, not server start.

The npm package is packed with `integrations/mcp-server/scripts/pack.mjs`
(`npm pack` runs it through `prepack`). To populate plugin `server/dist/`
directories from a checkout, run:

```sh
integrations/mcp-server/scripts/build.sh
```

It cross-compiles static binaries into each plugin's `server/dist/`. Note that
Go 1.26+ vendors only the host platform by default, so cross-compiling from a
single machine may skip some targets; build natively on each platform or rely
on the PATH fallback when that happens.

## Writes

`markx_edit` with `write: true` asks the CLI for the complete edited document
(`--emit-source`) and publishes those bytes itself, guarded by a content-hash
version check taken BEFORE the edit is computed, so a file that changed
underneath the operation fails with a re-read hint instead of silently
discarding the concurrent change. Hosts keep their own approval and sandbox
policies on top of the tool call.

## Run standalone

The server speaks MCP over stdio (JSON-RPC 2.0, newline-delimited) and runs
anywhere Node >= 18 runs, with zero npm dependencies:

```sh
npx -y markx-mcp
# or, from a checkout:
node integrations/mcp-server/server.mjs
```

Point any MCP client at it, or let a host plugin start it for you.

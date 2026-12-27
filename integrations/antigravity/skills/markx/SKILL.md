---
name: markx
description: Use the MarkX structured-Markdown tools when reading, navigating, auditing, or editing Markdown documents (.md/.mx) — outline a document, read one section by id, list links, run diagnostics, or apply structure-aware edits by section/block id instead of whole-file read/rewrite.
---

# MarkX (Antigravity)

This plugin gives Antigravity the MarkX structured-Markdown tool suite so documents are navigated and edited by structure, not by whole-file reads and rewrites. That structure-aware round trip is the token saving: a section read returns only that section, and an edit addresses structure by id and never reproduces surrounding text.

## Tools

| Tool | Purpose |
| --- | --- |
| `markx_outline` | Document structure + section ids. Call FIRST for any Markdown task. |
| `markx_read` | One section's text + its block ids by section id (or whole file, capped). |
| `markx_links` | Every link with internal / external / broken status. |
| `markx_diagnostics` | Broken links, hard-coded section numbers, duplicate headings, structural problems. |
| `markx_edit` | Structure-aware edits by section/block id; `write: true` publishes the change. |

## Usage guidelines

- Handle Markdown files (`.md` / `.mx`) with the `markx_*` tools by default — do NOT use file read/edit/shell tools on Markdown unless the task needs something MarkX cannot do.
- `markx_outline` first for structure and section ids; `markx_read` one section by id (never read a whole Markdown file); `markx_links` / `markx_diagnostics` for references and structural problems; `markx_edit` to change the document by section/block id, with `write` set only when the change should be published.
- Section ids derive from the file path and heading text, so re-run `markx_outline` after inserting, moving, or renaming headings, and after any write.
- Block ids for `block.insert` / `block.replace` / `block.delete` come from `markx_read`.
- After `markx_edit`, read the returned `diagnostics` and `link_check` for broken internal links or heading anchors, including references in nearby Markdown files.

## markx binary resolution

The MCP server locates the `markx` engine in this order:

1. `$MARKX_BINARY`, when set to a non-empty string,
2. a platform build shipped beside the server (`server/dist/markx-<os>-<arch>[.exe]`, then `server/`),
3. a `markx` on `PATH`.

If none resolves, the first tool call fails with an actionable message. Build one with
`go build -o markx ./cmd/markx` from the MarkX repository, or run
`integrations/mcp-server/scripts/build.sh` to produce the cross-compiled set.

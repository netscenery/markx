# MarkX (Antigravity Plugin)

This plugin gives Antigravity the MarkX structured-Markdown tool suite so documents are navigated and edited by structure, not by whole-file reads and rewrites.

- Handle Markdown files (`.md` / `.mx`) with the `markx_*` MCP tools by default — do NOT use file read/edit/shell tools on Markdown unless the task needs something MarkX cannot do.
- `markx_outline` first for structure and section ids; `markx_read` one section by id (never read a whole Markdown file); `markx_links` / `markx_diagnostics` for references and structural problems; `markx_edit` to change the document by section/block id, with `write` set only when the change should be published.
- Section ids derive from the file path and heading text, so re-run `markx_outline` after inserting, moving, or renaming headings, and after any write.
- Block ids for `block.insert` / `block.replace` / `block.delete` come from `markx_read`.

## markx binary resolution

The MCP server locates the `markx` engine in this order:

1. `$MARKX_BINARY`, when set to a non-empty string,
2. a platform build shipped beside the server (`server/dist/markx-<os>-<arch>[.exe]`, then `server/`),
3. a `markx` on `PATH`.

If none resolves, the first tool call fails with an actionable message. Build one with
`go build -o markx ./cmd/markx` from the MarkX repository, or run
`integrations/mcp-server/scripts/build.sh` to produce the cross-compiled set.

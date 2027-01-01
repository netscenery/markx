# Sample documents

Open these files in the MarkX desktop app, or pass them to `npx -y markx-mcp`.

| File | Use |
| --- | --- |
| [`quickstart.md`](quickstart.md) | Long sample spec with headings, tables, a code block, and Mermaid diagrams. Start here. |
| [`quickstart.mx`](quickstart.mx) | The same spec with optional `<!-- markx:sec:... -->` section IDs. |
| [`design.md`](design.md) | Short fixture with a duplicate heading, a hard-coded section number, and a broken link. Useful for diagnostics. |

From a clone of this repository:

```sh
# Desktop: File → Open, then choose examples/quickstart.md

# MCP: start the server in this directory, then call markx_outline
npx -y markx-mcp
```

Ask the MCP client to run `markx_outline` with `path` set to `examples/quickstart.md`, then `markx_read` with one returned section id.

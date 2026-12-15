# MarkX

MarkX is a deterministic Markdown engine for structured documents.

It parses Markdown into a persistent **Mirror JSON** model that can power viewers, editors, CLIs, MCP servers, and optional AI semantic analyzers.

The base layer is fully non-AI. AI is an optional enhancement for semantic links, reference drift checks, and review workflows.

## Why MarkX?

Markdown is portable, but most Markdown tools only render text. Long-lived documents need more structure:

- stable section identity
- block ranges and hashes
- document outlines
- explicit link resolution
- diagnostics for broken links and hard-coded section numbers
- impact analysis after section edits
- safe draft/preview/promote editing workflows

MarkX provides the deterministic document model underneath those features.

## Core Idea

```text
Markdown source
  -> deterministic parser
  -> Mirror JSON
  -> viewer / editor / CLI / integrations
  -> optional AI semantic layer
```

Markdown stays clean. MarkX does not require users to write wikilinks or private syntax.

## Mirror JSON

Mirror JSON is the durable structure produced by MarkX. It contains:

- document metadata
- sections with stable IDs
- blocks with source ranges
- links
- diagnostics
- hashes for change detection

Example shape:

```json
{
  "schema_version": 1,
  "engine": "markx",
  "document": {},
  "sections": [],
  "blocks": [],
  "links": [],
  "diagnostics": []
}
```

## Planned Packages

```text
core/           Go parser, mirror model, reconciliation
cmd/markx/      CLI tools
schemas/        JSON schema for Mirror JSON
packages/viewer React viewer
packages/editor React editor
```

The first implementation target is Go core plus CLI.

## Getting Started

> Coming soon. Milestone 1 (core parser + CLI) is under active development.

## Editing API

MarkX exposes a structure-aware Editing API in `core.ApplyEdits`. It accepts clean Markdown source plus a list of edit operations, then returns draft Markdown, a draft Mirror JSON model, and a structured diff. The API does not write files by default.

The CLI wrapper can generate a draft from JSON operations:

```bash
markx edit docs/design.md --ops edits.json --out docs/design.draft.md --diff-out draft.diff.json
```

Example operation:

```json
[
  {
    "type": "section.rename",
    "section_id": "sec_...",
    "title": "New Section Title"
  }
]
```

Supported operation types:

- `section.rename`
- `section.move`
- `section.insert`
- `section.delete`
- `block.insert`
- `block.replace`
- `block.delete`

Use `--in-place` to promote the draft back to the source Markdown file.

## Optional Semantic Layer

The semantic layer is separate from the base parser. It consumes Markdown source plus Mirror JSON and produces a semantic reference graph. The base parser never silently links ambiguous natural-language references.

```bash
markx semantic docs/design.md --out design.semantic.json
```

Use `--link` to apply the built-in deterministic heuristic linker:

```bash
markx semantic docs/design.md --link --out design.semantic.json
```

Use `--drift-from` to verify whether previously linked targets changed:

```bash
markx semantic docs/design.md --drift-from design.semantic.json
```

AI integrations can implement the `core.SemanticLinker` interface. The request shape is intentionally small: one reference, its sentence context, and candidate target sections.

## MVP Roadmap

1. Parse Markdown into Mirror JSON.
2. Preserve stable section IDs across edits.
3. Define `.mx` format with embedded stable IDs.
4. Provide CLI commands: `parse`, `inspect`, `validate`.
5. Build a read-only structured viewer.
6. Provide an Editing API for programmatic document operations.
7. Add optional AI semantic reference analysis.

## Design Principles

- Deterministic first.
- No AI in the parser.
- Source Markdown remains portable.
- Section numbers and headings are presentation, not identity.
- Stable IDs live in the mirror model.
- AI should handle ambiguity; tools should handle structure.

## Agent Plugins

MarkX ships an out-of-tree plugin for [DeepSeek Harness](https://github.com/deepseek-ai/deepseek-harness) under [`integrations/dsh/`](integrations/dsh/). It registers `markx_outline`, `markx_read`, `markx_links`, `markx_diagnostics`, and `markx_edit` — so an LLM navigates and edits Markdown by section/block id instead of reading and rewriting whole files, which is the token saving.

The plugin is a plain-JavaScript bundle that shells out to `markx agent` (a compact JSON helper added to the CLI). Reads happen in that subprocess; a write does not — `markx_edit` asks the CLI for the complete edited document (`--emit-source`) and publishes it through the harness filesystem seam, so the model's write stays subject to the same sandbox, approval, and staleness rules as the built-in `write` tool. See [`integrations/dsh/README.md`](integrations/dsh/README.md) for install and usage.

DSH has no central plugin index, so each DSH profile adds the MarkX index source once: enable **Plugins → Experimental plugins → Custom plugin index**, then **Discover → Add index source** → `https://fastly.jsdelivr.net/gh/netscenery/markx@main/integrations/dsh/market/index.json` (backup edge: `https://gcore.jsdelivr.net/gh/netscenery/markx@main/integrations/dsh/market/index.json`). The **MarkX** card then opens and installs from the git source pinned in the index. No account is needed, but the source URL has to be added per profile — it is not a global search. The step-by-step is in [`integrations/dsh/README.md`](integrations/dsh/README.md).

## Codex, Cursor, Grok Build, and Antigravity Plugins

The same five tools ship as plugins for [Codex](integrations/codex/), [Cursor](integrations/cursor/), [Grok Build](integrations/grok/), and [Antigravity](integrations/antigravity/) under `integrations/`. All four share one dependency-free MCP stdio server (`integrations/mcp-server/`) that spawns `markx agent`, so the tool surface stays identical across hosts. Each plugin bundles the server, a skill or rule that tells the host when to use the tools, and a marketplace index where the host supports one. See [`integrations/README.md`](integrations/README.md) for the install matrix and per-host instructions.

## Swallow Integration

[Swallow](https://github.com/user/swallow) is an AI-powered knowledge management application. It embeds MarkX core for single-file Markdown parsing and structured preview. Swallow has its own multi-format document graph and does not depend on MarkX for multi-document indexing.

## License

MarkX uses a split license model:

- **Core, CLI, Mirror JSON spec, `.mx` format spec** — Apache License 2.0. Free to use, embed, and build upon.
- **Viewer and Editor** — License TBD. These components are planned for product use and will be licensed separately.

See [LICENSE](LICENSE) for details.

## Contributing

Contributions to the core engine and CLI are welcome under the Apache 2.0 license. Please open an issue before submitting large changes.

## Documentation

See [docs/PRD.md](docs/PRD.md) for the product requirements document.

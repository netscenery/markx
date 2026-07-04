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

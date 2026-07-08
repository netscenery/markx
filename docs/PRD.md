# MarkX PRD

## 1. Product Summary

MarkX is a deterministic, AI-ready Markdown editor and document engine. It parses Markdown into a persistent Mirror JSON model, powers a structured editor, and provides optional AI-assisted review workflows. AI is optional and never part of the base parser.

MarkX exists for long-lived documents that change over time: design docs, product specs, research notes, standards, manuals, papers, and knowledge bases. These documents need more than Markdown rendering. They need stable sections, block identities, references, diagnostics, impact analysis, and safe editing workflows.

Core principles:

> The base layer is fully deterministic. AI only augments semantic analysis when explicitly enabled.

> MarkX must remain useful without AI. Paid AI features should enhance editing, review, and synchronization rather than compensate for weak core editor behavior.

> MarkX is an editor, not an AI agent workspace. AI interactions should appear as contextual actions, comments, review suggestions, and structured edits, not as a primary chat surface.

## 2. Problem

Markdown is portable and pleasant to write, but most Markdown tools treat documents as text plus rendered HTML. They do not maintain a stable structural model.

This creates problems for serious documents:

- Section numbers change, but references like “see section 3.2” become stale.
- Headings are renamed or moved, but downstream references are not tracked.
- Natural-language references such as “the above design” are invisible to tooling.
- Large document edits cannot easily report their impact area.
- AI-assisted edits often rewrite text without preserving document structure.
- Viewers and editors repeatedly re-parse raw Markdown instead of sharing a durable document model.

MarkX solves the deterministic part first: parse Markdown into a stable mirror structure that survives restarts and can be used by viewers, editors, CLIs, and optional AI analyzers.

## 3. Goals

1. Parse Markdown into a deterministic Mirror JSON model.
2. Preserve stable identities for sections and blocks across edits.
3. Provide a read-only structured viewer based on Mirror JSON.
4. Provide a competitive structured Markdown editor that works without AI.
5. Detect deterministic document issues such as duplicate headings, broken links, hard-coded section numbers, and unstable anchors.
6. Keep source Markdown clean. Do not force users to write wikilinks or private syntax.
7. Support internal section links, automatic heading numbering, and reference maintenance.
8. Support optional semantic linking, AI review, and drift verification as paid enhancement layers.
9. Make single-file parsing, editing, and preview reusable by Swallow, CLIs, MCP servers, and other editors.

## 4. Non-Goals for MVP

- No mandatory AI dependency.
- No AI chat-first product surface. MarkX should not become an agent workspace.
- No proprietary Markdown dialect requirement.
- No automatic semantic rewrite of user text.
- No attempt to replace Pandoc, CommonMark, or existing renderers.
- No real-time multi-user collaboration in MVP.
- No knowledge-base workspace, graph view, or knowledge heatmap in MarkX. Those belong to Swallow.
- No multi-document vault management in MarkX. Cross-file references may be understood, but MarkX does not own the multi-document product surface.

## 5. Product Architecture

```text
Markdown source
  -> deterministic parser
  -> Mirror JSON
  -> editor / viewer / CLI / integrations
  -> optional contextual AI review layer
```

### 5.1 Deterministic Parser

The parser must work without AI and without network access.

Responsibilities:

- Parse Markdown blocks and inline links.
- Build a heading tree.
- Assign or reconcile stable section IDs.
- Assign block IDs where useful.
- Track byte offsets and line/column ranges.
- Compute content hashes.
- Extract explicit links, images, footnotes, code blocks, tables, frontmatter, and anchors.
- Emit diagnostics for structural risks.

Initial compatibility target:

- CommonMark is the deterministic baseline for MVP.
- Common extensions such as GFM tables, task lists, footnotes, and frontmatter may be detected or preserved where useful, but they are not part of the initial compatibility guarantee unless explicitly promoted into the supported extension set.
- Unsupported or partially supported Markdown should be surfaced through diagnostics rather than silently normalized into a private MarkX dialect.

The parser should not infer ambiguous semantic references. For example, “the above design” is not linked by the base parser.

### 5.2 Mirror JSON

Mirror JSON is the durable, structured representation of a Markdown document. It is the contract between parser, viewer, editor, and optional AI modules.

Mirror JSON should be:

- Deterministic
- Versioned
- Stable across process restarts
- Friendly to diffing
- Independent of any UI framework
- Usable by non-AI tools

### 5.3 Editor and Viewer

The editor is the primary MarkX product surface. It should provide a strong non-AI editing experience before any AI capability is enabled.

Free editor capabilities:

- Render and edit Markdown content.
- Support a rendered editing surface and source Markdown mode.
- Show document outline.
- Highlight the current section.
- Jump between sections.
- Support internal section links.
- Support optional automatic heading numbering in the rendered surface.
- Maintain links when headings are renamed or moved where deterministic repair is possible.
- Show broken links and structural diagnostics.
- Show diagnostics.
- Show explicit link targets.
- Show section metadata for debugging where useful.

Heading numbering follows a clean-source default: MarkX may display generated numbers during editing without rewriting Markdown. Materializing heading numbers into Markdown is a document/export setting for interoperability with other editors. Detailed rules are specified in [Heading Numbering Design](heading-numbering-design.md).

### 5.4 Editing API

The Editing API provides programmatic, structure-aware operations on Mirror JSON that write back to clean Markdown. It is not a UI. It is the interface that editor commands, review workflows, integrations, and optional AI modules call.

API operations:

- Section rename, move, insert, delete.
- Block-level insert, replace, delete.
- Draft mirror: produce a proposed new mirror without modifying source.
- Promote draft: apply draft changes back to source Markdown.
- Diff preview: structured diff between current mirror and draft.
- Preserve source Markdown portability after every write-back.

### 5.5 Product Layers

MarkX has two product layers:

1. **Free editor layer**
   - Local Markdown editing.
   - Rendered/source editing modes.
   - Document outline.
   - Internal section links.
   - Automatic heading numbering.
   - Link validation and deterministic repair.
   - Export and local file workflows.

2. **Paid AI layer**
   - AI-assisted review.
   - Comment and annotation generation.
   - Suggested edits with explicit accept/reject.
   - Section-level rewrite, expansion, condensation, and style normalization.
   - Reference drift detection for ambiguous natural-language references.
   - Impact analysis after section changes.

The paid AI layer must be additive. Core editing, navigation, linking, and deterministic diagnostics remain available without AI.

### 5.6 Optional AI Semantic Layer

AI is not part of the parser. AI consumes Mirror JSON and selected text ranges.

Optional AI capabilities:

- Detect semantic references such as “the above design”.
- Link ambiguous phrases to candidate sections.
- Verify whether a reference still holds after target content changes.
- Build a semantic graph over sections and blocks.
- Produce review comments and suggested edits, never silent rewrites.
- Assist with comment-based co-review workflows.
- Explain why a section may need updates after a referenced section changes.

The AI layer should operate on small, targeted inputs:

```text
reference sentence + candidate target sections -> structured JSON decision
```

It should not require sending the full document unless explicitly requested.

### 5.7 AI Interaction Model

MarkX should not use a persistent AI chat panel as its primary AI interface.

AI interactions should be contextual:

- Select text or section → ask for review, rewrite, summarize, expand, or simplify.
- Run document review → receive comments anchored to sections, blocks, or ranges.
- Open diagnostics/review panel → inspect AI suggestions.
- Accept/reject individual suggestions.
- Apply structured edits through the Editing API.

Rationale:

- MarkX's product identity is an editor, not an AI agent workspace.
- A chat panel competes for layout space and shifts the product toward agent interaction.
- Review comments and inline suggestions fit document editing better than free-form conversation.
- Swallow owns broad multi-document AI interaction and knowledge-base workflows.

AI may still expose a command palette or contextual prompt input for a selected range, but it should be transient and anchored to the editor context.

## 6. Mirror JSON Draft Schema

### 6.1 Top-Level Shape

```json
{
  "schema_version": 1,
  "engine": "markx",
  "engine_version": "0.1.0",
  "document": {},
  "sections": [],
  "blocks": [],
  "links": [],
  "diagnostics": []
}
```

### 6.2 Document

```json
{
  "id": "doc_01J...",
  "path": "docs/design.md",
  "title": "Design Document",
  "content_hash": "sha256:...",
  "size": 12345,
  "mtime": 1780000000,
  "indexed_at": "2026-07-04T00:00:00Z"
}
```

### 6.3 Source Ranges

UTF-8 byte offsets are canonical. UTF-16 offsets may be included as derived editor interop metadata.

Mirror JSON ranges must include UTF-8 byte offsets and line/column positions as the stable source-location contract. UTF-16 code-unit offsets may be emitted for browser/editor integrations, but they are derived from source text and must not replace byte offsets as the canonical representation.

```json
{
  "start_byte": 1200,
  "end_byte": 1216,
  "start_line": 42,
  "end_line": 42,
  "start_column": 1,
  "end_column": 17,
  "utf16": {
    "start_offset": 1198,
    "end_offset": 1214,
    "start_column": 1,
    "end_column": 17
  }
}
```

The `utf16` object is optional and should be omitted unless requested by an editor, viewer, or integration that needs browser-compatible offsets.

### 6.4 Section

Section numbers, heading text, and paths are not identity. They are current presentation data. Identity is always the stable `id`.

```json
{
  "id": "sec_01J...",
  "fingerprint": "a1b2c3d4e5f6...",
  "file": "docs/design.md",
  "level": 2,
  "number": "3.2",
  "title": "Architecture",
  "title_norm": "architecture",
  "heading_range": {
    "start_byte": 1200,
    "end_byte": 1216,
    "start_line": 42,
    "end_line": 42,
    "start_column": 1,
    "end_column": 17
  },
  "content_range": {
    "start_byte": 1217,
    "end_byte": 2450,
    "start_line": 43,
    "end_line": 88,
    "start_column": 1,
    "end_column": 1
  },
  "content_hash": "sha256:...",
  "simhash": "0x...",
  "parent_id": "sec_01J...",
  "child_ids": ["sec_01J..."],
  "prev_id": "sec_01J...",
  "next_id": "sec_01J...",
  "status": "active"
}
```

### 6.5 Block

Blocks use tree-based nesting. Container blocks (list, list_item, blockquote, table) carry a `children` array. Leaf blocks (paragraph, code_block, thematic_break) do not.

This matches the structure of CommonMark AST and avoids the need to reconstruct trees from flat parent_id references. Viewers render recursively, editors operate on subtrees, and the JSON mirrors the document's natural hierarchy.

Leaf block example:

```json
{
  "id": "blk_01J...",
  "section_id": "sec_01J...",
  "type": "paragraph",
  "range": {
    "start_byte": 1300,
    "end_byte": 1450,
    "start_line": 46,
    "end_line": 49,
    "start_column": 1,
    "end_column": 1
  },
  "text_hash": "sha256:...",
  "status": "active"
}
```

Nested block example (list with sub-list):

```json
{
  "id": "blk_01J...",
  "section_id": "sec_01J...",
  "type": "list",
  "ordered": false,
  "range": { "..." : "..." },
  "text_hash": "sha256:...",
  "status": "active",
  "children": [
    {
      "id": "blk_01J...",
      "section_id": "sec_01J...",
      "type": "list_item",
      "range": { "..." : "..." },
      "text_hash": "sha256:...",
      "status": "active",
      "children": [
        {
          "id": "blk_01J...",
          "section_id": "sec_01J...",
          "type": "paragraph",
          "range": { "..." : "..." },
          "text_hash": "sha256:...",
          "status": "active"
        },
        {
          "id": "blk_01J...",
          "section_id": "sec_01J...",
          "type": "list",
          "ordered": true,
          "range": { "..." : "..." },
          "text_hash": "sha256:...",
          "status": "active",
          "children": ["..."]
        }
      ]
    }
  ]
}
```

Block type categories:

Container blocks (have `children`):

- `list` — also carries `ordered: bool`
- `list_item`
- `blockquote`
- `table` — children are `table_row`
- `table_row` — children are `table_cell`
- `table_cell`

Leaf blocks (no `children`):

- `heading`
- `paragraph`
- `code_block`
- `html_block`
- `thematic_break`
- `footnote`

The top-level `blocks` array in Mirror JSON contains section-level blocks (the roots of each block tree). Runtime consumers that need flat ID lookup should build an index from the tree at load time.

### 6.6 Link

Base links are deterministic links explicitly present in Markdown.

```json
{
  "id": "lnk_01J...",
  "source_block_id": "blk_01J...",
  "source_section_id": "sec_01J...",
  "range": {
    "start_byte": 3310,
    "end_byte": 3320,
    "start_line": 101,
    "end_line": 101,
    "start_column": 12,
    "end_column": 22
  },
  "text": "architecture section",
  "href": "#architecture",
  "target": {
    "kind": "section",
    "section_id": "sec_01J...",
    "path": "docs/design.md"
  },
  "kind": "markdown_link",
  "status": "active"
}
```

### 6.7 Diagnostic

```json
{
  "id": "diag_01J...",
  "severity": "warning",
  "code": "hard_coded_section_number",
  "message": "This paragraph appears to reference a section number directly.",
  "range": {
    "start_byte": 4100,
    "end_byte": 4112,
    "start_line": 130,
    "end_line": 130,
    "start_column": 28,
    "end_column": 40
  },
  "related_section_ids": ["sec_01J..."],
  "status": "open"
}
```

Initial diagnostic codes:

- `duplicate_heading`
- `broken_link`
- `hard_coded_section_number`
- `missing_heading_text`
- `unstable_anchor`
- `orphan_footnote`
- `unsupported_markdown`

### 6.8 Diff

The output of `markx diff old.mirror.json new.mirror.json`. Designed for programmatic consumption by CI pipelines, Swallow AI agent, and CLI human-readable rendering.

#### Top-Level Shape

```json
{
  "schema_version": 1,
  "old_document": {
    "id": "doc_01J...",
    "path": "docs/design.md",
    "content_hash": "sha256:aaa..."
  },
  "new_document": {
    "id": "doc_01J...",
    "path": "docs/design.md",
    "content_hash": "sha256:bbb..."
  },
  "sections": [],
  "blocks": [],
  "links": [],
  "diagnostics": [],
  "summary": {}
}
```

#### Section Change Entry

A section can undergo multiple changes simultaneously (e.g. renamed + moved + content modified). The `changes` array lists all applicable change types.

```json
{
  "id": "sec_01J...",
  "status": "changed",
  "changes": ["renamed", "content_modified"],
  "old": {
    "title": "Architecture",
    "number": "3.2",
    "parent_id": "sec_01J...",
    "content_hash": "sha256:..."
  },
  "new": {
    "title": "System Architecture",
    "number": "3.2",
    "parent_id": "sec_01J...",
    "content_hash": "sha256:..."
  }
}
```

Section status values: `added`, `removed`, `changed`, `unchanged`.

Section change types: `renamed`, `moved`, `content_modified`, `level_changed`, `reordered`.

Sections with status `unchanged` are omitted from the diff output by default.

#### Block Change Entry

```json
{
  "id": "blk_01J...",
  "section_id": "sec_01J...",
  "status": "added",
  "type": "paragraph",
  "new": {
    "range": { "start_line": 46, "end_line": 49 }
  }
}
```

Block status values: `added`, `removed`, `modified`.

#### Link Change Entry

```json
{
  "id": "lnk_01J...",
  "status": "broken",
  "text": "architecture section",
  "href": "#architecture",
  "reason": "target_section_removed",
  "removed_section_id": "sec_01J..."
}
```

Link status values: `added`, `removed`, `changed`, `broken`.

#### Diagnostic Change Entry

```json
{
  "id": "diag_01J...",
  "status": "new",
  "severity": "warning",
  "code": "broken_link",
  "message": "Link target #architecture no longer exists."
}
```

Diagnostic status values: `new`, `resolved`.

#### Summary

```json
{
  "sections_added": 1,
  "sections_removed": 0,
  "sections_changed": 2,
  "blocks_added": 3,
  "blocks_removed": 1,
  "blocks_modified": 4,
  "links_broken": 1,
  "diagnostics_new": 2,
  "diagnostics_resolved": 0
}
```

The summary enables quick pass/fail decisions in CI without parsing the full diff.

## 7. Stable Identity Strategy

MarkX uses a two-tier identity model to balance determinism and stability:

- **Structural fingerprint**: always derivable from content, used as a reconciliation signal.
- **Stable ID**: assigned once and persisted, carried forward across edits via reconciliation.

### 7.1 Structural Fingerprint

The fingerprint is a deterministic hash derived from structural signals in the document:

```text
fingerprint = truncated_sha256(heading_path + level + sibling_index)
```

Where `heading_path` is the ancestor heading chain, e.g. `"Product Architecture/Deterministic Parser"`, and `sibling_index` disambiguates duplicate headings under the same parent.

The fingerprint changes when a heading is renamed or moved. This is expected. The fingerprint is not identity — it is a matching signal for reconciliation.

### 7.2 Stable ID Assignment

**First parse (no prior mirror exists)**

IDs are deterministically derived from the fingerprint and document path:

```text
id = "sec_" + base32(sha256(doc_path + "/" + heading_path + "#" + sibling_index))[:20]
```

This ensures:

- Same file with same structure always produces the same IDs.
- No sidecar or external state is required.
- Milestone 1 works without any persistence layer.

**Subsequent parse (prior mirror exists)**

The engine reconciles new sections against the prior mirror. Matched sections inherit their existing stable ID. Unmatched new sections receive a fresh derived ID.

### 7.3 Reconciliation

When a prior mirror is available, MarkX reconciles sections to preserve stable IDs across edits.

Evidence used to match sections, in priority order:

1. Exact fingerprint match (heading path unchanged).
2. Exact title match under similar parent path.
3. Title similarity (edit distance or normalized match).
4. Content hash or simhash similarity.
5. Parent/child structure similarity.
6. Relative document position.
7. Neighbor sections.

MVP scope: signals 1–2 are sufficient for Milestone 2. Signals 3–7 may be added incrementally.

The engine should report uncertain reconciliation rather than silently assigning a wrong identity.

Example reconciliation result:

```json
{
  "old_id": "sec_01J...",
  "new_id": "sec_01J...",
  "confidence": 0.91,
  "signals": ["fingerprint_match", "same_parent", "simhash"],
  "status": "matched"
}
```

### 7.4 Duplicate Heading Disambiguation

If two sibling headings have identical text, the `sibling_index` (0-based order among same-title siblings under the same parent) is included in both fingerprint and derived ID computation. The `duplicate_heading` diagnostic is also emitted.

### 7.5 Milestone Decoupling

This two-tier design decouples Milestone 1 from Milestone 2:

| Milestone | ID source | Sidecar required |
|---|---|---|
| M1: Core Mirror | Deterministic derivation from content | No |
| M2: Stable IDs | Reconciliation against prior mirror | Yes |

Milestone 1 outputs are fully deterministic and testable without persistence. Milestone 2 adds persistence and reconciliation on top, using M1's derived IDs as both the initial seed and a fallback matching signal.

## 8. Identity Storage

Stable IDs are sidecar-only by default for ordinary Markdown.

MarkX must not write stable IDs back into `.md` files unless the user explicitly opts into the MarkX-native `.mx` format. The default workflow keeps source Markdown clean and portable, with stable IDs stored in Mirror JSON and related sidecar metadata.

The `.mx` format may embed stable section and block IDs for portability across machines, repositories, or tools. Embedded IDs seed reconciliation, while Mirror JSON remains the canonical runtime contract.

The `.mx` format is within MVP scope but scheduled after Milestone 2 (Stable IDs), since it depends on stable ID reconciliation being proven first. Target: between Milestone 2 and Milestone 3.

## 9. Storage Layout

For applications that persist state, recommended layout:

```text
.markx/
  index.json
  documents/
    <doc-id>.mirror.json
  references.json
```

For Swallow integration, the same structure may live under:

```text
.swallow/markx/
  index.json
  documents/
    <doc-id>.mirror.json
  references.json
```

### 9.1 Multi-Document Boundary

MVP focuses on single-document editing and parsing. MarkX may understand cross-document Markdown links, but it should not become the multi-document knowledge workspace.

MarkX may support:

- Resolving explicit cross-document Markdown links such as `[design](design.md#architecture)` when a target file is available.
- Emitting portable link metadata that another system can index.
- CLI-level validation for a small set of Markdown files where useful.
- Opening a linked Markdown file or section in the editor.

MarkX should not own:

- Vault management.
- Knowledge graph UI.
- Knowledge heatmaps.
- Cross-format document ingestion.
- Project-level AI Q&A.
- Multi-document semantic relationship exploration.

**Relationship to Swallow**: Swallow is the multi-document knowledge workspace. It owns document graphing, knowledge heatmaps, cross-document search, project-level AI, and relationship exploration across formats. MarkX's role within Swallow is the structured Markdown editor and single-document engine. Swallow may embed MarkX core and open MarkX as the editing surface for Markdown documents. MarkX should not import or reference Swallow internals.

If standalone CLI cross-file validation is added, it must remain a utility capability, not a full MarkX product surface that duplicates Swallow.

## 10. CLI MVP

The first CLI should support:

```bash
markx parse docs/design.md --out .markx/documents/design.mirror.json
markx inspect docs/design.md
markx validate docs/design.md
markx diff old.mirror.json new.mirror.json
```

Future commands:

```bash
markx index docs/
markx impact --section sec_01J...
markx reconcile old.mirror.json new.md
```

## 11. Technical Stack

Recommended language split:

- Go for parser, schema model, reconciliation, CLI, and MCP. Swallow embeds MarkX core for single-file parsing.
- TypeScript/React for viewer and editor UI.

Repository shape:

```text
markx/
  go.mod
  core/
  cmd/markx/
  schemas/
  packages/
    viewer/
    editor/
    schema/
  examples/
  docs/
```

MVP may start with only:

```text
core/
cmd/markx/
schemas/
docs/
examples/
```

## 12. MVP Milestones

### Milestone 1: Core Mirror

- Define Go data model.
- Parse heading tree.
- Parse basic blocks.
- Emit Mirror JSON.
- Compute document and section hashes.
- Basic CLI: `parse`, `inspect`, `validate`.

### Milestone 2: Stable IDs

- Persist previous mirror.
- Reconcile sections across edits.
- Detect moved, renamed, added, and removed sections.
- Emit reconciliation diagnostics.

### Milestone 2.5: `.mx` Format

- Define `.mx` file format with embedded stable IDs.
- Parser reads `.mx` and uses embedded IDs to seed reconciliation.
- CLI: `markx convert design.md --to mx` and `markx convert design.mx --to md`.

### Milestone 3: Viewer

- Render Markdown.
- Load Mirror JSON.
- Show outline and diagnostics.
- Click outline to jump to section.

### Milestone 4: Structured Editor

- Rendered editing surface and source mode.
- Native file open/save flows.
- Editing toolbar for headings, text, lists, quotes, code, and links.
- Live background parsing that updates outline, diagnostics, and link metadata.
- Internal section link insertion UI.
- Automatic heading numbering display.

### Milestone 5: Editing API

- Section rename, move, insert, delete operations.
- Block-level insert, replace, delete operations.
- Draft mirror generation.
- Promote draft back to source Markdown.
- Structured diff between current and draft mirror.

### Milestone 6: Cross-Document Link Utilities

- Resolve explicit Markdown file links where target files are available.
- Emit portable link metadata for consumers such as Swallow.
- Provide CLI validation for broken cross-document Markdown links.
- Avoid building a MarkX vault or knowledge graph product surface.

### Milestone 7: Optional AI Review Layer

- Define semantic reference JSON.
- Add candidate generation.
- Add optional AI linker adapter.
- Add semantic drift verification.
- Add AI review comments anchored to sections, blocks, and ranges.
- Add suggested edits with explicit accept/reject.
- Add contextual selected-text AI commands without a persistent chat panel.

## 13. Testing Strategy

### 13.1 CommonMark Conformance

MarkX parser must pass the CommonMark spec test suite (~652 test cases). Each test case defines a Markdown input and expected HTML output. This validates that MarkX parses standard Markdown correctly before any Mirror JSON logic runs.

CommonMark conformance is a Milestone 1 requirement. GFM extension tests (tables, task lists, strikethrough, autolinks) are added as those extensions are promoted into the supported set.

### 13.2 Mirror JSON Tests

MarkX-specific test cases that verify structural output beyond HTML rendering:

- **Section tree**: heading hierarchy produces correct parent/child/sibling relationships.
- **Block tree**: nested lists, blockquotes, and tables produce correct `children` structure.
- **Fingerprint determinism**: same input always produces same fingerprints and derived IDs.
- **Source ranges**: byte offsets and line/column positions map back to correct source text.
- **Hash stability**: re-parsing unchanged content produces identical content hashes.
- **Diagnostics**: known patterns (duplicate headings, broken links, hard-coded section numbers) trigger correct diagnostic codes.

### 13.3 Reconciliation Tests (Milestone 2+)

- Rename a heading → section keeps its stable ID.
- Move a section to a different parent → section keeps its stable ID.
- Add/remove sections → only affected IDs change, others remain stable.
- Ambiguous reconciliation → engine reports low confidence rather than wrong match.

### 13.4 Diff Tests

- Compare two mirrors → diff output lists correct section/block/link changes.
- Removed section with inbound links → diff reports `broken` link entries.
- No changes → diff output is empty with all-zero summary.

### 13.5 Editing API Tests (Milestone 5)

- Rename section via API → source Markdown updated correctly, other content untouched.
- Draft/promote round-trip → promoted Markdown re-parses to equivalent Mirror JSON.
- Editing API preserves source Markdown formatting (indentation, blank lines, trailing whitespace).

### 13.6 Editor Tests (Milestone 4)

- Rendered editor updates Mirror JSON in the background without saving.
- Source mode changes re-parse into equivalent Mirror JSON.
- Heading toolbar actions update outline and section metadata.
- List editing supports entering and exiting list mode.
- Internal section link insertion produces resolvable links.
- Automatic heading numbering displays correct nested numbers without rewriting Markdown unless explicitly requested.

### 13.7 AI Review Tests (Milestone 7)

- AI review comments attach to stable section, block, or source ranges.
- Suggested edits require explicit accept/reject.
- Accepted suggestions apply through the Editing API and re-parse cleanly.
- Rejected suggestions do not modify source Markdown.
- No AI feature requires a persistent chat panel to complete the workflow.

## 14. Success Metrics

- A Markdown file can be parsed into stable Mirror JSON without AI.
- Re-running parse on unchanged content produces stable output.
- Moving a section preserves its stable ID with high confidence.
- Viewer can navigate the document from Mirror JSON.
- Editor can update outline, diagnostics, and links in the background without saving.
- Diagnostics catch broken links and hard-coded section references.
- Swallow can embed MarkX core for single-file Markdown parsing without a Node runtime.
- AI features are contextual and review-oriented; no persistent chat-first interface is required for MarkX.

## 14. Open Questions

1. How much table structure should MVP preserve?
2. Should the viewer use MarkX-rendered HTML or an existing Markdown renderer plus overlays?
3. What is the minimum sidecar format needed for reliable section reconciliation?
4. When should incremental parsing be introduced? MVP uses full re-parse (sufficient for typical document sizes at CLI speed). Incremental parsing becomes relevant for real-time editor feedback and low-latency Editing API feedback. Planned strategy: compare section-level content hashes against previous Mirror JSON to identify changed sections, re-parse only those, and fall back to full re-parse when heading structure itself changes.
5. What is the minimum review comment schema needed for AI and non-AI comments to share one UI?
6. Which AI features belong in MarkX Pro versus Swallow AI when both products are present?

## 15. Product Positioning

MarkX turns Markdown into a structured, persistent document model and a focused document editor.

It is not an AI agent workspace. It is the deterministic editor foundation that makes AI-assisted document review, rewriting, and synchronization safer, more inspectable, and easier to verify.

MarkX should compete first as a high-quality non-AI Markdown editor for structured, long-lived documents. Paid AI capabilities should appear as contextual review comments, suggested edits, drift checks, and section-aware commands.

Swallow is the multi-document knowledge workspace. MarkX is the structured Markdown editor and single-document engine that Swallow can reuse.

Core belief:

> AI should handle ambiguity. Tools should handle structure.

# Heading Numbering Design

## Purpose

MarkX supports automatic heading numbering for structured documents. The feature must serve two use cases:

- MarkX-native editing, where numbers are derived from document structure and do not pollute source Markdown.
- Markdown interchange, where users may choose to materialize numbers so other editors and renderers show the same numbering.

## Product Rules

1. Editing uses display numbering by default.
2. Display numbering must not rewrite Markdown.
3. `.mx` / MarkX-native documents store numbering settings as metadata and keep headings clean.
4. `.md` documents may materialize heading numbers, but only through a document-level setting or an explicit export/save choice.
5. Users should not answer the same numbering question repeatedly. If MarkX asks, it should remember the decision at document or workspace level.
6. PDF/HTML export should display heading numbers when numbering is enabled.
7. Plain Markdown export may offer numbered or clean output.

## Numbering Modes

### Display Mode

Source Markdown:

```md
# Introduction
## Background
### Prior Art
```

Rendered in MarkX:

```text
1 Introduction
1.1 Background
1.1.1 Prior Art
```

The source remains unchanged. This is the default MarkX editing behavior.

### Materialized Markdown Mode

Source Markdown after materialization:

```md
# 1 Introduction
## 1.1 Background
### 1.1.1 Prior Art
```

This mode is intended for interoperability with editors or renderers that do not understand MarkX metadata.

## Document Settings

MarkX should model numbering with document-level settings:

```yaml
markx:
  heading_numbering: true
  materialize_heading_numbers: false
```

Recommended defaults:

- New MarkX-native document: `heading_numbering: false`, `materialize_heading_numbers: false`.
- User enables numbering in MarkX: `heading_numbering: true`, `materialize_heading_numbers: false`.
- Save/export as `.mx`: preserve settings, do not materialize.
- Save/export as `.md`: use the document or workspace materialization setting.

## Markdown Save Behavior

Saving Markdown should not force a prompt every time.

Recommended flow:

1. If `materialize_heading_numbers` is already set, follow it.
2. If numbering is enabled and the user saves/exports to `.md` for the first time, ask once:
   - "Write heading numbers into Markdown for compatibility"
   - "Keep Markdown headings clean"
3. Remember the choice at document level. A workspace default may be added later.

## Materialization Algorithm

When materializing heading numbers:

1. Parse the document and build the heading tree.
2. For each heading, strip an existing generated-looking prefix.
3. Recompute numbering from the current heading tree.
4. Write the new number prefix.
5. Re-parse and verify that the heading tree is equivalent.

Example:

```md
## 1.1 Old Title
```

If the current structure says this heading is now `1.2`, save as:

```md
## 1.2 Old Title
```

Do not save as:

```md
## 1.2 1.1 Old Title
```

## Prefix Detection

Generated-looking heading numbers match:

```text
1
1.
1.2
1.2.3
1.2.3.
```

They must be followed by whitespace before the actual heading text.

Examples to strip:

```md
# 1 Introduction
## 1.2 Background
### 1.2.3 Prior Art
```

Examples not to strip automatically:

```md
# 2026 Roadmap
## RFC 1.2 Compatibility
## Version 1.2.3
```

If detection is ambiguous, MarkX should prefer preserving user text over rewriting it.

## Internal References

Internal links should bind to stable section IDs whenever possible.

When heading numbering is enabled:

- Display text may show `1.2.3 Title`.
- Source Markdown may remain `[Title](#title)`.
- If materialized Markdown is enabled, link text may be materialized as `[1.2.3 Title](#1-2-3-title)` or normalized according to the selected compatibility policy.

Recommended default:

- Display numbered references in MarkX.
- Keep Markdown link labels clean unless materialization is explicitly enabled.

## Anchor Stability

Materialized numbers can change Markdown anchors because the heading text changes. MarkX must repair internal anchors when materializing or re-numbering headings.

Required behavior:

1. Resolve links through stable section IDs before rewriting headings.
2. Rewrite heading numbers.
3. Recompute target anchors.
4. Rewrite internal `#anchor` links to the new anchors.
5. Re-parse and verify that internal links resolve.

## Non-Goals

- Do not require users to write MarkX-specific numbering syntax in Markdown.
- Do not auto-materialize numbers during ordinary editing.
- Do not repeatedly prompt users on every save.
- Do not silently rewrite ambiguous user-authored numeric headings.


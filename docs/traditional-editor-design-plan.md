# MarkX Traditional Editor Design and Development Plan

## Purpose

This document defines the design direction and development plan for MarkX's non-AI editor layer.

The goal is to make MarkX a competitive traditional Markdown editor before adding paid AI capabilities. AI should strengthen review, synchronization, and structured editing workflows later, but the base editor must already feel reliable, fast, and pleasant without AI.

## Product Position

MarkX is a structured Markdown editor and document engine.

It should feel like a familiar Markdown editor to the user, while maintaining a richer document model in the background:

- Users edit one continuous document, not artificial blocks.
- The parser silently maintains sections, block identities, links, anchors, diagnostics, and references.
- Rendering updates as the user types.
- Source Markdown remains portable.
- Advanced structure is exposed only when it helps the user navigate, link, review, or export.

MarkX should not become a multi-document knowledge workspace. Swallow owns graph, heatmap, vault, and cross-document knowledge workflows. MarkX owns the single-document editing experience and the deterministic document engine that Swallow can reuse.

## Design Principles

1. **Editing comes first**
   - The editor must never make basic writing harder in order to make parsing easier.
   - The whole document should behave like text.
   - Paragraphs, headings, lists, and references are document structure, not UI islands.

2. **Clean Markdown by default**
   - Generated metadata should not pollute Markdown unless the user chooses an interoperability mode.
   - Heading numbers, stable section IDs, and reference metadata can live in MarkX metadata or the Mirror model.

3. **Rendered editing must be truthful**
   - Rendered mode should look like the final document while remaining editable.
   - Source mode should show exactly the Markdown that will be saved.
   - Switching modes must never lose content.

4. **Structure updates live**
   - Outline, links, diagnostics, heading numbers, and reference displays should update from the in-memory document, not only after saving.
   - Save is persistence, not the trigger for understanding the document.

5. **Deterministic before AI**
   - Internal links, anchors, heading numbers, broken links, and structural diagnostics should work without AI.
   - AI features later consume the same stable document model rather than replacing it.

## Current Gaps

Implementation status (2026-09-24): the first Tiptap migration is implemented. The rendered surface now uses Tiptap transactions, a remark-based Markdown adapter, undo/redo, heading/list keyboard rules, Markdown/HTML paste, and preserved raw nodes for unsupported syntax. Source switching retains the editor instance. Versioned background parsing refreshes Mirror and the outline without saving; save snapshots do not overwrite later input. Heading numbering uses Mirror numbers in editor decorations and the outline. Rendered headings carry session-stable IDs, and renamed section links are repaired through Markdown syntax-tree ranges.

Validation includes Markdown round trips, editor commands, asynchronous parse/save races, and browser workflows against the real Go server. Chromium composition, the desktop Edit menu undo/redo callbacks, and Save As are covered automatically. Those tests invoke the menu callbacks and the browser composition API; they do not launch the Wails window. The full six-phase roadmap is not complete: format settings persistence, numbered export, richer reference management, recovery, and review tools remain follow-up work.

### Editing Kernel

The former rendered editor used a custom `contentEditable` surface. The Tiptap migration replaces its manual DOM mutation and serialization paths.

Missing or fragile areas:

- Reliable selection preservation after formatting commands.
- Undo and redo history.
- Paste normalization from Markdown, HTML, and plain text.
- Keyboard behavior for headings, lists, quotes, code, and empty lines.
- IME and composition handling.
- Robust source/rendered mode synchronization.
- Shortcut support.
- Find and replace.

Decision:

Use Tiptap as the rendered editing kernel. Tiptap owns browser editing behavior and its transient editor state, while Markdown remains the persisted document format and the Go parser/Mirror remain the authority for document structure. MarkX-specific structure should live in Tiptap extensions and Mirror services, not be simulated with manual DOM serialization.

The official Tiptap Markdown extension may be used behind a MarkX adapter, but it must not become the only persistence boundary until the supported Markdown corpus passes round-trip tests. Unsupported syntax must be preserved as raw Markdown rather than silently discarded.

### Document Structure

The parser already provides a structured Mirror model, but the editor needs stronger live use of that model.

Missing areas:

- Full live outline refresh while typing.
- Stable active section tracking.
- Drag or command-based section move.
- Rename, delete, and duplicate section actions.
- Collapse and expand sections in outline.
- Diagnostics for heading level jumps, duplicate headings, empty headings, and unstable anchors.

### Internal Links and References

Internal section links have started, but need to become a complete workflow.

Missing areas:

- Link dialog with searchable current-document sections.
- Insert link using selected text as label.
- Optional display style: `Title`, `1.2.3 Title`, or `see 1.2.3 Title`.
- Stable section ID binding behind Markdown anchors.
- Automatic anchor repair when headings are renamed.
- Broken link diagnostics.
- Incoming and outgoing link panels that update live.
- Content-change detection for linked target sections.

### Heading Numbering

Display numbering exists as a rendered-layer feature, but it needs a complete persistence and export model.

Missing areas:

- Document-level setting for heading numbering.
- Materialized Markdown save/export setting.
- Strip-and-recompute algorithm for generated-looking number prefixes.
- Anchor repair after materialized heading numbers change.
- Number-aware references.
- Preview of numbering changes before writing them into Markdown.

### File and Format Workflows

The editor needs a more complete local-document experience.

Missing areas:

- New, Open, Save, Save As, Export in the File menu.
- Recent files.
- Autosave or recovery snapshots.
- Clear dirty-state behavior.
- `.md` save policy.
- Future `.mx` / `.markx` native format for metadata-rich documents.
- Export to clean Markdown, numbered Markdown, HTML, and PDF.

### Quality and Review Tools

Before AI review, MarkX needs deterministic document quality tools.

Missing areas:

- Diagnostics panel with actionable issues.
- Duplicate heading detection.
- Broken internal link detection.
- Hard-coded section-number detection.
- Heading level jump detection.
- Empty section detection.
- Large edit impact preview.
- Non-AI comments or annotations anchored to sections and ranges.

### Product Polish

The current UI direction is improving, but the editor still needs polish to feel like a real daily tool.

Missing areas:

- Command palette.
- Standard keyboard shortcuts.
- Toolbar state reflecting current selection.
- Better menu completeness.
- Settings page.
- Theme and typography settings.
- More stable responsive layout.
- Visual distinction between edit mode, source mode, preview mode, and dirty state.

## Target Architecture

```text
Markdown source
  -> MarkX Markdown adapter
  -> Tiptap editor state
  -> rendered editor
  -> Markdown serialization
  -> Go parser and ID reconciliation
  -> Mirror JSON
  -> outline / links / diagnostics / numbering
  -> save / export / source editor / preview
```

### Core Components

1. **Editor Kernel**
   - Owns selection, input, undo/redo, paste, keyboard behavior, and formatting commands.
   - Uses Tiptap with React integration.
   - Stores stable MarkX section and block identifiers as node attributes where applicable.
   - Does not replace Markdown or Mirror as the persisted document and structural models.

2. **Markdown Adapter**
   - Converts Markdown into the Tiptap document model.
   - Converts Tiptap document state back into clean Markdown.
   - Preserves unsupported Markdown as explicit raw nodes where possible.
   - Defines and tests the supported CommonMark, GFM, Mermaid, and MarkX extension subset.

3. **Mirror Synchronizer**
   - Parses the current Markdown or editor state into Mirror JSON.
   - Reconciles stable section and block IDs.
   - Runs on every meaningful document change, with debounce where needed.

4. **Structure Services**
   - Outline service.
   - Link graph service.
   - Diagnostics service.
   - Heading numbering service.
   - Reference display service.

5. **Persistence and Export**
   - Saves clean Markdown by default.
   - Supports materialized numbered Markdown when enabled.
   - Later supports `.mx` / `.markx` metadata-rich documents.

## Feature Design

### 1. Stable Rendered Editing

Rendered editing should support:

- Continuous document editing.
- Headings H1-H6 and paragraph text.
- Bullet and ordered lists.
- Blockquotes.
- Inline bold, italic, code, and links.
- Code blocks.
- Undo and redo.
- Paste from Markdown, HTML, and plain text.
- Source/rendered switching without content loss.

Selection behavior:

- Applying H2 to selected text should transform the selected line or block, not duplicate it.
- Applying list formatting to selected lines should transform those lines, not insert a new list below.
- Applying Text to a list item should unwrap it into a paragraph.
- Pressing Enter at the end of a heading should create a normal paragraph.
- Pressing Enter in an empty list item should exit the list.

### 2. Live Outline and Structure

The outline should update whenever the document changes, whether saved or not.

Required behavior:

- Show all headings H1-H6.
- Preserve indentation by heading level.
- Highlight the active section.
- Click outline item to scroll to section.
- Update heading text immediately after editing.
- Update heading numbers immediately when numbering is enabled.

Later behavior:

- Drag to reorder sections.
- Context menu: rename, duplicate, delete, copy link.
- Collapse and expand outline branches.

### 3. Internal Section Links

The link button should support two modes:

- URL link.
- Current-document section link.

Section link insertion:

- User selects text.
- User chooses a target section.
- MarkX inserts Markdown like `[selected text](#target-anchor)`.
- If no text is selected, MarkX inserts the target title as the label.

Stability:

- Internally bind the link to the target section ID.
- If the target heading is renamed, rewrite the anchor.
- If the link label was auto-generated, update it.
- If the user manually edited the label, preserve the custom label unless they choose synchronized labels.

Display modes:

- `Title`
- `1.2.3 Title`
- `see 1.2.3 Title`

### 4. Links Panel

The left-side Links panel should become a document relationship panel.

Sections:

- Outgoing links from current section.
- Incoming links to current section.
- Broken links.
- Changed targets.

Broken links:

- Show unresolved anchor.
- Offer candidate section matches.
- Allow one-click repair.

Changed targets:

- If a linked target's title or number changed, update label display automatically.
- If target content changed, show a non-AI warning first.
- Do not silently rewrite surrounding prose.

### 5. Heading Numbering

Numbering has two separate concerns:

- Display numbering in MarkX.
- Materialized numbering in Markdown.

Display numbering:

- Works immediately when the toggle is on.
- Does not rewrite Markdown.
- Updates after heading insertion, deletion, move, and level change.
- Applies to editor, preview, outline, and number-aware links.

Materialized numbering:

- Used when saving/exporting Markdown for other tools.
- Controlled by document or export setting.
- Should not ask the user repeatedly.
- Must strip existing generated-looking number prefixes before recomputing.
- Must repair anchors and internal links after rewriting headings.

### 6. Diagnostics

Diagnostics should be deterministic and actionable.

Initial diagnostics:

- Broken internal link.
- Duplicate heading anchor.
- Empty heading.
- Heading level jump.
- Hard-coded section number in text.
- Link label out of sync with target title or number.
- Unsupported Markdown feature detected.

Each diagnostic should include:

- Severity.
- Location.
- Explanation.
- Suggested fix where deterministic.

### 7. File, Save, and Export

File menu:

- New.
- Open.
- Recent files.
- Save.
- Save As.
- Export.

Edit menu:

- Undo.
- Redo.
- Cut.
- Copy.
- Paste.
- Select All.
- Find.
- Replace.

View menu:

- Rendered mode.
- Source mode.
- Toggle outline.
- Toggle links panel.
- Toggle diagnostics.
- Toggle heading numbers.

Save behavior:

- Save button is enabled only when the document has changes.
- Save should persist the latest in-memory document.
- Save should not be required for outline, links, or diagnostics to update.

Export behavior:

- Clean Markdown.
- Numbered Markdown.
- HTML.
- PDF.

## Development Plan

### Phase 1: Stabilize the Editing Foundation

Goal: make basic writing predictable.

Deliverables:

- Integrate Tiptap and remove the custom `execCommand` editing path.
- Implement Markdown import/export adapter.
- Add a Markdown round-trip fixture suite before replacing the current save path.
- Implement toolbar commands through the editor command system.
- Add undo and redo.
- Add keyboard behavior for headings and lists.
- Add paste handling.
- Add source/rendered switching tests.

Acceptance criteria:

- Formatting selected text transforms the selection without duplication.
- Switching between rendered and source modes never loses content.
- Enter and Backspace behave naturally in headings and lists.
- Undo and redo work across typing and formatting.
- Markdown saved from rendered mode matches expected source.

### Phase 2: Live Structure Synchronization

Goal: make outline, links, diagnostics, and numbering update while editing.

Deliverables:

- Debounced live Mirror synchronization.
- Stable section reconciliation during editing.
- Live outline refresh.
- Active section tracking.
- Live block and section counts.
- Live diagnostics baseline.

Acceptance criteria:

- Outline updates before save.
- New, renamed, and deleted headings appear immediately.
- Active outline item follows cursor or viewport.
- Diagnostics update after edits.
- Save only persists state; it is not needed to refresh structure.

### Phase 3: Internal Links and Link Panel

Goal: make current-document references useful and trustworthy.

Deliverables:

- Link dialog with URL and section modes.
- Searchable section picker.
- Insert section link from selected text.
- Stable section ID to anchor repair.
- Outgoing, incoming, and broken link groups.
- Link label synchronization for auto-generated labels.

Acceptance criteria:

- User can link to any current-document heading.
- Renaming a heading repairs internal anchors.
- Broken links appear in the Links panel.
- Current section incoming and outgoing links update live.
- Number-aware link display updates when headings move.

### Phase 4: Heading Numbering Completion

Goal: make numbering useful inside MarkX and portable outside MarkX.

Deliverables:

- Persist document-level heading numbering setting.
- Apply numbering consistently in editor, preview, outline, and links.
- Add materialized Markdown export.
- Add materialized Markdown save policy.
- Implement strip-and-recompute algorithm.
- Repair anchors during materialization.

Acceptance criteria:

- Toggling numbering updates the visible document immediately.
- Numbering survives reopen when stored in document settings.
- Exported numbered Markdown opens correctly in other editors.
- Re-materializing numbers does not duplicate prefixes.
- Internal links remain valid after materialization.

### Phase 5: File Workflow and Product Polish

Goal: make MarkX feel like a complete desktop editor.

Deliverables:

- Complete File, Edit, and View menus.
- Recent files.
- Autosave or recovery snapshots.
- Find and replace.
- Command palette.
- Settings page.
- Theme and typography options.
- Export to HTML and PDF.

Acceptance criteria:

- Users can create, open, save, save as, and export without touching the command line.
- Unsaved changes are clear and recoverable.
- Common menu shortcuts work.
- The editor remains usable at different window sizes.

### Phase 6: Deterministic Review Tools

Goal: create the non-AI foundation for later AI review.

Deliverables:

- Diagnostics panel with fixes.
- Non-AI comments or annotations.
- Impact preview for section moves and deletes.
- Reference target change detection.
- Document quality report.

Acceptance criteria:

- User can inspect and fix structural issues without AI.
- MarkX can warn when referenced target content changed.
- Comments and diagnostics are anchored to stable document locations.
- These mechanisms can later be reused by AI review.

## Suggested Implementation Order

The highest-value sequence is:

1. Replace the custom editing kernel with Tiptap (initial migration implemented).
2. Add undo, redo, paste handling, and keyboard semantics.
3. Make live Mirror synchronization reliable.
4. Finish outline refresh and active section tracking.
5. Finish internal section links and link repair.
6. Complete heading numbering persistence and materialization.
7. Add file workflow polish, recent files, and recovery.
8. Add deterministic diagnostics and review foundations.

This order is intentional. Link repair, numbering, and diagnostics all depend on trustworthy editing state. If editing remains unstable, every higher-level feature will feel unreliable no matter how clever the document model is.

## Testing Strategy

### Unit Tests

- Markdown parse and serialize round trips.
- Heading numbering computation.
- Number prefix stripping.
- Anchor generation and repair.
- Section reconciliation.
- Link graph extraction.
- Diagnostics.

### Editor Behavior Tests

- Apply heading to selected text.
- Convert heading levels.
- Convert paragraphs to lists and back.
- Exit lists with Enter and Backspace.
- Paste Markdown and HTML.
- Undo and redo.
- Switch source/rendered modes.
- Save after rendered edits.

### Integration Tests

- Create document, edit headings, verify outline.
- Rename target heading, verify link repair.
- Enable numbering, move headings, verify visible numbers.
- Export numbered Markdown, reopen, verify no duplicate numbers.
- Save clean Markdown, verify numbers are not written.

### Manual QA Scenarios

- Long document editing.
- Chinese and English mixed text.
- IME input.
- Very long lines.
- Nested lists.
- Deep heading hierarchy H1-H6.
- Window resize and fullscreen mode.

## Risks

### Custom ContentEditable Risk

Continuing with a hand-rolled `contentEditable` editor may slow the project down. Selection, IME, undo, paste, and keyboard behavior are deep problem areas.

Mitigation:

- Replace the rendered editing surface with Tiptap before building more custom editing behavior.

### Markdown Fidelity Risk

Editor frameworks often have their own document model. Markdown import/export can lose formatting details if not designed carefully.

Mitigation:

- Define supported Markdown subset clearly.
- Preserve unsupported nodes where possible.
- Add round-trip tests early.

### Feature Coupling Risk

Numbering, links, outline, and diagnostics all depend on the same live Mirror state.

Mitigation:

- Build a single synchronization pipeline.
- Avoid each panel re-parsing the document independently.

### Product Scope Risk

MarkX could drift toward becoming Swallow.

Mitigation:

- Keep MarkX single-document-first.
- Allow cross-document data APIs later, but keep multi-document product surfaces in Swallow.

## Open Decisions

1. What is the initial supported Markdown extension set beyond CommonMark?
2. Should `.mx` be introduced before or after heading-numbering materialization?
3. Should heading-number materialization be a save option, export option, or both?
4. Should non-AI comments be included before AI review, or introduced together with AI review?

## Resolved Decisions

1. The rendered editor kernel is Tiptap.
2. Markdown remains the persisted source for `.md` files.
3. The Go parser and Mirror remain authoritative for structure, stable identity, links, diagnostics, and numbering.
4. Tiptap state is transient editing state and must not become a second persisted source of truth.
5. MarkX-owned deterministic features must not depend on Tiptap Pro or Cloud services.

## Near-Term Recommendation

The next engineering milestone should be:

> Stable editing kernel + undo/redo + live Mirror synchronization.

That is the foundation. Once it is solid, internal links, heading numbering, diagnostics, and future AI review will become much easier to build without fighting the editor surface.

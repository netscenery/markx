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

Implementation status (2026-12-15): phases 1 through 6 are implemented on `main`. The rendered editor is Tiptap. Markdown stays the saved source. The Go parser and Mirror remain the structural authority. Browser tests run against the Go server and do not launch the Wails window.

Still open: toolbar state for the current selection, a clearer distinction among edit, source, preview, and dirty states, fuller menus and shortcuts, and a more stable narrow layout. PDF export opens the system print dialog instead of writing a `.pdf` file. Drag-and-drop section moves, outline collapse, duplicate-section, and range-level comments are not implemented. AI review has not started.

### Editing Kernel

The former rendered editor used a custom `contentEditable` surface. The Tiptap migration replaces its manual DOM mutation and serialization paths.

Done:

- Reliable selection preservation after formatting commands.
- Undo and redo history.
- Paste normalization from Markdown, HTML, and plain text.
- Keyboard behavior for headings, lists, quotes, code, and empty lines.
- IME and composition handling, covered by browser composition tests.
- Source and rendered mode switching without losing the editor instance.
- Find and replace for rendered text and source.

Still open:

- Shortcut coverage beyond save, find, replace, and the command palette. Cut, copy, and paste stay on the native keyboard.

Decision:

Use Tiptap as the rendered editing kernel. Tiptap owns browser editing behavior and its transient editor state, while Markdown remains the persisted document format and the Go parser/Mirror remain the authority for document structure. MarkX-specific structure should live in Tiptap extensions and Mirror services, not be simulated with manual DOM serialization.

The official Tiptap Markdown extension may be used behind a MarkX adapter, but it must not become the only persistence boundary until the supported Markdown corpus passes round-trip tests. Unsupported syntax must be preserved as raw Markdown rather than silently discarded.

### Document Structure

The parser provides the Mirror model, and the editor refreshes it while typing.

Done:

- Live outline refresh.
- Active section tracking.
- Command-based section move, with an impact preview. Delete is included. Rename happens by editing the heading.
- Diagnostics for heading level jumps, duplicate headings, empty headings, and unstable anchors.

Still open:

- Drag-and-drop section moves.
- Duplicate section.
- Collapse and expand in the outline.

### Internal Links and References

Internal section links are a complete in-document workflow.

Done:

- A link picker that searches the current document's sections.
- Labels from the section title or its number.
- Stable section ids behind Markdown anchors, with repair when a heading is renamed.
- Broken-link diagnostics.
- A live links panel.
- A warning when a saved reference's target content changes.

Still open:

- A prose label such as `see 1.2.3 Title`.

### Heading Numbering

Heading numbers are a display setting. Ordinary save keeps the Markdown source unnumbered.

Done:

- The document setting lives in YAML frontmatter and survives reopen.
- New documents can start numbered from a workspace preference.
- Numbered Markdown is a separate export. Re-export strips old generated prefixes and repairs anchors.
- The editor, outline, and link labels can show the numbers without writing them into the source.

### File and Format Workflows

Local documents can be created, opened, saved, and exported without the command line.

Done:

- New, Open, Save, and Save As.
- Recent files and recovery of unsaved edits.
- Save writes clean Markdown. Heading numbers are not written into the working file.
- Export of numbered Markdown and a standalone HTML file.
- PDF export opens a print preview of that HTML. The system dialog saves the PDF.

Still open:

- A `.pdf` file written directly beside the document.
- A stronger visible dirty state. Save is already disabled when the document is clean.
- `.mx` remains an engine format. The editor's everyday files are `.md`.

### Quality and Review Tools

Deterministic review tools are in place and do not depend on AI.

Done:

- Diagnostics with deterministic fixes.
- Duplicate headings, broken internal links, hard-coded section numbers, heading-level jumps, and empty sections.
- Impact preview before a section move or delete.
- Section comments stored locally and rebound by section id. They are not written into the Markdown.
- A document quality report, including references whose target content changed.

Still open:

- Comments anchored to an arbitrary text range rather than a section.

### Product Polish

The daily editor surface now includes the command and settings workflow.

Done:

- Command palette.
- Settings for document numbering, new-document numbering, and whether saved files open in edit mode.
- Theme (system, light, or dark) and document font and size. Source view stays monospaced.

Still open:

- Toolbar buttons that follow the current selection.
- A fuller set of menu commands and shortcuts.
- A clearer visual split among edit mode, source mode, preview, and unsaved changes.
- Narrow-window layout beyond the controls that already stay visible.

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

Status (2026-12-15): phases 1 through 4 are complete. Phase 5 is complete except the polish still listed under Product Polish, and except a PDF file written directly to disk. Phase 6 is complete.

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

Status: delivered, with the exceptions in the acceptance notes below.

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

- Users can create, open, save, save as, and export without touching the command line. Met. PDF export uses the system print dialog.
- Unsaved changes are recoverable. A stronger visual dirty state is still open.
- Common menu shortcuts work for save, find, replace, and the command palette. Cut, copy, and paste stay native.
- The editor remains usable at different window sizes. Further narrow-layout work is still open.

### Phase 6: Deterministic Review Tools

Goal: create the non-AI foundation for later AI review.

Status: complete. Comments attach to sections.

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

The highest-value sequence was:

1. Replace the custom editing kernel with Tiptap (initial migration implemented).
2. Add undo, redo, paste handling, and keyboard semantics.
3. Make live Mirror synchronization reliable.
4. Finish outline refresh and active section tracking.
5. Finish internal section links and link repair.
6. Complete heading numbering persistence and materialization.
7. Add file workflow polish, recent files, and recovery.
8. Add deterministic diagnostics and review foundations.

This order was intentional. Link repair, numbering, and diagnostics all depend on trustworthy editing state.

Status (2026-12-15): this sequence has been carried through.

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

1. What is the initial supported Markdown extension set beyond CommonMark and GFM?

## Resolved Decisions

1. The rendered editor kernel is Tiptap.
2. Markdown remains the persisted source for `.md` files.
3. The Go parser and Mirror remain authoritative for structure, stable identity, links, diagnostics, and numbering.
4. Tiptap state is transient editing state and must not become a second persisted source of truth.
5. MarkX-owned deterministic features must not depend on Tiptap Pro or Cloud services.
6. Heading-number materialization is an export. Ordinary save keeps the source clean.
7. Non-AI section comments shipped before AI review.
8. Numbering did not wait on `.mx`. The engine reads and edits `.mx`; the editor's working files stay Markdown.

## Near-Term Recommendation

The editing kernel, live Mirror sync, links, numbering, file workflow, and deterministic review tools are in place.

The remaining editor work is polish: selection-aware toolbar state, clearer mode and dirty-state presentation, fuller menus and shortcuts, and a more stable narrow layout. A directly written PDF file is still separate from the print dialog. AI review can reuse the diagnostics, comments, impact preview, and quality report, and has not started.

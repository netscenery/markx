# MarkX Editor

React viewer and lightweight structured editor for MarkX Mirror JSON and Markdown source.

## Modes

- Static mode: load a `.mirror.json` file, then load its matching `.md` or `.mx` source file.
- Server mode: run `markx serve` and open/edit `.md`, `.mx`, or `.markdown` files through the local parser and Editing API.
- Desktop mode: Wails app shell that opens and edits local Markdown files with native file dialogs.

## Development

```bash
npm install
npm run dev
npm run build
```

## Server Usage

From the repository root:

```bash
go run ./cmd/markx serve examples/design.md
```

The server binds to `127.0.0.1` and only reads files under the configured root directory. Use `--root` when opening files outside the current working directory:

```bash
go run ./cmd/markx serve --root /path/to/docs /path/to/docs/design.md
```

## Viewer Features

- Renders Markdown content using Mirror JSON section ranges.
- Shows document metadata, outline, diagnostics, and explicit links.
- Highlights the active section while scrolling.
- Collapses and expands nested outline headings, and jumps to a section from the outline.
- Shows a section-level change list when the open document is reloaded from disk.
- Reloads the desktop document when an external tool writes the file, keeping the current section in view and leaving unsaved local edits untouched until you choose to reload.
- Supports `.mx` input by rendering clean Markdown with MarkX ID markers stripped.

## Editor Features

- Continuous Tiptap editing with H1-H6, paragraphs, lists, quotes, inline formatting, links, undo and redo.
- Source/rendered switching keeps the editor history and the current draft.
- Outline, links, diagnostics and optional heading numbers refresh in the background before saving.
- Markdown and HTML paste, nested lists, task lists, tables, images and Mermaid code blocks.
- Unsupported Markdown (including HTML, reference definitions and footnotes) remains as preserved raw blocks editable in Source mode.
- Markdown serialization preserves supported semantics but may normalize whitespace and delimiter styles after rendered edits. Numbering is display-only in this milestone.
- Saving captures the latest draft; input arriving during a save remains dirty and is not overwritten.

## Verification

```bash
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Browser tests launch a temporary Go server on port 31847 and save fixtures under `/private/tmp`. On macOS with Chrome installed, `PLAYWRIGHT_CHANNEL=chrome npm run test:e2e` avoids downloading Chromium. The browser suite drives Chromium composition, the Edit menu undo/redo events, and Save As. `go test ./desktop` checks that the native menu items emit those events. The suite does not launch the Wails window or the macOS input-method popup.

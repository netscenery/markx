# MarkX Viewer

Read-only React viewer for MarkX Mirror JSON and Markdown source.

## Modes

- Static mode: load a `.mirror.json` file, then load its matching `.md` or `.mx` source file.
- Server mode: run `markx serve` and open `.md`, `.mx`, or `.markdown` files through the local parser API.
- Desktop mode: Wails app shell that opens local Markdown files with native file dialogs.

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
- Supports `.mx` input by rendering clean Markdown with MarkX ID markers stripped.

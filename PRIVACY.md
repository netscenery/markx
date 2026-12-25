# Privacy

MarkX is a local Markdown engine, desktop editor, and agent plugin. It does not operate a MarkX account service and does not send document contents to a MarkX server.

## What stays on your machine

- The CLI, desktop editor, and host plugins read and write files you open or name.
- Comments, recent files, and editor settings are stored in local application storage.
- The optional viewer server binds to `127.0.0.1` and only reads files under the directory you configure.

## What this plugin does not do

The Cursor, Codex, Grok Build, Antigravity, and DeepSeek Harness plugins expose local tools (`markx_outline`, `markx_read`, `markx_links`, `markx_diagnostics`, `markx_edit`). Those tools run the local `markx` binary. MarkX does not add telemetry, advertising, or a remote document store.

Your coding host may still send tool inputs and outputs to its own model provider under that host's privacy policy. MarkX does not control that path.

## Contact

Questions about this notice: open an issue at https://github.com/netscenery/markx/issues.

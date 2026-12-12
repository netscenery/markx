import { useMirror } from '../context';

export function SettingsPage({ onClose }: { onClose: () => void }) {
  const { mirror, showHeadingNumbers, setShowHeadingNumbers, workspaceSettings, setWorkspaceSettings } =
    useMirror();

  return (
    <section aria-label="Settings" className="mx-auto max-w-xl p-6">
      <button type="button" className="text-sm underline" onClick={onClose}>
        {mirror ? 'Back to document' : 'Close settings'}
      </button>
      <h1 className="mt-4 text-lg font-semibold text-zinc-900 dark:text-zinc-100">Settings</h1>
      <div className="mt-6">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Document</h2>
        {mirror ? (
          <label className="mt-3 flex items-start gap-2 text-sm text-zinc-800 dark:text-zinc-200">
            <input
              type="checkbox"
              className="mt-0.5"
              checked={showHeadingNumbers}
              aria-label="Number headings in this document"
              onChange={(event) => setShowHeadingNumbers(event.target.checked)}
            />
            <span>
              Number headings in this document
              <span className="mt-1 block text-xs text-zinc-500">
                Saved with this document. The Markdown source stays unnumbered.
              </span>
            </span>
          </label>
        ) : (
          <p className="mt-3 text-sm text-zinc-500">Open a document to change its settings.</p>
        )}
      </div>
      <div className="mt-6">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Workspace</h2>
        <label className="mt-3 flex items-start gap-2 text-sm text-zinc-800 dark:text-zinc-200">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={workspaceSettings.numberNewDocuments}
            aria-label="Number headings in new documents"
            onChange={(event) =>
              setWorkspaceSettings({ numberNewDocuments: event.target.checked })
            }
          />
          <span>Number headings in new documents</span>
        </label>
        <label className="mt-3 flex items-start gap-2 text-sm text-zinc-800 dark:text-zinc-200">
          <input
            type="checkbox"
            className="mt-0.5"
            checked={workspaceSettings.openInEditMode}
            aria-label="Open saved files in edit mode"
            onChange={(event) => setWorkspaceSettings({ openInEditMode: event.target.checked })}
          />
          <span>Open saved files in edit mode</span>
        </label>
      </div>
      <div className="mt-6">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Appearance</h2>
        <p className="mt-2 text-xs text-zinc-500">
          Saved on this computer. The Markdown source stays unchanged, and source view stays monospaced.
        </p>
        <label className="mt-3 block text-sm text-zinc-800 dark:text-zinc-200">
          Theme
          <select
            aria-label="Theme"
            className="mt-1 block w-full rounded border border-zinc-300 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
            value={workspaceSettings.theme}
            onChange={(event) =>
              setWorkspaceSettings({
                theme: event.target.value as typeof workspaceSettings.theme,
              })
            }
          >
            <option value="system">System</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label className="mt-3 block text-sm text-zinc-800 dark:text-zinc-200">
          Document font
          <select
            aria-label="Document font"
            className="mt-1 block w-full rounded border border-zinc-300 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
            value={workspaceSettings.documentFont}
            onChange={(event) =>
              setWorkspaceSettings({
                documentFont: event.target.value as typeof workspaceSettings.documentFont,
              })
            }
          >
            <option value="sans">Sans</option>
            <option value="serif">Serif</option>
            <option value="mono">Mono</option>
          </select>
        </label>
        <label className="mt-3 block text-sm text-zinc-800 dark:text-zinc-200">
          Document text size
          <select
            aria-label="Document text size"
            className="mt-1 block w-full rounded border border-zinc-300 bg-white px-2 py-1 dark:border-zinc-700 dark:bg-zinc-900"
            value={workspaceSettings.documentTextSize}
            onChange={(event) =>
              setWorkspaceSettings({
                documentTextSize: event.target.value as typeof workspaceSettings.documentTextSize,
              })
            }
          >
            <option value="small">Small</option>
            <option value="medium">Medium</option>
            <option value="large">Large</option>
          </select>
        </label>
      </div>
    </section>
  );
}

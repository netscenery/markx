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
    </section>
  );
}

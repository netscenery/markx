import { useEffect, useState } from 'react';
import { Eye, Code, Save } from 'lucide-react';
import { useMirror } from '../context';
import { documentBody } from '../editor/document';
import { TiptapEditor } from './TiptapEditor';

export function DocumentWorkspace() {
  const {
    markdown,
    filePath,
    serverMode,
    dirty,
    defaultEditMode,
    setDraft,
    setEditorBody,
    saveCurrentDocument,
    exportNumberedDocument,
    mirror,
    showHeadingNumbers,
    setShowHeadingNumbers,
    setActiveSectionId,
  } = useMirror();
  const [editing, setEditing] = useState(defaultEditMode);
  const [surface, setSurface] = useState<'rendered' | 'source'>('rendered');
  const [savePath, setSavePath] = useState(filePath ?? '');
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function exportNumbered() {
    if (saving) return;
    const base = filePath || (serverMode === 'server' ? savePath.trim() : '');
    if (serverMode !== 'desktop' && !base) {
      setMessage('Enter a path under the server root before exporting.');
      return;
    }
    const path =
      serverMode === 'desktop'
        ? null
        : base.replace(/\.(markdown|md)$/i, '') + '.numbered.md';
    setSaving(true);
    setMessage(null);
    try {
      setMessage(`Exported ${await exportNumberedDocument(path)}`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setSaving(false);
    }
  }

  async function save(as = false) {
    if (saving) return;
    const path = as
      ? serverMode === 'server'
        ? savePath.trim()
        : null
      : (filePath ?? (serverMode === 'server' ? savePath.trim() : null));
    if (serverMode === 'server' && !path) {
      setMessage('Enter a path under the server root before saving.');
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      setMessage(`Saved ${await saveCurrentDocument(path)}`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  }

  useEffect(() => {
    const offSave = window.runtime?.EventsOn('markx:save', () => {
      void save();
    });
    const offSaveAs = window.runtime?.EventsOn('markx:save-as', () => {
      void save(true);
    });
    const offToggle = window.runtime?.EventsOn('markx:toggle-edit', () =>
      setEditing((v) => !v),
    );
    const keydown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save(event.shiftKey);
      }
    };
    window.addEventListener('keydown', keydown);
    return () => {
      offSave?.();
      offSaveAs?.();
      offToggle?.();
      window.removeEventListener('keydown', keydown);
    };
  });

  return (
    <div className="min-h-screen flex flex-col">
      <div className="sticky top-0 z-10 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="markx-toolbar !m-0">
              <button
                title="Rendered preview"
                aria-label="Rendered preview"
                aria-pressed={surface === 'rendered'}
                onClick={() => setSurface('rendered')}
              >
                <Eye size={18} />
              </button>
              <button
                title="Source Markdown"
                aria-label="Source Markdown"
                aria-pressed={surface === 'source'}
                onClick={() => setSurface('source')}
              >
                <Code size={18} />
              </button>
            </div>
            <label className="flex gap-2 items-center text-sm">
              <input
                type="checkbox"
                checked={showHeadingNumbers}
                onChange={(e) => setShowHeadingNumbers(e.target.checked)}
              />
              Number headings
            </label>
            <button
              type="button"
              onClick={() => {
                void exportNumbered();
              }}
              disabled={saving}
            >
              Export numbered Markdown
            </button>
          </div>
          <div className="flex items-center gap-3">
            <button
              title="Save"
              aria-label="Save"
              disabled={!dirty || saving}
              onClick={() => {
                void save();
              }}
              className="p-2 rounded border border-zinc-300 disabled:opacity-35"
            >
              <Save size={18} />
            </button>
            {serverMode !== 'desktop' && (
              <button
                onClick={() => {
                  void save(true);
                }}
                disabled={saving}
              >
                Save As...
              </button>
            )}
            <button
              role="switch"
              aria-label="Edit"
              aria-checked={editing}
              onClick={() => setEditing(!editing)}
              className={`flex items-center gap-2 rounded-full px-3 py-1.5 text-sm ${editing ? 'bg-blue-600 text-white' : 'bg-zinc-200 text-zinc-700'}`}
            >
              <span
                className={`w-7 rounded-full p-0.5 ${editing ? 'bg-blue-400' : 'bg-zinc-400'}`}
              >
                <span
                  className={`block w-3 h-3 bg-white rounded-full ${editing ? 'translate-x-3' : ''}`}
                />
              </span>
              Edit
            </button>
          </div>
        </div>
        {serverMode === 'server' && (
          <input
            aria-label="Save path"
            value={savePath}
            onChange={(e) => setSavePath(e.target.value)}
            placeholder="Path under server root"
            className="mt-2 w-full border border-zinc-300 rounded px-2 py-1 text-sm"
          />
        )}
        {message && (
          <p role="status" className="mt-2 text-xs text-zinc-500">
            {message}
          </p>
        )}
      </div>
      <TiptapEditor
        value={documentBody(markdown)}
        editable={editing}
        visible={surface === 'rendered'}
        sections={mirror?.sections ?? []}
        numbered={showHeadingNumbers}
        onChange={setEditorBody}
        onActiveSection={setActiveSectionId}
      />
      {surface === 'source' && (
        <textarea
          aria-label="Markdown source"
          readOnly={!editing}
          value={markdown}
          onChange={(e) => setDraft(e.target.value)}
          spellCheck={false}
          wrap="soft"
          className="m-4 p-4 min-h-[80vh] font-mono text-sm border border-zinc-300 rounded resize-y"
        />
      )}
    </div>
  );
}

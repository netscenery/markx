import { useEffect, useMemo, useState } from 'react';
import { useMirror } from '../context';
import type { DiffSummary, EditOperation, Section } from '../types';

export function EditorPanel() {
  const { mirror, markdown, activeSectionId, serverMode, filePath, lastDiff, applyEditOperations } = useMirror();
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const sectionMap = useMemo(
    () => new Map(mirror?.sections.map(s => [s.id, s]) ?? []),
    [mirror]
  );
  const selected = activeSectionId ? sectionMap.get(activeSectionId) ?? null : null;

  useEffect(() => {
    if (!selected || !mirror) {
      setTitle('');
      setContent('');
      return;
    }
    setTitle(selected.title);
    setContent(sectionOwnContent(markdown, selected, sectionMap));
    setMessage(null);
  }, [markdown, mirror, selected, sectionMap]);

  if (!mirror) return null;

  const canWriteFile = serverMode === 'server' || serverMode === 'desktop';
  const dirty = selected ? title !== selected.title || content !== sectionOwnContent(markdown, selected, sectionMap) : false;

  async function apply(write: boolean) {
    if (!selected) return;
    setSaving(true);
    setMessage(null);
    try {
      const ops: EditOperation[] = [];
      if (title.trim() && title !== selected.title) {
        ops.push({ type: 'section.rename', section_id: selected.id, title: title.trim() });
      }
      if (content !== sectionOwnContent(markdown, selected, sectionMap)) {
        ops.push({ type: 'section.replace_content', section_id: selected.id, content });
      }
      if (ops.length === 0) {
        setMessage('No changes to apply.');
        return;
      }
      await applyEditOperations(ops, write);
      setMessage(write ? 'Saved to source file.' : 'Draft applied in memory.');
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Failed to apply edits.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <aside className="w-96 shrink-0 border-l border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 h-screen sticky top-0 overflow-y-auto">
      <div className="p-4 space-y-4">
        <div>
          <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
            Editor
          </h2>
          <p className="mt-1 text-xs text-zinc-400 dark:text-zinc-500">
            {selected ? 'Edit the active section.' : 'Select a section from the outline or document.'}
          </p>
        </div>

        {selected ? (
          <>
            <label className="block">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Title</span>
              <input
                value={title}
                onChange={e => setTitle(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </label>

            <label className="block">
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Section body</span>
              <textarea
                value={content}
                onChange={e => setContent(e.target.value)}
                rows={14}
                className="mt-1 w-full px-3 py-2 rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-sm text-zinc-900 dark:text-zinc-100 font-mono leading-5 focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </label>

            <div className="flex gap-2">
              <button
                type="button"
                disabled={!dirty || saving}
                onClick={() => apply(false)}
                className="px-3 py-2 rounded bg-blue-600 text-white text-sm font-medium disabled:opacity-40 hover:bg-blue-700"
              >
                Apply Draft
              </button>
              <button
                type="button"
                disabled={!dirty || saving || !canWriteFile || !filePath}
                onClick={() => apply(true)}
                className="px-3 py-2 rounded bg-zinc-700 text-white text-sm font-medium disabled:opacity-40 hover:bg-zinc-800"
              >
                Save File
              </button>
            </div>

            {message && (
              <p className="text-xs text-zinc-500 dark:text-zinc-400">{message}</p>
            )}

            {lastDiff && <DiffSummaryView summary={lastDiff.summary} />}
          </>
        ) : (
          <div className="rounded border border-dashed border-zinc-300 dark:border-zinc-700 p-4 text-sm text-zinc-400 dark:text-zinc-500">
            No active section.
          </div>
        )}
      </div>
    </aside>
  );
}

function DiffSummaryView({ summary }: { summary: DiffSummary }) {
  const entries = Object.entries(summary).filter(([, value]) => value > 0);
  if (entries.length === 0) return null;
  return (
    <div className="rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3">
      <h3 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2">
        Last Diff
      </h3>
      <ul className="space-y-1 text-xs text-zinc-600 dark:text-zinc-300">
        {entries.map(([key, value]) => (
          <li key={key} className="flex justify-between gap-3">
            <span>{key.replaceAll('_', ' ')}</span>
            <span className="font-mono">{value}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function sectionOwnContent(markdown: string, section: Section, sectionMap: Map<string, Section>) {
  const lines = markdown.split('\n');
  const start = section.heading_range.end_line;
  let end = section.content_range.end_line;
  if (section.child_ids.length > 0) {
    const firstChild = sectionMap.get(section.child_ids[0]);
    if (firstChild) end = firstChild.heading_range.start_line - 1;
  } else if (section.next_id) {
    const next = sectionMap.get(section.next_id);
    if (next) end = next.heading_range.start_line - 1;
  }
  return lines.slice(start, end).join('\n').trim();
}

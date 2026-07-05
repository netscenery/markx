import { useRef, useCallback } from 'react';
import { useMirror } from '../context';
import { openNativeFileDialog } from '../api';

export function DocumentInfo() {
  const { mirror, openFile, openFileContent, serverMode } = useMirror();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFilePicked = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        openFileContent(reader.result as string, file.name);
      };
      reader.readAsText(file);
    },
    [openFileContent]
  );

  const handleDesktopOpen = useCallback(async () => {
    const path = await openNativeFileDialog();
    if (path) openFile(path);
  }, [openFile]);

  if (!mirror) return null;

  const { document: doc } = mirror;
  const stats = {
    sections: mirror.sections.length,
    blocks: countBlocks(mirror.blocks),
    links: mirror.links.length,
    diagnostics: mirror.diagnostics.length,
  };

  return (
    <div className="p-3">
      <div className="flex items-center justify-between mb-2 px-2">
        <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
          Document
        </h2>
        {serverMode === 'desktop' ? (
          <button
            onClick={handleDesktopOpen}
            className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300"
          >
            Open...
          </button>
        ) : serverMode === 'server' && (
          <>
            <input
              ref={fileInputRef}
              type="file"
              accept=".md,.mx,.markdown"
              className="hidden"
              onChange={e => {
                if (e.target.files?.[0]) handleFilePicked(e.target.files[0]);
                e.target.value = '';
              }}
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="text-xs text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300"
            >
              Open...
            </button>
          </>
        )}
      </div>
      <div className="px-2 space-y-1 text-sm">
        <div className="font-medium text-zinc-900 dark:text-zinc-100 truncate" title={doc.title}>
          {doc.title || doc.path}
        </div>
        <div className="text-xs text-zinc-400 dark:text-zinc-500 font-mono truncate" title={doc.path}>
          {doc.path}
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400 pt-1">
          <span>{stats.sections} sections</span>
          <span>{stats.blocks} blocks</span>
          <span>{stats.links} links</span>
          {stats.diagnostics > 0 && (
            <span className="text-amber-600 dark:text-amber-400">
              {stats.diagnostics} issues
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function countBlocks(blocks: { children?: { children?: unknown[] }[] }[]): number {
  let count = 0;
  for (const b of blocks) {
    count++;
    if (b.children) count += countBlocks(b.children as typeof blocks);
  }
  return count;
}

import { useCallback, useState, useRef } from 'react';
import { useMirror } from '../context';
import { openNativeFileDialog } from '../api';
import type { MirrorJSON } from '../types';
import { RecentFiles } from './RecentFiles';
import { RecoveryChoices } from './RecoveryChoices';

export function FileLoader() {
  const { loadMirror, newDocument, openFile, openFileContent, serverMode, loading, error: ctxError, recoverySnapshots } = useMirror();
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const filePickerRef = useRef<HTMLInputElement>(null);
  const mirrorInputRef = useRef<HTMLInputElement>(null);
  const mdInputRef = useRef<HTMLInputElement>(null);
  const [pendingMirror, setPendingMirror] = useState<MirrorJSON | null>(null);
  const [pathInput, setPathInput] = useState('');

  const displayError = ctxError || error;

  const handleFilePicked = useCallback(
    (file: File) => {
      setError(null);
      const reader = new FileReader();
      reader.onload = () => {
        openFileContent(reader.result as string, file.name);
      };
      reader.readAsText(file);
    },
    [openFileContent]
  );

  const handleMirrorFile = useCallback(
    (file: File) => {
      setError(null);
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const mirror = JSON.parse(reader.result as string) as MirrorJSON;
          if (!mirror.schema_version || !mirror.sections) {
            setError('Invalid Mirror JSON: missing required fields');
            return;
          }
          setPendingMirror(mirror);
        } catch {
          setError('Failed to parse JSON');
        }
      };
      reader.readAsText(file);
    },
    []
  );

  const handleMdFile = useCallback(
    (file: File) => {
      setError(null);
      const reader = new FileReader();
      reader.onload = () => {
        if (pendingMirror) {
          loadMirror(pendingMirror, reader.result as string);
          setPendingMirror(null);
        }
      };
      reader.readAsText(file);
    },
    [pendingMirror, loadMirror]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragging(false);
      const files = Array.from(e.dataTransfer.files);

      if (serverMode === 'server') {
        const mdFile = files.find(f =>
          f.name.endsWith('.md') || f.name.endsWith('.mx') || f.name.endsWith('.markdown')
        );
        if (mdFile) {
          handleFilePicked(mdFile);
          return;
        }
      }

      const jsonFile = files.find(f => f.name.endsWith('.json'));
      const mdFile = files.find(f => f.name.endsWith('.md') || f.name.endsWith('.mx'));

      if (jsonFile && mdFile) {
        const jsonReader = new FileReader();
        jsonReader.onload = () => {
          try {
            const mirror = JSON.parse(jsonReader.result as string) as MirrorJSON;
            const mdReader = new FileReader();
            mdReader.onload = () => {
              loadMirror(mirror, mdReader.result as string);
            };
            mdReader.readAsText(mdFile);
          } catch {
            setError('Failed to parse Mirror JSON');
          }
        };
        jsonReader.readAsText(jsonFile);
      } else if (jsonFile) {
        handleMirrorFile(jsonFile);
      } else {
        setError(serverMode === 'server'
          ? 'Drop a .md or .mx file to view'
          : 'Drop a .mirror.json file (and optionally a .md file)');
      }
    },
    [serverMode, loadMirror, handleMirrorFile, handleFilePicked]
  );

  const handlePathSubmit = () => {
    if (!pathInput.trim()) return;
    setError(null);
    openFile(pathInput.trim());
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-zinc-500 dark:text-zinc-400">Loading...</div>
      </div>
    );
  }

  return (
    <div
      onDragOver={e => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`flex flex-col items-center justify-center gap-6 p-12 border-2 border-dashed rounded-xl transition-colors ${
        dragging
          ? 'border-blue-400 bg-blue-50 dark:bg-blue-950/20'
          : 'border-zinc-300 dark:border-zinc-700'
      }`}
    >
      <div className="text-center">
        <h1 className="text-2xl font-semibold text-zinc-900 dark:text-zinc-100 mb-2">
          MarkX{serverMode === 'desktop' ? '' : ' Viewer'}
        </h1>
        <p className="text-zinc-500 dark:text-zinc-400">
          {serverMode === 'desktop'
            ? 'Open a Markdown file to get started'
            : serverMode === 'server'
              ? 'Open a .md or .mx file to view its structure'
              : 'Drop files here or use the buttons below'}
        </p>
      </div>

      {serverMode === 'desktop' ? (
        <div className="flex flex-col items-center gap-4">
          <button
            type="button"
            onClick={() => newDocument()}
            className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
          >
            New Document
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                const path = await openNativeFileDialog();
                if (path) openFile(path);
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Failed to open file dialog');
              }
            }}
            className="px-6 py-2.5 bg-zinc-700 text-white rounded-lg hover:bg-zinc-800 transition-colors text-sm font-medium"
          >
            Open File...
          </button>
        </div>
      ) : serverMode === 'server' ? (
        <div className="flex flex-col items-center gap-4 w-full max-w-md">
          <button
            type="button"
            onClick={() => newDocument()}
            className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
          >
            New Document
          </button>
          <input
            ref={filePickerRef}
            type="file"
            accept=".md,.mx,.markdown"
            className="hidden"
            onChange={e => {
              if (e.target.files?.[0]) handleFilePicked(e.target.files[0]);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => filePickerRef.current?.click()}
            className="px-6 py-2.5 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
          >
            Open File...
          </button>

          <div className="flex items-center gap-3 w-full">
            <div className="flex-1 h-px bg-zinc-300 dark:bg-zinc-700" />
            <span className="text-xs text-zinc-400 dark:text-zinc-500">or enter server path</span>
            <div className="flex-1 h-px bg-zinc-300 dark:bg-zinc-700" />
          </div>

          <div className="w-full flex gap-2">
            <input
              type="text"
              value={pathInput}
              onChange={e => setPathInput(e.target.value)}
              placeholder="/path/to/file.md"
              onKeyDown={e => e.key === 'Enter' && handlePathSubmit()}
              className="flex-1 px-3 py-2 border border-zinc-300 dark:border-zinc-600 rounded-lg bg-white dark:bg-zinc-900 text-zinc-900 dark:text-zinc-100 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={handlePathSubmit}
              className="px-4 py-2 bg-zinc-600 text-white rounded-lg hover:bg-zinc-700 transition-colors text-sm font-medium shrink-0"
            >
              Go
            </button>
          </div>
        </div>
      ) : !pendingMirror ? (
        <div className="flex gap-3">
          <button
            onClick={() => newDocument()}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
          >
            New Document
          </button>
          <input
            ref={mirrorInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={e => e.target.files?.[0] && handleMirrorFile(e.target.files[0])}
          />
          <button
            onClick={() => mirrorInputRef.current?.click()}
            className="px-4 py-2 bg-zinc-700 text-white rounded-lg hover:bg-zinc-800 transition-colors text-sm font-medium"
          >
            Load Mirror JSON
          </button>
        </div>
      ) : (
        <div className="text-center">
          <p className="text-sm text-green-600 dark:text-green-400 mb-3">
            Mirror loaded ({pendingMirror.sections.length} sections). Now load the source Markdown:
          </p>
          <input
            ref={mdInputRef}
            type="file"
            accept=".md,.mx,.markdown"
            className="hidden"
            onChange={e => e.target.files?.[0] && handleMdFile(e.target.files[0])}
          />
          <button
            onClick={() => mdInputRef.current?.click()}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
          >
            Load Markdown File
          </button>
        </div>
      )}

      <RecoveryChoices items={recoverySnapshots} />
      <RecentFiles />

      {displayError && (
        <p className="text-sm text-red-600 dark:text-red-400">{displayError}</p>
      )}

      <p className="text-xs text-zinc-400 dark:text-zinc-500">
        {serverMode === 'desktop'
          ? 'Supports .md and .mx files'
          : serverMode === 'server'
            ? 'Supports .md and .mx files — drag & drop also works'
            : 'Tip: drop both .json and .md files together for one-step loading'}
      </p>
    </div>
  );
}

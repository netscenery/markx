import { useCallback, useState, useRef } from 'react';
import { useMirror } from '../context';
import type { MirrorJSON } from '../types';

export function FileLoader() {
  const { loadMirror } = useMirror();
  const [error, setError] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const mirrorInputRef = useRef<HTMLInputElement>(null);
  const mdInputRef = useRef<HTMLInputElement>(null);
  const [pendingMirror, setPendingMirror] = useState<MirrorJSON | null>(null);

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
        setError('Drop a .mirror.json file (and optionally a .md file)');
      }
    },
    [loadMirror, handleMirrorFile]
  );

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
          MarkX Viewer
        </h1>
        <p className="text-zinc-500 dark:text-zinc-400">
          Drop files here or use the buttons below
        </p>
      </div>

      {!pendingMirror ? (
        <div>
          <input
            ref={mirrorInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={e => e.target.files?.[0] && handleMirrorFile(e.target.files[0])}
          />
          <button
            onClick={() => mirrorInputRef.current?.click()}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors text-sm font-medium"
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

      <button
        onClick={async () => {
          setError(null);
          try {
            const [mirrorRes, mdRes] = await Promise.all([
              fetch('/example.mirror.json'),
              fetch('/example.md'),
            ]);
            if (!mirrorRes.ok || !mdRes.ok) {
              setError('Example files not found in public/');
              return;
            }
            const mirror = await mirrorRes.json() as MirrorJSON;
            const md = await mdRes.text();
            loadMirror(mirror, md);
          } catch {
            setError('Failed to load example files');
          }
        }}
        className="px-4 py-2 border border-zinc-300 dark:border-zinc-600 text-zinc-600 dark:text-zinc-300 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors text-sm"
      >
        Load Example
      </button>

      {error && (
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
      )}

      <p className="text-xs text-zinc-400 dark:text-zinc-500">
        Tip: drop both .json and .md files together for one-step loading
      </p>
    </div>
  );
}

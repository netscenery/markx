import { useEffect, useState } from 'react';
import { detectImportBackends, openNativeDocxDialog } from '../api';
import { useMirror } from '../context';

export function ImportDocxControls({ compact = false }: { compact?: boolean }) {
  const { importDocx, serverMode } = useMirror();
  const [backend, setBackend] = useState('builtin');
  const [format, setFormat] = useState<'md' | 'mx'>('md');
  const [pandocAvailable, setPandocAvailable] = useState(false);
  const [pathInput, setPathInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void detectImportBackends().then((backends) => {
      if (!cancelled) setPandocAvailable(!!backends.pandoc);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  async function runImport(path: string) {
    if (!path || busy) return;
    setBusy(true);
    setError(null);
    try {
      await importDocx(path, backend, format);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Import failed.');
    } finally {
      setBusy(false);
    }
  }

  async function chooseAndImport() {
    if (serverMode === 'desktop') {
      try {
        const path = await openNativeDocxDialog();
        if (path) await runImport(path);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Failed to open import dialog');
      }
      return;
    }
    if (pathInput.trim()) {
      await runImport(pathInput.trim());
    }
  }

  useEffect(() => {
    const onImport = () => {
      void chooseAndImport();
    };
    window.addEventListener('markx:import-docx', onImport);
    const onPalette = (event: Event) => {
      if ((event as CustomEvent<string>).detail === 'import-docx') void chooseAndImport();
    };
    window.addEventListener('markx:command', onPalette);
    return () => {
      window.removeEventListener('markx:import-docx', onImport);
      window.removeEventListener('markx:command', onPalette);
    };
  });

  if (serverMode === 'static') return null;

  return (
    <div className={compact ? 'markx-ribbon-group' : 'flex flex-col items-center gap-3 w-full max-w-md'}>
      {serverMode === 'server' && (
        <input
          aria-label="DOCX import path"
          value={pathInput}
          onChange={(e) => setPathInput(e.target.value)}
          placeholder="/path/to/file.docx"
          className="w-full px-3 py-2 border border-zinc-300 dark:border-zinc-600 rounded-lg bg-white dark:bg-zinc-900 text-sm"
        />
      )}
      <div className="flex flex-wrap items-center justify-center gap-2">
        <button type="button" onClick={() => void chooseAndImport()} disabled={busy}>
          Import Word (.docx)
        </button>
        <label className="markx-ribbon-check">
          Backend
          <select
            aria-label="Import backend"
            value={backend}
            onChange={(e) => setBackend(e.target.value)}
          >
            <option value="builtin">Built-in</option>
            {pandocAvailable && <option value="pandoc">Pandoc</option>}
            <option value="auto">Auto</option>
          </select>
        </label>
        <label className="markx-ribbon-check">
          Output
          <select
            aria-label="Import format"
            value={format}
            onChange={(e) => setFormat(e.target.value as 'md' | 'mx')}
          >
            <option value="md">Markdown (.md)</option>
            <option value="mx">MarkX (.mx)</option>
          </select>
        </label>
      </div>
      {error && <p className="text-sm text-red-600 dark:text-red-400">{error}</p>}
    </div>
  );
}

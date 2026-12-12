import { Component, useEffect, useState, type ReactNode } from 'react';
import { MirrorProvider, useMirror } from './context';
import { openNativeFileDialog } from './api';
import { FileLoader } from './components/FileLoader';
import { OutlinePanel } from './components/OutlinePanel';
import { DiagnosticPanel } from './components/DiagnosticPanel';
import { DocumentInfo } from './components/DocumentInfo';
import { LinkPanel } from './components/LinkPanel';
import { CommentPanel } from './components/CommentPanel';
import { ImpactPanel } from './components/ImpactPanel';
import { QualityPanel } from './components/QualityPanel';
import { DocumentWorkspace } from './components/DocumentWorkspace';
import { RecentFiles } from './components/RecentFiles';
import { CommandPalette } from './components/CommandPalette';
import { SettingsPage } from './components/SettingsPage';
import { applyAppearance, systemPrefersDark } from './editor/settings';

class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  render() {
    if (this.state.error) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-red-50 dark:bg-red-950 p-8">
          <div className="max-w-xl">
            <h1 className="text-lg font-bold text-red-700 dark:text-red-300 mb-2">Render Error</h1>
            <pre className="text-sm text-red-600 dark:text-red-400 whitespace-pre-wrap">{this.state.error.message}</pre>
            <pre className="text-xs text-red-400 mt-2 whitespace-pre-wrap">{this.state.error.stack}</pre>
            <button onClick={() => this.setState({ error: null })} className="mt-4 px-4 py-2 bg-red-600 text-white rounded">Retry</button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function WorkspaceAppearance() {
  const { workspaceSettings } = useMirror();
  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: dark)');
    const apply = () => applyAppearance(workspaceSettings, media?.matches ?? systemPrefersDark());
    apply();
    media?.addEventListener('change', apply);
    return () => media?.removeEventListener('change', apply);
  }, [workspaceSettings]);
  return null;
}

function EditorLayout() {
  const { mirror, documentSession, loading, error, newDocument, openFile, serverMode } = useMirror();
  const [settingsOpen, setSettingsOpen] = useState(false);

  function openDocument() {
    if (serverMode !== 'desktop') return;
    openNativeFileDialog()
      .then(path => {
        if (path) void openFile(path);
      })
      .catch(() => {});
  }

  useDesktopMenuEvents(
    () => { void newDocument(); },
    openDocument,
    (path) => { void openFile(path); },
  );

  useEffect(() => {
    const open = () => setSettingsOpen(true);
    window.addEventListener('markx:show-settings', open);
    return () => window.removeEventListener('markx:show-settings', open);
  }, []);

  useEffect(() => {
    setSettingsOpen(false);
  }, [documentSession]);

  const shell = (child: ReactNode) => (
    <EditorShell mirror={mirror} loading={loading} error={error}>{child}</EditorShell>
  );

  if (settingsOpen) {
    return shell(<SettingsPage onClose={() => setSettingsOpen(false)} />);
  }

  if (!mirror && loading) {
    return shell(<span className="text-zinc-500 dark:text-zinc-400">Loading...</span>);
  }

  if (!mirror) {
    return shell(
      <div className="w-full max-w-xl">
        <FileLoader />
      </div>,
    );
  }

  return shell(<DocumentWorkspace key={documentSession} />);
}

function EditorShell({ children, error, loading, mirror }: { children: ReactNode; error: string | null; loading: boolean; mirror: ReturnType<typeof useMirror>['mirror'] }) {
  return (
    <div className="min-h-screen bg-white text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100 flex flex-col sm:flex-row">
      <aside className="w-full sm:w-72 shrink-0 border-r border-zinc-200 dark:border-zinc-800 overflow-y-auto sm:sticky top-0 max-h-64 sm:max-h-none sm:h-screen">
        <CommandPalette />
        {mirror ? (
          <>
            <DocumentInfo />
            <RecentFiles divided />
            <div className="border-t border-zinc-200 dark:border-zinc-800">
              <OutlinePanel />
            </div>
            <div className="border-t border-zinc-200 dark:border-zinc-800">
              <ImpactPanel />
            </div>
            <div className="border-t border-zinc-200 dark:border-zinc-800">
              <CommentPanel />
            </div>
            <div className="border-t border-zinc-200 dark:border-zinc-800">
              <DiagnosticPanel />
            </div>
            <div className="border-t border-zinc-200 dark:border-zinc-800">
              <QualityPanel />
            </div>
            <div className="border-t border-zinc-200 dark:border-zinc-800">
              <LinkPanel />
            </div>
          </>
        ) : (
          <div className="p-4">
            <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider">
              Document
            </h2>
            <p className="mt-2 text-sm text-zinc-400 dark:text-zinc-500">No document open</p>
          </div>
        )}
      </aside>
      <main className={`flex-1 min-w-0 overflow-y-auto ${mirror ? '' : 'flex items-center justify-center p-4 bg-zinc-50 dark:bg-zinc-950'}`}>
        {loading && (
          <div className="fixed right-4 top-4 z-20 rounded bg-zinc-900 px-3 py-2 text-sm text-white shadow">
            <span>Loading...</span>
          </div>
        )}
        {error && !loading && (
          <div className="px-8 py-6">
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          </div>
        )}
        {children}
      </main>
    </div>
  );
}

function useDesktopMenuEvents(
  onNewDocument: () => void,
  onOpenDocument: () => void,
  onOpenRecent: (path: string) => void,
) {
  useEffect(() => {
    const runtime = window.runtime;
    if (!runtime) return;
    const offNewDocument = runtime.EventsOn('markx:new-document', onNewDocument);
    const offOpenDocument = runtime.EventsOn('markx:open-document', onOpenDocument);
    const offOpenRecent = runtime.EventsOn('markx:open-recent', (...data: unknown[]) => {
      const path = data[0];
      if (typeof path === 'string' && path) onOpenRecent(path);
    });
    return () => {
      offNewDocument();
      offOpenDocument();
      offOpenRecent();
    };
  }, [onNewDocument, onOpenDocument, onOpenRecent]);
}

export default function App() {
  return (
    <ErrorBoundary>
      <MirrorProvider>
        <WorkspaceAppearance />
        <EditorLayout />
      </MirrorProvider>
    </ErrorBoundary>
  );
}

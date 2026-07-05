import { Component, type ReactNode } from 'react';
import { MirrorProvider, useMirror } from './context';
import { FileLoader } from './components/FileLoader';
import { OutlinePanel } from './components/OutlinePanel';
import { DiagnosticPanel } from './components/DiagnosticPanel';
import { MarkdownRenderer } from './components/MarkdownRenderer';
import { DocumentInfo } from './components/DocumentInfo';
import { LinkPanel } from './components/LinkPanel';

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

function ViewerLayout() {
  const { mirror, loading, error } = useMirror();

  if (!mirror) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-zinc-50 dark:bg-zinc-950 p-4">
        <div className="w-full max-w-xl">
          <FileLoader />
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white dark:bg-zinc-950 flex">
      <aside className="w-72 shrink-0 border-r border-zinc-200 dark:border-zinc-800 overflow-y-auto sticky top-0 h-screen">
        <DocumentInfo />
        <div className="border-t border-zinc-200 dark:border-zinc-800">
          <OutlinePanel />
        </div>
        <div className="border-t border-zinc-200 dark:border-zinc-800">
          <DiagnosticPanel />
        </div>
        <div className="border-t border-zinc-200 dark:border-zinc-800">
          <LinkPanel />
        </div>
      </aside>
      <main className="flex-1 min-w-0 overflow-y-auto">
        {loading && (
          <div className="flex items-center justify-center py-12">
            <span className="text-zinc-500 dark:text-zinc-400">Loading...</span>
          </div>
        )}
        {error && !loading && (
          <div className="px-8 py-6">
            <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          </div>
        )}
        {!loading && <MarkdownRenderer />}
      </main>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <MirrorProvider>
        <ViewerLayout />
      </MirrorProvider>
    </ErrorBoundary>
  );
}

import { MirrorProvider, useMirror } from './context';
import { FileLoader } from './components/FileLoader';
import { OutlinePanel } from './components/OutlinePanel';
import { DiagnosticPanel } from './components/DiagnosticPanel';
import { MarkdownRenderer } from './components/MarkdownRenderer';
import { DocumentInfo } from './components/DocumentInfo';

function ViewerLayout() {
  const { mirror } = useMirror();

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
      </aside>
      <main className="flex-1 min-w-0 overflow-y-auto">
        <MarkdownRenderer />
      </main>
    </div>
  );
}

export default function App() {
  return (
    <MirrorProvider>
      <ViewerLayout />
    </MirrorProvider>
  );
}

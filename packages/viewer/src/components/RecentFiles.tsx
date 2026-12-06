import { useMirror } from '../context';
import { recentFileLabel } from '../editor/recent';

export function RecentFiles({ divided = false }: { divided?: boolean }) {
  const { recentFiles, openFile } = useMirror();
  if (recentFiles.length === 0) return null;
  return (
    <section
      aria-label="Recent files"
      className={`p-3 ${divided ? 'border-t border-zinc-200 dark:border-zinc-800' : ''}`}
    >
      <h2 className="px-2 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
        Recent
      </h2>
      <div className="mt-2 flex flex-col">
        {recentFiles.map((path) => {
          const label = recentFileLabel(path, recentFiles);
          return (
            <button
              key={path}
              type="button"
              title={path}
              aria-label={`Open recent ${label}`}
              onClick={() => {
                void openFile(path);
              }}
              className="truncate rounded px-2 py-1 text-left text-sm text-zinc-800 hover:bg-zinc-100 dark:text-zinc-100 dark:hover:bg-zinc-800"
            >
              {label}
            </button>
          );
        })}
      </div>
    </section>
  );
}

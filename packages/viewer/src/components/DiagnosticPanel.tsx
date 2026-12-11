import { useMirror } from '../context';
import { applyDiagnosticFix } from '../editor/diagnostics';

const severityOrder: Record<string, number> = { error: 0, warning: 1, info: 2, hint: 3 };
const severityColors: Record<string, string> = {
  error: 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-950/30',
  warning: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/30',
  info: 'text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-950/30',
  hint: 'text-zinc-500 dark:text-zinc-400 bg-zinc-50 dark:bg-zinc-800',
};
const severityIcons: Record<string, string> = {
  error: '✖',
  warning: '⚠',
  info: 'ℹ',
  hint: '●',
};

export function DiagnosticPanel() {
  const { markdown, mirror, setDraft } = useMirror();
  if (!mirror) return null;

  const sorted = [...mirror.diagnostics].sort(
    (a, b) => (severityOrder[a.severity] ?? 9) - (severityOrder[b.severity] ?? 9)
  );

  if (sorted.length === 0) {
    return (
      <div className="p-3" aria-label="Diagnostics">
        <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2 px-2">
          Diagnostics
        </h2>
        <p className="text-sm text-zinc-400 dark:text-zinc-500 px-2">No issues found</p>
      </div>
    );
  }

  return (
    <div className="p-3" aria-label="Diagnostics">
      <h2 className="text-xs font-semibold text-zinc-500 dark:text-zinc-400 uppercase tracking-wider mb-2 px-2">
        Diagnostics
        <span className="ml-2 text-zinc-400 dark:text-zinc-500 font-normal normal-case">{sorted.length}</span>
      </h2>
      <ul className="space-y-1.5">
        {sorted.map(d => (
          <li key={d.id} className={`px-2 py-1.5 rounded text-sm ${severityColors[d.severity] ?? ''}`}>
            <div className="flex items-start gap-1.5">
              <span className="shrink-0 mt-0.5">{severityIcons[d.severity]}</span>
              <div className="min-w-0">
                <span className="font-mono text-xs opacity-70">{d.code}</span>
                <p className="mt-0.5">{d.message}</p>
                <p className="text-xs opacity-60 mt-0.5">
                  Line {d.range.start_line}:{d.range.start_column}
                </p>
                {d.fix && (
                  <button
                    type="button"
                    className="mt-1 max-w-full whitespace-normal text-left text-xs underline"
                    onClick={() => setDraft(applyDiagnosticFix(markdown, d.fix!))}
                  >
                    {d.fix.label}
                  </button>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

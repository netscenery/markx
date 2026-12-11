import { useMirror } from '../context';
import { qualityReport, targetChangeMessage } from '../editor/review';

export function QualityPanel() {
  const { mirror, comments, sectionHashes, setActiveSectionId } = useMirror();
  if (!mirror) return null;
  const report = qualityReport(
    mirror.diagnostics,
    mirror.sections,
    mirror.links,
    comments,
    sectionHashes,
  );

  function show(sectionId: string) {
    setActiveSectionId(sectionId);
    document.getElementById(`section-${sectionId}`)?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }

  return (
    <section aria-label="Document quality" className="p-3">
      <h2 className="mb-2 px-2 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
        Quality
        <span className="ml-2 font-normal normal-case text-zinc-400 dark:text-zinc-500">
          {report.total}
        </span>
      </h2>
      {report.total === 0 ? (
        <p className="px-2 text-sm text-zinc-400 dark:text-zinc-500">No issues</p>
      ) : (
        <ul className="space-y-1 px-2 text-sm text-zinc-700 dark:text-zinc-300">
          {report.lines.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      )}
      {report.changes.length > 0 && (
        <ul className="mt-2 space-y-1">
          {report.changes.map((change) => (
            <li key={change.linkId}>
              <button
                type="button"
                className="max-w-full whitespace-normal px-2 text-left text-xs underline"
                onClick={() => show(change.sourceSectionId)}
              >
                {targetChangeMessage(change)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

import { useMirror } from '../context';
import { changeLabel, summarizeSectionChanges } from '../editor/changes';
import { requestSectionJump } from '../editor/scroll';

export function ChangePanel() {
  const {
    sectionChanges,
    dismissSectionChanges,
    setActiveSectionId,
    externalReload,
  } = useMirror();
  if (sectionChanges.length === 0) return null;
  const summary = summarizeSectionChanges(sectionChanges);
  const source =
    externalReload.status === 'applied'
      ? 'Updated from disk'
      : 'Changes since last load';

  return (
    <section aria-label="Section changes" className="markx-changes border-t border-zinc-200 p-3 dark:border-zinc-800">
      <div className="mb-2 flex items-center justify-between px-2">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
          Changes
        </h2>
        <button
          type="button"
          className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200"
          onClick={dismissSectionChanges}
        >
          Dismiss
        </button>
      </div>
      <p className="px-2 text-xs text-zinc-500 dark:text-zinc-400">
        {source}: {summary.added} added, {summary.modified} modified,{' '}
        {summary.removed} removed
      </p>
      <ul className="mt-2 space-y-0.5">
        {sectionChanges.map((change) => (
          <li key={`${change.status}-${change.id}`}>
            <button
              type="button"
              className={`markx-change-item is-${change.status}`}
              onClick={() => {
                if (change.status === 'removed') return;
                setActiveSectionId(change.id);
                requestSectionJump(change.id);
              }}
              disabled={change.status === 'removed'}
            >
              <span className="markx-change-kind">{change.status}</span>
              <span className="truncate">{changeLabel(change)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

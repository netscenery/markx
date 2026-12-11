import { useState } from 'react';
import { useMirror } from '../context';
import { moveDestinations, previewDelete, previewMove } from '../editor/impact';

export function ImpactPanel() {
  const { mirror, activeSectionId } = useMirror();
  if (!mirror) return null;
  const active = mirror.sections.find((section) => section.id === activeSectionId) ?? null;
  return (
    <section aria-label="Section impact" className="p-3">
      <h2 className="mb-2 px-2 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
        Impact
      </h2>
      {active ? (
        <ImpactActions key={active.id} sectionId={active.id} />
      ) : (
        <p className="px-2 text-sm text-zinc-400 dark:text-zinc-500">
          Select a section to preview a move or delete.
        </p>
      )}
    </section>
  );
}

function ImpactActions({ sectionId }: { sectionId: string }) {
  const {
    mirror,
    comments,
    loading,
    applyEditOperations,
    setActiveSectionId,
  } = useMirror();
  const sections = mirror?.sections ?? [];
  const links = mirror?.links ?? [];
  const section = sections.find((item) => item.id === sectionId);
  const destinations = moveDestinations(sections, sectionId);
  const [chosen, setChosen] = useState(destinations[0]?.parentId ?? '');
  const [problem, setProblem] = useState<string | null>(null);
  if (!section) return null;
  const destination = destinations.find((item) => item.parentId === chosen) ?? destinations[0];
  const removal = previewDelete(sections, links, comments, sectionId);
  const movement = destination
    ? previewMove(sections, links, comments, sectionId, destination.parentId)
    : null;
  const title = section.title || 'untitled';

  async function run(action: 'delete' | 'move') {
    setProblem(null);
    try {
      if (action === 'delete') {
        await applyEditOperations([{ type: 'section.delete', section_id: sectionId }]);
        setActiveSectionId(null);
        return;
      }
      if (!destination) return;
      await applyEditOperations([
        {
          type: 'section.move',
          section_id: sectionId,
          ...(destination.parentId
            ? { parent_id: destination.parentId }
            : { level: 1 }),
        },
      ]);
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : 'The section change failed.');
    }
  }

  return (
    <div className="space-y-4 px-2 text-sm">
      <div>
        <h3 className="mb-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">Delete</h3>
        {removal.lines.map((line) => (
          <p key={line} className="mt-1 text-zinc-700 dark:text-zinc-300">
            {line}
          </p>
        ))}
        <button
          type="button"
          className="mt-2 max-w-full whitespace-normal text-left text-xs underline"
          disabled={loading}
          onClick={() => {
            void run('delete');
          }}
        >
          Delete section {title}
        </button>
      </div>
      <div>
        <h3 className="mb-1 text-xs font-medium text-zinc-500 dark:text-zinc-400">Move</h3>
        {destinations.length === 0 ? (
          <p className="text-zinc-700 dark:text-zinc-300">This section has nowhere to move.</p>
        ) : (
          <>
            <label className="block text-xs text-zinc-500 dark:text-zinc-400">
              Destination
              <select
                aria-label="Move destination"
                className="mt-1 w-full max-w-full rounded border border-zinc-300 bg-white px-2 py-1 text-sm text-zinc-900"
                value={destination?.parentId ?? ''}
                onChange={(event) => setChosen(event.target.value)}
              >
                {destinations.map((item) => (
                  <option key={item.parentId || 'top'} value={item.parentId}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
            {movement?.lines.map((line) => (
              <p key={line} className="mt-1 text-zinc-700 dark:text-zinc-300">
                {line}
              </p>
            ))}
            <button
              type="button"
              className="mt-2 max-w-full whitespace-normal text-left text-xs underline"
              disabled={loading || !destination}
              onClick={() => {
                void run('move');
              }}
            >
              Move section {title}
            </button>
          </>
        )}
      </div>
      {problem && <p className="text-xs text-red-600 dark:text-red-400">{problem}</p>}
    </div>
  );
}

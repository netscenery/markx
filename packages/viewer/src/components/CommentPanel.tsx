import { useState } from 'react';
import { useMirror } from '../context';

export function CommentPanel() {
  const {
    mirror,
    comments,
    activeSectionId,
    setActiveSectionId,
    addComment,
    deleteComment,
  } = useMirror();
  const [text, setText] = useState('');
  if (!mirror) return null;
  const active = mirror.sections.find((section) => section.id === activeSectionId);
  const titleById = new Map(mirror.sections.map((section) => [section.id, section.title]));

  function show(sectionId: string) {
    setActiveSectionId(sectionId);
    document.getElementById(`section-${sectionId}`)?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    });
  }

  return (
    <section aria-label="Comments" className="p-3">
      <h2 className="mb-2 px-2 text-xs font-semibold uppercase tracking-wider text-zinc-500 dark:text-zinc-400">
        Comments
        <span className="ml-2 font-normal normal-case text-zinc-400 dark:text-zinc-500">
          {comments.length}
        </span>
      </h2>
      {active ? (
        <form
          className="mb-3 flex flex-col gap-2 px-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!text.trim()) return;
            addComment(active.id, text);
            setText('');
          }}
        >
          <textarea
            aria-label={`Comment on ${active.title || 'untitled section'}`}
            data-comment-for={active.id}
            value={text}
            onChange={(event) => setText(event.target.value)}
            rows={2}
            className="w-full rounded border border-zinc-300 px-2 py-1 text-sm"
          />
          <button type="submit" disabled={!text.trim()} className="self-start text-sm">
            Add comment
          </button>
        </form>
      ) : (
        <p className="mb-3 px-2 text-sm text-zinc-400 dark:text-zinc-500">
          Select a section to comment.
        </p>
      )}
      {comments.length === 0 ? (
        <p className="px-2 text-sm text-zinc-400 dark:text-zinc-500">No comments</p>
      ) : (
        <ul className="space-y-2">
          {comments.map((comment) => {
            const title = titleById.get(comment.sectionId);
            const label = title || 'Removed section';
            return (
              <li key={comment.id} className="rounded px-2 py-1 text-sm">
                {title ? (
                  <button
                    type="button"
                    className="block max-w-full truncate text-left font-medium"
                    onClick={() => show(comment.sectionId)}
                  >
                    {label}
                  </button>
                ) : (
                  <p className="font-medium text-zinc-400">{label}</p>
                )}
                <p className="mt-0.5 whitespace-pre-wrap">{comment.body}</p>
                <button
                  type="button"
                  className="mt-1 max-w-full whitespace-normal text-left text-xs underline"
                  onClick={() => deleteComment(comment.id)}
                >
                  Delete comment on {label}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

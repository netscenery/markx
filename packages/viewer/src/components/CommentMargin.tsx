import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { useMirror } from '../context';
import { anchorAround, rangeForAnchor } from '../editor/comment-anchor';
import type { CommentAnchor, SectionComment } from '../editor/comments';

interface Draft extends CommentAnchor {
  sectionId: string;
}

interface AnchorBox {
  id: string;
  top: number;
  mid: number;
  right: number;
  range: Range;
}

export function CommentMargin({ pageRef }: { pageRef: RefObject<HTMLDivElement | null> }) {
  const { comments, addComment, deleteComment, mirror } = useMirror();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [draftText, setDraftText] = useState('');
  const [callout, setCallout] = useState<(Draft & { top: number; left: number }) | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [boxes, setBoxes] = useState<AnchorBox[]>([]);
  const [tops, setTops] = useState<Record<string, number>>({});
  const [railHeight, setRailHeight] = useState(0);
  const railRef = useRef<HTMLElement>(null);
  const draftRef = useRef<HTMLTextAreaElement>(null);

  function editor() {
    const root = pageRef.current?.querySelector<HTMLElement>('.markx-editor');
    if (!root || root.closest('[hidden]')) return null;
    return root;
  }

  function openDraft(next: Draft) {
    setDraft(next);
    setDraftText('');
    setActiveId('draft');
    setCallout(null);
  }

  useEffect(() => {
    function onPointer() {
      const root = editor();
      const selection = window.getSelection();
      if (!root || !selection || selection.rangeCount === 0 || selection.isCollapsed) {
        setCallout(null);
        return;
      }
      const range = selection.getRangeAt(0);
      if (!root.contains(range.commonAncestorContainer)) {
        setCallout(null);
        return;
      }
      const anchor = anchorAround(root, range);
      const page = pageRef.current?.getBoundingClientRect();
      const rect = range.getBoundingClientRect();
      if (!anchor || !page || rect.width === 0) {
        setCallout(null);
        return;
      }
      setCallout({
        ...anchor,
        top: Math.max(0, rect.top - page.top - 28),
        left: Math.max(0, rect.right - page.left),
      });
    }
    function onSection(event: Event) {
      const sectionId = (event as CustomEvent<{ sectionId?: string }>).detail?.sectionId;
      const root = editor();
      if (!sectionId || !root) return;
      const heading = root.querySelector(`#section-${CSS.escape(sectionId)}`);
      const quote = heading?.textContent ?? '';
      openDraft({ sectionId, quote, prefix: '', suffix: '' });
      heading?.scrollIntoView({ block: 'center' });
    }
    function onKey(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'm' || !event.altKey || !(event.metaKey || event.ctrlKey)) return;
      const root = editor();
      const selection = window.getSelection();
      if (!root || !selection || selection.rangeCount === 0) return;
      const anchor = anchorAround(root, selection.getRangeAt(0));
      if (!anchor) return;
      event.preventDefault();
      openDraft(anchor);
    }
    document.addEventListener('mouseup', onPointer);
    document.addEventListener('keyup', onPointer);
    window.addEventListener('markx:comment-section', onSection);
    window.addEventListener('keydown', onKey);
    document.addEventListener('scroll', onPointer, true);
    return () => {
      document.removeEventListener('mouseup', onPointer);
      document.removeEventListener('keyup', onPointer);
      window.removeEventListener('markx:comment-section', onSection);
      window.removeEventListener('keydown', onKey);
      document.removeEventListener('scroll', onPointer, true);
    };
  }, [pageRef]);

  useLayoutEffect(() => {
    const root = editor();
    const page = pageRef.current;
    if (!root || !page) {
      setBoxes([]);
      paintHighlights([], []);
      return;
    }
    const editorRoot = root;
    const pageBox = page.getBoundingClientRect();
    const next: AnchorBox[] = [];
    const ranges: Range[] = [];
    const active: Range[] = [];
    function place(id: string, sectionId: string, anchor: CommentAnchor, preferred: boolean) {
      const range = rangeForAnchor(editorRoot, sectionId, anchor);
      if (!range) return;
      const rect = range.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0) return;
      const box = {
        id,
        top: rect.top - pageBox.top,
        mid: (rect.top + rect.bottom) / 2 - pageBox.top,
        right: rect.right - pageBox.left,
        range,
      };
      next.push(box);
      (preferred ? active : ranges).push(range);
    }
    for (const comment of comments) {
      place(comment.id, comment.sectionId, comment, comment.id === activeId);
    }
    if (draft) place('draft', draft.sectionId, draft, true);
    setBoxes(next);
    paintHighlights(ranges, active);
  }, [comments, draft, activeId, mirror, pageRef]);

  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail) return;
    const cards = [...rail.querySelectorAll<HTMLElement>('[data-comment-card]')];
    const ordered = cards
      .map((card) => ({
        id: card.dataset.commentCard ?? '',
        anchor: boxes.find((box) => box.id === card.dataset.commentCard)?.top ?? 0,
        height: card.offsetHeight,
      }))
      .sort((left, right) => left.anchor - right.anchor);
    let cursor = 0;
    const placed: Record<string, number> = {};
    for (const card of ordered) {
      const top = Math.max(card.anchor, cursor);
      placed[card.id] = top;
      cursor = top + card.height + 12;
    }
    setTops((current) => (sameTops(current, placed) ? current : placed));
    setRailHeight(cursor);
  }, [boxes, comments, draft, draftText]);

  useEffect(() => {
    if (draft) draftRef.current?.focus();
  }, [draft]);

  function submitDraft() {
    if (!draft || !draftText.trim()) return;
    addComment(draft.sectionId, draftText, draft);
    setDraft(null);
    setDraftText('');
  }

  function show(comment: SectionComment) {
    setActiveId(comment.id);
    const box = boxes.find((item) => item.id === comment.id);
    const node = box?.range.startContainer;
    const element = node instanceof Element ? node : node?.parentElement;
    element?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  const cards = [
    ...comments.map((comment) => ({ kind: 'saved' as const, comment })),
    ...(draft ? [{ kind: 'draft' as const, comment: null }] : []),
  ];

  const page = pageRef.current;
  const overlay = page
    ? createPortal(
        <>
          {callout && (
            <button
              type="button"
              className="markx-comment-callout"
              style={{ top: callout.top, left: callout.left }}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => openDraft(callout)}
            >
              Comment
            </button>
          )}
          <svg className="markx-comment-lines" aria-hidden="true">
            {boxes.map((box) => {
              const top = tops[box.id];
              const rail = railRef.current?.getBoundingClientRect();
              const pageBox = page.getBoundingClientRect();
              if (top === undefined || !rail) return null;
              const x2 = rail.left - pageBox.left + 12;
              const y2 = top + 18;
              const elbow = Math.max(box.right + 8, x2 - 16);
              return (
                <path
                  key={box.id}
                  data-comment-line={box.id}
                  d={`M ${box.right} ${box.mid} H ${elbow} V ${y2} H ${x2}`}
                  fill="none"
                  stroke={activeId === box.id ? '#d97706' : '#fbbf24'}
                  strokeWidth={activeId === box.id ? 1.75 : 1}
                />
              );
            })}
          </svg>
        </>,
        page,
      )
    : null;

  return (
    <aside
      ref={railRef}
      aria-label="Comments"
      className="markx-comment-rail"
      style={{ minHeight: railHeight || undefined }}
    >
      {overlay}
      {cards.length === 0 && (
        <p className="markx-comment-hint">Select text, then Comment. {shortcutLabel()}</p>
      )}
      {cards.map((item) => {
        const id = item.kind === 'draft' ? 'draft' : item.comment.id;
        const box = boxes.find((entry) => entry.id === id);
        const lost = item.kind === 'saved' && item.comment.quote && !box;
        return (
          <article
            key={id}
            data-comment-card={id}
            className={`markx-comment-card${activeId === id ? ' is-active' : ''}`}
            style={{ top: tops[id] ?? box?.top ?? 0 }}
            onClick={() => {
              if (item.kind === 'saved') show(item.comment);
              else setActiveId('draft');
            }}
          >
            {item.kind === 'draft' ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  submitDraft();
                }}
              >
                {draft?.quote && <p className="markx-comment-quote">“{draft.quote}”</p>}
                <textarea
                  ref={draftRef}
                  aria-label="Comment"
                  data-comment-for={draft?.sectionId}
                  value={draftText}
                  rows={3}
                  onChange={(event) => setDraftText(event.target.value)}
                />
                <div className="markx-comment-actions">
                  <button type="submit" disabled={!draftText.trim()}>
                    Add comment
                  </button>
                  <button type="button" onClick={() => setDraft(null)}>
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                {item.comment.quote && <p className="markx-comment-quote">“{item.comment.quote}”</p>}
                {lost && <p className="markx-comment-lost">The marked text is gone.</p>}
                <p className="markx-comment-body">{item.comment.body}</p>
                <button
                  type="button"
                  className="markx-comment-delete"
                  onClick={(event) => {
                    event.stopPropagation();
                    deleteComment(item.comment.id);
                  }}
                >
                  Delete comment{item.comment.quote ? ` on ${quoteLabel(item.comment.quote)}` : ''}
                </button>
              </>
            )}
          </article>
        );
      })}
    </aside>
  );
}

function quoteLabel(quote: string) {
  const compact = quote.replace(/\s+/g, ' ').trim();
  return compact.length > 40 ? `${compact.slice(0, 40)}…` : compact;
}

function paintHighlights(ranges: Range[], active: Range[]) {
  const css = (globalThis as { CSS?: { highlights?: Map<string, unknown> } }).CSS?.highlights;
  const HighlightCtor = (globalThis as { Highlight?: new (...items: Range[]) => unknown }).Highlight;
  if (!css || !HighlightCtor) return;
  css.set('markx-comment', new HighlightCtor(...ranges));
  css.set('markx-comment-active', new HighlightCtor(...active));
}

function sameTops(left: Record<string, number>, right: Record<string, number>) {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  return leftKeys.length === rightKeys.length && rightKeys.every((key) => left[key] === right[key]);
}

function shortcutLabel() {
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  return mac ? '⌘⌥M' : 'Ctrl+Alt+M';
}

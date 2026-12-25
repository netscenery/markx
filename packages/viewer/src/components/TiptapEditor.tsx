import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type Ref } from 'react';
import { EditorContent, useEditor, useEditorState } from '@tiptap/react';
import { Slice } from '@tiptap/pm/model';
import { closeHistory } from '@tiptap/pm/history';
import {
  Bold,
  Italic,
  Code,
  List,
  ListOrdered,
  Quote,
  Link,
  Undo2,
  Redo2,
  Type,
} from 'lucide-react';
import { parseMarkdown, serializeMarkdown, slugify } from '../editor/markdown';
import { editorExtensions, structureKey } from '../editor/extensions';
import { applyFind, replaceAllFind, replaceCurrentFind } from '../editor/find';
import { setParagraph } from '../editor/commands';
import type { Section } from '../types';

export type EditorFindHandle = {
  replace: (
    query: string,
    replacement: string,
    matchCase: boolean,
    index: number,
  ) => number;
  replaceAll: (query: string, replacement: string, matchCase: boolean) => number;
};

export const TiptapEditor = forwardRef(function TiptapEditor(
  {
    value,
    editable,
    visible,
    sections,
    numbered,
    findQuery,
    findCase,
    findIndex,
    revealToken,
    onFindCount,
    onChange,
    onActiveSection,
  }: {
    value: string;
    editable: boolean;
    visible: boolean;
    sections: Section[];
    numbered: boolean;
    findQuery: string;
    findCase: boolean;
    findIndex: number;
    revealToken: number;
    onFindCount: (count: number) => void;
    onChange: (value: string, sectionIds?: (string | null)[]) => void;
    onActiveSection: (id: string | null) => void;
  },
  ref: Ref<EditorFindHandle>,
) {
  const latest = useRef({ onChange, onActiveSection, sections });
  latest.current = { onChange, onActiveSection, sections };
  const emitted = useRef(value);
  const [linkOpen, setLinkOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [sectionQuery, setSectionQuery] = useState('');
  const [labelStyle, setLabelStyle] = useState<'title' | 'number'>('title');
  const [error, setError] = useState<string | null>(null);
  const [initialContent] = useState(() => parseMarkdown(value));
  const editor = useEditor({
    extensions: editorExtensions(),
    content: initialContent,
    editorProps: {
      attributes: {
        class: 'markx-editor prose prose-zinc dark:prose-invert max-w-none',
        'aria-label': 'Document editor',
        role: 'textbox',
        'aria-multiline': 'true',
      },
      handlePaste(view, event) {
        const text = event.clipboardData?.getData('text/plain');
        if (
          !text ||
          event.clipboardData?.getData('text/html') ||
          view.state.selection.$from.parent.type.spec.code
        )
          return false;
        const parsed = view.state.schema.nodeFromJSON(parseMarkdown(text));
        view.dispatch(
          view.state.tr
            .replaceSelection(Slice.maxOpen(parsed.content))
            .scrollIntoView(),
        );
        return true;
      },
    },
    onUpdate({ editor }) {
      try {
        const next = serializeMarkdown(editor.getJSON());
        emitted.current = next;
        const sectionIds: (string | null)[] = [];
        editor.state.doc.forEach((node) => {
          if (node.type.name === 'heading')
            sectionIds.push(node.attrs.sectionId);
        });
        latest.current.onChange(next, sectionIds);
        setError(null);
      } catch (e) {
        setError(String(e));
      }
    },
    onSelectionUpdate({ editor }) {
      let index = -1;
      editor.state.doc.forEach((node, pos) => {
        if (node.type.name === 'heading' && pos <= editor.state.selection.from)
          index++;
      });
      latest.current.onActiveSection(
        latest.current.sections[index]?.id ?? null,
      );
    },
  });
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e?.isActive('bold'),
      italic: e?.isActive('italic'),
      code: e?.isActive('code'),
      bullet: e?.isActive('bulletList'),
      ordered: e?.isActive('orderedList'),
      quote: e?.isActive('blockquote'),
      heading: e?.isActive('heading') ? e.getAttributes('heading').level : 0,
      undo: e?.can().undo(),
      redo: e?.can().redo(),
    }),
  });

  useEffect(() => {
    if (!editor || value === emitted.current) return;
    const parsed = parseMarkdown(value);
    const headings: {
      title: string;
      level: number;
      sectionId: string | null;
    }[] = [];
    editor.state.doc.forEach((node) => {
      if (node.type.name === 'heading')
        headings.push({
          title: node.textContent,
          level: node.attrs.level,
          sectionId: node.attrs.sectionId,
        });
    });
    let headingIndex = 0;
    for (const node of parsed.content ?? []) {
      if (node.type !== 'heading') continue;
      const heading = headings[headingIndex++];
      const title = editor.schema.nodeFromJSON(node).textContent;
      if (heading?.title === title && heading.level === node.attrs?.level) {
        node.attrs = { ...node.attrs, sectionId: heading.sectionId };
      }
    }
    const next = editor.schema.nodeFromJSON(parsed);
    const current = editor.state.doc;
    const start = current.content.findDiffStart(next.content);
    emitted.current = value;
    if (start === null) return;
    const end = current.content.findDiffEnd(next.content)!;
    const overlap = start - Math.min(end.a, end.b);
    editor.view.dispatch(
      closeHistory(
        editor.state.tr
          .replace(
            start,
            end.a + Math.max(0, overlap),
            next.slice(start, end.b + Math.max(0, overlap)),
          )
          .setMeta('preventUpdate', true),
      ),
    );
    editor.view.dispatch(closeHistory(editor.state.tr));
  }, [editor, value]);
  useEffect(() => {
    editor?.setEditable(editable, false);
  }, [editor, editable]);
  const revealed = useRef<number | null>(null);
  const findActive = useRef(false);
  useImperativeHandle(
    ref,
    () => ({
      replace(query, replacement, matchCase, index) {
        if (!editor || editor.isDestroyed) return 0;
        return replaceCurrentFind(editor, query, replacement, matchCase, index);
      },
      replaceAll(query, replacement, matchCase) {
        if (!editor || editor.isDestroyed) return 0;
        return replaceAllFind(editor, query, replacement, matchCase);
      },
    }),
    [editor],
  );
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    if (!findQuery && !findActive.current) return;
    findActive.current = findQuery.length > 0;
    const seen = revealed.current;
    revealed.current = revealToken;
    const result = applyFind(
      editor,
      findQuery,
      findCase,
      findIndex,
      seen !== null && revealToken !== seen && findQuery.length > 0,
    );
    onFindCount(result.count);
  }, [editor, findQuery, findCase, findIndex, revealToken, value, onFindCount]);
  useEffect(() => {
    const runtime = window.runtime;
    if (!editor || !runtime) return;
    const offUndo = runtime.EventsOn('markx:undo', () => {
      editor.chain().focus().undo().run();
    });
    const offRedo = runtime.EventsOn('markx:redo', () => {
      editor.chain().focus().redo().run();
    });
    const offCut = runtime.EventsOn('markx:cut', () => {
      editor.commands.focus();
      document.execCommand('cut');
    });
    const offCopy = runtime.EventsOn('markx:copy', () => {
      editor.commands.focus();
      document.execCommand('copy');
    });
    const offPaste = runtime.EventsOn('markx:paste-text', (...data: unknown[]) => {
      const text = data[0];
      if (typeof text === 'string' && text)
        editor.chain().focus().insertContent(text).run();
    });
    const offDelete = runtime.EventsOn('markx:delete', () => {
      editor.chain().focus().deleteSelection().run();
    });
    const offSelectAll = runtime.EventsOn('markx:select-all', () => {
      editor.chain().focus().selectAll().run();
    });
    return () => {
      offUndo();
      offRedo();
      offCut();
      offCopy();
      offPaste();
      offDelete();
      offSelectAll();
    };
  }, [editor]);
  useEffect(() => {
    if (!editor) return;
    const tr = editor.state.tr.setMeta(structureKey, { sections, numbered });
    let index = 0;
    editor.state.doc.forEach((node, pos) => {
      if (node.type.name !== 'heading') return;
      const section = sections[index++];
      if (
        section &&
        node.textContent === section.title &&
        node.attrs.sectionId !== section.id
      ) {
        tr.setNodeMarkup(pos, undefined, {
          ...node.attrs,
          sectionId: section.id,
        });
      }
    });
    editor.view.dispatch(
      tr.setMeta('preventUpdate', true).setMeta('addToHistory', false),
    );
    if (editor.isFocused) {
      let active = -1;
      editor.state.doc.forEach((node, pos) => {
        if (node.type.name === 'heading' && pos <= editor.state.selection.from)
          active++;
      });
      latest.current.onActiveSection(sections[active]?.id ?? null);
    }
  }, [editor, sections, numbered]);

  function insertLink(href: string, label?: string) {
    if (!editor || !/^(https?:\/\/|mailto:|#)/i.test(href)) return;
    const chain = editor.chain().focus();
    if (editor.state.selection.empty)
      chain
        .insertContent({
          type: 'text',
          text: label || href,
          marks: [{ type: 'link', attrs: { href } }],
        })
        .run();
    else chain.setLink({ href }).run();
    setLinkOpen(false);
  }

  if (!editor) return null;
  const command = () => {
    const chain = editor.chain();
    // Native select controls can fire before ProseMirror has observed the last DOM selection.
    const selection = window.getSelection();
    if (
      selection?.anchorNode &&
      selection.focusNode &&
      editor.view.dom.contains(selection.anchorNode) &&
      editor.view.dom.contains(selection.focusNode)
    ) {
      const anchor = editor.view.posAtDOM(
        selection.anchorNode,
        selection.anchorOffset,
      );
      const head = editor.view.posAtDOM(
        selection.focusNode,
        selection.focusOffset,
      );
      chain.setTextSelection({
        from: Math.min(anchor, head),
        to: Math.max(anchor, head),
      });
    }
    return chain.focus().command(({ tr }) => {
      closeHistory(tr);
      return true;
    });
  };
  return (
    <div hidden={!visible} className="markx-editor-frame">
      {editable && (
        <div className="markx-toolbar" role="toolbar" aria-label="Formatting">
          <Tool
            label="Text"
            active={state?.heading === 0}
            action={() => setParagraph(editor)}
          >
            <Type size={16} />
          </Tool>
          <select
            aria-label="Heading level"
            value={state?.heading ?? 0}
            onChange={(e) => {
              const level = Number(e.target.value) as 1 | 2 | 3 | 4 | 5 | 6;
              if (!level) setParagraph(editor);
              else command().setHeading({ level }).run();
            }}
          >
            <option value="0">Text</option>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                H{n}
              </option>
            ))}
          </select>
          <Tool
            label="Bold"
            active={state?.bold}
            action={() => command().toggleBold().run()}
          >
            <Bold size={16} />
          </Tool>
          <Tool
            label="Italic"
            active={state?.italic}
            action={() => command().toggleItalic().run()}
          >
            <Italic size={16} />
          </Tool>
          <Tool
            label="Inline code"
            active={state?.code}
            action={() => command().toggleCode().run()}
          >
            <Code size={16} />
          </Tool>
          <Tool
            label="Bulleted list"
            active={state?.bullet}
            action={() => command().toggleBulletList().run()}
          >
            <List size={16} />
          </Tool>
          <Tool
            label="Numbered list"
            active={state?.ordered}
            action={() => command().toggleOrderedList().run()}
          >
            <ListOrdered size={16} />
          </Tool>
          <Tool
            label="Quote"
            active={state?.quote}
            action={() => command().toggleBlockquote().run()}
          >
            <Quote size={16} />
          </Tool>
          <Tool label="Link" action={() => setLinkOpen(!linkOpen)}>
            <Link size={16} />
          </Tool>
          <Tool
            label="Undo"
            disabled={!state?.undo}
            action={() => editor.chain().focus().undo().run()}
          >
            <Undo2 size={16} />
          </Tool>
          <Tool
            label="Redo"
            disabled={!state?.redo}
            action={() => editor.chain().focus().redo().run()}
          >
            <Redo2 size={16} />
          </Tool>
        </div>
      )}
      {editable && linkOpen && (
        <div className="markx-link-picker">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              insertLink(url);
            }}
          >
            <input
              aria-label="Link address"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https:// or #section"
            />
            <button type="submit">Insert</button>
            <button type="button" onClick={() => setLinkOpen(false)}>
              Cancel
            </button>
          </form>
          <input
            aria-label="Search sections"
            value={sectionQuery}
            onChange={(e) => setSectionQuery(e.target.value)}
            placeholder="Search sections"
          />
          <select
            aria-label="Link label"
            value={labelStyle}
            onChange={(e) =>
              setLabelStyle(e.target.value as 'title' | 'number')
            }
          >
            <option value="title">Title</option>
            <option value="number">1.2 Title</option>
          </select>
          {sections
            .filter((section) =>
              section.title
                .toLowerCase()
                .includes(sectionQuery.trim().toLowerCase()),
            )
            .map((section) => {
              const label =
                labelStyle === 'number' && section.number
                  ? `${section.number} ${section.title}`
                  : section.title;
              return (
                <button
                  key={section.id}
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() =>
                    insertLink(`#${slugify(section.title)}`, label)
                  }
                >
                  {numbered && section.number && (
                    <span aria-hidden="true">{section.number} </span>
                  )}
                  {label}
                </button>
              );
            })}
        </div>
      )}
      <EditorContent editor={editor} />
      {error && <p role="alert">{error}</p>}
    </div>
  );
});

function Tool({
  label,
  active,
  disabled,
  action,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  action: () => unknown;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={!!active}
      disabled={disabled}
      onMouseDown={(e) => e.preventDefault()}
      onClick={action}
    >
      {children}
    </button>
  );
}


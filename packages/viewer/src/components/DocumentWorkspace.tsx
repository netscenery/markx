import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useMirror } from '../context';
import { MarkdownRenderer } from './MarkdownRenderer';
import type { Section } from '../types';

type Surface = 'rendered' | 'source';
type MarkdownAction = 'p' | 'h1' | 'h2' | 'h3' | 'h4' | 'h5' | 'h6' | 'bold' | 'italic' | 'quote' | 'ul' | 'ol' | 'code' | 'link';

export function DocumentWorkspace() {
  const {
    markdown,
    filePath,
    serverMode,
    dirty,
    defaultEditMode,
    updateMarkdownContent,
    saveCurrentDocument,
    mirror,
  } = useMirror();
  const [editing, setEditing] = useState(defaultEditMode);
  const [surface, setSurface] = useState<Surface>('rendered');
  const [sourceValue, setSourceValue] = useState(markdown);
  const [savePath, setSavePath] = useState(filePath ?? '');
  const [message, setMessage] = useState<string | null>(null);
  const [showHeadingNumbers, setShowHeadingNumbers] = useState(false);
  const latestSourceRef = useRef(markdown);

  useEffect(() => {
    setEditing(defaultEditMode);
  }, [defaultEditMode]);

  useEffect(() => {
    setSavePath(filePath ?? '');
  }, [filePath]);

  useEffect(() => {
    if (!editing || surface === 'source') setSourceValue(markdown);
  }, [editing, markdown, surface]);

  useEffect(() => {
    latestSourceRef.current = sourceValue;
  }, [sourceValue]);

  useEffect(() => {
    const runtime = window.runtime;
    if (!runtime) return;
    const offSave = runtime.EventsOn('markx:save', () => { void save(); });
    const offSaveAs = runtime.EventsOn('markx:save-as', () => { void saveAs(); });
    const offToggleEdit = runtime.EventsOn('markx:toggle-edit', () => setEditing(value => !value));
    return () => {
      offSave();
      offSaveAs();
      offToggleEdit();
    };
  });

  async function applySourceDraft() {
    if (sourceValue === markdown) return true;
    try {
      await updateMarkdownContent(sourceValue);
      return true;
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Failed to parse source.');
      setSurface('source');
      return false;
    }
  }

  async function changeSurface(next: Surface) {
    setMessage(null);
    if (surface === 'source' && next === 'rendered') {
      const ok = await applySourceDraft();
      if (!ok) return;
    }
    setSurface(next);
  }

  async function save() {
    setMessage(null);
    const targetPath = filePath ?? (serverMode === 'server' ? savePath.trim() || null : null);
    if (serverMode === 'server' && !targetPath) {
      setMessage('Enter a path under the server root before saving.');
      return;
    }
    try {
      if (!(await applySourceDraft())) return;
      const path = await saveCurrentDocument(targetPath, latestSourceRef.current);
      setMessage(`Saved ${path}`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Save failed.');
    }
  }

  async function saveAs() {
    setMessage(null);
    const path = serverMode === 'server' ? savePath.trim() : null;
    if (serverMode === 'server' && !path) {
      setMessage('Enter a path under the server root before Save As.');
      return;
    }
    try {
      if (!(await applySourceDraft())) return;
      const savedPath = await saveCurrentDocument(path, latestSourceRef.current);
      setMessage(`Saved ${savedPath}`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Save failed.');
    }
  }

  const hasUnsavedChanges = dirty || sourceValue !== markdown;
  return (
    <div className="min-h-screen flex flex-col">
      <div className="sticky top-0 z-10 border-b border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-950/95 backdrop-blur">
        <div className="flex items-center justify-between gap-3 px-4 py-2">
          <div className="flex items-center gap-2">
            <SurfaceSwitcher surface={surface} onChange={changeSurface} />
            <label className="flex items-center gap-2 rounded-md border border-zinc-200 px-2 py-1.5 text-sm text-zinc-700 dark:border-zinc-800 dark:text-zinc-200">
              <input
                type="checkbox"
                checked={showHeadingNumbers}
                onChange={event => setShowHeadingNumbers(event.target.checked)}
              />
              Number headings
            </label>

          </div>

          <div className="flex items-center gap-2 min-w-0">
            <IconButton
              label="Save"
              onClick={save}
              disabled={!hasUnsavedChanges}
              title="Save current Markdown to file"
            >
              <SaveIcon />
            </IconButton>
            {serverMode !== 'desktop' && (
              <button
                type="button"
                onClick={saveAs}
                className="px-3 py-1.5 rounded-md border border-zinc-300 bg-white text-zinc-700 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
              >
                Save As...
              </button>
            )}
            <EditSwitch enabled={editing} onChange={setEditing} />
          </div>
        </div>

        {serverMode === 'server' && !filePath && (
          <div className="mt-2 flex items-center gap-2">
            <input
              value={savePath}
              onChange={e => setSavePath(e.target.value)}
              placeholder="/path/under/server/root/Untitled.md"
              className="w-full rounded border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-900 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        )}
        {message && (
          <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">{message}</p>
        )}
      </div>

      {surface === 'source' ? (
        <DocumentTextEditor
          editable={editing}
          sourceMode={surface === 'source'}
          value={sourceValue}
          onChange={setSourceValue}
          onApply={applySourceDraft}
        />
      ) : editing ? (
        <LiveRenderedEditor
          value={sourceValue}
          onChange={setSourceValue}
          onParse={updateMarkdownContent}
          sections={mirror?.sections ?? []}
          showHeadingNumbers={showHeadingNumbers}
        />
      ) : (
        <MarkdownRenderer key={markdown} showHeadingNumbers={showHeadingNumbers} />
      )}
    </div>
  );
}

function LiveRenderedEditor({
  showHeadingNumbers,
  value,
  onChange,
  onParse,
  sections,
}: {
  showHeadingNumbers: boolean;
  value: string;
  onChange: (value: string) => void;
  onParse: (value: string) => Promise<void>;
  sections: Section[];
}) {
  const editorRef = useRef<HTMLDivElement>(null);
  const latestValueRef = useRef(value);
  const lastParsedValueRef = useRef(value);
  const lastRenderedValueRef = useRef<string | null>(null);
  const parseTimeoutRef = useRef<number | null>(null);
  const syncFrameRef = useRef<number | null>(null);
  const applyingDomRef = useRef(false);
  const savedRangeRef = useRef<Range | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [showLinkPicker, setShowLinkPicker] = useState(false);

  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  useEffect(() => {
    return () => {
      if (parseTimeoutRef.current !== null) window.clearTimeout(parseTimeoutRef.current);
      if (syncFrameRef.current !== null) window.cancelAnimationFrame(syncFrameRef.current);
    };
  }, []);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    if (lastRenderedValueRef.current === value) return;
    if (document.activeElement === editor && lastRenderedValueRef.current !== null) return;
    applyingDomRef.current = true;
    editor.innerHTML = markdownToEditableHtml(value);
    applyingDomRef.current = false;
    lastRenderedValueRef.current = value;
  }, [value]);

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    const observer = new MutationObserver(() => {
      if (applyingDomRef.current) return;
      scheduleSyncFromDom();
    });
    observer.observe(editor, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    return () => observer.disconnect();
  }, []);

  async function parseNow(next = latestValueRef.current) {
    if (parseTimeoutRef.current !== null) {
      window.clearTimeout(parseTimeoutRef.current);
      parseTimeoutRef.current = null;
    }
    if (lastParsedValueRef.current === next) return;
    try {
      await onParse(next);
      lastParsedValueRef.current = next;
      setMessage(null);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Failed to parse Markdown.');
    }
  }

  function scheduleParse(next: string) {
    if (parseTimeoutRef.current !== null) window.clearTimeout(parseTimeoutRef.current);
    parseTimeoutRef.current = window.setTimeout(() => {
      void parseNow(next);
    }, 250);
  }

  function syncFromDom() {
    syncFrameRef.current = null;
    const next = editableHtmlToMarkdown(editorRef.current);
    latestValueRef.current = next;
    lastRenderedValueRef.current = next;
    onChange(next);
    scheduleParse(next);
  }

  function scheduleSyncFromDom() {
    if (syncFrameRef.current !== null) window.cancelAnimationFrame(syncFrameRef.current);
    syncFrameRef.current = window.requestAnimationFrame(syncFromDom);
  }

  function applyToolbarAction(action: MarkdownAction) {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    if (action === 'p') {
      if (!unwrapSelectedListItems(editor)) {
        document.execCommand('formatBlock', false, 'p');
      }
    } else if (isHeadingAction(action)) {
      document.execCommand('formatBlock', false, action);
    } else if (action === 'bold') {
      document.execCommand('bold');
    } else if (action === 'italic') {
      document.execCommand('italic');
    } else if (action === 'ul') {
      document.execCommand('insertUnorderedList');
    } else if (action === 'ol') {
      document.execCommand('insertOrderedList');
    } else if (action === 'quote') {
      document.execCommand('formatBlock', false, 'blockquote');
    } else if (action === 'code') {
      document.execCommand('formatBlock', false, 'pre');
    } else if (action === 'link') {
      savedRangeRef.current = currentEditorRange(editor);
      setShowLinkPicker(value => !value);
      return;
    }
    syncFromDom();
  }

  function insertSectionLink(section: Section) {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    restoreEditorRange(savedRangeRef.current);
    const href = `#${slugify(section.title)}`;
    const selection = window.getSelection();
    const selectedText = selection?.toString() ?? '';
    if (selection && selection.rangeCount > 0 && selectedText.trim()) {
      document.execCommand('createLink', false, href);
    } else {
      const link = document.createElement('a');
      link.href = href;
      link.textContent = section.title || href;
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
      if (range) {
        range.insertNode(link);
        range.setStartAfter(link);
        range.collapse(true);
        selection?.removeAllRanges();
        selection?.addRange(range);
      } else {
        editor.appendChild(link);
      }
    }
    setShowLinkPicker(false);
    syncFromDom();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const selection = window.getSelection();
    const editor = editorRef.current;
    if (!selection || !selection.rangeCount || !editor) return;
    const range = selection.getRangeAt(0);
    const block = closestEditableBlock(range.startContainer, editor);

    if ((event.key === 'Enter' || event.key === 'Backspace' || event.key === 'Delete') && block?.tagName.toLowerCase() === 'li') {
      const isEmptyListItem = block.textContent?.trim() === '';
      const isAtStart = isRangeAtStartOfBlock(range, block);
      if (isEmptyListItem && (event.key === 'Enter' || isAtStart)) {
        event.preventDefault();
        unwrapListItems([block]);
        syncFromDom();
        return;
      }
    }

    if (event.key === 'Enter' && !event.shiftKey && block && /^h[1-6]$/i.test(block.tagName)) {
      event.preventDefault();
      const paragraph = document.createElement('p');
      paragraph.innerHTML = '<br>';
      if (isRangeAtStartOfBlock(range, block)) {
        block.before(paragraph);
      } else {
        block.after(paragraph);
      }
      placeCaretInside(paragraph);
      syncFromDom();
    }
  }

  return (
    <div className="flex-1 p-4">
      <div className="mb-3">
        <MarkdownToolbar disabled={false} onAction={applyToolbarAction} />
        {showLinkPicker && (
          <SectionLinkPicker
            sections={sections}
            onSelect={insertSectionLink}
            onClose={() => setShowLinkPicker(false)}
          />
        )}
      </div>
      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onKeyDown={handleKeyDown}
        onInput={scheduleSyncFromDom}
        onBlur={() => { void parseNow(); }}
        className={`prose prose-zinc dark:prose-invert max-w-none min-h-[calc(100vh-8rem)] rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-6 text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-blue-500 whitespace-pre-wrap break-words ${showHeadingNumbers ? 'markx-numbered-headings' : ''}`}
      />
      {message && <p className="mt-3 text-sm text-red-600 dark:text-red-400">{message}</p>}
    </div>
  );
}

function SectionLinkPicker({
  sections,
  onClose,
  onSelect,
}: {
  sections: Section[];
  onClose: () => void;
  onSelect: (section: Section) => void;
}) {
  return (
    <div className="mt-2 w-80 rounded-md border border-zinc-200 bg-white p-2 shadow-lg dark:border-zinc-800 dark:bg-zinc-950">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold uppercase tracking-wide text-zinc-500 dark:text-zinc-400">Link to section</span>
        <button type="button" onClick={onClose} className="rounded px-1.5 py-0.5 text-sm text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800">
          ×
        </button>
      </div>
      {sections.length === 0 ? (
        <p className="px-2 py-1 text-sm text-zinc-400">No sections available</p>
      ) : (
        <div className="max-h-72 overflow-y-auto">
          {sections.map(section => (
            <button
              key={section.id}
              type="button"
              onMouseDown={event => event.preventDefault()}
              onClick={() => onSelect(section)}
              className="block w-full rounded px-2 py-1.5 text-left text-sm text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800"
              style={{ paddingLeft: `${Math.max(section.level - 1, 0) * 12 + 8}px` }}
            >
              <span className="block truncate">{section.number ? `${section.number} ` : ''}{section.title || '(untitled)'}</span>
              <span className="block truncate font-mono text-xs text-zinc-400">#{slugify(section.title)}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function currentEditorRange(editor: HTMLElement) {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  return editor.contains(range.commonAncestorContainer) ? range.cloneRange() : null;
}

function restoreEditorRange(range: Range | null) {
  if (!range) return;
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function closestEditableBlock(node: Node, root: HTMLElement) {
  let current: Node | null = node.nodeType === Node.ELEMENT_NODE ? node : node.parentNode;
  while (current && current !== root) {
    if (current instanceof HTMLElement && /^(p|div|h[1-6]|li|blockquote|pre)$/i.test(current.tagName)) {
      return current;
    }
    current = current.parentNode;
  }
  return null;
}

function unwrapSelectedListItems(root: HTMLElement) {
  const selection = window.getSelection();
  if (!selection || !selection.rangeCount) return false;
  const range = selection.getRangeAt(0);
  const selectedItems = Array.from(root.querySelectorAll('li')).filter(item => range.intersectsNode(item));
  if (selectedItems.length === 0) {
    const block = closestEditableBlock(range.startContainer, root);
    if (!block || block.tagName.toLowerCase() !== 'li') return false;
    unwrapListItems([block]);
    return true;
  }
  unwrapListItems(selectedItems);
  return true;
}

function unwrapListItems(items: HTMLElement[]) {
  const selected = new Set(items);
  const lists = Array.from(new Set(items.map(item => item.parentElement).filter((item): item is HTMLElement => !!item)));
  let firstParagraph: HTMLElement | null = null;

  lists.forEach(list => {
    const replacement = document.createDocumentFragment();
    let pendingList: HTMLElement | null = null;

    Array.from(list.children).forEach(child => {
      if (!(child instanceof HTMLElement) || child.tagName.toLowerCase() !== 'li') return;

      if (selected.has(child)) {
        if (pendingList && pendingList.childElementCount > 0) {
          replacement.appendChild(pendingList);
          pendingList = null;
        }
        const paragraph = document.createElement('p');
        paragraph.innerHTML = child.innerHTML.trim() || '<br>';
        replacement.appendChild(paragraph);
        firstParagraph ??= paragraph;
        return;
      }

      if (!pendingList) pendingList = document.createElement(list.tagName.toLowerCase());
      pendingList.appendChild(child.cloneNode(true));
    });

    if (pendingList) replacement.appendChild(pendingList);
    list.replaceWith(replacement);
  });

  if (firstParagraph) placeCaretInside(firstParagraph);
}

function isRangeAtStartOfBlock(range: Range, block: HTMLElement) {
  const probe = range.cloneRange();
  probe.selectNodeContents(block);
  probe.setEnd(range.startContainer, range.startOffset);
  return probe.toString().length === 0;
}

function placeCaretInside(element: HTMLElement) {
  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(true);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

function markdownToEditableHtml(markdown: string) {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const html: string[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index];
    const heading = /^(#{1,6})\s+(.*)$/.exec(line);
    if (heading) {
      html.push(`<h${heading[1].length}>${inlineMarkdownToHtml(heading[2])}</h${heading[1].length}>`);
      index += 1;
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line)) {
      html.push('<ul>');
      while (index < lines.length && /^\s*[-*+]\s+/.test(lines[index])) {
        html.push(`<li>${inlineMarkdownToHtml(lines[index].replace(/^\s*[-*+]\s+/, ''))}</li>`);
        index += 1;
      }
      html.push('</ul>');
      continue;
    }

    if (/^\s*\d+[.)]\s+/.test(line)) {
      html.push('<ol>');
      while (index < lines.length && /^\s*\d+[.)]\s+/.test(lines[index])) {
        html.push(`<li>${inlineMarkdownToHtml(lines[index].replace(/^\s*\d+[.)]\s+/, ''))}</li>`);
        index += 1;
      }
      html.push('</ol>');
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (index < lines.length && /^\s*>\s?/.test(lines[index])) {
        quoteLines.push(lines[index].replace(/^\s*>\s?/, ''));
        index += 1;
      }
      html.push(`<blockquote>${quoteLines.map(item => `<p>${inlineMarkdownToHtml(item)}</p>`).join('')}</blockquote>`);
      continue;
    }

    if (/^```/.test(line)) {
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !/^```/.test(lines[index])) {
        codeLines.push(lines[index]);
        index += 1;
      }
      if (index < lines.length) index += 1;
      html.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
      continue;
    }

    if (line.trim() === '') {
      html.push('<p><br></p>');
      index += 1;
      continue;
    }

    html.push(`<p>${inlineMarkdownToHtml(line)}</p>`);
    index += 1;
  }

  return html.join('');
}

function editableHtmlToMarkdown(root: HTMLElement | null) {
  if (!root) return '';
  const lines: string[] = [];
  root.childNodes.forEach(node => serializeBlockNode(node, lines));
  while (lines.length > 1 && lines[lines.length - 1] === '') lines.pop();
  return lines.join('\n');
}

function serializeBlockNode(node: Node, lines: string[]) {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    if (text.trim()) lines.push(text);
    return;
  }
  if (!(node instanceof HTMLElement)) return;

  const tag = node.tagName.toLowerCase();
  if (tag === 'style' || tag === 'script') return;
  if (/^h[1-6]$/.test(tag)) {
    const level = Number(tag.slice(1));
    lines.push(`${'#'.repeat(level)} ${serializeInlineNodes(node).trim()}`);
    return;
  }
  if (tag === 'ul' || tag === 'ol') {
    Array.from(node.children).forEach((child, index) => {
      if (!(child instanceof HTMLElement) || child.tagName.toLowerCase() !== 'li') return;
      const prefix = tag === 'ol' ? `${index + 1}. ` : '- ';
      lines.push(`${prefix}${serializeInlineNodes(child).trim()}`);
    });
    return;
  }
  if (tag === 'blockquote') {
    const quoteLines: string[] = [];
    node.childNodes.forEach(child => serializeBlockNode(child, quoteLines));
    lines.push(...quoteLines.map(line => (line ? `> ${line}` : '>')));
    return;
  }
  if (tag === 'pre') {
    lines.push('```');
    lines.push(node.textContent?.replace(/\n$/, '') ?? '');
    lines.push('```');
    return;
  }
  if (tag === 'br') {
    lines.push('');
    return;
  }

  if (hasBlockChildren(node)) {
    node.childNodes.forEach(child => serializeBlockNode(child, lines));
    return;
  }

  const text = serializeInlineNodes(node).replace(/\n+$/g, '');
  lines.push(text);
}

function hasBlockChildren(element: HTMLElement) {
  return Array.from(element.children).some(child => {
    if (!(child instanceof HTMLElement)) return false;
    return isMarkdownBlockElement(child);
  });
}

function isMarkdownBlockElement(element: HTMLElement) {
  return /^(p|div|h[1-6]|ul|ol|li|blockquote|pre)$/i.test(element.tagName);
}

function serializeInlineNodes(element: HTMLElement) {
  return Array.from(element.childNodes).map(serializeInlineNode).join('');
}

function serializeInlineNode(node: Node): string {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
  if (!(node instanceof HTMLElement)) return '';
  const tag = node.tagName.toLowerCase();
  const content = Array.from(node.childNodes).map(serializeInlineNode).join('');
  if (tag === 'strong' || tag === 'b') return content ? `**${content}**` : '';
  if (tag === 'em' || tag === 'i') return content ? `*${content}*` : '';
  if (tag === 'code') return content ? `\`${content}\`` : '';
  if (tag === 'a') {
    const href = node.getAttribute('href');
    return href ? `[${content || href}](${href})` : content;
  }
  if (tag === 'br') return '\n';
  if (isMarkdownBlockElement(node)) {
    const nestedLines: string[] = [];
    serializeBlockNode(node, nestedLines);
    return nestedLines.join('\n');
  }
  return content;
}

function inlineMarkdownToHtml(value: string) {
  return escapeHtml(value)
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');
}

function slugify(text: string) {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function DocumentTextEditor({
  editable,
  sourceMode,
  value,
  onChange,
  onApply,
}: {
  editable: boolean;
  sourceMode: boolean;
  value: string;
  onChange: (value: string) => void;
  onApply: () => Promise<boolean>;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function applySource() {
    setMessage(null);
    const ok = await onApply();
    setMessage(ok ? 'Source applied.' : 'Failed to parse source.');
  }

  function applyToolbarAction(action: MarkdownAction) {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? value.length;
    const end = textarea?.selectionEnd ?? value.length;
    const next = applyActionToText(value, action, start, end);
    onChange(next.value);
    window.requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(next.selectionStart, next.selectionEnd);
    });
  }

  return (
    <div className="flex-1 p-4">
      <div className="mb-3">
        <MarkdownToolbar disabled={!editable} onAction={applyToolbarAction} />
      </div>
      <textarea
        ref={textareaRef}
        value={value}
        onChange={e => onChange(e.target.value)}
        readOnly={!editable}
        spellCheck={false}
        wrap="soft"
        className={`w-full min-h-[calc(100vh-8rem)] resize-none rounded border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-4 text-sm leading-6 text-zinc-900 dark:text-zinc-100 outline-none focus:ring-2 focus:ring-blue-500 read-only:bg-zinc-50 read-only:text-zinc-500 dark:read-only:bg-zinc-900 ${sourceMode ? 'font-mono' : 'font-sans'}`}
      />
      <div className="mt-3 flex items-center gap-3">
        <button
          type="button"
          onClick={applySource}
          disabled={!editable}
          className="px-3 py-2 rounded bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-40"
        >
          Apply Source
        </button>
        {!editable && <span className="text-sm text-zinc-400 dark:text-zinc-500">Turn on Edit to change source.</span>}
        {message && <span className="text-sm text-zinc-500 dark:text-zinc-400">{message}</span>}
      </div>
    </div>
  );
}

function MarkdownToolbar({ disabled, onAction }: { disabled: boolean; onAction: (action: MarkdownAction) => void }) {
  return (
    <div className="flex items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-1">
      <ToolButton label="Text" disabled={disabled} onClick={() => onAction('p')}>T</ToolButton>
      <ToolButton label="Heading 1" disabled={disabled} onClick={() => onAction('h1')}>H1</ToolButton>
      <ToolButton label="Heading 2" disabled={disabled} onClick={() => onAction('h2')}>H2</ToolButton>
      <ToolButton label="Heading 3" disabled={disabled} onClick={() => onAction('h3')}>H3</ToolButton>
      <ToolButton label="Heading 4" disabled={disabled} onClick={() => onAction('h4')}>H4</ToolButton>
      <ToolButton label="Heading 5" disabled={disabled} onClick={() => onAction('h5')}>H5</ToolButton>
      <ToolButton label="Heading 6" disabled={disabled} onClick={() => onAction('h6')}>H6</ToolButton>
      <Divider />
      <ToolButton label="Bold" disabled={disabled} onClick={() => onAction('bold')}><strong>B</strong></ToolButton>
      <ToolButton label="Italic" disabled={disabled} onClick={() => onAction('italic')}><em>I</em></ToolButton>
      <ToolButton label="Inline code" disabled={disabled} onClick={() => onAction('code')}><CodeIcon /></ToolButton>
      <Divider />
      <ToolButton label="Bulleted list" disabled={disabled} onClick={() => onAction('ul')}><ListIcon /></ToolButton>
      <ToolButton label="Numbered list" disabled={disabled} onClick={() => onAction('ol')}><NumberedListIcon /></ToolButton>
      <ToolButton label="Quote" disabled={disabled} onClick={() => onAction('quote')}><QuoteIcon /></ToolButton>
      <ToolButton label="Link" disabled={disabled} onClick={() => onAction('link')}><LinkIcon /></ToolButton>
    </div>
  );
}

function applyActionToText(value: string, action: MarkdownAction, start: number, end: number) {
  const selected = value.slice(start, end);
  const fallback = selected || placeholderForAction(action);
  let inserted = fallback;
  let selectionStart = start;
  let selectionEnd = end;

  if (action === 'bold') {
    inserted = `**${fallback}**`;
    selectionStart = start + 2;
    selectionEnd = start + 2 + fallback.length;
  } else if (action === 'italic') {
    inserted = `*${fallback}*`;
    selectionStart = start + 1;
    selectionEnd = start + 1 + fallback.length;
  } else if (action === 'code') {
    inserted = `\`${fallback}\``;
    selectionStart = start + 1;
    selectionEnd = start + 1 + fallback.length;
  } else if (action === 'link') {
    inserted = `[${fallback}](https://example.com)`;
    selectionStart = start + 1;
    selectionEnd = start + 1 + fallback.length;
  } else {
    const prefix = prefixForAction(action);
    const lineStart = value.lastIndexOf('\n', Math.max(start - 1, 0)) + 1;
    const lineEnd = end < value.length ? value.indexOf('\n', end) : value.length;
    const safeLineEnd = lineEnd === -1 ? value.length : lineEnd;
    const block = value.slice(lineStart, safeLineEnd);
    const lines = block ? block.split('\n') : [fallback];
    let orderedIndex = 1;
    inserted = lines
      .map(line => {
        if (!line) {
          if (block) return '';
          return action === 'ol' ? `1. ${fallback}` : `${prefix}${fallback}`;
        }
        const cleanLine = cleanLineForAction(line, action);
        if (action === 'p') {
          return cleanLine;
        }
        if (action === 'ol') {
          const item = `${orderedIndex}. ${cleanLine}`;
          orderedIndex += 1;
          return item;
        }
        return `${prefix}${cleanLine}`;
      })
      .join('\n');
    return {
      value: `${value.slice(0, lineStart)}${inserted}${value.slice(safeLineEnd)}`,
      selectionStart: lineStart + prefix.length,
      selectionEnd: lineStart + inserted.length,
    };
  }

  return {
    value: `${value.slice(0, start)}${inserted}${value.slice(end)}`,
    selectionStart,
    selectionEnd,
  };
}

function cleanLineForAction(line: string, action: MarkdownAction) {
  if (action === 'p' || isHeadingAction(action)) {
    return line.replace(/^#{1,6}\s+/, '');
  }
  if (action === 'ul') {
    return line.replace(/^(\s*)([-*+]\s+|\d+[.)]\s+)/, '$1');
  }
  if (action === 'ol') {
    return line.replace(/^(\s*)([-*+]\s+|\d+[.)]\s+)/, '$1');
  }
  return line;
}

function placeholderForAction(action: MarkdownAction) {
  if (action === 'link') return 'link text';
  if (action === 'code') return 'code';
  if (isHeadingAction(action)) return 'Heading';
  return 'text';
}

function prefixForAction(action: MarkdownAction) {
  if (action === 'h1') return '# ';
  if (action === 'h2') return '## ';
  if (action === 'h3') return '### ';
  if (action === 'h4') return '#### ';
  if (action === 'h5') return '##### ';
  if (action === 'h6') return '###### ';
  if (action === 'quote') return '> ';
  if (action === 'ul') return '- ';
  return '';
}

function isHeadingAction(action: MarkdownAction) {
  return action === 'h1' || action === 'h2' || action === 'h3' || action === 'h4' || action === 'h5' || action === 'h6';
}

function SurfaceSwitcher({ surface, onChange }: { surface: Surface; onChange: (surface: Surface) => void }) {
  return (
    <div className="flex items-center gap-1 rounded-md border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 p-1">
      <button
        type="button"
        title="Rendered preview"
        aria-label="Rendered preview"
        onClick={() => onChange('rendered')}
        className={`flex h-8 w-8 items-center justify-center rounded transition-colors ${
          surface === 'rendered'
            ? 'bg-blue-600 text-white'
            : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800'
        }`}
      >
        <PreviewIcon />
      </button>
      <button
        type="button"
        title="Source Markdown"
        aria-label="Source Markdown"
        onClick={() => onChange('source')}
        className={`flex h-8 w-8 items-center justify-center rounded transition-colors ${
          surface === 'source'
            ? 'bg-blue-600 text-white'
            : 'text-zinc-700 hover:bg-zinc-100 dark:text-zinc-200 dark:hover:bg-zinc-800'
        }`}
      >
        <SourceIcon />
      </button>
    </div>
  );
}

function EditSwitch({ enabled, onChange }: { enabled: boolean; onChange: (enabled: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={enabled}
      onClick={() => onChange(!enabled)}
      className={`flex h-8 items-center gap-2 rounded-full border px-2.5 text-sm transition-colors ${
        enabled
          ? 'border-blue-600 bg-blue-600 text-white'
          : 'border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800'
      }`}
    >
      <span className={`h-3.5 w-3.5 rounded-full transition-colors ${enabled ? 'bg-white' : 'bg-zinc-400 dark:bg-zinc-500'}`} />
      Edit
    </button>
  );
}

function ToolButton({ children, disabled, label, onClick }: { children: ReactNode; disabled?: boolean; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      onMouseDown={event => event.preventDefault()}
      onClick={onClick}
      className="flex h-8 min-w-8 items-center justify-center rounded px-2 text-sm text-zinc-700 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-35 dark:text-zinc-200 dark:hover:bg-zinc-800"
    >
      {children}
    </button>
  );
}

function IconButton({ children, disabled, label, onClick, title }: { children: ReactNode; disabled?: boolean; label: string; onClick: () => void; title?: string }) {
  return (
    <button
      type="button"
      title={title ?? label}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-8 w-8 items-center justify-center rounded-md border border-zinc-300 bg-white text-zinc-700 hover:bg-zinc-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-zinc-700 dark:bg-zinc-950 dark:text-zinc-200 dark:hover:bg-zinc-800"
    >
      {children}
    </button>
  );
}

function Divider() {
  return <div className="mx-1 h-5 w-px bg-zinc-200 dark:bg-zinc-800" />;
}

function SvgIcon({ children }: { children: ReactNode }) {
  return <svg viewBox="0 0 24 24" aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{children}</svg>;
}

function SaveIcon() {
  return <SvgIcon><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2Z" /><path d="M17 21v-8H7v8" /><path d="M7 3v5h8" /></SvgIcon>;
}

function PreviewIcon() {
  return <SvgIcon><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></SvgIcon>;
}

function SourceIcon() {
  return <SvgIcon><path d="m16 18 6-6-6-6" /><path d="m8 6-6 6 6 6" /></SvgIcon>;
}

function CodeIcon() {
  return <SvgIcon><path d="m16 18 6-6-6-6" /><path d="m8 6-6 6 6 6" /></SvgIcon>;
}

function ListIcon() {
  return <SvgIcon><path d="M8 6h13" /><path d="M8 12h13" /><path d="M8 18h13" /><path d="M3 6h.01" /><path d="M3 12h.01" /><path d="M3 18h.01" /></SvgIcon>;
}

function NumberedListIcon() {
  return <SvgIcon><path d="M10 6h11" /><path d="M10 12h11" /><path d="M10 18h11" /><path d="M4 6h1v4" /><path d="M4 10h2" /><path d="M3.5 14h2a1 1 0 0 1 0 2h-1a1 1 0 0 0 0 2h2" /></SvgIcon>;
}

function QuoteIcon() {
  return <SvgIcon><path d="M3 21c3 0 7-1 7-8V5H3v8h4c0 4-2 5-4 5Z" /><path d="M14 21c3 0 7-1 7-8V5h-7v8h4c0 4-2 5-4 5Z" /></SvgIcon>;
}

function LinkIcon() {
  return <SvgIcon><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" /><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" /></SvgIcon>;
}

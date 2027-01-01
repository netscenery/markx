import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Eye, Code, Save } from 'lucide-react';
import { detectExportBackends, exportDocument, saveTextFile } from '../api';
import { ImportDocxControls } from './ImportDocxControls';
import { useMirror } from '../context';
import { documentBody } from '../editor/document';
import { renderDocumentHtml } from '../editor/html';
import {
  DOCUMENT_FONTS,
  DOCUMENT_TEXT,
  resolvedTheme,
  systemPrefersDark,
} from '../editor/settings';
import {
  findMatches,
  replaceAllMatches,
  replaceMatch,
  wrapIndex,
} from '../editor/find';
import { CommentMargin } from './CommentMargin';
import { TiptapEditor, type EditorFindHandle } from './TiptapEditor';
import { RecoveryChoices } from './RecoveryChoices';
import { ReloadBanner } from './ReloadBanner';
import { recoveryKey, type RecoverySnapshot } from '../editor/recovery';
import {
  activeSectionFromRoot,
  activeSectionFromSource,
  captureView,
  jumpToSection,
  restoreView,
  scrollSourceToLine,
  type ViewAnchor,
} from '../editor/scroll';

export function DocumentWorkspace() {
  const {
    markdown,
    filePath,
    serverMode,
    dirty,
    defaultEditMode,
    setDraft,
    setEditorBody,
    saveCurrentDocument,
    exportNumberedDocument,
    mirror,
    showHeadingNumbers,
    workspaceSettings,
    recoveryOffer,
    setShowHeadingNumbers,
    setActiveSectionId,
    reloadGeneration,
    sectionChanges,
    importNotice,
  } = useMirror();
  const [editing, setEditing] = useState(defaultEditMode);
  const [surface, setSurface] = useState<'rendered' | 'source'>('rendered');
  const [savePath, setSavePath] = useState(filePath ?? '');
  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [exportBackend, setExportBackend] = useState('builtin');
  const [pandocAvailable, setPandocAvailable] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [replaceText, setReplaceText] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [findIndex, setFindIndex] = useState(0);
  const [findCount, setFindCount] = useState(0);
  const [revealToken, setRevealToken] = useState(0);
  const editorRef = useRef<EditorFindHandle>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  const sourceRef = useRef<HTMLTextAreaElement>(null);
  const findRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const sourceSeen = useRef<number | null>(null);
  const viewRef = useRef<ViewAnchor | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);

  function documentHtml() {
    const type = DOCUMENT_TEXT[workspaceSettings.documentTextSize];
    return renderDocumentHtml(markdown, {
      title: mirror?.document.title || 'Untitled',
      numbered: showHeadingNumbers,
      fontFamily: DOCUMENT_FONTS[workspaceSettings.documentFont],
      fontSize: type.size,
      lineHeight: type.leading,
      dark: resolvedTheme(workspaceSettings.theme, systemPrefersDark()) === 'dark',
    });
  }

  async function exportHtml() {
    if (saving) return;
    const base = filePath || (serverMode === 'server' ? savePath.trim() : '');
    if (serverMode !== 'desktop' && !base) {
      setMessage('Enter a path under the server root before exporting.');
      return;
    }
    const filename = exportFilename(base || filePath || 'Untitled.md', '.html');
    const path = serverMode === 'desktop' ? null : base.replace(/\.(markdown|md)$/i, '') + '.html';
    setSaving(true);
    setMessage(null);
    try {
      const saved = await saveTextFile(path, documentHtml(), filename);
      setMessage(`Exported ${saved.path}`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setSaving(false);
    }
  }

  async function exportBinary(format: 'pdf' | 'docx') {
    if (saving) return;
    const base = filePath || (serverMode === 'server' ? savePath.trim() : '');
    if (serverMode === 'static') {
      setMessage('PDF and Word export need the desktop app or markx serve.');
      return;
    }
    if (serverMode !== 'desktop' && !base) {
      setMessage('Enter a path under the server root before exporting.');
      return;
    }
    const filename = exportFilename(base || filePath || 'Untitled.md', format === 'pdf' ? '.pdf' : '.docx');
    const path = serverMode === 'desktop' ? null : base;
    const outPath =
      serverMode === 'desktop'
        ? null
        : base.replace(/\.(markdown|md|mx)$/i, '') + (format === 'pdf' ? '.pdf' : '.docx');
    setSaving(true);
    setMessage(null);
    try {
      const saved = await exportDocument({
        path,
        content: markdown,
        filename,
        format,
        backend: exportBackend,
        numbered: showHeadingNumbers,
        outPath,
      });
      const warning = saved.diagnostics?.[0]?.message;
      setMessage(warning ? `Exported ${saved.path} (${warning})` : `Exported ${saved.path}`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setSaving(false);
    }
  }

  async function exportNumbered() {
    if (saving) return;
    const base = filePath || (serverMode === 'server' ? savePath.trim() : '');
    if (serverMode !== 'desktop' && !base) {
      setMessage('Enter a path under the server root before exporting.');
      return;
    }
    const path =
      serverMode === 'desktop'
        ? null
        : base.replace(/\.(markdown|md)$/i, '') + '.numbered.md';
    setSaving(true);
    setMessage(null);
    try {
      setMessage(`Exported ${await exportNumberedDocument(path)}`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Export failed.');
    } finally {
      setSaving(false);
    }
  }

  async function save(as = false) {
    if (saving) return;
    const path = as
      ? serverMode === 'server'
        ? savePath.trim()
        : null
      : (filePath ?? (serverMode === 'server' ? savePath.trim() : null));
    if (serverMode === 'server' && !path) {
      setMessage('Enter a path under the server root before saving.');
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      setMessage(`Saved ${await saveCurrentDocument(path)}`);
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  }

  function openFind(replace = false) {
    setFindOpen(true);
    setFindIndex(0);
    requestAnimationFrame(() => {
      const field = replace ? replaceRef.current : findRef.current;
      field?.focus();
      field?.select();
    });
  }

  function closeFind() {
    setFindOpen(false);
  }

  function step(delta: number) {
    setFindIndex((index) => index + delta);
    setRevealToken((token) => token + 1);
  }

  function replaceOne() {
    if (!editing || !findQuery) return;
    if (surface === 'source') {
      const matches = findMatches(markdown, findQuery, matchCase);
      const match = matches[wrapIndex(findIndex, matches.length)];
      if (!match) return;
      setDraft(replaceMatch(markdown, match, replaceText));
    } else {
      editorRef.current?.replace(findQuery, replaceText, matchCase, findIndex);
    }
    setRevealToken((token) => token + 1);
  }

  function replaceEvery() {
    if (!editing || !findQuery) return;
    if (surface === 'source') {
      setDraft(
        replaceAllMatches(markdown, findQuery, replaceText, matchCase).text,
      );
    } else {
      editorRef.current?.replaceAll(findQuery, replaceText, matchCase);
    }
    setFindIndex(0);
    setRevealToken((token) => token + 1);
  }

  useEffect(() => {
    let cancelled = false;
    void detectExportBackends().then((backends) => {
      if (!cancelled) setPandocAvailable(!!backends.pandoc);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const sourceCount =
    surface === 'source' ? findMatches(markdown, findQuery, matchCase).length : 0;
  const matchCount = surface === 'source' ? sourceCount : findCount;
  const matchStatus = !findQuery
    ? ''
    : matchCount === 0
      ? 'No matches'
      : `${wrapIndex(findIndex, matchCount) + 1} of ${matchCount}`;

  useEffect(() => {
    const offSave = window.runtime?.EventsOn('markx:save', () => {
      void save();
    });
    const offSaveAs = window.runtime?.EventsOn('markx:save-as', () => {
      void save(true);
    });
    const offToggle = window.runtime?.EventsOn('markx:toggle-edit', () =>
      setEditing((v) => !v),
    );
    const offFind = window.runtime?.EventsOn('markx:find', () => {
      openFind(false);
    });
    const offReplace = window.runtime?.EventsOn('markx:replace', () => {
      openFind(true);
    });
    const offExportPdf = window.runtime?.EventsOn('markx:export-pdf', () => {
      void exportBinary('pdf');
    });
    const offExportDocx = window.runtime?.EventsOn('markx:export-docx', () => {
      void exportBinary('docx');
    });
    const onPalette = (event: Event) => {
      const command = (event as CustomEvent<string>).detail;
      if (command === 'save') void save();
      else if (command === 'save-as') void save(true);
      else if (command === 'find') openFind(false);
      else if (command === 'replace') openFind(true);
      else if (command === 'toggle-edit') setEditing((value) => !value);
      else if (command === 'rendered') setSurface('rendered');
      else if (command === 'source') setSurface('source');
      else if (command === 'export-numbered') void exportNumbered();
      else if (command === 'export-html') void exportHtml();
      else if (command === 'export-pdf') void exportBinary('pdf');
      else if (command === 'export-docx') void exportBinary('docx');
    };
    window.addEventListener('markx:command', onPalette);
    const keydown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void save(event.shiftKey);
      } else if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'f'
      ) {
        event.preventDefault();
        openFind(event.shiftKey);
      } else if (event.key === 'Escape' && findOpen) {
        event.preventDefault();
        closeFind();
      }
    };
    window.addEventListener('keydown', keydown);
    return () => {
      offSave?.();
      offSaveAs?.();
      offToggle?.();
      offFind?.();
      offReplace?.();
      offExportPdf?.();
      offExportDocx?.();
      window.removeEventListener('markx:command', onPalette);
      window.removeEventListener('keydown', keydown);
    };
  });

  useEffect(() => {
    if (surface !== 'source' || !findOpen) return;
    const seen = sourceSeen.current;
    sourceSeen.current = revealToken;
    const field = sourceRef.current;
    if (seen === null || seen === revealToken || !field || !findQuery) return;
    const matches = findMatches(markdown, findQuery, matchCase);
    const match = matches[wrapIndex(findIndex, matches.length)];
    if (!match) return;
    field.setSelectionRange(match.start, match.end);
    const line = markdown.slice(0, match.start).split('\n').length;
    field.scrollTop = Math.max(0, (line - 3) * 20);
  }, [surface, findOpen, markdown, findQuery, matchCase, findIndex, revealToken]);

  const title = mirror?.document.title || 'Untitled';

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    const track = () => {
      if (surface === 'source' && sourceRef.current && mirror) {
        const next = activeSectionFromSource(
          mirror.sections,
          sourceRef.current.scrollTop,
        );
        if (next) setActiveSectionId(next);
        return;
      }
      const next = activeSectionFromRoot(
        stage,
        0,
        stage.getBoundingClientRect().top,
      );
      if (next) setActiveSectionId(next);
      viewRef.current = captureView(stage, next);
    };
    track();
    stage.addEventListener('scroll', track, { passive: true });
    const source = sourceRef.current;
    source?.addEventListener('scroll', track, { passive: true });
    return () => {
      stage.removeEventListener('scroll', track);
      source?.removeEventListener('scroll', track);
    };
  }, [surface, markdown, mirror, setActiveSectionId]);

  useEffect(() => {
    const jump = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (!id) return;
      setActiveSectionId(id);
      if (surface === 'source' && sourceRef.current && mirror) {
        const section = mirror.sections.find((item) => item.id === id);
        if (section) scrollSourceToLine(sourceRef.current, section.heading_range.start_line);
        return;
      }
      jumpToSection(id);
    };
    window.addEventListener('markx:jump-section', jump);
    return () => window.removeEventListener('markx:jump-section', jump);
  }, [mirror, setActiveSectionId, surface]);

  useLayoutEffect(() => {
    const stage = stageRef.current;
    const anchor = viewRef.current;
    if (!stage || !anchor || reloadGeneration === 0) return;
    restoreView(stage, anchor);
    if (anchor.sectionId) setActiveSectionId(anchor.sectionId);
  }, [reloadGeneration, markdown, setActiveSectionId]);

  useEffect(() => {
    const changed = new Set(
      sectionChanges
        .filter((change) => change.status !== 'removed')
        .map((change) => change.id),
    );
    document.querySelectorAll<HTMLElement>('[id^="section-"]').forEach((heading) => {
      const id = heading.id.slice('section-'.length);
      heading.classList.toggle('markx-section-changed', changed.has(id));
    });
  }, [sectionChanges, markdown, surface]);

  return (
    <div
      className="markx-workspace"
      data-mode={editing ? 'editing' : 'reading'}
      data-surface={surface}
      data-dirty={dirty ? 'true' : 'false'}
    >
      <header className="markx-ribbon">
        <div className="markx-ribbon-title">
          <span>{title}</span>
          {dirty && <span className="markx-ribbon-dirty">Unsaved</span>}
        </div>
        <div className="markx-ribbon-row">
          <div className="markx-ribbon-groups">
            <div className="markx-toolbar markx-ribbon-group">
              <button
                title="Rendered preview"
                aria-label="Rendered preview"
                aria-pressed={surface === 'rendered'}
                onClick={() => setSurface('rendered')}
              >
                <Eye size={18} />
              </button>
              <button
                title="Source Markdown"
                aria-label="Source Markdown"
                aria-pressed={surface === 'source'}
                onClick={() => setSurface('source')}
              >
                <Code size={18} />
              </button>
            </div>
            <label className="markx-ribbon-check">
              <input
                type="checkbox"
                checked={showHeadingNumbers}
                onChange={(e) => setShowHeadingNumbers(e.target.checked)}
              />
              Number headings
            </label>
            <button
              type="button"
              aria-label="Find"
              onClick={() => openFind(false)}
            >
              Find
            </button>
            <div className="markx-ribbon-group">
              <button
                type="button"
                onClick={() => {
                  void exportNumbered();
                }}
                disabled={saving}
              >
                Export numbered Markdown
              </button>
              <button type="button" onClick={() => void exportHtml()} disabled={saving}>
                Export HTML
              </button>
              <button type="button" onClick={() => void exportBinary('pdf')} disabled={saving}>
                Export PDF (.pdf)
              </button>
              <button type="button" onClick={() => void exportBinary('docx')} disabled={saving}>
                Export Word (.docx)
              </button>
              <label className="markx-ribbon-check">
                Backend
                <select
                  aria-label="Export backend"
                  value={exportBackend}
                  onChange={(e) => setExportBackend(e.target.value)}
                >
                  <option value="builtin">Built-in</option>
                  {pandocAvailable && <option value="pandoc">Pandoc</option>}
                </select>
              </label>
              <ImportDocxControls compact />
            </div>
          </div>
          <div className="markx-ribbon-end">
            <button
              title="Save"
              aria-label="Save"
              disabled={!dirty || saving}
              onClick={() => {
                void save();
              }}
            >
              <Save size={16} />
              Save
            </button>
            {serverMode !== 'desktop' && (
              <button
                onClick={() => {
                  void save(true);
                }}
                disabled={saving}
              >
                Save As...
              </button>
            )}
            <button
              role="switch"
              aria-label="Edit"
              aria-checked={editing}
              onClick={() => setEditing(!editing)}
              className="markx-mode"
            >
              {editing ? 'Editing' : 'Reading'}
            </button>
          </div>
        </div>
        {serverMode === 'server' && (
          <input
            aria-label="Save path"
            value={savePath}
            onChange={(e) => setSavePath(e.target.value)}
            placeholder="Path under server root"
            className="mt-2 w-full border border-zinc-300 rounded px-2 py-1 text-sm"
          />
        )}
        {message && (
          <p role="status" className="mt-2 text-xs text-zinc-500">
            {message}
          </p>
        )}
        {importNotice && (
          <p role="status" className="mt-2 text-xs text-zinc-500">
            {importNotice}
          </p>
        )}
        <ReloadBanner />
        {recoveryOffer?.key === recoveryKey(filePath) && (
          <div className="mt-3">
            <RecoveryChoices
              items={[
                {
                  key: recoveryOffer.key,
                  path: filePath,
                  markdown: '',
                  savedAt: recoveryOffer.savedAt,
                } satisfies RecoverySnapshot,
              ]}
            />
          </div>
        )}
        {findOpen && (
          <div className="markx-find" role="search" aria-label="Find and replace">
            <input
              ref={findRef}
              aria-label="Find"
              value={findQuery}
              onChange={(e) => {
                setFindQuery(e.target.value);
                setFindIndex(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  step(e.shiftKey ? -1 : 1);
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  closeFind();
                }
              }}
              placeholder="Find"
            />
            <input
              ref={replaceRef}
              aria-label="Replace with"
              value={replaceText}
              onChange={(e) => setReplaceText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  replaceOne();
                } else if (e.key === 'Escape') {
                  e.preventDefault();
                  closeFind();
                }
              }}
              placeholder="Replace"
            />
            <label className="flex gap-2 items-center text-sm">
              <input
                type="checkbox"
                checked={matchCase}
                onChange={(e) => setMatchCase(e.target.checked)}
              />
              Match case
            </label>
            <span role="status" aria-label="Find status">
              {matchStatus}
            </span>
            <button type="button" onClick={() => step(-1)} disabled={!matchCount}>
              Previous
            </button>
            <button type="button" onClick={() => step(1)} disabled={!matchCount}>
              Next
            </button>
            <button
              type="button"
              onClick={replaceOne}
              disabled={!editing || !matchCount}
            >
              Replace
            </button>
            <button
              type="button"
              onClick={replaceEvery}
              disabled={!editing || !matchCount}
            >
              Replace all
            </button>
            <button type="button" aria-label="Close find" onClick={closeFind}>
              Close
            </button>
          </div>
        )}
      </header>
      <div ref={stageRef} className="markx-stage">
      <div ref={pageRef} className="markx-page">
      <div className="min-w-0 flex-1">
      <TiptapEditor
        ref={editorRef}
        value={documentBody(markdown)}
        editable={editing}
        visible={surface === 'rendered'}
        sections={mirror?.sections ?? []}
        numbered={showHeadingNumbers}
        findQuery={findOpen && surface === 'rendered' ? findQuery : ''}
        findCase={matchCase}
        findIndex={findIndex}
        revealToken={revealToken}
        onFindCount={setFindCount}
        onChange={setEditorBody}
        onActiveSection={setActiveSectionId}
      />
      {surface === 'source' && (
        <textarea
          ref={sourceRef}
          aria-label="Markdown source"
          readOnly={!editing}
          value={markdown}
          onChange={(e) => setDraft(e.target.value)}
          spellCheck={false}
          wrap="soft"
          className="markx-source"
        />
      )}
      </div>
      <CommentMargin pageRef={pageRef} />
      </div>
      </div>
      <footer className="markx-status">
        <span>{editing ? 'Editing' : 'Reading'}</span>
        <span>{surface === 'source' ? 'Markdown' : 'Page'}</span>
        <span>{dirty ? 'Unsaved changes' : 'Saved'}</span>
      </footer>
    </div>
  );
}

function exportFilename(base: string, extension: string) {
  const name = base.split(/[/\\]/).pop() || 'Untitled.md';
  return name.replace(/\.(markdown|md)$/i, '') + extension;
}

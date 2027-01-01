import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useMirror } from '../context';
import { requestSectionJump } from '../editor/scroll';
import { openNativeFileDialog } from '../api';
import { filterCommands, runWorkspaceCommand, type PaletteCommand } from '../editor/palette';
import { recentFileLabel } from '../editor/recent';
import { showSettings } from '../editor/settings';
import type { Section } from '../types';

interface RunnableCommand extends PaletteCommand {
  run: () => void;
}

export function CommandPalette() {
  const {
    mirror,
    recentFiles,
    showHeadingNumbers,
    setShowHeadingNumbers,
    setActiveSectionId,
    newDocument,
    openFile,
    serverMode,
  } = useMirror();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (
        (event.metaKey || event.ctrlKey) &&
        event.key.toLowerCase() === 'k' &&
        !event.altKey
      ) {
        event.preventDefault();
        event.stopPropagation();
        setQuery('');
        setIndex(0);
        setOpen((current) => !current);
      } else if (event.key === 'Escape' && open) {
        event.preventDefault();
        event.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open]);

  const commands = buildCommands({
    sections: mirror?.sections ?? [],
    numbered: showHeadingNumbers,
    recentFiles,
    canOpen: serverMode === 'desktop',
    onNew: () => {
      void newDocument();
    },
    onOpen: () => {
      void openNativeFileDialog().then((path) => {
        if (path) void openFile(path);
      });
    },
    onOpenRecent: (path) => {
      void openFile(path);
    },
    onNumbers: () => setShowHeadingNumbers(!showHeadingNumbers),
    onSection: (section) => {
      setActiveSectionId(section.id);
      requestSectionJump(section.id);
    },
    onComment: (section) => {
      setActiveSectionId(section.id);
      window.dispatchEvent(
        new CustomEvent('markx:comment-section', { detail: { sectionId: section.id } }),
      );
    },
    onWorkspace: (name) => runWorkspaceCommand(name),
    onReveal: (label) => {
      document.querySelector(`[aria-label="${label}"]`)?.scrollIntoView({
        block: 'nearest',
      });
    },
  });
  const matches = filterCommands(commands, query);
  const selected = Math.min(index, Math.max(matches.length - 1, 0));

  function choose(command: RunnableCommand | undefined) {
    if (!command) return;
    setOpen(false);
    setQuery('');
    command.run();
  }

  return (
    <>
      <div className="flex gap-3 border-b border-zinc-200 p-3 dark:border-zinc-800">
        <button
          type="button"
          aria-label="Commands"
          className="text-sm"
          onClick={() => {
            setQuery('');
            setIndex(0);
            setOpen(true);
          }}
        >
          Commands
        </button>
        <button type="button" className="text-sm" onClick={showSettings}>
          Settings
        </button>
      </div>
      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-40 bg-black/40 p-4"
            onMouseDown={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-label="Command palette"
              className="mx-auto w-full max-w-lg overflow-hidden rounded-lg border border-zinc-200 bg-white shadow-lg dark:border-zinc-700 dark:bg-zinc-900"
              onMouseDown={(event) => event.stopPropagation()}
            >
              <input
                autoFocus
                aria-label="Command"
                aria-controls="command-list"
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setIndex(0);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'ArrowDown') {
                    event.preventDefault();
                    setIndex((current) => Math.min(current + 1, matches.length - 1));
                  } else if (event.key === 'ArrowUp') {
                    event.preventDefault();
                    setIndex((current) => Math.max(current - 1, 0));
                  } else if (event.key === 'Enter') {
                    event.preventDefault();
                    choose(matches[selected]);
                  }
                }}
                placeholder="Type a command"
                className="w-full border-b border-zinc-200 bg-white px-3 py-2 text-sm text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
              />
              <ul
                id="command-list"
                role="listbox"
                aria-label="Matching commands"
                className="max-h-80 overflow-y-auto p-1"
              >
                {matches.length === 0 ? (
                  <li className="px-2 py-2 text-sm text-zinc-400">No matching commands</li>
                ) : (
                  matches.map((command, commandIndex) => (
                    <li
                      key={command.id}
                      role="option"
                      aria-selected={commandIndex === selected}
                    >
                      <button
                        type="button"
                        className={`flex w-full max-w-full items-baseline justify-between gap-3 whitespace-normal rounded px-2 py-1.5 text-left text-sm ${
                          commandIndex === selected
                            ? 'bg-blue-100 text-blue-900 dark:bg-blue-900/30 dark:text-blue-200'
                            : 'text-zinc-800 dark:text-zinc-100'
                        }`}
                        onMouseEnter={() => setIndex(commandIndex)}
                        onClick={() => choose(command)}
                      >
                        <span>{command.title}</span>
                        <span className="shrink-0 text-xs text-zinc-400">{command.group}</span>
                      </button>
                    </li>
                  ))
                )}
              </ul>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}

function buildCommands({
  sections,
  numbered,
  recentFiles,
  canOpen,
  onNew,
  onOpen,
  onOpenRecent,
  onNumbers,
  onSection,
  onComment,
  onWorkspace,
  onReveal,
}: {
  sections: Section[];
  numbered: boolean;
  recentFiles: string[];
  canOpen: boolean;
  onNew: () => void;
  onOpen: () => void;
  onOpenRecent: (path: string) => void;
  onNumbers: () => void;
  onSection: (section: Section) => void;
  onComment: (section: Section) => void;
  onWorkspace: (name: string) => void;
  onReveal: (label: string) => void;
}): RunnableCommand[] {
  const open = sections.length > 0;
  const commands: RunnableCommand[] = [
    { id: 'new', title: 'New document', group: 'File', run: onNew },
    { id: 'settings', title: 'Settings', group: 'Editor', keywords: 'preferences numbering theme font', run: showSettings },
  ];
  if (canOpen) {
    commands.push({ id: 'open', title: 'Open document', group: 'File', run: onOpen });
  }
  commands.push({ id: 'import-docx', title: 'Import Word (.docx)', group: 'File', keywords: 'import word docx', run: () => onWorkspace('import-docx') });
  if (open) {
    commands.push(
      { id: 'save', title: 'Save', group: 'File', keywords: 'save', run: () => onWorkspace('save') },
      { id: 'save-as', title: 'Save As', group: 'File', keywords: 'save as', run: () => onWorkspace('save-as') },
      { id: 'export', title: 'Export numbered Markdown', group: 'File', keywords: 'export numbered', run: () => onWorkspace('export-numbered') },
      { id: 'export-html', title: 'Export HTML', group: 'File', keywords: 'export html', run: () => onWorkspace('export-html') },
      { id: 'export-pdf', title: 'Export PDF (.pdf)', group: 'File', keywords: 'export pdf', run: () => onWorkspace('export-pdf') },
      { id: 'export-docx', title: 'Export Word (.docx)', group: 'File', keywords: 'export word docx', run: () => onWorkspace('export-docx') },
      { id: 'find', title: 'Find', group: 'Edit', keywords: 'search', run: () => onWorkspace('find') },
      { id: 'replace', title: 'Replace', group: 'Edit', keywords: 'search', run: () => onWorkspace('replace') },
      { id: 'edit', title: 'Toggle edit mode', group: 'Edit', run: () => onWorkspace('toggle-edit') },
      { id: 'rendered', title: 'Show rendered preview', group: 'View', run: () => onWorkspace('rendered') },
      { id: 'source', title: 'Show source Markdown', group: 'View', keywords: 'source markdown', run: () => onWorkspace('source') },
      {
        id: 'numbers',
        title: numbered ? 'Hide heading numbers' : 'Show heading numbers',
        group: 'View',
        keywords: 'number headings',
        run: onNumbers,
      },
      { id: 'outline', title: 'Show outline', group: 'Review', run: () => onReveal('Outline') },
      { id: 'impact', title: 'Show section impact', group: 'Review', keywords: 'move delete', run: () => onReveal('Section impact') },
      { id: 'comments', title: 'Show comments', group: 'Review', run: () => onReveal('Comments') },
      { id: 'diagnostics', title: 'Show diagnostics', group: 'Review', run: () => onReveal('Diagnostics') },
      { id: 'quality', title: 'Show document quality', group: 'Review', run: () => onReveal('Document quality') },
      { id: 'links', title: 'Show links', group: 'Review', run: () => onReveal('Links') },
    );
    for (const section of sections) {
      const title = sectionTitle(section, sections, numbered);
      commands.push({
        id: `go-${section.id}`,
        title: `Go to ${title}`,
        group: 'Go',
        keywords: 'section',
        run: () => onSection(section),
      });
      commands.push({
        id: `comment-${section.id}`,
        title: `Comment on ${title}`,
        group: 'Review',
        keywords: 'annotation 批注',
        run: () => onComment(section),
      });
    }
  }
  for (const path of recentFiles) {
    const label = recentFileLabel(path, recentFiles);
    commands.push({
      id: `recent-${path}`,
      title: `Open ${label}`,
      group: 'File',
      keywords: 'recent',
      run: () => onOpenRecent(path),
    });
  }
  return commands;
}

function sectionTitle(section: Section, sections: Section[], numbered: boolean) {
  const title = section.title || 'untitled';
  const prefix = numbered && section.number ? `${section.number} ` : '';
  const duplicates = sections.filter((item) => item.title === section.title).length > 1;
  if (!duplicates) return `${prefix}${title}`;
  const parent = sections.find((item) => item.id === section.parent_id);
  return `${prefix}${title} in ${parent?.title || 'top level'}`;
}

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from './App';
import * as api from './api';

vi.mock('./api', async () => {
  const actual = await vi.importActual<typeof import('./api')>('./api');
  return {
    ...actual,
    getServerInfo: vi.fn(async () => ({ mode: 'desktop' })),
    parseContent: vi.fn(async (content: string) => ({
      mirror: {
        document: { path: 'Untitled.md', title: 'Untitled' },
        sections: [],
        blocks: [],
        links: [],
        diagnostics: [],
      },
      markdown: content,
    })),
    parseFile: vi.fn(async (path: string) => ({
      mirror: {
        document: { path, title: 'Imported Title' },
        sections: [],
        blocks: [],
        links: [],
        diagnostics: [],
      },
      markdown: '# Imported Title\n',
    })),
    saveMarkdown: vi.fn(async () => ({ path: '/tmp/Saved.md' })),
    openNativeFileDialog: vi.fn(async () => ''),
    openNativeDocxDialog: vi.fn(async () => '/tmp/notes.docx'),
    applyEdits: vi.fn(),
    watchFile: vi.fn(),
    stopWatch: vi.fn(),
    detectExportBackends: vi.fn(async () => ({ builtin: true, pandoc: false })),
    detectImportBackends: vi.fn(async () => ({ builtin: true, pandoc: false })),
    exportDocument: vi.fn(async () => ({ path: '/tmp/export.pdf', format: 'pdf', backend: 'builtin', diagnostics: [] })),
    importDocument: vi.fn(async () => ({
      path: '/tmp/notes.md',
      format: 'md',
      backend: 'builtin',
      markdown: '# Imported Title\n',
      summary: { headings: 1, tables: 0, images: 1 },
      diagnostics: [{ severity: 'warning', code: 'footnotes', message: 'footnotes are omitted from Markdown import' }],
    })),
  };
});

afterEach(() => {
  cleanup();
  delete window.runtime;
  vi.clearAllMocks();
});

it('imports a docx from the start screen and opens the markdown', async () => {
  render(<App />);
  await screen.findByText('Open a Markdown file to get started');
  fireEvent.click(screen.getByRole('button', { name: 'Import Word (.docx)' }));
  await waitFor(() => expect(api.importDocument).toHaveBeenCalledWith({
    path: '/tmp/notes.docx',
    backend: 'builtin',
    format: 'md',
  }));
  await screen.findByText('Imported Title');
  expect(screen.getByRole('status').textContent).toContain('Imported /tmp/notes.md');
  expect(screen.getByRole('status').textContent).toContain('footnotes are omitted');
});

it('lets the user choose mx output before importing', async () => {
  render(<App />);
  await screen.findByRole('button', { name: 'Import Word (.docx)' });
  fireEvent.change(screen.getByLabelText('Import format'), { target: { value: 'mx' } });
  fireEvent.click(screen.getByRole('button', { name: 'Import Word (.docx)' }));
  await waitFor(() => expect(api.importDocument).toHaveBeenCalledWith({
    path: '/tmp/notes.docx',
    backend: 'builtin',
    format: 'mx',
  }));
});

// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import App from './App';
import * as api from './api';

const listeners = new Map<string, Array<(...data: unknown[]) => void>>();

vi.mock('./api', () => ({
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
  saveMarkdown: vi.fn(async () => ({ path: '/tmp/Saved.md' })),
  openNativeFileDialog: vi.fn(async () => ''),
  parseFile: vi.fn(),
  applyEdits: vi.fn(),
  watchFile: vi.fn(),
  stopWatch: vi.fn(),
  detectExportBackends: vi.fn(async () => ({ builtin: true, pandoc: false })),
  detectImportBackends: vi.fn(async () => ({ builtin: true, pandoc: false })),
  exportDocument: vi.fn(async () => ({ path: '/tmp/export.pdf', format: 'pdf', backend: 'builtin', diagnostics: [] })),
  openNativeDocxDialog: vi.fn(async () => ''),
  importDocument: vi.fn(),
}));

afterEach(() => {
  cleanup();
  listeners.clear();
  delete window.runtime;
  vi.clearAllMocks();
});

it('desktop Save As sends the current draft to the native dialog', async () => {
  window.runtime = {
    EventsOn(eventName, callback) {
      const list = listeners.get(eventName) ?? [];
      list.push(callback);
      listeners.set(eventName, list);
      return () => {
        listeners.set(
          eventName,
          (listeners.get(eventName) ?? []).filter((fn) => fn !== callback),
        );
      };
    },
  };
  render(<App />);
  await screen.findByText('Open a Markdown file to get started');
  fireEvent.click(screen.getByRole('button', { name: 'New Document' }));
  await screen.findByRole('textbox', { name: 'Document editor' });
  for (const callback of listeners.get('markx:save-as') ?? []) callback();
  await waitFor(() =>
    expect(api.saveMarkdown).toHaveBeenCalledWith(
      null,
      expect.stringContaining('# Untitled'),
    ),
  );
});

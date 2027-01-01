// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MirrorProvider, useMirror } from './context';
import * as api from './api';
import type { MirrorJSON } from './types';
import { readRecovery, writeRecovery } from './editor/recovery';

vi.mock('./api', () => ({
  getServerInfo: vi.fn(async () => ({ mode: 'server' })),
  parseContent: vi.fn(),
  saveMarkdown: vi.fn(),
  parseFile: vi.fn(),
  watchFile: vi.fn(),
  stopWatch: vi.fn(),
}));
const mirror = {
  document: { path: 'test.md' },
  sections: [],
  blocks: [],
  links: [],
  diagnostics: [],
} as unknown as MirrorJSON;
afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});
function readRecentStored() {
  return JSON.parse(localStorage.getItem('markx.recent-files') ?? '[]');
}
function deferred<T>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { resolve, promise };
}
async function setup() {
  vi.mocked(api.parseContent).mockImplementation(async (content) => ({
    mirror: structuredClone(mirror),
    markdown: content,
  }));
  const hook = renderHook(() => useMirror(), { wrapper: MirrorProvider });
  await act(async () => {
    hook.result.current.loadMirror(
      structuredClone(mirror),
      'original',
      'test.md',
    );
  });
  return hook;
}

it('ignores parsing results when newer input is still waiting for debounce', async () => {
  const hook = await setup();
  const slow = deferred<api.ParseResult>();
  vi.mocked(api.parseContent).mockReturnValueOnce(slow.promise);
  let parse!: Promise<void>;
  act(() => {
    parse = hook.result.current.updateMarkdownContent('old edit');
  });
  act(() => hook.result.current.setDraft('new edit'));
  await act(async () => {
    slow.resolve({ mirror, markdown: 'old edit' });
    await parse;
  });
  expect(hook.result.current.markdown).toBe('new edit');
  expect(hook.result.current.dirty).toBe(true);
});

it('saving a snapshot never clears edits made while saving', async () => {
  const hook = await setup();
  const slow = deferred<{ path: string }>();
  vi.mocked(api.saveMarkdown).mockReturnValueOnce(slow.promise);
  act(() => hook.result.current.setDraft('save me'));
  let save!: Promise<string>;
  act(() => {
    save = hook.result.current.saveCurrentDocument();
  });
  await waitFor(() =>
    expect(api.saveMarkdown).toHaveBeenCalledWith('test.md', 'save me'),
  );
  act(() => hook.result.current.setDraft('newer draft'));
  await act(async () => {
    slow.resolve({ path: 'test.md' });
    await save;
  });
  expect(hook.result.current.markdown).toBe('newer draft');
  expect(hook.result.current.dirty).toBe(true);
});

it('restores an unsaved snapshot without touching the saved copy', async () => {
  writeRecovery({
    key: '/tmp/markx/saved.md',
    path: '/tmp/markx/saved.md',
    markdown: 'recovered text',
    savedAt: 1,
  });
  const hook = await setup();
  act(() => {
    hook.result.current.loadMirror(
      structuredClone(mirror),
      'on disk',
      '/tmp/markx/saved.md',
    );
  });
  expect(hook.result.current.recoveryOffer?.key).toBe('/tmp/markx/saved.md');
  await act(async () => {
    await hook.result.current.restoreRecovery('/tmp/markx/saved.md');
  });
  expect(hook.result.current.markdown).toBe('recovered text');
  expect(hook.result.current.dirty).toBe(true);
  expect(readRecovery('/tmp/markx/saved.md')?.markdown).toBe('recovered text');
});

it('discards an unsaved snapshot and keeps the saved copy', async () => {
  writeRecovery({
    key: '/tmp/markx/saved.md',
    path: '/tmp/markx/saved.md',
    markdown: 'recovered text',
    savedAt: 1,
  });
  const hook = await setup();
  act(() => {
    hook.result.current.loadMirror(
      structuredClone(mirror),
      'on disk',
      '/tmp/markx/saved.md',
    );
  });
  act(() => hook.result.current.discardRecovery('/tmp/markx/saved.md'));
  expect(hook.result.current.markdown).toBe('on disk');
  expect(hook.result.current.recoveryOffer).toBeNull();
  expect(readRecovery('/tmp/markx/saved.md')).toBeNull();
});

it('remembers a saved directory path', async () => {
  const hook = await setup();
  vi.mocked(api.saveMarkdown).mockResolvedValueOnce({ path: '/tmp/markx/saved.md' });
  await act(async () => {
    await hook.result.current.saveCurrentDocument('/tmp/markx/saved.md');
  });
  expect(hook.result.current.recentFiles).toEqual(['/tmp/markx/saved.md']);
  expect(readRecentStored()).toEqual(['/tmp/markx/saved.md']);
});

it('updates structure without saving and restores clean state on undo', async () => {
  const hook = await setup();
  act(() => hook.result.current.setDraft('changed'));
  await waitFor(() =>
    expect(api.parseContent).toHaveBeenCalledWith('changed', 'test.md'),
  );
  act(() => hook.result.current.setDraft('original'));
  expect(hook.result.current.dirty).toBe(false);
});

it('ignores old parse results after a different document opens', async () => {
  const hook = await setup();
  const slow = deferred<api.ParseResult>();
  vi.mocked(api.parseContent).mockReturnValueOnce(slow.promise);
  let parse!: Promise<void>;
  act(() => {
    parse = hook.result.current.updateMarkdownContent('old');
  });
  act(() =>
    hook.result.current.loadMirror(
      structuredClone(mirror),
      'other document',
      'other.md',
    ),
  );
  await act(async () => {
    slow.resolve({ mirror, markdown: 'old' });
    await parse;
  });
  expect(hook.result.current.markdown).toBe('other document');
  expect(hook.result.current.filePath).toBe('other.md');
});

it('reloads a clean document from disk and records section changes', async () => {
  const hook = await setup();
  const previous = {
    ...structuredClone(mirror),
    sections: [
      {
        id: 'intro',
        title: 'Intro',
        title_norm: 'intro',
        fingerprint: 'intro',
        content_hash: 'old',
        parent_id: '',
        child_ids: [],
        level: 1,
        number: '1',
      },
    ],
  } as unknown as MirrorJSON;
  act(() => {
    hook.result.current.loadMirror(previous, 'original', 'test.md');
  });
  const session = hook.result.current.documentSession;
  vi.mocked(api.parseContent).mockImplementation(async (content) => ({
    mirror: structuredClone(previous),
    markdown: content,
  }));
  vi.mocked(api.parseFile).mockResolvedValueOnce({
    mirror: {
      ...structuredClone(previous),
      sections: [
        {
          ...previous.sections[0],
          content_hash: 'new',
        },
      ],
    },
    markdown: 'agent edit',
  });
  await act(async () => {
    await hook.result.current.handleExternalFileEvent('test.md');
  });
  expect(hook.result.current.markdown).toBe('agent edit');
  expect(hook.result.current.dirty).toBe(false);
  expect(hook.result.current.externalReload.status).toBe('applied');
  expect(hook.result.current.sectionChanges).toEqual([
    expect.objectContaining({ id: 'intro', status: 'modified' }),
  ]);
  expect(hook.result.current.documentSession).toBe(session);
});

it('does not overwrite unsaved local edits when the file changes on disk', async () => {
  const hook = await setup();
  act(() => hook.result.current.setDraft('local draft'));
  vi.mocked(api.parseFile).mockResolvedValueOnce({
    mirror: structuredClone(mirror),
    markdown: 'agent edit',
  });
  await act(async () => {
    await hook.result.current.handleExternalFileEvent('test.md');
  });
  expect(hook.result.current.markdown).toBe('local draft');
  expect(hook.result.current.dirty).toBe(true);
  expect(hook.result.current.externalReload).toEqual({
    status: 'pending',
    path: 'test.md',
    incoming: 'agent edit',
  });
  act(() => hook.result.current.keepLocalEdits());
  expect(hook.result.current.markdown).toBe('local draft');
  expect(hook.result.current.externalReload.status).toBe('idle');
});

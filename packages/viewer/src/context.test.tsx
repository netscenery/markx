// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { MirrorProvider, useMirror } from './context';
import * as api from './api';
import type { MirrorJSON } from './types';

vi.mock('./api', () => ({
  getServerInfo: vi.fn(async () => ({ mode: 'server' })),
  parseContent: vi.fn(),
  saveMarkdown: vi.fn(),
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
  vi.clearAllMocks();
});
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

import { describe, expect, it } from 'vitest';
import {
  appliedReloadState,
  decideReload,
  idleReloadState,
  missingReloadState,
  pendingReloadState,
  shouldWatchPath,
} from './reload';

describe('live-reload state handling', () => {
  it('applies a clean external change and ignores identical disk content', () => {
    expect(
      decideReload({
        dirty: false,
        incoming: 'agent edit',
        saved: 'original',
        draft: 'original',
      }),
    ).toBe('apply');
    expect(
      decideReload({
        dirty: false,
        incoming: 'original',
        saved: 'original',
        draft: 'original',
      }),
    ).toBe('ignore');
    expect(
      decideReload({
        dirty: true,
        incoming: 'local draft',
        saved: 'original',
        draft: 'local draft',
      }),
    ).toBe('ignore');
  });

  it('prompts instead of overwriting unsaved local edits', () => {
    expect(
      decideReload({
        dirty: true,
        incoming: 'agent edit',
        saved: 'original',
        draft: 'local draft',
      }),
    ).toBe('prompt');
  });

  it('reports a missing file without treating it as a content reload', () => {
    expect(
      decideReload({
        dirty: false,
        incoming: null,
        saved: 'original',
        draft: 'original',
        missing: true,
      }),
    ).toBe('missing');
  });

  it('tracks pending, applied, and missing reload banners', () => {
    expect(idleReloadState()).toEqual({
      status: 'idle',
      path: null,
      incoming: null,
    });
    expect(pendingReloadState('/tmp/doc.md', 'next')).toEqual({
      status: 'pending',
      path: '/tmp/doc.md',
      incoming: 'next',
    });
    expect(appliedReloadState('/tmp/doc.md').status).toBe('applied');
    expect(missingReloadState('/tmp/doc.md').status).toBe('missing');
    expect(shouldWatchPath('/tmp/doc.md', 'desktop')).toBe(true);
    expect(shouldWatchPath('/tmp/doc.md', 'server')).toBe(false);
    expect(shouldWatchPath(null, 'desktop')).toBe(false);
  });
});

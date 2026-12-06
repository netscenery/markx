// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  clearRecovery,
  readAllRecovery,
  readRecovery,
  recoveryFileLabel,
  writeRecovery,
} from './recovery';

afterEach(() => localStorage.clear());

describe('recovery snapshots', () => {
  it('keeps the newest snapshot for a path and drops corrupt storage', () => {
    writeRecovery({
      key: '/tmp/a/notes.md',
      path: '/tmp/a/notes.md',
      markdown: 'old',
      savedAt: 1,
    });
    writeRecovery({
      key: '/tmp/a/notes.md',
      path: '/tmp/a/notes.md',
      markdown: 'new',
      savedAt: 2,
    });
    writeRecovery({
      key: 'untitled',
      path: null,
      markdown: 'draft',
      savedAt: 3,
    });
    expect(readRecovery('/tmp/a/notes.md')?.markdown).toBe('new');
    expect(readAllRecovery().map((item) => item.key)).toEqual([
      'untitled',
      '/tmp/a/notes.md',
    ]);
    localStorage.setItem('markx.recovery', '{');
    expect(readAllRecovery()).toEqual([]);
  });

  it('labels duplicate file names and clears one snapshot', () => {
    const paths = ['/work/a/notes.md', '/work/b/notes.md'];
    expect(recoveryFileLabel(paths[0], paths)).toBe('a/notes.md');
    expect(recoveryFileLabel(null, paths)).toBe('Untitled');
    writeRecovery({
      key: paths[0],
      path: paths[0],
      markdown: 'keep',
      savedAt: 1,
    });
    clearRecovery(paths[0]);
    expect(readRecovery(paths[0])).toBeNull();
  });
});

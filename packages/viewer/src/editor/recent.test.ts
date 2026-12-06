// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import {
  forgetRecentFile,
  readRecentFiles,
  recentFileLabel,
  rememberRecentFile,
} from './recent';

afterEach(() => localStorage.clear());

describe('recent files', () => {
  it('keeps the newest reusable path first and drops bare names', () => {
    expect(rememberRecentFile('notes.md')).toBeNull();
    rememberRecentFile('/tmp/a/notes.md');
    rememberRecentFile('/tmp/b/chapter.md');
    rememberRecentFile('/tmp/a/notes.md');
    expect(readRecentFiles()).toEqual(['/tmp/a/notes.md', '/tmp/b/chapter.md']);
  });

  it('caps the list and distinguishes duplicate names', () => {
    for (let i = 0; i < 12; i++) rememberRecentFile(`/tmp/file-${i}.md`);
    expect(readRecentFiles()).toHaveLength(10);
    expect(readRecentFiles()[0]).toBe('/tmp/file-11.md');
    const paths = ['/work/a/notes.md', '/work/b/notes.md'];
    expect(paths.map((path) => recentFileLabel(path, paths))).toEqual([
      'a/notes.md',
      'b/notes.md',
    ]);
  });

  it('forgets a path and ignores unreadable storage', () => {
    rememberRecentFile('/tmp/gone.md');
    expect(forgetRecentFile('/tmp/gone.md')).toEqual([]);
    localStorage.setItem('markx.recent-files', '{');
    expect(readRecentFiles()).toEqual([]);
  });
});

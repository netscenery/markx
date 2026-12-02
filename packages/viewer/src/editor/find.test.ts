// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import { editorExtensions } from './extensions';
import { parseMarkdown, serializeMarkdown } from './markdown';
import {
  findMatches,
  replaceAllFind,
  replaceAllMatches,
  replaceCurrentFind,
} from './find';

let editor: Editor;
function open(source: string) {
  editor = new Editor({
    element: document.createElement('div'),
    extensions: editorExtensions(),
    content: parseMarkdown(source),
  });
  return editor;
}
afterEach(() => editor?.destroy());
const markdown = () => serializeMarkdown(editor.getJSON());

describe('text search', () => {
  it('finds case-insensitively without overlapping', () => {
    expect(findMatches('alpha Alpha', 'alpha', false).map((m) => m.start)).toEqual([
      0, 6,
    ]);
    expect(findMatches('alpha Alpha', 'alpha', true)).toHaveLength(1);
    expect(findMatches('aaa', 'aa', false)).toEqual([{ start: 0, end: 2 }]);
  });

  it('replaces one or every match in source text', () => {
    expect(replaceAllMatches('alpha beta alpha', 'alpha', 'A', false)).toEqual({
      text: 'A beta A',
      count: 2,
    });
    expect(replaceAllMatches('alpha', '', 'A', false)).toEqual({
      text: 'alpha',
      count: 0,
    });
  });
});

describe('rendered search', () => {
  it('replaces the current match and then the rest', () => {
    open('alpha beta alpha');
    expect(replaceCurrentFind(editor, 'alpha', 'A', false, 0)).toBe(1);
    expect(markdown()).toBe('A beta alpha\n');
    expect(replaceAllFind(editor, 'alpha', 'A', false)).toBe(1);
    expect(markdown()).toBe('A beta A\n');
  });

  it('does not match across paragraphs', () => {
    open('alpha\n\nbeta');
    expect(replaceAllFind(editor, 'alpha\nbeta', 'A', false)).toBe(0);
    expect(markdown()).toBe('alpha\n\nbeta\n');
  });

  it('replaces the same word in a later paragraph', () => {
    open('alpha\n\nalpha');
    expect(replaceAllFind(editor, 'alpha', 'A', false)).toBe(2);
    expect(markdown()).toBe('A\n\nA\n');
  });
});

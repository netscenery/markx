// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { Editor } from '@tiptap/core';
import { editorExtensions, structureKey } from './extensions';
import { parseMarkdown, serializeMarkdown } from './markdown';
import { setParagraph } from './commands';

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
function dispatchHistory(inputType: 'historyUndo' | 'historyRedo') {
  editor.view.dom.dispatchEvent(
    new InputEvent('beforeinput', {
      inputType,
      bubbles: true,
      cancelable: true,
    }),
  );
}

describe('editing regression cases', () => {
  it('transforms one selected line and keeps the other paragraph', () => {
    open('test\n\ntest2');
    editor.commands.setTextSelection({ from: 1, to: 5 });
    editor.commands.setHeading({ level: 2 });
    expect(markdown()).toBe('## test\n\ntest2\n');
    editor.commands.setHeading({ level: 3 });
    expect(markdown()).toBe('### test\n\ntest2\n');
    editor.commands.undo();
    expect(markdown()).toContain('test2');
    editor.commands.redo();
    expect(markdown()).toBe('### test\n\ntest2\n');
  });
  it('converts selected list items back to paragraphs', () => {
    open('- test\n- test2\n');
    editor.commands.selectAll();
    setParagraph(editor);
    expect(markdown()).toBe('test\n\ntest2\n');
  });
  it('heading Enter at end starts a paragraph', () => {
    open('## test');
    editor.commands.setTextSelection(5);
    editor.commands.keyboardShortcut('Enter');
    expect(editor.getJSON().content?.map((n) => n.type)).toEqual([
      'heading',
      'paragraph',
    ]);
  });
  it('heading Enter at start preserves the original heading', () => {
    open('## test');
    editor.commands.setTextSelection(1);
    editor.commands.keyboardShortcut('Enter');
    expect(editor.getJSON().content?.[0]).toMatchObject({
      type: 'heading',
      attrs: { level: 2 },
    });
    expect(editor.getJSON().content?.at(-1)).toMatchObject({
      type: 'heading',
      attrs: { level: 2 },
      content: [{ text: 'test' }],
    });
  });
  it('exits an empty list item with Enter', () => {
    open('- test');
    editor.commands.setTextSelection(7);
    editor.commands.keyboardShortcut('Enter');
    editor.commands.keyboardShortcut('Enter');
    expect(editor.getJSON().content?.at(-1)?.type).toBe('paragraph');
  });
  it('applies system undo and redo from beforeinput', () => {
    open('hello');
    editor.commands.focus('end');
    editor.commands.insertContent('!');
    expect(markdown()).toBe('hello!\n');
    dispatchHistory('historyUndo');
    expect(markdown()).toBe('hello\n');
    dispatchHistory('historyRedo');
    expect(markdown()).toBe('hello!\n');
  });
  it('metadata refresh does not change source, selection or undo history', () => {
    open('## test');
    editor.commands.setTextSelection(5);
    editor.commands.insertContent('!');
    const before = markdown();
    const selection = editor.state.selection.from;
    editor.view.dispatch(
      editor.state.tr.setMeta(structureKey, { sections: [], numbered: true }),
    );
    expect(markdown()).toBe(before);
    expect(editor.state.selection.from).toBe(selection);
    editor.commands.undo();
    expect(markdown()).toBe('## test\n');
  });
});

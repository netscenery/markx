import type { Editor } from '@tiptap/core';
import { closeHistory } from '@tiptap/pm/history';

export function setParagraph(editor: Editor) {
  return editor
    .chain()
    .focus()
    .command(({ tr }) => {
      closeHistory(tr);
      return true;
    })
    .clearNodes()
    .run();
}

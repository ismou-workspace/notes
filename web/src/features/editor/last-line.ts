import type { Editor } from '@tiptap/core';
import type * as React from 'react';

/** Puts the caret on the note's last line, adding one if the last block isn't a line of text. */
export function goToLastLine(editor: Editor) {
  const last = editor.state.doc.lastChild;
  const chain = editor.chain();
  if (last?.type.name !== 'paragraph') {
    chain.insertContentAt(editor.state.doc.content.size, { type: 'paragraph' });
  }
  chain.focus('end').scrollIntoView().run();
}

/** A click under the text writes at its end. */
export function underTheText(editor: Editor) {
  return (event: React.MouseEvent) => {
    if (!editor.isEditable || event.button !== 0) return;
    const text = editor.view.dom;
    if (text.contains(event.target as Node)) return;
    if (event.clientY <= text.getBoundingClientRect().bottom) return;
    event.preventDefault();
    goToLastLine(editor);
  };
}

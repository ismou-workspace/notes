import type { Editor } from '@tiptap/core';
import type * as React from 'react';
import { useCallback } from 'react';

/** What a click may hit around the text without meaning the text. */
const CONTROLS = 'button, a, input, textarea, select, label, [role="menu"], [role="dialog"]';

/** Puts the caret on the note's last line, adding an empty one unless the last line is empty. */
export function goToLastLine(editor: Editor) {
  const last = editor.state.doc.lastChild;
  const blank = last?.type.name === 'paragraph' && last.content.size === 0;
  const chain = editor.chain();
  if (!blank) chain.insertContentAt(editor.state.doc.content.size, { type: 'paragraph' });
  chain.focus('end').scrollIntoView().run();
}

/**
 * The page around the text acts on it: the pointer anywhere across the panel, beside a line,
 * shows that line's grip (the editor only hears the pointer over the text column), and a click
 * below the text goes to its last line.
 */
export function usePageAroundText(editor: Editor | null, writable: boolean) {
  const onMouseMove = useCallback(
    (event: React.MouseEvent) => {
      if (!editor || editor.isDestroyed || !writable) return;
      const text = editor.view.dom;
      const target = event.target as Node;
      if (text.contains(target)) return;
      if (target instanceof Element && target.closest('[data-slot="editor-block-handle"]')) return;
      // The grip finds the line beside the pointer itself, keeping the pointer's height.
      text.dispatchEvent(
        new MouseEvent('mousemove', {
          clientX: event.clientX,
          clientY: event.clientY,
          bubbles: true,
        }),
      );
    },
    [editor, writable],
  );

  const onMouseDown = useCallback(
    (event: React.MouseEvent) => {
      if (!editor || editor.isDestroyed || !writable || event.button !== 0) return;
      const text = editor.view.dom;
      const target = event.target as Element;
      if (text.contains(target) || target.closest(CONTROLS)) return;
      if (event.clientY <= text.getBoundingClientRect().bottom) return;
      event.preventDefault();
      goToLastLine(editor);
    },
    [editor, writable],
  );

  return { onMouseMove, onMouseDown };
}

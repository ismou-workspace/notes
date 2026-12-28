import type { SelectionBox } from '@ismou-workspace/ui/editor';
import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { useEffect, useState } from 'react';

/** Where the selected words are, in the editor's box. */
function boxOf(editor: Editor): SelectionBox {
  const { from, to } = editor.state.selection;
  try {
    const around = editor.view.dom.getBoundingClientRect();
    const start = editor.view.coordsAtPos(from);
    const end = editor.view.coordsAtPos(to);
    return {
      top: start.top - around.top,
      bottom: end.bottom - around.top,
      left: start.left - around.left,
    };
  } catch {
    // Not laid out.
    return { top: 0, bottom: 0, left: 0 };
  }
}

export interface Selected {
  /** Over words (never a picture or code) that can be written; `null` otherwise. */
  box: SelectionBox | null;
  /** Changes with the selection and its marks. */
  version: number;
}

/** What is selected in the editor, followed as it changes. */
export function useSelectedWords(editor: Editor | null): Selected {
  const [selected, setSelected] = useState<Selected>({ box: null, version: 0 });
  useEffect(() => {
    if (!editor) return;
    let focused = true;
    const read = () => {
      const { selection } = editor.state;
      const words =
        focused &&
        editor.isEditable &&
        selection instanceof TextSelection &&
        !selection.empty &&
        !editor.isActive('codeBlock');
      setSelected(({ version }) => ({
        box: words ? boxOf(editor) : null,
        version: version + 1,
      }));
    };
    const focus = () => {
      focused = true;
      read();
    };
    const blur = ({ event }: { event: FocusEvent }) => {
      const around = editor.view.dom.closest('[data-note-page]');
      if (around?.contains(event.relatedTarget as Node)) return;
      focused = false;
      read();
    };
    editor.on('transaction', read);
    editor.on('focus', focus);
    editor.on('blur', blur);
    return () => {
      editor.off('transaction', read);
      editor.off('focus', focus);
      editor.off('blur', blur);
    };
  }, [editor]);
  return selected;
}

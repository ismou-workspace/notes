import type { Editor } from '@tiptap/core';
import { yUndoPluginKey } from '@tiptap/y-tiptap';

const historyOf = (editor: Editor) => yUndoPluginKey.getState(editor.state)?.undoManager;

/** Runs `change` as a step of the history of its own, joined with nothing before or after. */
export function oneStep(editor: Editor, change: () => void): void {
  historyOf(editor)?.stopCapturing();
  change();
  historyOf(editor)?.stopCapturing();
}

/**
 * Takes back the step just made, unless something was done since: from then on `Ctrl Z` is the
 * way, and others' words are never undone.
 */
export function undoOfLast(editor: Editor): () => Promise<void> {
  const step = historyOf(editor)?.undoStack.at(-1);
  return async () => {
    if (!editor.isDestroyed && historyOf(editor)?.undoStack.at(-1) === step) {
      editor.commands.undo();
    }
  };
}

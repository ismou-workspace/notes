import { useUndoable } from '@ismou-workspace/app-react';
import { BlockHandle } from '@ismou-workspace/ui/editor';
import type { Editor } from '@tiptap/core';
import { NodeSelection } from '@tiptap/pm/state';
import { useEffect, useState } from 'react';
import { useMessages } from '../../translations';
import { blockStart, caretBlock } from './block-actions';
import { blockMenu } from './block-menu';

/** The block whose line is level with the pointer. */
function blockAt(editor: Editor, y: number): number | undefined {
  const blocks = [...editor.view.dom.children];
  const found = blocks.findIndex((block, index) => {
    const box = block.getBoundingClientRect();
    return index > 0 && y >= box.top && y <= box.bottom;
  });
  return found < 0 ? undefined : found;
}

/**
 * The grip left of the block under the pointer, or of the one being written: pulled, it moves it;
 * pressed, it offers what can be done to it.
 */
export function BlockGrip({ editor }: { editor: Editor }) {
  const t = useMessages();
  const { done } = useUndoable();
  const [hovered, setHovered] = useState<number>();
  const [, redraw] = useState(0);

  useEffect(() => {
    const around = editor.view.dom.closest<HTMLElement>('[data-note-page]');
    const move = (event: PointerEvent) => setHovered(blockAt(editor, event.clientY));
    const leave = () => setHovered(undefined);
    const changed = () => redraw((count) => count + 1);
    around?.addEventListener('pointermove', move);
    around?.addEventListener('pointerleave', leave);
    editor.on('transaction', changed);
    return () => {
      around?.removeEventListener('pointermove', move);
      around?.removeEventListener('pointerleave', leave);
      editor.off('transaction', changed);
    };
  }, [editor]);

  if (!editor.isEditable) return null;
  const index = hovered ?? (editor.isFocused ? caretBlock(editor) : undefined);
  const block = index === undefined ? undefined : editor.view.dom.children[index];
  if (index === undefined || !(block instanceof HTMLElement)) return null;

  return (
    <BlockHandle
      top={block.offsetTop}
      items={blockMenu(editor, index, { t, done })}
      draggable
      onDragStart={(event) => {
        const selection = NodeSelection.create(editor.state.doc, blockStart(editor, index));
        editor.view.dispatch(editor.state.tr.setSelection(selection));
        // The editor's own drop moves what it is told is being dragged.
        editor.view.dragging = { slice: selection.content(), move: true };
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('text/plain', block.textContent ?? '');
        event.dataTransfer.setDragImage(block, 0, 0);
      }}
    />
  );
}

import type { Editor } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { blockStart } from './block-actions';
import { oneStep } from './history';

export type TableChange = 'addRow' | 'addColumn' | 'removeRow' | 'removeColumn';

export function tableSize(editor: Editor, index: number) {
  const table = editor.state.doc.child(index);
  return { rows: table.childCount, columns: table.firstChild?.childCount ?? 0 };
}

/** The place inside the cell at `row`, `column` of the table starting at `start`. */
function inCell(editor: Editor, start: number, row: number, column: number): number {
  const table = editor.state.doc.nodeAt(start);
  if (!table) return start;
  let position = start + 1;
  for (let at = 0; at < row; at += 1) position += table.child(at).nodeSize;
  position += 1;
  for (let at = 0; at < column; at += 1) position += table.child(row).child(at).nodeSize;
  return position + 2;
}

/**
 * Adds or removes a row or a column at the caret's cell, else at the last one. The header row is
 * never removed.
 */
export function changeTable(editor: Editor, index: number, change: TableChange): void {
  const start = blockStart(editor, index);
  const { rows, columns } = tableSize(editor, index);
  if (change === 'removeRow' && rows < 3) return;
  if (change === 'removeColumn' && columns < 2) return;
  const { $from } = editor.state.selection;
  // Depth 1 is the table, 2 its row, 3 the cell.
  const inside = $from.depth > 2 && $from.index(0) === index;
  let row = inside ? $from.index(1) : rows - 1;
  const column = inside ? $from.index(2) : columns - 1;
  if (change === 'removeRow' && row === 0) row = rows - 1;

  oneStep(editor, () => {
    const at = editor.state.doc.resolve(inCell(editor, start, row, column));
    editor.view.dispatch(editor.state.tr.setSelection(TextSelection.near(at)));
    if (change === 'addRow') editor.commands.addRowAfter();
    if (change === 'addColumn') editor.commands.addColumnAfter();
    if (change === 'removeRow') editor.commands.deleteRow();
    if (change === 'removeColumn') editor.commands.deleteColumn();
  });
}

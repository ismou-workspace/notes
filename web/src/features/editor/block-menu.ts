import type { MenuItem } from '@ismou-workspace/ui';
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckSquareIcon,
  CodeBlockIcon,
  ColumnsPlusRightIcon,
  CopyIcon,
  type Icon,
  ListBulletsIcon,
  ListNumbersIcon,
  MinusIcon,
  QuotesIcon,
  RowsPlusBottomIcon,
  TextHOneIcon,
  TextHThreeIcon,
  TextHTwoIcon,
  TextTIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import type { Editor } from '@tiptap/core';
import type { useMessages } from '../../translations';
import {
  BLOCK_KINDS,
  type BlockKind,
  canTurn,
  duplicateBlock,
  kindOf,
  moveBlock,
  removeBlock,
  turnInto,
} from './block-actions';
import { undoOfLast } from './history';
import { changeTable, type TableChange, tableSize } from './table-actions';

export const BLOCK_ICONS: Record<BlockKind, Icon> = {
  heading1: TextHOneIcon,
  heading2: TextHTwoIcon,
  heading3: TextHThreeIcon,
  paragraph: TextTIcon,
  quote: QuotesIcon,
  code: CodeBlockIcon,
  bulletList: ListBulletsIcon,
  orderedList: ListNumbersIcon,
  taskList: CheckSquareIcon,
};

export interface BlockMenuOptions {
  t: ReturnType<typeof useMessages>;
  /** Says what happened, with its way back. */
  done: (toast: { message: string; undo: () => Promise<void> }) => void;
}

/** What the grip of the block at `index` offers. */
export function blockMenu(
  editor: Editor,
  index: number,
  { t, done }: BlockMenuOptions,
): MenuItem[] {
  if (index < 1 || index >= editor.state.doc.childCount) return [];
  const node = editor.state.doc.child(index);
  const words = t.editor.block;
  const said = (message: string) => done({ message, undo: undoOfLast(editor) });

  const rows: MenuItem[] = [];
  if (node.type.name === 'table') {
    const { rows: height, columns } = tableSize(editor, index);
    const item = (change: TableChange, icon: Icon): MenuItem => ({
      id: change,
      label: words[change],
      icon,
      onSelect: () => changeTable(editor, index, change),
    });
    rows.push(item('addRow', RowsPlusBottomIcon), item('addColumn', ColumnsPlusRightIcon));
    if (height > 2) rows.push(item('removeRow', MinusIcon));
    if (columns > 1) rows.push(item('removeColumn', MinusIcon));
    rows.push('line');
  }

  const move = (by: -1 | 1): MenuItem => ({
    id: by < 0 ? 'up' : 'down',
    label: by < 0 ? words.moveUp : words.moveDown,
    icon: by < 0 ? ArrowUpIcon : ArrowDownIcon,
    ...((by < 0 ? index === 1 : index === editor.state.doc.childCount - 1) && { disabled: '' }),
    onSelect: () => {
      if (moveBlock(editor, index, by)) said(words.moved);
    },
  });
  const current = kindOf(node);

  return [
    ...rows,
    ...(canTurn(node.type.name)
      ? [
          {
            id: 'turn',
            label: words.turnInto,
            icon: TextTIcon,
            items: BLOCK_KINDS.map((kind) => ({
              id: kind,
              label: t.editor.blocks[kind],
              icon: BLOCK_ICONS[kind],
              checked: kind === current,
              onSelect: () => {
                turnInto(editor, index, kind);
                said(words.changed);
              },
            })),
          },
        ]
      : []),
    move(-1),
    move(1),
    {
      id: 'duplicate',
      label: words.duplicate,
      icon: CopyIcon,
      onSelect: () => duplicateBlock(editor, index),
    },
    'line',
    {
      id: 'remove',
      label: words.remove,
      icon: TrashIcon,
      danger: true,
      onSelect: () => removeBlock(editor, index),
    },
  ];
}

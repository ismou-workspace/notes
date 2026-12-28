import { NOTE_ITEM_DEPTH_MAX } from '@ismou-workspace/notes-contracts';
import { itemsFromText, toListContent } from '@ismou-workspace/notes-contracts/editor';
import { type AnyExtension, Extension } from '@tiptap/core';
import type { Node } from '@tiptap/pm/model';
import { Plugin, TextSelection } from '@tiptap/pm/state';
import { ReactNodeViewRenderer } from '@tiptap/react';
import { ySyncPluginKey } from '@tiptap/y-tiptap';
import { ListItemView } from './list-item-view';
import {
  goToItem,
  indent,
  itemAt,
  moveItem,
  newItem,
  outdent,
  removeEmpty,
  tick,
} from './list-keymap';

/*
 * A list note's page: the same document and editor, holding one list of items and nothing else.
 */

export interface ListOptions {
  /** An item was moved by its grip or the keys. */
  onMoved: () => void;
  /** A picture, or another thing a list can't hold, was offered. */
  onRefused: () => void;
}

const SETTLE = 'settleList';

/** Whether the text after the title is one list, its items as they should be. */
function isList(doc: Node): boolean {
  const list = doc.childCount === 2 ? doc.child(1) : undefined;
  const sound = (node: Node, depth: number): boolean =>
    node.type.name === 'taskList' &&
    depth < NOTE_ITEM_DEPTH_MAX &&
    node.content.content.every((item) => {
      const [first, second, third] = item.content.content;
      return first?.type.name === 'paragraph' && !third && (!second || sound(second, depth + 1));
    });
  return list !== undefined && sound(list, 0);
}

const ListKeys = Extension.create<ListOptions>({
  name: 'listKeys',
  // Before the list's own keys, which would leave the list.
  priority: 1000,
  addKeyboardShortcuts() {
    const move = (by: -1 | 1) => () => {
      if (moveItem(this.editor, by)) this.options.onMoved();
      return true;
    };
    return {
      Enter: () => newItem(this.editor),
      'Mod-Enter': () => tick(this.editor),
      Tab: () => indent(this.editor),
      'Shift-Tab': () => outdent(this.editor),
      Backspace: () => removeEmpty(this.editor),
      'Alt-ArrowUp': move(-1),
      'Alt-ArrowDown': move(1),
      ArrowUp: () => goToItem(this.editor, -1),
      ArrowDown: () => goToItem(this.editor, 1),
    };
  },
  addProseMirrorPlugins() {
    const { editor, options } = this;
    return [
      new Plugin({
        // What else gets in is brought back into the list, by the one who let it in.
        appendTransaction: (transactions, _old, state) => {
          const mine = transactions.some(
            (tr) =>
              tr.getMeta(SETTLE) || (tr.docChanged && !tr.getMeta(ySyncPluginKey)?.isChangeOrigin),
          );
          if (!mine || !editor.isEditable || isList(state.doc)) return null;
          let next: Node;
          try {
            const content = state.doc.toJSON() as Parameters<typeof toListContent>[0];
            next = state.schema.nodeFromJSON(toListContent(content));
          } catch {
            return null;
          }
          const body = state.doc.child(0).nodeSize;
          const tr = state.tr.replaceWith(body, state.doc.content.size, next.content.cut(body));
          const at = Math.min(state.selection.from, tr.doc.content.size);
          return tr.setSelection(TextSelection.near(tr.doc.resolve(at), -1));
        },
        props: {
          handlePaste: (_view, event) => {
            const data = event.clipboardData;
            if ((data?.files.length ?? 0) > 0 && !data?.getData('text/plain')) {
              options.onRefused();
              return true;
            }
            return pasteLines(editor, data?.getData('text/plain') ?? '');
          },
          handleDrop: (_view, event) => {
            if (!event.dataTransfer?.files.length) return false;
            event.preventDefault();
            options.onRefused();
            return true;
          },
        },
      }),
    ];
  },
});

/** Several lines pasted make as many items, at the caret's depth. */
function pasteLines(editor: Parameters<typeof newItem>[0], text: string): boolean {
  return text.includes('\n') && insertItems(editor, text);
}

/** One item per line of `text`, under the one at the caret (in its place when it is empty). */
export function insertItems(editor: Parameters<typeof newItem>[0], text: string): boolean {
  const items = itemsFromText(text);
  const item = itemAt(editor.state.selection.$from);
  if (!item || items.length === 0) return false;
  const nodes = items.map((one) => editor.schema.nodeFromJSON(one));
  const empty = item.node.textContent === '';
  const from = empty ? item.pos : item.pos + item.node.nodeSize;
  const { tr } = editor.state;
  tr.replaceWith(from, item.pos + item.node.nodeSize, nodes);
  const end = from + nodes.reduce((size, node) => size + node.nodeSize, 0);
  tr.setSelection(TextSelection.near(tr.doc.resolve(end), -1));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

/** Brings back to a list a note that isn't one, once it can be written. */
export function settleList(editor: Parameters<typeof newItem>[0]): void {
  if (!isList(editor.state.doc)) editor.view.dispatch(editor.state.tr.setMeta(SETTLE, true));
}

/** One more item, at the end. */
export function addItem(editor: Parameters<typeof newItem>[0]): void {
  const { doc, schema, tr } = editor.state;
  const item = schema.nodeFromJSON({
    type: 'taskItem',
    attrs: { checked: false },
    content: [{ type: 'paragraph' }],
  });
  // Just inside the list's end.
  const at = doc.content.size - 1;
  tr.insert(at, item).setSelection(TextSelection.create(tr.doc, at + 2));
  editor.view.dispatch(tr.scrollIntoView());
  editor.view.focus();
}

/** The note's extensions, made a list's. */
export function listExtensions(extensions: AnyExtension[], options: ListOptions): AnyExtension[] {
  return [
    ...extensions.map((extension) =>
      extension.name === 'taskItem'
        ? extension.extend({ addNodeView: () => ReactNodeViewRenderer(ListItemView) })
        : extension,
    ),
    ListKeys.configure(options),
  ];
}

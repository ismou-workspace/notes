import { NOTE_ITEM_DEPTH_MAX } from '@ismou-workspace/notes-contracts';
import type { Editor } from '@tiptap/core';
import type { Node, ResolvedPos } from '@tiptap/pm/model';
import { liftListItem, sinkListItem } from '@tiptap/pm/schema-list';
import { TextSelection } from '@tiptap/pm/state';
import { oneStep } from './history';

/*
 * The keys of a list: each acts on the item holding the caret, with what is nested under it.
 */

export interface Item {
  node: Node;
  /** Where it starts. */
  pos: number;
  /** 0 at the first level. */
  depth: number;
}

/** The item holding `$pos`, the innermost. */
export function itemAt($pos: ResolvedPos): Item | undefined {
  let found: Omit<Item, 'depth'> | undefined;
  let depth = -1;
  for (let level = $pos.depth; level > 0; level -= 1) {
    const node = $pos.node(level);
    if (node.type.name !== 'taskItem') continue;
    found ??= { node, pos: $pos.before(level) };
    depth += 1;
  }
  return found && { ...found, depth };
}

const current = (editor: Editor) => itemAt(editor.state.selection.$from);

/** How many levels stand under an item. */
function under(node: Node): number {
  let most = 0;
  node.forEach((child) => {
    if (child.type.name !== 'taskList') return;
    child.forEach((item) => {
      most = Math.max(most, 1 + under(item));
    });
  });
  return most;
}

/** Every item, depth first, with where it starts. */
function itemsIn(doc: Node): { node: Node; pos: number }[] {
  const items: { node: Node; pos: number }[] = [];
  doc.descendants((node, pos) => {
    if (node.type.name === 'taskItem') items.push({ node, pos });
  });
  return items;
}

/** The end of an item's own words. */
const endOfWords = (pos: number, node: Node) => pos + 2 + (node.firstChild?.content.size ?? 0);

/** A new item under this one, at the same depth; what follows the caret goes with it. */
export function newItem(editor: Editor): boolean {
  const item = current(editor);
  if (!item) return false;
  const type = editor.state.schema.nodes.taskItem;
  if (!type) return false;
  const { tr } = editor.state;
  tr.deleteSelection();
  tr.split(tr.selection.from, 2, [{ type, attrs: { checked: false } }]);
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

export function tick(editor: Editor): boolean {
  const item = current(editor);
  if (!item) return false;
  editor.view.dispatch(
    editor.state.tr.setNodeAttribute(item.pos, 'checked', !item.node.attrs.checked),
  );
  return true;
}

/** One level in, three at most; the key never leaves the list. */
export function indent(editor: Editor): boolean {
  const item = current(editor);
  if (!item) return false;
  const type = editor.state.schema.nodes.taskItem;
  if (type && item.depth + under(item.node) < NOTE_ITEM_DEPTH_MAX) {
    sinkListItem(type)(editor.state, editor.view.dispatch);
  }
  return true;
}

export function outdent(editor: Editor): boolean {
  const item = current(editor);
  if (!item) return false;
  const type = editor.state.schema.nodes.taskItem;
  if (type && item.depth > 0) liftListItem(type)(editor.state, editor.view.dispatch);
  return true;
}

/** `Backspace` in an empty item removes it, the caret to the one before; the last one stays. */
export function removeEmpty(editor: Editor): boolean {
  const { selection, doc } = editor.state;
  const item = current(editor);
  if (!item || !selection.empty || selection.$from.parent.content.size > 0) return false;
  const items = itemsIn(doc);
  const before = items[items.findIndex((one) => one.pos === item.pos) - 1];
  // Items nested under it take its place.
  const nested = item.node.childCount > 1 ? item.node.child(item.node.childCount - 1) : undefined;
  if (items.length === 1) return true;
  const { tr } = editor.state;
  const $item = tr.doc.resolve(item.pos);
  const alone = $item.parent.childCount === 1 && !nested;
  if (nested) tr.replaceWith(item.pos, item.pos + item.node.nodeSize, nested.content);
  // A list emptied of its only item goes with it.
  else if (alone) tr.delete($item.before(), $item.after());
  else tr.delete(item.pos, item.pos + item.node.nodeSize);
  const caret = before ? endOfWords(before.pos, before.node) : item.pos + 2;
  tr.setSelection(TextSelection.near(tr.doc.resolve(caret), before ? -1 : 1));
  editor.view.dispatch(tr.scrollIntoView());
  return true;
}

/** Moves the item with what is under it among those of its list; `false` at the ends. */
export function moveItem(editor: Editor, by: -1 | 1): boolean {
  const item = current(editor);
  if (!item) return false;
  const $item = editor.state.doc.resolve(item.pos);
  const list = $item.parent;
  const index = $item.index();
  const other = list.maybeChild(index + by);
  if (!other) return false;
  const offset = editor.state.selection.from - item.pos;
  const at = by < 0 ? item.pos - other.nodeSize : item.pos + other.nodeSize;
  oneStep(editor, () => {
    const { tr } = editor.state;
    tr.delete(item.pos, item.pos + item.node.nodeSize).insert(at, item.node);
    tr.setSelection(TextSelection.near(tr.doc.resolve(at + offset)));
    editor.view.dispatch(tr.scrollIntoView());
  });
  return true;
}

/** `↑` and `↓` from the first and last line of an item's words. */
export function goToItem(editor: Editor, by: -1 | 1): boolean {
  const item = current(editor);
  if (!item || !atEdge(editor, by)) return false;
  const items = itemsIn(editor.state.doc);
  const next = items[items.findIndex((one) => one.pos === item.pos) + by];
  if (!next) return false;
  const offset = Math.min(
    editor.state.selection.$from.parentOffset,
    next.node.firstChild?.content.size ?? 0,
  );
  editor.commands.setTextSelection(next.pos + 2 + offset);
  return true;
}

function atEdge(editor: Editor, by: -1 | 1): boolean {
  try {
    return editor.view.endOfTextblock(by < 0 ? 'up' : 'down');
  } catch {
    // Not laid out: one line.
    return true;
  }
}

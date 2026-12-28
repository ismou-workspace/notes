import type { Editor, JSONContent } from '@tiptap/core';
import { TextSelection } from '@tiptap/pm/state';
import { oneStep } from './history';

/*
 * What is done to a whole block of the note. A block is one of the document's children after the
 * title, named by its place among them (1 is the first).
 */

export const BLOCK_KINDS = [
  'heading1',
  'heading2',
  'heading3',
  'paragraph',
  'quote',
  'code',
  'bulletList',
  'orderedList',
  'taskList',
] as const;
export type BlockKind = (typeof BLOCK_KINDS)[number];

const LISTS = {
  bulletList: 'listItem',
  orderedList: 'listItem',
  taskList: 'taskItem',
} as const;

const isList = (type: string | undefined): type is keyof typeof LISTS =>
  type !== undefined && type in LISTS;

/** Tables, pictures and dividers stay what they are. */
export function canTurn(type: string): boolean {
  return ['paragraph', 'heading', 'blockquote', 'codeBlock'].includes(type) || isList(type);
}

export function kindOf(node: { type: { name: string }; attrs: Record<string, unknown> }) {
  const { name } = node.type;
  if (name === 'heading') return `heading${node.attrs.level}` as BlockKind;
  if (name === 'blockquote') return 'quote';
  if (name === 'codeBlock') return 'code';
  return name as BlockKind;
}

/** The words of a block, one run of inline content a line. */
function linesOf(node: JSONContent): JSONContent[][] {
  if (node.type === 'paragraph' || node.type === 'heading') return [node.content ?? []];
  if (node.type === 'codeBlock') {
    const text = node.content?.map((part) => part.text ?? '').join('') ?? '';
    return text.split('\n').map((line) => (line ? [{ type: 'text', text: line }] : []));
  }
  return node.content?.flatMap(linesOf) ?? [];
}

const textNode = (type: string, content: JSONContent[], attrs?: JSONContent['attrs']) => ({
  type,
  ...(attrs && { attrs }),
  ...(content.length > 0 && { content }),
});

/** A list of another kind, its nesting kept. */
function relist(node: JSONContent, kind: keyof typeof LISTS): JSONContent {
  return {
    type: kind,
    content: (node.content ?? []).map((item) => ({
      type: LISTS[kind],
      ...(kind === 'taskList' && { attrs: { checked: item.attrs?.checked ?? false } }),
      content: (item.content ?? []).map((child) =>
        isList(child.type) ? relist(child, kind) : child,
      ),
    })),
  };
}

/** The blocks `node` becomes as `kind`. */
export function turned(node: JSONContent, kind: BlockKind): JSONContent[] {
  if (isList(kind) && isList(node.type)) return [relist(node, kind)];
  const lines = linesOf(node);
  switch (kind) {
    case 'paragraph':
      return lines.map((line) => textNode('paragraph', line));
    case 'heading1':
    case 'heading2':
    case 'heading3':
      return lines.map((line) => textNode('heading', line, { level: Number(kind.at(-1)) }));
    case 'quote':
      return [{ type: 'blockquote', content: lines.map((line) => textNode('paragraph', line)) }];
    case 'code': {
      const text = lines.map((line) => line.map((part) => part.text ?? '').join('')).join('\n');
      return [textNode('codeBlock', text ? [{ type: 'text', text }] : [])];
    }
    default:
      return [
        {
          type: kind,
          content: lines.map((line) => ({
            type: LISTS[kind],
            content: [textNode('paragraph', line)],
          })),
        },
      ];
  }
}

/** Where the block at `index` starts. */
export function blockStart(editor: Editor, index: number): number {
  let position = 0;
  for (let at = 0; at < index; at += 1) position += editor.state.doc.child(at).nodeSize;
  return position;
}

/** The block holding the selection's start; the title is none. */
export function caretBlock(editor: Editor): number {
  return Math.max(1, editor.state.selection.$from.index(0));
}

function rangeOf(editor: Editor, index: number) {
  const from = blockStart(editor, index);
  const node = editor.state.doc.child(index);
  return { from, to: from + node.nodeSize, node };
}

export function turnInto(editor: Editor, index: number, kind: BlockKind): void {
  const { from, to, node } = rangeOf(editor, index);
  oneStep(editor, () => {
    editor.commands.insertContentAt({ from, to }, turned(node.toJSON() as JSONContent, kind));
  });
}

/** Swaps the block with the one above (`-1`) or below (`1`). */
export function moveBlock(editor: Editor, index: number, by: -1 | 1): boolean {
  const other = index + by;
  if (other < 1 || other >= editor.state.doc.childCount) return false;
  const { from, to, node } = rangeOf(editor, index);
  const size = editor.state.doc.child(other).nodeSize;
  oneStep(editor, () => {
    const at = by < 0 ? from - size : from + size;
    const { tr } = editor.state;
    tr.delete(from, to).insert(at, node);
    tr.setSelection(TextSelection.near(tr.doc.resolve(at + 1)));
    editor.view.dispatch(tr.scrollIntoView());
  });
  return true;
}

export function duplicateBlock(editor: Editor, index: number): void {
  const { to, node } = rangeOf(editor, index);
  oneStep(editor, () => editor.view.dispatch(editor.state.tr.insert(to, node)));
}

export function removeBlock(editor: Editor, index: number): void {
  const { from, to } = rangeOf(editor, index);
  oneStep(editor, () => {
    const { tr, schema, doc } = editor.state;
    const paragraph = schema.nodes.paragraph;
    // A note keeps a line to write on.
    if (doc.childCount === 2 && paragraph) tr.replaceWith(from, to, paragraph.create());
    else tr.delete(from, to);
    editor.view.dispatch(tr);
  });
}

import { PageActionError, usePageAction } from '@ismou-workspace/app-react';
import type { NoteContent } from '@ismou-workspace/notes-contracts';
import {
  attachmentIdOf,
  noteContentFromMarkdown,
  noteToMarkdown,
  withTitle,
} from '@ismou-workspace/notes-contracts/editor';
import type { Editor, JSONContent } from '@tiptap/core';
import { z } from 'zod';
import { oneStep } from '../editor/history';
import { insertItems } from '../editor/list-editor';

/** The most an answer carries: page actions answer small values. */
const READ_MAX = 7000;

const ReadInput = z.object({});

const InsertInput = z.object({
  markdown: z.string().min(1).max(100_000).describe('What to write, as Markdown.'),
  where: z
    .enum(['cursor', 'selection'])
    .describe('`cursor`: at the caret. `selection`: in place of the selected text.'),
});

/** The selected words, and the blocks they are in as Markdown. */
export function readSelection(editor: Editor) {
  const { $from, $to, from, to } = editor.state.selection;
  const blocks = (editor.getJSON().content ?? []).slice($from.index(0), $to.index(0) + 1);
  const content = { type: 'doc', content: [{ type: 'title' }, ...blocks] } as NoteContent;
  return {
    text: editor.state.doc.textBetween(from, to, '\n').slice(0, READ_MAX),
    block: noteToMarkdown(withTitle(content, ''), () => '')
      .trim()
      .slice(0, READ_MAX),
  };
}

/** Pictures from elsewhere are left out: a note never loads from another place. */
function ownImagesOnly(blocks: readonly JSONContent[]): JSONContent[] {
  return blocks
    .filter((block) => block.type !== 'image' || attachmentIdOf(block.attrs?.src) !== undefined)
    .map((block) => (block.content ? { ...block, content: ownImagesOnly(block.content) } : block));
}

export function insertMarkdown(
  editor: Editor,
  { markdown, where }: z.output<typeof InsertInput>,
  list: boolean,
) {
  if (editor.isDestroyed || !editor.isEditable) {
    throw new PageActionError('The note can’t be written now.');
  }
  // Never into the title, which is one line of plain text.
  const start = editor.state.doc.child(0).nodeSize + 1;
  const { from, to } = editor.state.selection;
  const end = Math.max(to, start);
  const range = { from: where === 'selection' ? Math.max(from, start) : end, to: end };

  oneStep(editor, () => {
    if (list && markdown.trim().includes('\n')) {
      editor.chain().setTextSelection(range).deleteSelection().run();
      insertItems(editor, markdown.trim());
      return;
    }
    const blocks = ownImagesOnly(noteContentFromMarkdown(markdown, '').content.slice(1));
    const [first] = blocks;
    // One paragraph goes in the line; several blocks between the lines.
    const inline = blocks.length === 1 && first?.type === 'paragraph';
    editor
      .chain()
      .insertContentAt(range, inline ? (first.content ?? []) : blocks)
      .run();
  });
  return { written: true };
}

/** What Artemis does in an open note that only its page can: it knows where the caret is. */
export function useEditorPage(editor: Editor | null, list: boolean) {
  const open = () => {
    if (!editor || editor.isDestroyed) throw new PageActionError('The note is still opening.');
    return editor;
  };
  usePageAction({
    name: 'read_selection',
    description:
      'Reads what the person selected in the open note, and the block around it (at the caret when nothing is selected), as Markdown.',
    input: ReadInput,
    run: () => readSelection(open()),
  });
  usePageAction({
    name: 'insert_into_note',
    description:
      'Writes Markdown into the open note at the caret, or in place of the selection. The person’s undo takes it back.',
    input: InsertInput,
    run: (input) => insertMarkdown(open(), input, list),
  });
}

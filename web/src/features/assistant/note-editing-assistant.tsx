import {
  AssistantActionError,
  useAssistantAction,
  useAssistantContext,
} from '@ismou-workspace/app-react';
import { NOTE_TITLE_MAX, type NoteContent } from '@ismou-workspace/notes-contracts';
import {
  attachmentIdOf,
  noteContentFromMarkdown,
  noteToMarkdown,
} from '@ismou-workspace/notes-contracts/editor';
import type { Editor, JSONContent } from '@tiptap/core';
import { z } from 'zod';

/** The most of a note's Markdown an answer carries (the assistant's answers are small). */
const READ_LIMIT = 14_000;

const ReadNoteInput = z.object({});

const WriteNoteInput = z.object({
  markdown: z
    .string()
    .max(200_000)
    .describe(
      'The whole new text, as Markdown (GitHub flavour: headings, lists, `- [ ]` tasks, tables, quotes, code). Keep `![…](attachment:…)` images to keep them.',
    ),
  title: z
    .string()
    .max(NOTE_TITLE_MAX)
    .optional()
    .describe('A new title; the current one stays when left out.'),
});

const InsertIntoNoteInput = z.object({
  markdown: z.string().min(1).max(200_000).describe('What to add, as Markdown.'),
  at: z
    .enum(['end', 'start', 'selection'])
    .describe(
      '`end` after the text, `start` right under the title, `selection` in place of what the person selected (at the caret when nothing is).',
    ),
});

const RenameNoteInput = z.object({ title: z.string().trim().max(NOTE_TITLE_MAX) });

/** Images the note holds (`attachment:`): any other picture would load from elsewhere. */
function ownImagesOnly(blocks: readonly JSONContent[]): JSONContent[] {
  return blocks
    .filter((block) => block.type !== 'image' || attachmentIdOf(block.attrs?.src) !== undefined)
    .map((block) => (block.content ? { ...block, content: ownImagesOnly(block.content) } : block));
}

/** Markdown as the note's blocks (its first heading stays a heading). */
function blocksOf(markdown: string): JSONContent[] {
  const blocks = ownImagesOnly(noteContentFromMarkdown(markdown, '').content.slice(1));
  // An empty text parses as one empty paragraph: nothing to add.
  const [only] = blocks;
  return blocks.length === 1 && only?.type === 'paragraph' && !only.content?.length ? [] : blocks;
}

const markdownOf = (editor: Editor) => noteToMarkdown(editor.getJSON() as NoteContent);

/** What the person selected, as plain text (none for a caret). */
function selectionOf(editor: Editor): string {
  const { from, to } = editor.state.selection;
  return from === to ? '' : editor.state.doc.textBetween(from, to, '\n');
}

/**
 * Lets the platform's assistant read the open note whole, and say it can change it when the
 * person can.
 */
export function NoteReadingAssistant({ editor, writable }: { editor: Editor; writable: boolean }) {
  useAssistantContext({
    description: writable
      ? 'The person can edit this note: read it whole with `read_note`, then change it with `write_note`, `insert_into_note` or `rename_note`. The change shows at once to everyone editing it, and Ctrl/⌘ Z undoes it.'
      : 'The person can only read this note: `read_note` reads it whole.',
  });

  useAssistantAction({
    name: 'read_note',
    description:
      'Reads the open note whole, as Markdown (its title as the first heading), and what the person selected in it.',
    input: ReadNoteInput,
    run: () => {
      const markdown = markdownOf(editor);
      return {
        markdown: markdown.slice(0, READ_LIMIT),
        ...(markdown.length > READ_LIMIT ? { truncated: true } : {}),
        selection: selectionOf(editor).slice(0, 1_000),
      };
    },
  });

  return null;
}

/**
 * Lets the platform's assistant change the open note as the person would, in their editor: what
 * it writes reaches everyone editing the note live, and the person's undo takes it back.
 */
export function NoteWritingAssistant({ editor }: { editor: Editor }) {
  const editable = () => {
    if (editor.isDestroyed || !editor.isEditable) {
      throw new AssistantActionError('The note cannot be changed now.');
    }
  };

  useAssistantAction({
    name: 'write_note',
    description:
      'Replaces the whole text of the open note with Markdown (read it first with `read_note`, and send it back changed). Its title stays unless a new one is given.',
    input: WriteNoteInput,
    run: ({ markdown, title }) => {
      editable();
      const current = editor.getJSON() as NoteContent;
      const content = noteContentFromMarkdown(markdown, title ?? '');
      const body = ownImagesOnly(content.content.slice(1));
      const heading: JSONContent = (title === undefined
        ? current.content[0]
        : content.content[0]) ?? { type: 'title' };
      const blocks: JSONContent[] = body.length > 0 ? body : [{ type: 'paragraph' }];
      editor.commands.setContent(
        { type: 'doc', content: [heading, ...blocks] },
        { emitUpdate: true },
      );
      return { written: true };
    },
  });

  useAssistantAction({
    name: 'insert_into_note',
    description:
      'Adds Markdown to the open note: at its end, at its start, or in place of what the person selected.',
    input: InsertIntoNoteInput,
    run: ({ markdown, at }) => {
      editable();
      const blocks = blocksOf(markdown);
      if (blocks.length === 0) throw new AssistantActionError('Nothing to add.');
      const { doc, selection } = editor.state;
      const bodyStart = doc.child(0).nodeSize;
      const inTitle = selection.$from.parent.type.name === 'title';
      const range =
        at === 'end'
          ? doc.content.size
          : at === 'start' || inTitle
            ? bodyStart
            : { from: selection.from, to: selection.to };
      editor.chain().insertContentAt(range, blocks).scrollIntoView().run();
      return { inserted: true };
    },
  });

  useAssistantAction({
    name: 'rename_note',
    description: 'Gives the open note a new title.',
    input: RenameNoteInput,
    run: ({ title }) => {
      editable();
      const text = title.replace(/\s+/g, ' ');
      editor
        .chain()
        .command(({ tr, state }) => {
          const end = 1 + state.doc.child(0).content.size;
          if (text) tr.replaceWith(1, end, state.schema.text(text));
          else tr.delete(1, end);
          return true;
        })
        .run();
      return { renamed: title };
    },
  });

  return null;
}

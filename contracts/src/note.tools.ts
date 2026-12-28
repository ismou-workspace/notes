import type { ToolMessages } from '@ismou-workspace/contracts';
import { z } from 'zod';
import {
  NOTE_MARKDOWN_MAX,
  NOTE_TITLE_MAX,
  NoteColorSchema,
  NoteKindSchema,
  NoteTextUndoSchema,
} from './note-values.ts';

/*
 * The tools of `notes.note`. The note acted on (`ref`) is the call's own. Sharing is the core's,
 * and a picture goes in through the editor: no tool takes files.
 */

const title = z.string().trim().max(NOTE_TITLE_MAX);

export const NoteCreateToolSchema = z.object({
  kind: NoteKindSchema.default('page'),
  title: title.optional(),
  text: z
    .string()
    .max(NOTE_MARKDOWN_MAX)
    .optional()
    .describe('Markdown. For a list, one item per line.'),
});

export const NoteAppendToolSchema = z.object({ text: z.string().min(1).max(NOTE_MARKDOWN_MAX) });

export const NoteReplaceToolSchema = z.object({ text: z.string().max(NOTE_MARKDOWN_MAX) });

export const NoteRenameToolSchema = z.object({ title });

export const NoteTickToolSchema = z.object({
  items: z.array(z.string().min(1)).min(1).max(100).describe('The items’ texts, as read.'),
  checked: z.boolean().default(true),
});

export const NoteColorToolSchema = z.object({ color: NoteColorSchema.nullable() });

const labelNames = z
  .array(z.string().trim().min(1).max(60))
  .max(20)
  .describe('Labels by name. One that doesn’t exist is created.')
  .optional();

export const NoteOrganizeToolSchema = z.object({
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
  addLabels: labelNames,
  removeLabels: labelNames,
});

export const NoteRevertToolSchema = NoteTextUndoSchema;

/** `trash`, `restore` and `delete` say nothing more than what they act on. */
export const NoteNoInputToolSchema = z.object({});

export type NoteCreateTool = z.infer<typeof NoteCreateToolSchema>;
export type NoteAppendTool = z.infer<typeof NoteAppendToolSchema>;
export type NoteReplaceTool = z.infer<typeof NoteReplaceToolSchema>;
export type NoteRenameTool = z.infer<typeof NoteRenameToolSchema>;
export type NoteTickTool = z.infer<typeof NoteTickToolSchema>;
export type NoteColorTool = z.infer<typeof NoteColorToolSchema>;
export type NoteOrganizeTool = z.infer<typeof NoteOrganizeToolSchema>;

const namedNote = [{ field: 'title' }, { message: 'untitled' }];
const changed = { message: 'noteChange' };
const textChange = { shape: 'note', title: changed, excerpt: { field: 'text' } } as const;
const plainChange = { shape: 'record', title: changed } as const;
const onNote = { target: 'entity', permission: 'write', effect: 'change' } as const;

export const NOTE_TOOLS = {
  create: {
    description: 'Create a note (a page of text) or a list to tick.',
    input: NoteCreateToolSchema,
    target: 'none',
    permission: 'write',
    effect: 'change',
    preview: { shape: 'note', title: namedNote, excerpt: { field: 'text' } },
  },
  append: {
    ...onNote,
    description: 'Add text at the end of a note. On a list, each line becomes an item.',
    input: NoteAppendToolSchema,
    preview: textChange,
  },
  replace: {
    ...onNote,
    description: 'Replace the whole text under a note’s title. Read the note first.',
    input: NoteReplaceToolSchema,
    preview: textChange,
  },
  rename: {
    ...onNote,
    description: 'Change a note’s title.',
    input: NoteRenameToolSchema,
    preview: { shape: 'note', title: namedNote },
  },
  tick: {
    ...onNote,
    description: 'Tick or untick items of a list, by their text.',
    input: NoteTickToolSchema,
    preview: { shape: 'record', title: changed, subtitle: { field: 'items.0' } },
  },
  color: {
    ...onNote,
    description: 'Give a note a colour, or none. Everyone with access sees it.',
    input: NoteColorToolSchema,
    preview: { shape: 'note', title: changed, tint: { field: 'color' } },
  },
  organize: {
    ...onNote,
    permission: 'read',
    description: 'Pin, archive or label a note, for this account only.',
    input: NoteOrganizeToolSchema,
    preview: plainChange,
  },
  trash: {
    ...onNote,
    effect: 'trash',
    description: 'Move a note to the trash. Its owner only.',
    input: NoteNoInputToolSchema,
    preview: plainChange,
  },
  restore: {
    ...onNote,
    description: 'Take a note out of the trash.',
    input: NoteNoInputToolSchema,
    preview: plainChange,
  },
  revert: {
    ...onNote,
    description: 'Take back a change of text just made. Used by Undo.',
    input: NoteRevertToolSchema,
    preview: plainChange,
  },
  delete: {
    ...onNote,
    effect: 'destroy',
    description: 'Delete a note in the trash for good. Its owner only.',
    input: NoteNoInputToolSchema,
    preview: plainChange,
  },
} as const;

interface Words {
  tools: Record<keyof typeof NOTE_TOOLS, ToolMessages>;
  fields: Record<string, string>;
}

export const NOTE_TOOL_MESSAGES: Record<'en' | 'fr', Words> = {
  en: {
    tools: {
      create: { name: 'Create notes and lists', done: 'Created “{title}”' },
      append: { name: 'Add text to notes', done: 'Edited “{title}”' },
      replace: { name: 'Rewrite notes', done: 'Edited “{title}”' },
      rename: { name: 'Rename notes', done: 'Renamed “{title}”' },
      tick: { name: 'Tick items', done: 'Ticked items in “{title}”' },
      color: { name: 'Colour notes', done: 'Coloured “{title}”' },
      organize: { name: 'Pin, archive and label notes', done: 'Filed “{title}”' },
      trash: { name: 'Move notes to the trash', done: 'Moved “{title}” to Trash' },
      restore: { name: 'Restore notes', done: 'Restored “{title}”' },
      revert: { name: 'Take back a change', done: 'Took back a change to “{title}”' },
      delete: { name: 'Delete notes for good', done: 'Deleted “{title}”' },
    },
    fields: {
      title: 'Title',
      text: 'Text',
      kind: 'Kind',
      items: 'Items',
      checked: 'Ticked',
      color: 'Colour',
      pinned: 'Pinned',
      archived: 'Archived',
      addLabels: 'Labels added',
      removeLabels: 'Labels removed',
    },
  },
  fr: {
    tools: {
      create: { name: 'Créer des notes et des listes', done: '« {title} » créée' },
      append: { name: 'Ajouter du texte aux notes', done: '« {title} » modifiée' },
      replace: { name: 'Réécrire des notes', done: '« {title} » modifiée' },
      rename: { name: 'Renommer des notes', done: '« {title} » renommée' },
      tick: { name: 'Cocher des éléments', done: 'Éléments cochés dans « {title} »' },
      color: { name: 'Colorer des notes', done: '« {title} » colorée' },
      organize: { name: 'Épingler, archiver et étiqueter des notes', done: '« {title} » rangée' },
      trash: { name: 'Mettre des notes à la corbeille', done: '« {title} » mise à la corbeille' },
      restore: { name: 'Restaurer des notes', done: '« {title} » restaurée' },
      revert: { name: 'Annuler une modification', done: 'Modification de « {title} » annulée' },
      delete: { name: 'Supprimer des notes définitivement', done: '« {title} » supprimée' },
    },
    fields: {
      title: 'Titre',
      text: 'Texte',
      kind: 'Sorte',
      items: 'Éléments',
      checked: 'Coché',
      color: 'Couleur',
      pinned: 'Épinglée',
      archived: 'Archivée',
      addLabels: 'Étiquettes ajoutées',
      removeLabels: 'Étiquettes retirées',
    },
  },
};

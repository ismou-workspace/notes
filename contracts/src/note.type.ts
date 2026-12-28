import { defineEntityType } from '@ismou-workspace/contracts';
import { z } from 'zod';
import { NOTE_TOOL_MESSAGES, NOTE_TOOLS } from './note.tools.ts';
import {
  NOTE_MARKDOWN_MAX,
  NOTE_TITLE_MAX,
  NoteColorSchema,
  NoteKindSchema,
  NoteTextUndoSchema,
} from './note-values.ts';

export * from './note-values.ts';

/*
 * `notes.note`: a page of rich text (headings, lists, checklists, tables, images, highlights)
 * that several people edit at once. Its text lives at its provider, as a collaborative document;
 * the data below is what lists and cards show of it, kept up to date as it is edited. Its full
 * text is the `markdown` operation (a file: other apps attach a note as Markdown) or `content`
 * (the editor's document, as JSON).
 */

export const NOTE_TYPE_ID = 'notes.note';

/** A note's Markdown, as a file. */
export const NOTE_CONTENT_TYPE = 'text/markdown';

/** Largest image a note takes, before it is shrunk (2560 px at most, WebP). */
export const NOTE_IMAGE_MAX_BYTES = 20 * 1024 * 1024;
/** Longest side of a note's image, once stored. */
export const NOTE_IMAGE_MAX_SIDE = 2560;
/** A trashed note is deleted for good after this many days. */
export const NOTE_TRASH_DAYS = 30;

/** Who created a note, and through which app (its manifest id): kept for the note's life. */
export const NoteProvenanceSchema = z.object({
  accountId: z.string(),
  appId: z.string().min(1),
});

export type NoteProvenance = z.infer<typeof NoteProvenanceSchema>;

/** An image of a note: its id (`image?id=`) and size, in pixels. */
export const NoteImageSchema = z.object({
  id: z.string().min(1),
  width: z.int().positive(),
  height: z.int().positive(),
});

export type NoteImage = z.infer<typeof NoteImageSchema>;

/** Most items a card gets, and deepest item of a list (0 is the first level). */
export const NOTE_CARD_ITEMS = 6;
export const NOTE_ITEM_DEPTH_MAX = 2;

export const NoteItemSchema = z.object({
  /** Its place among every item of the list, depth first: what `items` takes. */
  index: z.int().min(0),
  text: z.string(),
  checked: z.boolean(),
  depth: z.int().min(0),
});

export type NoteItem = z.infer<typeof NoteItemSchema>;

/** How the account reading the note keeps it. Never the others' business. */
export const NoteMineSchema = z.object({
  pinned: z.boolean(),
  archived: z.boolean(),
  labelIds: z.array(z.uuidv4()),
});

export type NoteMine = z.infer<typeof NoteMineSchema>;

export const NoteSchema = z.object({
  kind: NoteKindSchema,
  /** Its first line; may be empty ("Untitled"). */
  title: z.string(),
  /** The start of its text, plain, on one line: search results, links. */
  excerpt: z.string(),
  /** A page's start as Markdown, images left out; empty for a list. */
  preview: z.string(),
  /** A list's first `NOTE_CARD_ITEMS` items; empty for a page. */
  items: z.array(NoteItemSchema).max(NOTE_CARD_ITEMS),
  color: NoteColorSchema.nullable(),
  /** The picture on top of the page, apart from its text. */
  cover: NoteImageSchema.nullable(),
  /** The first picture of the text. */
  image: NoteImageSchema.nullable(),
  words: z.int().min(0),
  /** Its checklist items, and how many are checked. */
  tasks: z.object({ total: z.int().min(0), done: z.int().min(0) }),
  /** Raised by each change of the text: an undo names the one it follows. */
  revision: z.int().min(1),
  /** In the trash since then: deleted for good `NOTE_TRASH_DAYS` later. */
  trashedAt: z.iso.datetime({ offset: true }).nullable(),
  createdBy: NoteProvenanceSchema,
  /** The account that changed it last. */
  updatedBy: z.string().nullable(),
  /** Its text as a file (`markdown`): always `text/markdown`. */
  contentType: z.literal(NOTE_CONTENT_TYPE),
  /** The size of that file, in bytes. */
  size: z.int().min(0),
  mine: NoteMineSchema,
});

export type Note = z.infer<typeof NoteSchema>;

// Input ----------------------------------------------------------------------------------------

/** A document of the editor (ProseMirror JSON): its provider checks it against the schema. */
export const NoteContentSchema = z.looseObject({
  type: z.literal('doc'),
  content: z.array(z.looseObject({ type: z.string() })).max(100_000),
});

export type NoteContent = z.infer<typeof NoteContentSchema>;

/**
 * Creating or changing a note (the body of `create` and `update`); what it leaves out stays.
 * Its text comes as `markdown` (replacing everything under the title) or as `content` (the whole
 * document, title included): one of them at most. `trashed` moves it to the trash and back.
 */
export const NoteInputSchema = z
  .object({
    /** Creation only: 400 on an update. `page` when left out. */
    kind: NoteKindSchema.optional(),
    title: z.string().trim().max(NOTE_TITLE_MAX).optional(),
    markdown: z.string().max(NOTE_MARKDOWN_MAX).optional(),
    content: NoteContentSchema.optional(),
    color: NoteColorSchema.nullable().optional(),
    /** Updates only: the id of an image added to this note, or `null` to remove the cover. */
    cover: z.string().min(1).nullable().optional(),
    trashed: z.boolean().optional(),
  })
  .refine((input) => input.markdown === undefined || input.content === undefined, {
    message: 'Send the text as `markdown` or as `content`, not both.',
  });

export type NoteInput = z.input<typeof NoteInputSchema>;
export type ParsedNoteInput = z.output<typeof NoteInputSchema>;

export const NOTE_LIST_LIMIT_MAX = 100;

export const NoteListParamsSchema = z.object({
  /** Every word must be in the title or the text; case and accents don't count. */
  search: z.string().trim().max(200).optional(),
  /** `true` lists the trash only; left out, the trash is left out. */
  trashed: z.enum(['true', 'false']).optional(),
  kind: NoteKindSchema.optional(),
  limit: z.coerce.number().int().min(1).max(NOTE_LIST_LIMIT_MAX).optional(),
});

export type NoteListParams = z.input<typeof NoteListParamsSchema>;

/** What Artemis is told the list takes besides words and a limit. */
const AssistantListParamsSchema = z.object({
  trashed: z.literal('true').optional().describe('The notes in the trash, only.'),
  kind: NoteKindSchema.optional().describe('Pages only, or lists only.'),
});

export const NoteTextChangeSchema = z.object({
  /** `null` when nothing changed. */
  undo: NoteTextUndoSchema.nullable(),
});

export type NoteTextChange = z.infer<typeof NoteTextChangeSchema>;

/** POST `items`: a list (or the ticks of a page) changed without opening it. */
export const NoteItemsChangeSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('check'),
    checked: z.boolean(),
    /** `text` is what the person saw: the server refuses to tick another item. */
    items: z
      .array(z.object({ index: z.int().min(0), text: z.string() }))
      .min(1)
      .max(1000),
  }),
  z.object({ action: z.literal('completed-last') }),
  z.object({ action: z.literal('uncheck-all') }),
  z.object({ action: z.literal('remove-completed') }),
]);

export type NoteItemsChange = z.infer<typeof NoteItemsChangeSchema>;

// Operations -----------------------------------------------------------------------------------

/** The note's own operations, and what they take and answer. */
export const NOTE_OPERATIONS = {
  /** GET → its text as Markdown (`text/markdown`, a file named after its title). */
  markdown: 'markdown',
  /** GET → `NoteContent`: the whole document, as the editor holds it. */
  content: 'content',
  /** POST multipart (`file`: a PNG, JPEG or WebP) → `NoteImage`: an image it may show. */
  images: 'images',
  /** GET `?id=` → the image's bytes (WebP). */
  image: 'image',
  /** GET → `NoteVersionList`: the snapshots kept as it was edited, newest first. */
  versions: 'versions',
  /** GET `?id=` → `NoteVersion`: one snapshot, with its document. */
  version: 'version',
  /** POST `NoteVersionRestore` → `NoteTextChange`: the note's text becomes that snapshot's. */
  restoreVersion: 'restore-version',
  /** POST `NoteItemsChange` → `NoteTextChange`. */
  items: 'items',
} as const;

export const NoteVersionSummarySchema = z.object({
  id: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
  /** The account whose editing it saved; `null` for a change of the platform. */
  createdBy: z.string().nullable(),
  title: z.string(),
  words: z.int().min(0),
});

export type NoteVersionSummary = z.infer<typeof NoteVersionSummarySchema>;

export const NoteVersionListSchema = z.object({ versions: z.array(NoteVersionSummarySchema) });
export type NoteVersionList = z.infer<typeof NoteVersionListSchema>;

export const NoteVersionSchema = NoteVersionSummarySchema.extend({ content: NoteContentSchema });
export type NoteVersion = z.infer<typeof NoteVersionSchema>;

export const NoteVersionRestoreSchema = z.object({
  id: z.string().min(1),
  /** With it, this is an undo: 409 when the text changed since. */
  revision: z.int().min(1).optional(),
});
export type NoteVersionRestore = z.infer<typeof NoteVersionRestoreSchema>;

export const noteType = defineEntityType({
  id: NOTE_TYPE_ID,
  version: 1,
  parent: null,
  titleFields: ['title'],
  data: NoteSchema,
  permissions: { read: null, write: 'read', share: 'write' },
  operations: {
    list: 'read',
    read: 'read',
    create: 'write',
    update: 'write',
    delete: 'write',
    [NOTE_OPERATIONS.markdown]: 'read',
    [NOTE_OPERATIONS.content]: 'read',
    [NOTE_OPERATIONS.images]: 'write',
    [NOTE_OPERATIONS.image]: 'read',
    [NOTE_OPERATIONS.versions]: 'read',
    [NOTE_OPERATIONS.version]: 'read',
    [NOTE_OPERATIONS.restoreVersion]: 'write',
    [NOTE_OPERATIONS.items]: 'write',
  },
  searchable: true,
  listParams: AssistantListParamsSchema,
  view: {
    shape: 'note',
    title: [{ field: 'title' }, { message: 'untitled' }],
    excerpt: { field: 'excerpt' },
    tint: { field: 'color' },
  },
  tools: NOTE_TOOLS,
  // A note is a Markdown file to the apps reading files (an assistant attaching it).
  file: {
    operation: NOTE_OPERATIONS.markdown,
    nameField: 'title',
    contentTypeField: 'contentType',
    sizeField: 'size',
  },
  messages: {
    en: {
      name: 'Note',
      plural: 'Notes',
      permissions: {
        read: { label: 'View notes', description: 'Read notes and their images and history.' },
        write: {
          label: 'Edit notes',
          description: 'Create, edit and trash notes, tick their items, and add images to them.',
        },
        share: { label: 'Share notes', description: 'Share notes with other people.' },
      },
      operations: {
        list: 'List notes',
        read: 'View a note',
        create: 'Create notes',
        update: 'Edit notes',
        delete: 'Delete notes',
        markdown: 'Read a note as Markdown',
        content: 'Read a note’s document',
        images: 'Add images',
        image: 'View images',
        versions: 'View the history',
        version: 'View an earlier version',
        'restore-version': 'Restore an earlier version',
        items: 'Tick items',
      },
      texts: { untitled: 'Untitled', noteChange: 'Change to a note' },
      tools: NOTE_TOOL_MESSAGES.en.tools,
      fields: NOTE_TOOL_MESSAGES.en.fields,
    },
    fr: {
      name: 'Note',
      plural: 'Notes',
      permissions: {
        read: {
          label: 'Voir les notes',
          description: 'Lire les notes, leurs images et leur historique.',
        },
        write: {
          label: 'Modifier les notes',
          description:
            'Créer, modifier et mettre à la corbeille des notes, cocher leurs éléments et y ajouter des images.',
        },
        share: {
          label: 'Partager les notes',
          description: "Partager des notes avec d'autres personnes.",
        },
      },
      operations: {
        list: 'Lister les notes',
        read: 'Voir une note',
        create: 'Créer des notes',
        update: 'Modifier des notes',
        delete: 'Supprimer des notes',
        markdown: 'Lire une note en Markdown',
        content: 'Lire le document d’une note',
        images: 'Ajouter des images',
        image: 'Voir les images',
        versions: 'Voir l’historique',
        version: 'Voir une version précédente',
        'restore-version': 'Restaurer une version précédente',
        items: 'Cocher des éléments',
      },
      texts: { untitled: 'Sans titre', noteChange: 'Modification d’une note' },
      tools: NOTE_TOOL_MESSAGES.fr.tools,
      fields: NOTE_TOOL_MESSAGES.fr.fields,
    },
  },
});

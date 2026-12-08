import { defineEntityType } from '@ismou-workspace/contracts';
import { z } from 'zod';

/*
 * `notes.note`: a page of rich text (headings, lists, checklists, tables, images, highlights)
 * that several people edit at once. Its text lives at its provider, as a collaborative document;
 * the data below is what lists and cards show of it, kept up to date as it is edited. Its full
 * text is the `markdown` operation (a file: other apps attach a note as Markdown) or `content`
 * (the editor's document, as JSON).
 */

export const NOTE_TYPE_ID = 'notes.note';

/** The colours a note can take: the palette of the design system. */
export const NOTE_COLORS = [
  'blue',
  'cyan',
  'green',
  'violet',
  'pink',
  'yellow',
  'orange',
  'red',
] as const;
export const NoteColorSchema = z.enum(NOTE_COLORS);
export type NoteColor = z.infer<typeof NoteColorSchema>;

/** A note's Markdown, as a file. */
export const NOTE_CONTENT_TYPE = 'text/markdown';

/** Longest title, in characters. */
export const NOTE_TITLE_MAX = 300;
/** Largest Markdown a client may send to create or replace a note's text. */
export const NOTE_MARKDOWN_MAX = 1024 * 1024;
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

export const NoteSchema = z.object({
  /** Its first line; may be empty ("Untitled"). */
  title: z.string(),
  /** The start of its text, plain, on one line: search results, links. */
  excerpt: z.string(),
  /** The start of its text, as Markdown (images left out): what a card shows. */
  preview: z.string(),
  color: NoteColorSchema.nullable(),
  /** Its first image: a card's cover. */
  image: NoteImageSchema.nullable(),
  words: z.int().min(0),
  /** Its checklist items, and how many are checked. */
  tasks: z.object({ total: z.int().min(0), done: z.int().min(0) }),
  /** In the trash since then: deleted for good `NOTE_TRASH_DAYS` later. */
  trashedAt: z.iso.datetime({ offset: true }).nullable(),
  createdBy: NoteProvenanceSchema,
  /** The account that changed it last. */
  updatedBy: z.string().nullable(),
  /** Its text as a file (`markdown`): always `text/markdown`. */
  contentType: z.literal(NOTE_CONTENT_TYPE),
  /** The size of that file, in bytes. */
  size: z.int().min(0),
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
    title: z.string().trim().max(NOTE_TITLE_MAX).optional(),
    markdown: z.string().max(NOTE_MARKDOWN_MAX).optional(),
    content: NoteContentSchema.optional(),
    color: NoteColorSchema.nullable().optional(),
    trashed: z.boolean().optional(),
  })
  .refine((input) => input.markdown === undefined || input.content === undefined, {
    message: 'Send the text as `markdown` or as `content`, not both.',
  });

export type NoteInput = z.input<typeof NoteInputSchema>;
export type ParsedNoteInput = z.output<typeof NoteInputSchema>;

/**
 * `search`: matches the title and text, case-insensitively. `trashed`: `true` lists the trash
 * only; left out, the trash is left out.
 */
export const NoteListParamsSchema = z.object({
  search: z.string().trim().max(200).optional(),
  trashed: z.enum(['true', 'false']).optional(),
});

export type NoteListParams = z.input<typeof NoteListParamsSchema>;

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
  /** POST `NoteVersionRestore` → 204: the note's text becomes that snapshot's. */
  restoreVersion: 'restore-version',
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

export const NoteVersionRestoreSchema = z.object({ id: z.string().min(1) });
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
  },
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
          description: 'Create, edit, trash and delete notes, and add images to them.',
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
      },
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
            'Créer, modifier, mettre à la corbeille et supprimer des notes, et y ajouter des images.',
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
      },
    },
  },
});

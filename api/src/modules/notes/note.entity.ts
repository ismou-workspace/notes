import { randomUUID } from 'node:crypto';
import type { NoteColor, NoteContent, NoteItem, NoteKind } from '@ismou-workspace/notes-contracts';
import { blob, index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * The notes the notes app provides (`notes.note`), each its owner's. Its text is a Yjs document
 * (`state`), which collaborative editors change; `content` and everything after it follow from
 * it at each save, for lists, cards, searches and Markdown.
 */
export const notes = sqliteTable(
  'notes',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    /** Account id (OIDC `sub`) of the owner: the only account the provider answers for. */
    ownerId: text().notNull(),
    kind: text().$type<NoteKind>().notNull().default('page'),
    /** The Yjs document, as one update. */
    state: blob({ mode: 'buffer' }).$type<Buffer>().notNull(),
    /** The same document as ProseMirror JSON. */
    content: text({ mode: 'json' }).$type<NoteContent>().notNull(),
    title: text().notNull(),
    excerpt: text().notNull(),
    preview: text().notNull(),
    /** A list's first items, for its card. */
    items: text({ mode: 'json' }).$type<NoteItem[]>().notNull().default([]),
    /** Title and text, folded (`foldText`): what a search matches. */
    searchText: text().notNull(),
    /** Which `foldText` made `searchText`: an older one is made again (maintenance). */
    searchVersion: integer().notNull().default(0),
    color: text().$type<NoteColor>(),
    imageId: text(),
    imageWidth: integer(),
    imageHeight: integer(),
    /** An id of `noteImages`: no foreign key, the image goes with its note. */
    coverImageId: text(),
    words: integer().notNull(),
    /** Raised by each save that changes the text. */
    revision: integer().notNull().default(1),
    tasksTotal: integer().notNull(),
    tasksDone: integer().notNull(),
    /** Bytes of its Markdown. */
    size: integer().notNull(),
    trashedAt: integer({ mode: 'timestamp_ms' }),
    /** Account id of who created the note (the owner, or someone it is shared with). */
    createdByAccountId: text().notNull(),
    /** Manifest id of the app the note was created through. */
    createdByAppId: text().notNull(),
    /** Account id of who changed it last. */
    updatedBy: text(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [
    index('notes_owner_id_index').on(table.ownerId, table.updatedAt),
    index('notes_trashed_at_index').on(table.trashedAt),
  ],
);

/**
 * The images added to a note: private files of the app on the core storage. One no longer in
 * the note is `orphanedAt`, and deleted once it stayed so long enough and no version shows it.
 */
export const noteImages = sqliteTable(
  'note_images',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    ownerId: text().notNull(),
    noteId: text()
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    /** Its file on the core storage. */
    fileId: text().notNull(),
    width: integer().notNull(),
    height: integer().notNull(),
    size: integer().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    orphanedAt: integer({ mode: 'timestamp_ms' }),
  },
  (table) => [
    index('note_images_note_index').on(table.noteId),
    index('note_images_orphaned_at_index').on(table.orphanedAt),
  ],
);

/**
 * Snapshots of a note as it was edited: the latest one follows the note while it is younger
 * than a window, after which the next change starts another.
 */
export const noteVersions = sqliteTable(
  'note_versions',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    noteId: text()
      .notNull()
      .references(() => notes.id, { onDelete: 'cascade' }),
    content: text({ mode: 'json' }).$type<NoteContent>().notNull(),
    title: text().notNull(),
    words: integer().notNull(),
    /** The account whose editing it holds; `null` for the platform's. */
    createdBy: text(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
    /** Last changed: a version younger than the window keeps following the note. */
    updatedAt: integer({ mode: 'timestamp_ms' }).notNull(),
    /** No longer following the note (its editors left, or it was replaced): kept as it is. */
    sealed: integer({ mode: 'boolean' }).notNull().default(false),
  },
  (table) => [index('note_versions_note_index').on(table.noteId, table.createdAt)],
);

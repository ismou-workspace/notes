import { randomUUID } from 'node:crypto';
import type { LabelColor } from '@ismou-workspace/notes-contracts/api';
import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** The notes app's labels: each account's own, never shared. */
export const labels = sqliteTable(
  'labels',
  {
    id: text()
      .primaryKey()
      .$defaultFn(() => randomUUID()),
    /** Account id (OIDC `sub`) of the account the label is for. */
    accountId: text().notNull(),
    name: text().notNull(),
    color: text().$type<LabelColor>().notNull(),
    createdAt: integer({ mode: 'timestamp_ms' }).notNull(),
  },
  (table) => [index('labels_account_id_index').on(table.accountId)],
);

/**
 * Where an account keeps a note (of any owner): pinned, archived. Kept by reference: a note
 * gone is simply not shown, and its place dropped when the app learns it is gone.
 */
export const notePlaces = sqliteTable(
  'note_places',
  {
    accountId: text().notNull(),
    ownerId: text().notNull(),
    noteId: text().notNull(),
    pinned: integer({ mode: 'boolean' }).notNull().default(false),
    archived: integer({ mode: 'boolean' }).notNull().default(false),
  },
  (table) => [
    primaryKey({ columns: [table.accountId, table.ownerId, table.noteId] }),
    index('note_places_note_index').on(table.ownerId, table.noteId),
  ],
);

/** The labels an account put on a note. */
export const notePlaceLabels = sqliteTable(
  'note_place_labels',
  {
    labelId: text()
      .notNull()
      .references(() => labels.id, { onDelete: 'cascade' }),
    ownerId: text().notNull(),
    noteId: text().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.labelId, table.ownerId, table.noteId] }),
    index('note_place_labels_note_index').on(table.ownerId, table.noteId),
  ],
);

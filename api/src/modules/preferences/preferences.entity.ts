import type { NoteKind } from '@ismou-workspace/notes-contracts';
import type { NotePreferences } from '@ismou-workspace/notes-contracts/api';
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** How each account likes its notes, for all of them; no row means the defaults. */
export const notePreferences = sqliteTable('note_preferences', {
  accountId: text().primaryKey(),
  newNoteKind: text().$type<NoteKind>().notNull().default('page'),
  offline: integer({ mode: 'boolean' }).notNull().default(true),
  spellcheck: integer({ mode: 'boolean' }).notNull().default(true),
  layout: text().$type<NotePreferences['layout']>().notNull().default('grid'),
  sort: text().$type<NotePreferences['sort']>().notNull().default('recent'),
});

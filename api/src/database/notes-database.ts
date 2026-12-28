import { type Database, openDatabase } from '@ismou-workspace/server-kit';
import type { NotesConfig } from '../notes.config';
import * as schema from './schema';

export type NotesDatabase = Database<typeof schema>;

/** Opens the notes database and applies pending migrations. */
export function openNotesDatabase(config: Pick<NotesConfig, 'databasePath' | 'migrationsFolder'>) {
  return openDatabase({
    path: config.databasePath,
    schema,
    migrationsFolder: config.migrationsFolder,
  });
}

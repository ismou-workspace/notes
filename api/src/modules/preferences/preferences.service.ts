import type { CoreChangesClient } from '@ismou-workspace/app-server';
import { NOTES_TOPICS, type NotePreferences } from '@ismou-workspace/notes-contracts/api';
import { eq } from 'drizzle-orm';
import type { NotesDatabase } from '../../database/notes-database';
import { notePreferences } from './preferences.entity';

const DEFAULTS: NotePreferences = {
  newNoteKind: 'page',
  offline: true,
  spellcheck: true,
  layout: 'grid',
  sort: 'recent',
};

export interface PreferencesServiceOptions {
  database: NotesDatabase;
  /** Reports whose preferences changed, for live updates (fire and forget). */
  changes?: Pick<CoreChangesClient, 'topic'>;
}

export function createPreferencesService({ database, changes }: PreferencesServiceOptions) {
  function get(accountId: string): NotePreferences {
    const row = database
      .select()
      .from(notePreferences)
      .where(eq(notePreferences.accountId, accountId))
      .get();
    if (!row) return DEFAULTS;
    const { accountId: _, ...preferences } = row;
    return preferences;
  }

  return {
    get,

    /** What the fields hold changes, the rest stays. */
    update(accountId: string, fields: Partial<NotePreferences>): NotePreferences {
      const next = { ...get(accountId), ...fields };
      database
        .insert(notePreferences)
        .values({ accountId, ...next })
        .onConflictDoUpdate({ target: notePreferences.accountId, set: next })
        .run();
      void changes?.topic(accountId, NOTES_TOPICS.preferences);
      return next;
    },

    deleteForAccount(accountId: string): void {
      database.delete(notePreferences).where(eq(notePreferences.accountId, accountId)).run();
    },
  };
}

export type PreferencesService = ReturnType<typeof createPreferencesService>;

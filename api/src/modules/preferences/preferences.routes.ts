import type { RequirePermissions } from '@ismou-workspace/app-server';
import { typePermission } from '@ismou-workspace/contracts';
import { NOTE_TYPE_ID } from '@ismou-workspace/notes-contracts';
import {
  NOTES_API_PATHS,
  NoteDisplayInputSchema,
  type NotePreferences,
} from '@ismou-workspace/notes-contracts/api';
import { validate } from '@ismou-workspace/server-kit';
import { Hono } from 'hono';
import type { PreferencesService } from './preferences.service';

/** The session account's preferences; its web client changes the Display choices only. */
export function createPreferencesRoutes({
  preferencesService: service,
  requirePermissions,
}: {
  preferencesService: PreferencesService;
  requirePermissions: RequirePermissions;
}) {
  const readNotes = requirePermissions(typePermission(NOTE_TYPE_ID, 'read'));

  return new Hono()
    .get(NOTES_API_PATHS.preferences, readNotes, (context) => {
      const preferences = service.get(context.get('current').account.id);
      return context.json(preferences satisfies NotePreferences);
    })
    .patch(
      NOTES_API_PATHS.preferences,
      readNotes,
      validate('json', NoteDisplayInputSchema),
      (context) => {
        const preferences = service.update(
          context.get('current').account.id,
          context.req.valid('json'),
        );
        return context.json(preferences satisfies NotePreferences);
      },
    );
}

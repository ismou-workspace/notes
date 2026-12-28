import type { RequirePermissions } from '@ismou-workspace/app-server';
import { typePermission } from '@ismou-workspace/contracts';
import { NOTE_TYPE_ID } from '@ismou-workspace/notes-contracts';
import { NOTES_API_PATHS, type TrashEmptied } from '@ismou-workspace/notes-contracts/api';
import { Hono } from 'hono';
import type { NoteService } from './note.service';

/** What the web client asks of notes outside the core: its account's trash, emptied. */
export function createNoteRoutes({
  noteService,
  requirePermissions,
}: {
  noteService: Pick<NoteService, 'emptyTrashOf'>;
  requirePermissions: RequirePermissions;
}) {
  return new Hono().delete(
    NOTES_API_PATHS.trash,
    requirePermissions(typePermission(NOTE_TYPE_ID, 'write')),
    async (context) => {
      const { items } = await noteService.emptyTrashOf(context.get('current').account.id);
      return context.json({ deleted: items } satisfies TrashEmptied);
    },
  );
}

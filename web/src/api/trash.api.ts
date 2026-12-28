import { NOTES_API_PATHS, TrashEmptiedSchema } from '@ismou-workspace/notes-contracts/api';
import { fetchJson } from '@ismou-workspace/web-kit';

/** Deletes for good the account's own notes in the trash. */
export function emptyTrash() {
  return fetchJson(NOTES_API_PATHS.trash, TrashEmptiedSchema, { method: 'DELETE' });
}

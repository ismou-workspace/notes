import {
  NOTES_API_PATHS,
  type NoteDisplayInput,
  NotePreferencesSchema,
} from '@ismou-workspace/notes-contracts/api';
import { fetchJson } from '@ismou-workspace/web-kit';

export function fetchPreferences(signal?: AbortSignal) {
  return fetchJson(NOTES_API_PATHS.preferences, NotePreferencesSchema, { signal });
}

export function updateDisplay(input: NoteDisplayInput) {
  return fetchJson(NOTES_API_PATHS.preferences, NotePreferencesSchema, {
    method: 'PATCH',
    body: input,
  });
}

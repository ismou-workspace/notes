import { fillPath } from '@ismou-workspace/contracts';
import {
  type LabelInput,
  LabelSchema,
  NOTES_API_PATHS,
  NoteOrganizationSchema,
  type NotePlaceInput,
  NotePlaceSchema,
} from '@ismou-workspace/notes-contracts/api';
import { fetchJson, fetchNoContent } from '@ismou-workspace/web-kit';

/* The notes app's own API: how the account arranges notes. Notes go through the core. */

export function fetchOrganization(signal?: AbortSignal) {
  return fetchJson(NOTES_API_PATHS.organization, NoteOrganizationSchema, { signal });
}

export function createLabel(input: LabelInput) {
  return fetchJson(NOTES_API_PATHS.labels, LabelSchema, { method: 'POST', body: input });
}

export function updateLabel(labelId: string, input: LabelInput) {
  return fetchJson(fillPath(NOTES_API_PATHS.label, { labelId }), LabelSchema, {
    method: 'PATCH',
    body: input,
  });
}

export function deleteLabel(labelId: string) {
  return fetchNoContent(fillPath(NOTES_API_PATHS.label, { labelId }), { method: 'DELETE' });
}

/** Pins, archives or labels one note. */
export function setPlace(input: NotePlaceInput) {
  return fetchJson(NOTES_API_PATHS.place, NotePlaceSchema, { method: 'PUT', body: input });
}

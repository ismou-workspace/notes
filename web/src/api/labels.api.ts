import { fillPath } from '@ismou-workspace/contracts';
import {
  type LabelDeletion,
  LabelDeletionSchema,
  type LabelFields,
  LabelListSchema,
  LabelSchema,
  NOTES_API_PATHS,
} from '@ismou-workspace/notes-contracts/api';
import { fetchJson } from '@ismou-workspace/web-kit';

/* The notes app's own labels. Notes themselves go through the core. */

export function fetchLabels(signal?: AbortSignal) {
  return fetchJson(NOTES_API_PATHS.labels, LabelListSchema, { signal });
}

export function createLabel(input: LabelFields) {
  return fetchJson(NOTES_API_PATHS.labels, LabelSchema, { method: 'POST', body: input });
}

export function updateLabel(labelId: string, input: Pick<LabelFields, 'name' | 'color'>) {
  return fetchJson(fillPath(NOTES_API_PATHS.label, { labelId }), LabelSchema, {
    method: 'PATCH',
    body: input,
  });
}

/** Answers the notes that had it. */
export function deleteLabel(labelId: string): Promise<LabelDeletion> {
  return fetchJson(fillPath(NOTES_API_PATHS.label, { labelId }), LabelDeletionSchema, {
    method: 'DELETE',
  });
}

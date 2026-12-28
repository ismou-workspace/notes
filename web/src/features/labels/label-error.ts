import { LABEL_NAME_MAX, LABELS_MAX } from '@ismou-workspace/notes-contracts/api';
import { ApiError } from '@ismou-workspace/web-kit';
import type { useMessages } from '../../translations';

type Messages = ReturnType<typeof useMessages>;

/** What is wrong with a name before it is sent. */
export function nameError(t: Messages, name: string, count: number, adding: boolean) {
  if (!name) return t.labels.needName;
  if (name.length > LABEL_NAME_MAX) return t.labels.tooLong;
  if (adding && count >= LABELS_MAX) return t.labels.tooMany;
  return undefined;
}

/** What the server refused it for. */
export const refusalError = (t: Messages, error: unknown) =>
  error instanceof ApiError && error.status === 409 ? t.labels.used : t.notes.notSaved;

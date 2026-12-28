import { invalidateEntities, useUndoable } from '@ismou-workspace/app-react';
import { NOTE_TYPE_ID } from '@ismou-workspace/notes-contracts';
import type { Label, LabelColor } from '@ismou-workspace/notes-contracts/api';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { createLabel, deleteLabel, updateLabel } from '../../api/labels.api';
import { putPlaces } from '../../api/places.api';
import { useMessages } from '../../translations';
import { memberOf, type NoteEntity } from '../notes/note-entity';
import { LABELS_KEY } from './use-labels';

/** What filing changes: labels put on every note, taken off every note, and one to make. */
export interface Filing {
  add: readonly string[];
  remove: readonly string[];
  create?: string | undefined;
}

export const NEW_LABEL_COLOR: LabelColor = 'lilac';

const sameSet = (a: readonly string[], b: readonly string[]) =>
  a.length === b.length && a.every((one) => b.includes(one));

/** Changes to labels, each said in a toast and undone by the inverse call. */
export function useLabelActions() {
  const t = useMessages();
  const { done } = useUndoable();
  const queryClient = useQueryClient();

  return useMemo(() => {
    const refresh = () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: LABELS_KEY }),
        invalidateEntities(queryClient, NOTE_TYPE_ID),
      ]);
    const said = (message: string, undo: () => Promise<unknown>) =>
      done({ message, undo: () => undo().then(refresh) });

    /** Throws what the server refused: the dialog says it under its field. */
    const create = async (name: string, color: LabelColor) => {
      const label = await createLabel({ name, color });
      await refresh();
      said(t.labels.created(name), () => deleteLabel(label.id));
    };

    const change = async (label: Label, name: string, color: LabelColor) => {
      await updateLabel(label.id, { name, color });
      await refresh();
      said(t.labels.updated, () => updateLabel(label.id, { name: label.name, color: label.color }));
    };

    const remove = async (label: Label) => {
      if (!navigator.onLine) {
        done({ message: t.notes.offline });
        return false;
      }
      try {
        const { notes } = await deleteLabel(label.id);
        await refresh();
        said(t.labels.deleted(label.name), () =>
          createLabel({ name: label.name, color: label.color, notes }),
        );
        return true;
      } catch {
        done({ message: t.notes.notSaved });
        return false;
      }
    };

    /** Throws when the new label is refused, before anything moved. */
    const file = async (notes: readonly NoteEntity[], { add, remove, create }: Filing) => {
      const made = create
        ? await createLabel({ name: create, color: NEW_LABEL_COLOR, notes: notes.map(memberOf) })
        : undefined;
      const changes = notes.flatMap((note) => {
        const former = note.data.mine.labelIds;
        const next = [...new Set([...former.filter((id) => !remove.includes(id)), ...add])];
        return sameSet(former, next) ? [] : [{ note, former, next }];
      });
      // The new label's notes have it already: the batch must not take it off.
      const extra = made ? [made.id] : [];
      try {
        if (changes.length > 0) {
          await putPlaces(
            changes.map(({ note, next }) => ({
              ...memberOf(note),
              labelIds: [...next, ...extra],
            })),
          );
        }
      } catch {
        await refresh();
        done({ message: t.notes.notSaved });
        return;
      }
      await refresh();
      if (changes.length === 0 && !made) return;
      said(t.toasts.labelsUpdated, async () => {
        if (changes.length > 0) {
          await putPlaces(
            changes.map(({ note, former }) => ({ ...memberOf(note), labelIds: [...former] })),
          );
        }
        if (made) await deleteLabel(made.id);
      });
    };

    return { create, change, remove, file };
  }, [t, done, queryClient]);
}

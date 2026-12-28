import {
  callEntityOperationJson,
  entityQueryKeys,
  entityTarget,
  invalidateEntities,
  useUndoable,
} from '@ismou-workspace/app-react';
import type { EntityList } from '@ismou-workspace/contracts';
import {
  NOTE_OPERATIONS,
  NOTE_TYPE_ID,
  type Note,
  type NoteItem,
  NoteTextChangeSchema,
} from '@ismou-workspace/notes-contracts';
import { ApiError } from '@ismou-workspace/web-kit';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useMessages } from '../../translations';
import { type NoteEntity, noteKey } from './note-entity';

/** The note with one item ticked or not, as the card shows it. */
function ticked(note: NoteEntity, item: NoteItem, checked: boolean): NoteEntity {
  return {
    ...note,
    data: {
      ...note.data,
      items: note.data.items.map((one) => (one.index === item.index ? { ...one, checked } : one)),
      tasks: { ...note.data.tasks, done: note.data.tasks.done + (checked ? 1 : -1) },
    },
  };
}

/** Ticks an item from a card, at once, the note unopened. */
export function useTickItem() {
  const queryClient = useQueryClient();
  const { done } = useUndoable();
  const t = useMessages();

  return useCallback(
    async (note: NoteEntity, item: NoteItem, checked: boolean) => {
      if (!navigator.onLine) return done({ message: t.notes.offline });
      const patch = (value: boolean) =>
        queryClient.setQueriesData<EntityList<Note>>(
          { queryKey: entityQueryKeys.lists(NOTE_TYPE_ID) },
          (list) =>
            list && {
              ...list,
              entities: list.entities.map((one) =>
                noteKey(one) === noteKey(note) ? ticked(one, item, value) : one,
              ),
            },
        );
      patch(checked);
      try {
        await callEntityOperationJson(
          entityTarget(note),
          NOTE_OPERATIONS.items,
          NoteTextChangeSchema,
          { body: { action: 'check', checked, items: [{ index: item.index, text: item.text }] } },
        );
      } catch (error) {
        patch(!checked);
        const changed = error instanceof ApiError && error.status === 409;
        done({ message: changed ? t.notes.listChanged : t.notes.notSaved });
      }
      await invalidateEntities(queryClient, NOTE_TYPE_ID);
    },
    [queryClient, done, t],
  );
}

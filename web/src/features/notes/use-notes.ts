import {
  createEntity,
  deleteEntity,
  entityTarget,
  invalidateEntities,
  updateEntity,
  useAppSession,
  useEntities,
} from '@ismou-workspace/app-react';
import { NOTE_TYPE_ID, type NoteInput, NoteSchema } from '@ismou-workspace/notes-contracts';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { NoteEntity } from './note-entity';

/**
 * The notes the account reaches: this app's (live editing is this app's own), its own and those
 * shared with it, the most recently changed first. `trashed`: the trash instead.
 */
export function useNotes({ trashed = false }: { trashed?: boolean } = {}) {
  const { appId } = useAppSession();
  return useEntities(
    NOTE_TYPE_ID,
    NoteSchema,
    { filter: { only: [appId] }, params: trashed ? { trashed: 'true' } : {} },
    { keepPrevious: true },
  );
}

/** Finds a note among those listed. */
export function findNote(
  notes: readonly NoteEntity[] | undefined,
  ownerId: string,
  noteId: string,
): NoteEntity | undefined {
  return notes?.find((note) => note.ownerId === ownerId && note.id === noteId);
}

export function useCreateNote() {
  const queryClient = useQueryClient();
  const { appId } = useAppSession();
  return useMutation({
    mutationFn: async (body: NoteInput) =>
      (await createEntity({ type: NOTE_TYPE_ID, providerId: appId, body }, NoteSchema)).entity,
    onSuccess: () => invalidateEntities(queryClient, NOTE_TYPE_ID),
  });
}

export function useUpdateNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ note, body }: { note: NoteEntity; body: NoteInput }) =>
      (await updateEntity(entityTarget(note), { body }, NoteSchema)).entity,
    onSuccess: () => invalidateEntities(queryClient, NOTE_TYPE_ID),
  });
}

export function useDeleteNote() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (note: NoteEntity) => deleteEntity(entityTarget(note)),
    onSuccess: () => invalidateEntities(queryClient, NOTE_TYPE_ID),
  });
}

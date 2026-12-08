import { useHasPermission } from '@ismou-workspace/app-react';
import { NOTE_TYPE_ID } from '@ismou-workspace/notes-contracts';
import { toast } from '@ismou-workspace/ui';
import { useNavigate } from 'react-router';
import { useMessages } from '../../translations';
import { notePath } from './note-entity';
import { useCreateNote } from './use-notes';
import { useSetPlace } from './use-organization';

/**
 * The notes created from this page and not written in yet: leaving one still empty deletes it,
 * so that opening "New note" by mistake leaves nothing behind.
 */
const freshNotes = new Set<string>();

export const isFreshNote = (noteId: string) => freshNotes.has(noteId);
export const forgetFreshNote = (noteId: string) => freshNotes.delete(noteId);

/** Creates an empty note (in a label when one is open) and opens it. */
export function useNewNote() {
  const t = useMessages();
  const navigate = useNavigate();
  const create = useCreateNote();
  const setPlace = useSetPlace();
  const allowed = useHasPermission(`${NOTE_TYPE_ID}:write`);

  function newNote({ labelId }: { labelId?: string } = {}) {
    create.mutate(
      {},
      {
        onSuccess: (note) => {
          freshNotes.add(note.id);
          if (labelId)
            setPlace.mutate({ ownerId: note.ownerId, noteId: note.id, labelIds: [labelId] });
          navigate(notePath(note));
        },
        onError: () => toast.error(t.notes.createFailed),
      },
    );
  }

  return { allowed, newNote, pending: create.isPending };
}

import {
  deleteEntityShare,
  entityTarget,
  invalidateEntities,
  useAppSession,
  useUndoable,
} from '@ismou-workspace/app-react';
import { NOTE_TYPE_ID } from '@ismou-workspace/notes-contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback } from 'react';
import { useMessages } from '../../translations';
import { forgetCopy } from '../editor/device-copies';
import { type NoteEntity, shownTitle } from '../notes/note-entity';

/** After leaving a shared note: this device forgets it, and the toast says so. */
export function useLeft() {
  const t = useMessages();
  const { account } = useAppSession();
  const { done } = useUndoable();
  const queryClient = useQueryClient();
  return useCallback(
    async (note: NoteEntity) => {
      forgetCopy(account.id, note);
      await invalidateEntities(queryClient, NOTE_TYPE_ID);
      done({ message: t.share.left(shownTitle(note, t.notes.untitled)) });
    },
    [t, account.id, done, queryClient],
  );
}

/** Gives up one's own access; `false` when it couldn't. It can't be taken back. */
export function useLeave() {
  const t = useMessages();
  const { account } = useAppSession();
  const { done } = useUndoable();
  const left = useLeft();
  return useCallback(
    async (note: NoteEntity) => {
      if (!navigator.onLine) {
        done({ message: t.notes.offline });
        return false;
      }
      try {
        await deleteEntityShare(entityTarget(note), account.id);
      } catch {
        done({ message: t.notes.notSaved });
        return false;
      }
      await left(note);
      return true;
    },
    [t, account.id, done, left],
  );
}

import { deleteEntity, entityTarget, invalidateEntities } from '@ismou-workspace/app-react';
import { NOTE_TYPE_ID } from '@ismou-workspace/notes-contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef } from 'react';
import type { NoteEntity } from '../notes/note-entity';

/**
 * A note just made and left with nothing in it goes for good, without a word. `blank`: whether
 * its text holds nothing yet, `undefined` while unknown.
 */
export function useDiscardBlank(note: NoteEntity, fresh: boolean, blank: boolean | undefined) {
  const queryClient = useQueryClient();
  const latest = useRef({ note, fresh, blank });
  latest.current = { note, fresh, blank };
  const leaving = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    // Mounted again at once (a development double mount): it wasn't left.
    clearTimeout(leaving.current);
    return () => {
      leaving.current = setTimeout(async () => {
        const { note: left, fresh: made, blank: empty } = latest.current;
        if (!made || !empty || left.data.cover || left.data.trashedAt !== null) return;
        await deleteEntity(entityTarget(left)).catch(() => {});
        await invalidateEntities(queryClient, NOTE_TYPE_ID);
      });
    };
  }, [queryClient]);
}

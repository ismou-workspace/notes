import { useUndoable } from '@ismou-workspace/app-react';
import {
  NOTES_TOPICS,
  type NoteDisplayInput,
  type NotePreferences,
} from '@ismou-workspace/notes-contracts/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchPreferences, updateDisplay } from '../../api/preferences.api';
import { useMessages } from '../../translations';

export const DEFAULT_NOTE_PREFERENCES: NotePreferences = {
  newNoteKind: 'page',
  offline: true,
  spellcheck: true,
  layout: 'grid',
  sort: 'recent',
};

const KEY = [NOTES_TOPICS.preferences];

/** The account's preferences; the defaults until they arrive, or can't (`loaded`). */
export function usePreferences(): NotePreferences & { loaded: boolean } {
  const query = useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => fetchPreferences(signal),
  });
  return {
    ...(query.data ?? DEFAULT_NOTE_PREFERENCES),
    loaded: query.data !== undefined || query.isError,
  };
}

/** View and order, applied at once and put back if the server refuses. */
export function useSetDisplay(): (input: NoteDisplayInput) => void {
  const queryClient = useQueryClient();
  const { done } = useUndoable();
  const t = useMessages();
  const mutation = useMutation({
    mutationFn: updateDisplay,
    onMutate: async (input: NoteDisplayInput) => {
      await queryClient.cancelQueries({ queryKey: KEY });
      const previous = queryClient.getQueryData<NotePreferences>(KEY);
      queryClient.setQueryData<NotePreferences>(KEY, {
        ...(previous ?? DEFAULT_NOTE_PREFERENCES),
        ...input,
      });
      return { previous };
    },
    onError: (_error, _input, context) => {
      queryClient.setQueryData(KEY, context?.previous);
      done({ message: t.notes.notSaved });
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: KEY }),
  });
  return mutation.mutate;
}

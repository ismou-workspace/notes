import {
  type Label,
  type LabelInput,
  NOTES_TOPICS,
  type NoteMember,
  type NoteOrganization,
  type NotePlace,
  type NotePlaceInput,
} from '@ismou-workspace/notes-contracts/api';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createLabel,
  deleteLabel,
  fetchOrganization,
  setPlace,
  updateLabel,
} from '../../api/organization.api';
import { placeKey } from './note-entity';

/** Rooted in its topic: the server reports it when the account's arrangement changes. */
export const ORGANIZATION_QUERY_KEY = [NOTES_TOPICS.organization] as const;

/** The account's labels, and where it keeps each note. */
export function useOrganization() {
  return useQuery({
    queryKey: ORGANIZATION_QUERY_KEY,
    queryFn: ({ signal }) => fetchOrganization(signal),
  });
}

/** Where the account keeps one note: neither pinned, archived nor labelled by default. */
export function placeOf(organization: NoteOrganization | undefined, member: NoteMember): NotePlace {
  const key = placeKey(member);
  return (
    organization?.places.find((place) => placeKey(place) === key) ?? {
      ...member,
      pinned: false,
      archived: false,
      labelIds: [],
    }
  );
}

/** Each note's place, by `placeKey`. */
export function placesByKey(organization: NoteOrganization | undefined) {
  return new Map(organization?.places.map((place) => [placeKey(place), place]));
}

/** Pins, archives or labels a note: shown at once, undone if the server refuses. */
export function useSetPlace() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NotePlaceInput) => setPlace(input),
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: ORGANIZATION_QUERY_KEY });
      const previous = queryClient.getQueryData<NoteOrganization>(ORGANIZATION_QUERY_KEY);
      if (previous) {
        const current = placeOf(previous, input);
        const next: NotePlace = {
          ...current,
          pinned: input.pinned ?? current.pinned,
          archived: input.archived ?? current.archived,
          labelIds: input.labelIds ?? current.labelIds,
        };
        const key = placeKey(input);
        queryClient.setQueryData<NoteOrganization>(ORGANIZATION_QUERY_KEY, {
          ...previous,
          places: [...previous.places.filter((place) => placeKey(place) !== key), next],
        });
      }
      return { previous };
    },
    onError: (_error, _input, context) => {
      if (context?.previous) {
        queryClient.setQueryData(ORGANIZATION_QUERY_KEY, context.previous);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: ORGANIZATION_QUERY_KEY }),
  });
}

interface LabelSave {
  /** The label to change; without one, a label is created. */
  label?: Label;
  input: LabelInput;
}

export function useSaveLabel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ label, input }: LabelSave) =>
      label ? updateLabel(label.id, input) : createLabel(input),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ORGANIZATION_QUERY_KEY }),
  });
}

export function useDeleteLabel() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (label: Label) => deleteLabel(label.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ORGANIZATION_QUERY_KEY }),
  });
}

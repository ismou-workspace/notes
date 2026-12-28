import {
  entityQueryKeys,
  fetchGivenShares,
  useAppSession,
  useEntities,
} from '@ismou-workspace/app-react';
import { NOTE_TYPE_ID, NoteSchema } from '@ismou-workspace/notes-contracts';
import { useQuery } from '@tanstack/react-query';

export interface NotesQuery {
  /** The trash instead. */
  trashed?: boolean;
  /** Every word in the title or the text; at most 100 answers. */
  search?: string;
  enabled?: boolean;
}

/**
 * The notes the account reaches: this app's (live editing is this app's own), its own and those
 * shared with it.
 */
export function useNotes({ trashed = false, search, enabled = true }: NotesQuery = {}) {
  const { appId } = useAppSession();
  const params: Record<string, string> = {};
  if (trashed) params.trashed = 'true';
  if (search) Object.assign(params, { search, limit: '100' });
  const query = useEntities(
    NOTE_TYPE_ID,
    NoteSchema,
    { filter: { only: [appId] }, params },
    { keepPrevious: true, enabled },
  );
  // The one provider not answering is the notes not loading.
  const silent = query.data?.providers.some((provider) => !provider.available) ?? false;
  return {
    notes: query.data?.entities,
    failed: query.isError || silent,
    isPending: query.isPending,
    refetch: query.refetch,
  };
}

const NO_SHARES: ReadonlyMap<string, readonly Person[]> = new Map();

export interface Person {
  name: string;
  photo?: string;
  seed?: string;
}

/** An account as an avatar draws it. */
export function personOf(account: {
  name: string;
  avatar: { kind: 'file'; url: string } | { kind: 'generated'; seed: string };
}): Person {
  return account.avatar.kind === 'file'
    ? { name: account.name, photo: account.avatar.url }
    : { name: account.name, seed: account.avatar.seed };
}

/** Who the account's own notes are shared with, by `entityKey`, with how the read went. */
export function useSharedNotes() {
  const query = useQuery({
    queryKey: entityQueryKeys.givenShares(NOTE_TYPE_ID),
    queryFn: ({ signal }) => fetchGivenShares(NOTE_TYPE_ID, signal),
  });
  const people = query.data
    ? new Map(
        query.data.shares.map(({ entity, accounts }) => [
          JSON.stringify([entity.providerId, entity.ownerId, entity.id]),
          accounts.map(personOf),
        ]),
      )
    : NO_SHARES;
  return { people, isPending: query.isPending, failed: query.isError, refetch: query.refetch };
}

import { useAppSession, useDirectoryAccounts } from '@ismou-workspace/app-react';
import { useMemo } from 'react';
import { useMessages } from '../../translations';
import { isOwnNote, type NoteEntity } from './note-entity';

/** The names of the people who shared notes with the account. */
export function useOwnerNames(notes: readonly NoteEntity[]) {
  const t = useMessages();
  const { account } = useAppSession();
  const owners = useMemo(
    () => [...new Set(notes.filter((note) => !isOwnNote(note, account.id)).map((n) => n.ownerId))],
    [notes, account.id],
  );
  const accounts = useDirectoryAccounts(owners);
  return (ownerId: string) => accounts.get(ownerId)?.name ?? t.notes.someone;
}

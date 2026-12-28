import { useAppSession } from '@ismou-workspace/app-react';
import { useLocale } from '@ismou-workspace/translations/react';
import { useMessages } from '../../translations';
import { shows, sortNotes, type WallFilter } from './note-arrangement';
import type { NoteEntity } from './note-entity';
import { useSharedNotes } from './use-notes';
import { usePreferences } from './use-preferences';

/** The notes a wall shows, filtered and ordered as the account wants them. */
export function useArrangedNotes(
  notes: readonly NoteEntity[] | undefined,
  filter: Pick<WallFilter, 'lists' | 'show' | 'labelId'>,
): NoteEntity[] {
  const t = useMessages();
  const locale = useLocale();
  const { account } = useAppSession();
  const { sort } = usePreferences();
  const { people } = useSharedNotes();
  const sharedByMe = new Set(people.keys());
  const listed = (notes ?? []).filter((note) =>
    shows(note, { ...filter, accountId: account.id, sharedByMe }),
  );
  return sortNotes(listed, {
    sort,
    locale,
    untitled: t.notes.untitled,
    trash: filter.show === 'trash',
  });
}

import {
  type AppBarProps,
  useAppSession,
  usePlatformShortcuts,
  useUndoable,
} from '@ismou-workspace/app-react';
import type { NoteKind } from '@ismou-workspace/notes-contracts';
import { ListChecksIcon, NotePencilIcon } from '@phosphor-icons/react';
import { useNavigate } from 'react-router';
import { NOTES_WEB_PARAMS, NOTES_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { WRITE_NOTES } from './note-entity';
import { useNoteLocation } from './use-note-location';
import { usePreferences } from './use-preferences';

/**
 * The bar's add button, and `C`, which makes the kind the Settings say (a list on Lists). Nothing
 * for an account that may only read.
 */
export function useAddNote(): AppBarProps['add'] {
  const t = useMessages();
  const navigate = useNavigate();
  const { permissions } = useAppSession();
  const { done } = useUndoable();
  const { newNoteKind } = usePreferences();
  const { section, labelId } = useNoteLocation();
  const allowed = permissions.includes(WRITE_NOTES);
  const lists = section === 'lists';

  const make = (kind: NoteKind) => {
    if (!navigator.onLine) return done({ message: t.notes.offline });
    const params = new URLSearchParams({ [NOTES_WEB_PARAMS.kind]: kind });
    if (labelId) params.set(NOTES_WEB_PARAMS.label, labelId);
    navigate(`${NOTES_WEB_PATHS.new}?${params}`);
  };

  usePlatformShortcuts(
    [
      {
        keys: 'C',
        label: t.frame.add,
        when: allowed,
        run: () => make(lists ? 'list' : newNoteKind),
      },
    ],
    { group: t.frame.group },
  );

  if (!allowed) return undefined;
  if (lists) return { label: t.frame.checklist, onAct: () => make('list') };
  return {
    label: t.frame.add,
    items: [
      { id: 'page', label: t.frame.note, icon: NotePencilIcon, onSelect: () => make('page') },
      { id: 'list', label: t.frame.checklist, icon: ListChecksIcon, onSelect: () => make('list') },
    ],
  };
}

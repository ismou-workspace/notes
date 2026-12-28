import type { Label } from '@ismou-workspace/notes-contracts/api';
import { createContext, useContext } from 'react';
import type { NoteEntity } from '../notes/note-entity';

/** What opens over any page, wherever it was asked from. */
export interface NotesDialogs {
  labels: (notes: readonly NoteEntity[]) => void;
  /** A new label without one. */
  editLabel: (label?: Label) => void;
  share: (note: NoteEntity, onGone?: () => void) => void;
  /** Asks, then gives up one's access. */
  leave: (note: NoteEntity, onGone?: () => void) => void;
  versions: (note: NoteEntity) => void;
  colour: (notes: readonly NoteEntity[]) => void;
  /** Asks, then deletes for good. `onDone` once they are gone. */
  deleteForever: (notes: readonly NoteEntity[], onDone?: () => void) => void;
  /** Picks a file, which becomes the note's cover. */
  pickCover: (note: NoteEntity) => void;
}

export const NotesDialogsContext = createContext<NotesDialogs | null>(null);

export function useNotesDialogs(): NotesDialogs {
  const dialogs = useContext(NotesDialogsContext);
  if (!dialogs) throw new Error('This needs `NotesShell`.');
  return dialogs;
}

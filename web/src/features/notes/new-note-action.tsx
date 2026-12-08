import { MainAction } from '@ismou-workspace/ui';
import { NotePencilIcon } from '@phosphor-icons/react';
import { useMessages } from '../../translations';
import { useNewNote } from './use-new-note';
import { useNoteLocation } from './use-note-location';

/**
 * The app's main action, at the head of the sidebar on every page: an empty note, in the label
 * open, if any, then opened.
 */
export function NewNoteAction() {
  const t = useMessages();
  const { labelId } = useNoteLocation();
  const { newNote, pending } = useNewNote();
  return (
    <MainAction
      label={t.notes.new}
      icon={<NotePencilIcon />}
      disabled={pending}
      onClick={() => newNote({ labelId })}
    />
  );
}

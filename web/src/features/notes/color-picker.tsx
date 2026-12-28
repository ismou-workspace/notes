import { entityKey, useAppSession } from '@ismou-workspace/app-react';
import type { NoteColor } from '@ismou-workspace/notes-contracts';
import { useSharedMessages } from '@ismou-workspace/translations/react';
import { Button, Dialog, Swatches } from '@ismou-workspace/ui';
import { useMessages } from '../../translations';
import { isOwnNote, type NoteEntity } from './note-entity';
import { useSharedNotes } from './use-notes';

export interface ColourDialogProps {
  notes: readonly NoteEntity[];
  onPick: (color: NoteColor | null) => void;
  onClose: () => void;
}

/** The colour of one note or several: everyone who reaches them sees it. */
export function ColourDialog({ notes, onPick, onClose }: ColourDialogProps) {
  const t = useMessages();
  const shared = useSharedMessages();
  const { account } = useAppSession();
  const { people } = useSharedNotes();
  const [first] = notes;
  const same = notes.every((note) => note.data.color === first?.data.color);
  const others = notes.some((note) => !isOwnNote(note, account.id) || people.has(entityKey(note)));
  return (
    <Dialog
      open
      onClose={onClose}
      title={t.colour.title}
      actions={<Button onClick={onClose}>{shared.common.cancel}</Button>}
    >
      <Swatches
        white
        label={t.colour.title}
        value={same ? (first?.data.color ?? 'white') : 'white'}
        onChange={(value) => {
          onPick(value === 'white' ? null : value);
          onClose();
        }}
      />
      {others && <p className="text-grey text-small">{t.colour.shared}</p>}
    </Dialog>
  );
}

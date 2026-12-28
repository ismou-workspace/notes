import type { Label } from '@ismou-workspace/notes-contracts/api';
import { Folder, type FolderPreview, type MenuItem } from '@ismou-workspace/ui';
import { useMessages } from '../../translations';
import { type NoteEntity, noteImageUrl, noteKey, shownTitle } from '../notes/note-entity';

/** A label, showing up to three of its notes in miniature. */
export function LabelFolder({
  label,
  notes,
  menu,
  onOpen,
}: {
  label: Label;
  notes: readonly NoteEntity[];
  menu: MenuItem[];
  onOpen: () => void;
}) {
  const t = useMessages();
  const previews = notes.slice(0, 3).map((note): FolderPreview => {
    const picture = note.data.cover ?? note.data.image;
    const id = noteKey(note);
    return picture
      ? { id, image: noteImageUrl(note, picture.id) }
      : {
          id,
          tint: note.data.color ?? 'peach',
          paper: <span className="text-small">{shownTitle(note, t.notes.untitled)}</span>,
        };
  });
  return (
    <Folder
      name={label.name}
      detail={notes.length ? t.labels.count(notes.length) : t.labels.empty}
      previews={previews}
      actions={menu}
      onOpen={onOpen}
    />
  );
}

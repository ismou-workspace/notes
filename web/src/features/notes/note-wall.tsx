import { entityKey, useAppSession } from '@ismou-workspace/app-react';
import { type MenuItem, NoteGrid, type RowPick, Skeleton } from '@ismou-workspace/ui';
import { isOwnNote, type NoteEntity, noteKey } from './note-entity';
import { NoteRow } from './note-row';
import { NoteTile } from './note-tile';
import { useOwnerNames } from './note-words';
import { useNoteLocation } from './use-note-location';
import { useSharedNotes } from './use-notes';
import { useTickItem } from './use-tick-item';

export interface NoteWallProps {
  notes: readonly NoteEntity[];
  layout: 'grid' | 'list';
  /** A note's menu, on a right click or a long press. */
  menuOf?: (note: NoteEntity) => MenuItem[];
  selectionOf?: ((note: NoteEntity) => RowPick) | undefined;
}

/** Notes, as cards in columns or one a line. */
export function NoteWall({ notes, layout, menuOf, selectionOf }: NoteWallProps) {
  const { account } = useAppSession();
  const location = useNoteLocation();
  const tick = useTickItem();
  const ownerName = useOwnerNames(notes);
  const { people } = useSharedNotes();

  const shared = (note: NoteEntity) => ({
    note,
    from: location.origin,
    onOpen: () => location.openNote(note),
    people: isOwnNote(note, account.id) ? (people.get(entityKey(note)) ?? []) : [],
    menu: menuOf?.(note),
    selection: selectionOf?.(note),
  });

  if (layout === 'list') {
    return (
      <div className="grid grid-cols-1 gap-1">
        {notes.map((note) => (
          <NoteRow key={noteKey(note)} {...shared(note)} />
        ))}
      </div>
    );
  }
  return (
    <NoteGrid>
      {notes.map((note) => (
        <NoteTile
          key={noteKey(note)}
          {...shared(note)}
          owner={ownerName(note.ownerId)}
          onTick={tick}
        />
      ))}
    </NoteGrid>
  );
}

/** The shape of the wall while it comes. */
export function WallSkeleton({ layout }: { layout: 'grid' | 'list' }) {
  const bones = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  return (
    <div role="status" aria-busy="true">
      {layout === 'list' ? (
        <div className="grid gap-2">
          {bones.map((bone) => (
            <Skeleton key={bone} className="h-14 w-full rounded-inner" />
          ))}
        </div>
      ) : (
        <NoteGrid>
          {bones.map((bone) => (
            <Skeleton key={bone} className="h-40 w-full rounded-box" />
          ))}
        </NoteGrid>
      )}
    </div>
  );
}

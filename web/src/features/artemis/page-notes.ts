import { entityKey, type PageEntity } from '@ismou-workspace/app-react';
import { type NoteEntity, shownTitle } from '../notes/note-entity';

const SHOWN_MAX = 50;

/** A note as the bar is told of it. */
export function pageEntity(note: NoteEntity, selected: boolean): PageEntity {
  return {
    type: note.type,
    providerId: note.providerId,
    ownerId: note.ownerId,
    id: note.id,
    via: note.access.via,
    title: shownTitle(note, 'Untitled'),
    selected,
  };
}

/** What the bar is told of a wall: its place, what filters it, and the notes shown. */
export function pageNotes(
  view: string,
  filter: string | undefined,
  notes: readonly NoteEntity[],
  selected: ReadonlySet<string> = new Set(),
) {
  const picked = (note: NoteEntity) => selected.has(entityKey(note));
  const ordered = [...notes.filter(picked), ...notes.filter((note) => !picked(note))];
  return {
    title: view,
    description: [view, filter].filter(Boolean).join(', '),
    entities: ordered.slice(0, SHOWN_MAX).map((note) => pageEntity(note, picked(note))),
  };
}

import type { NoteOrganization, NotePlace } from '@ismou-workspace/notes-contracts/api';
import { memberOf, type NoteEntity, placeKey } from './note-entity';

/** Whose notes a list shows. */
export type NoteShow = 'all' | 'mine' | 'shared';

export const NOTE_SHOWS: readonly NoteShow[] = ['all', 'mine', 'shared'];

export const isNoteShow = (value: unknown): value is NoteShow =>
  (NOTE_SHOWS as readonly unknown[]).includes(value);

/** When the note last changed: its order in lists, the latest first. */
export function changedAt(note: Pick<NoteEntity, 'updatedAt' | 'createdAt'>): number {
  const date = note.updatedAt ?? note.createdAt;
  const time = date === null ? Number.NaN : Date.parse(date);
  return Number.isNaN(time) ? 0 : time;
}

export const latestFirst = (a: NoteEntity, b: NoteEntity) => changedAt(b) - changedAt(a);

/** The note's place for an account: unpinned, not archived, unlabelled when it has none. */
export function placeIn(places: ReadonlyMap<string, NotePlace>, note: NoteEntity): NotePlace {
  const member = memberOf(note);
  return (
    places.get(placeKey(member)) ?? { ...member, pinned: false, archived: false, labelIds: [] }
  );
}

export interface NoteFilter {
  /** The archive instead of the overview. */
  archived: boolean;
  /** Only the notes of this label. */
  labelId?: string;
  show: NoteShow;
  /** Words each listed note holds, in its title or its text (case ignored). */
  search?: string;
  accountId: string;
}

/** Whether a note holds every word of `search`, in its title or its preview. */
export function matchesSearch(note: NoteEntity, search: string): boolean {
  const haystack = `${note.data.title}\n${note.data.preview}`.toLocaleLowerCase();
  return search
    .toLocaleLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => haystack.includes(word));
}

export interface ArrangedNotes {
  pinned: NoteEntity[];
  others: NoteEntity[];
}

/**
 * The notes a list shows, as the account arranges them: those it pinned first, then the others,
 * each part the latest changed first.
 */
export function arrangeNotes(
  notes: readonly NoteEntity[],
  organization: Pick<NoteOrganization, 'places'> | undefined,
  { archived, labelId, show, search, accountId }: NoteFilter,
): ArrangedNotes {
  const places = new Map(organization?.places.map((place) => [placeKey(place), place]));
  const listed = notes
    .filter((note) => {
      const place = placeIn(places, note);
      if (place.archived !== archived) return false;
      if (labelId && !place.labelIds.includes(labelId)) return false;
      if (show === 'mine' && note.ownerId !== accountId) return false;
      if (show === 'shared' && note.ownerId === accountId) return false;
      return !search || matchesSearch(note, search);
    })
    .sort(latestFirst);
  // The archive keeps no pins: what is put aside is in one list.
  if (archived) return { pinned: [], others: listed };
  return {
    pinned: listed.filter((note) => placeIn(places, note).pinned),
    others: listed.filter((note) => !placeIn(places, note).pinned),
  };
}

import { entityKey } from '@ismou-workspace/app-react';
import { isOwnNote, type NoteEntity, shownTitle } from './note-entity';
import type { Show } from './use-note-location';

export interface WallFilter {
  /** Lists only, on the Lists place. */
  lists?: boolean;
  show?: Show | undefined;
  /** Only the notes of this label. */
  labelId?: string | undefined;
  accountId: string;
  /** The keys (`entityKey`) of the notes the account shared. */
  sharedByMe: ReadonlySet<string>;
}

/** Whether a wall showing `filter` holds the note; the trash is a list of its own. */
export function shows(
  note: NoteEntity,
  { lists, show, labelId, accountId, sharedByMe }: WallFilter,
): boolean {
  if (lists && note.data.kind !== 'list') return false;
  if (labelId && !note.data.mine.labelIds.includes(labelId)) return false;
  // The trash of a reader is their own: others' trashed notes are not theirs to see.
  if (show === 'trash') return note.data.trashedAt !== null && isOwnNote(note, accountId);
  if (note.data.trashedAt !== null) return false;
  if (note.data.mine.archived !== (show === 'archive')) return false;
  if (show === 'mine') return isOwnNote(note, accountId);
  if (show === 'shared') return !isOwnNote(note, accountId);
  if (show === 'by-me') return isOwnNote(note, accountId) && sharedByMe.has(entityKey(note));
  if (show === 'image') return note.data.cover !== null || note.data.image !== null;
  return true;
}

const timeOf = (value: string | null | undefined) => (value ? Date.parse(value) || 0 : 0);

/** When the text changed last: its date in lists, and their order. */
export const changedAt = (note: NoteEntity) => timeOf(note.updatedAt ?? note.createdAt);

export interface SortOptions {
  sort: 'recent' | 'title';
  locale: string;
  untitled: string;
  /** The trash is ordered by when each note went in. */
  trash?: boolean;
}

/** Pinned first, then by date or by the title shown. */
export function sortNotes(
  notes: readonly NoteEntity[],
  { sort, locale, untitled, trash = false }: SortOptions,
): NoteEntity[] {
  const collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true });
  const byDate = (a: NoteEntity, b: NoteEntity) =>
    trash ? timeOf(b.data.trashedAt) - timeOf(a.data.trashedAt) : changedAt(b) - changedAt(a);
  const order =
    sort === 'title'
      ? (a: NoteEntity, b: NoteEntity) =>
          collator.compare(shownTitle(a, untitled), shownTitle(b, untitled))
      : byDate;
  return [...notes].sort(
    (a, b) => Number(b.data.mine.pinned) - Number(a.data.mine.pinned) || order(a, b),
  );
}

const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

/** Today, Yesterday, the weekday within a week, then the date. */
export function whenLabel(
  time: number,
  now: Date,
  locale: string,
  words: { today: string; yesterday: string },
): string {
  const date = new Date(time);
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days <= 0) return words.today;
  if (days === 1) return words.yesterday;
  if (days < 7) return new Intl.DateTimeFormat(locale, { weekday: 'long' }).format(date);
  const year = date.getFullYear() === now.getFullYear() ? undefined : ('numeric' as const);
  return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', year }).format(date);
}

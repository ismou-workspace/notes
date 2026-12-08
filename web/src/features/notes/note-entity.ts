import { entityOperationUrl, entityTarget } from '@ismou-workspace/app-react';
import { type Entity, fillPath } from '@ismou-workspace/contracts';
import { NOTE_OPERATIONS, type Note } from '@ismou-workspace/notes-contracts';
import type { NoteMember } from '@ismou-workspace/notes-contracts/api';
import { NOTES_WEB_PATHS } from '../../app.paths';

/** A note, as the core lists it. */
export type NoteEntity = Entity<Note>;

/** The note as the app's own API names it (pinned, archived, labelled). */
export function memberOf(note: Pick<NoteEntity, 'ownerId' | 'id'>): NoteMember {
  return { ownerId: note.ownerId, noteId: note.id };
}

export const placeKey = ({ ownerId, noteId }: NoteMember) => `${ownerId}/${noteId}`;

/** The page of a note. */
export function notePath(note: Pick<NoteEntity, 'ownerId' | 'id'>): string {
  return fillPath(NOTES_WEB_PATHS.note, { ownerId: note.ownerId, noteId: note.id });
}

/** Where one of the note's operations answers, with its query (`?id=`), through the core. */
export function noteOperationUrl(
  note: Parameters<typeof entityTarget>[0],
  operation: string,
  params: Record<string, string> = {},
): string {
  const url = new URL(entityOperationUrl(entityTarget(note), operation), window.location.origin);
  for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
  return `${url.pathname}${url.search}`;
}

/** Where one of the note's images is served (through the core, as the note is reached). */
export function noteImageUrl(note: Parameters<typeof entityTarget>[0], imageId: string): string {
  return noteOperationUrl(note, NOTE_OPERATIONS.image, { id: imageId });
}

/** Whether the account may change the note (its share, and what the app was allowed). */
export function canWrite(note: Pick<NoteEntity, 'access'>, appPermissions: readonly string[]) {
  return note.access.permissions.includes('write') && appPermissions.includes('notes.note:write');
}

/** Whether the account may share the note. */
export function canShare(note: Pick<NoteEntity, 'access'>, appPermissions: readonly string[]) {
  return note.access.permissions.includes('share') && appPermissions.includes('notes.note:share');
}

/** The note's title, or `untitled` for a note without one. */
export function titleOf(note: Pick<NoteEntity, 'data'>, untitled: string): string {
  return note.data.title.trim() || untitled;
}

/** Whether the account owns the note (not one shared with it). */
export const isOwnNote = (note: Pick<NoteEntity, 'ownerId'>, accountId: string) =>
  note.ownerId === accountId;

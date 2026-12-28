import { entityOperationUrl, entityTarget } from '@ismou-workspace/app-react';
import { type Entity, fillPath, typePermission } from '@ismou-workspace/contracts';
import { NOTE_OPERATIONS, NOTE_TYPE_ID, type Note } from '@ismou-workspace/notes-contracts';
import type { NoteMember } from '@ismou-workspace/notes-contracts/api';
import { NOTES_WEB_PARAMS, NOTES_WEB_PATHS } from '../../app.paths';

/** A note, as the core lists it. */
export type NoteEntity = Entity<Note>;

export const WRITE_NOTES = typePermission(NOTE_TYPE_ID, 'write');
export const SHARE_NOTES = typePermission(NOTE_TYPE_ID, 'share');

/** The note as the app's own API names it (pinned, archived, labelled). */
export function memberOf(note: Pick<NoteEntity, 'ownerId' | 'id'>): NoteMember {
  return { ownerId: note.ownerId, noteId: note.id };
}

export const noteKey = (note: Pick<NoteEntity, 'ownerId' | 'id'>) => `${note.ownerId}/${note.id}`;

/** The page of a note, saying where one came from. */
export function notePath(note: Pick<NoteEntity, 'ownerId' | 'id'>, from?: string): string {
  const path = fillPath(NOTES_WEB_PATHS.note, { ownerId: note.ownerId, noteId: note.id });
  return from ? `${path}?${new URLSearchParams({ [NOTES_WEB_PARAMS.from]: from })}` : path;
}

/** Where one of the note's operations answers, with its query (`?id=`), through the core. */
export function noteOperationUrl(
  note: Parameters<typeof entityTarget>[0],
  operation: string,
  params: Record<string, string> = {},
): string {
  const url = entityOperationUrl(entityTarget(note), operation);
  const query = new URLSearchParams(params).toString();
  if (!query) return url;
  return `${url}${url.includes('?') ? '&' : '?'}${query}`;
}

/** Where one of the note's images is served (through the core, as the note is reached). */
export function noteImageUrl(note: Parameters<typeof entityTarget>[0], imageId: string): string {
  return noteOperationUrl(note, NOTE_OPERATIONS.image, { id: imageId });
}

/** Whether the account may change the note (its share, and what the app was allowed). */
export function canWrite(
  note: Pick<NoteEntity, 'access'>,
  appPermissions: readonly string[],
): boolean {
  return note.access.permissions.includes('write') && appPermissions.includes(WRITE_NOTES);
}

/** Whether the account may share the note. */
export function canShare(
  note: Pick<NoteEntity, 'access'>,
  appPermissions: readonly string[],
): boolean {
  return note.access.permissions.includes('share') && appPermissions.includes(SHARE_NOTES);
}

/** Whether the account owns the note (not one shared with it). */
export const isOwnNote = (note: Pick<NoteEntity, 'ownerId'>, accountId: string) =>
  note.ownerId === accountId;

/** Words of a note's excerpt standing for its title. */
const TITLE_WORDS = 5;

/** Its title, else the first words of its text, else `untitled`. */
export function shownTitle(note: Pick<NoteEntity, 'data'>, untitled: string): string {
  const title = note.data.title.trim();
  if (title) return title;
  const words = note.data.excerpt.split(/\s+/).filter(Boolean).slice(0, TITLE_WORDS);
  return words.join(' ') || untitled;
}

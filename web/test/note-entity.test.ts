import { describe, expect, it } from 'vitest';
import {
  canShare,
  canWrite,
  isOwnNote,
  memberOf,
  noteImageUrl,
  notePath,
  placeKey,
  titleOf,
} from '../src/features/notes/note-entity';

const access = (...permissions: string[]) => ({ access: { permissions, via: null } }) as never;

describe('what an account may do with a note', () => {
  it('writes only with the share’s permission and the one the app was allowed', () => {
    expect(canWrite(access('read', 'write'), ['notes.note:write'])).toBe(true);
    expect(canWrite(access('read'), ['notes.note:write'])).toBe(false);
    expect(canWrite(access('read', 'write'), ['notes.note:read'])).toBe(false);
  });

  it('shares only with both as well', () => {
    expect(canShare(access('share'), ['notes.note:share'])).toBe(true);
    expect(canShare(access('write'), ['notes.note:share'])).toBe(false);
    expect(canShare(access('share'), [])).toBe(false);
  });

  it('knows its own notes from the shared ones', () => {
    expect(isOwnNote({ ownerId: 'ada' }, 'ada')).toBe(true);
    expect(isOwnNote({ ownerId: 'grace' }, 'ada')).toBe(false);
  });
});

describe('naming a note', () => {
  it('shows a note without a title as untitled', () => {
    expect(titleOf({ data: { title: '  Plans ' } } as never, 'Untitled')).toBe('Plans');
    expect(titleOf({ data: { title: '   ' } } as never, 'Untitled')).toBe('Untitled');
  });

  it('keys a place by its owner and note, the member naming the same pair', () => {
    const note = { ownerId: 'ada', id: 'n1' };
    expect(memberOf(note)).toEqual({ ownerId: 'ada', noteId: 'n1' });
    expect(placeKey(memberOf(note))).toBe('ada/n1');
  });

  it('opens a note on its page, and serves its image through the core with its id', () => {
    const note = {
      type: 'notes.note',
      providerId: 'notes',
      ownerId: 'ada',
      id: 'n 1',
      access: { via: null },
    } as never;
    expect(notePath({ ownerId: 'ada', id: 'n 1' })).toBe('/notes/ada/n%201');
    const url = noteImageUrl(note, 'img-1');
    expect(url).toContain('id=img-1');
    expect(url.startsWith('/')).toBe(true);
  });
});

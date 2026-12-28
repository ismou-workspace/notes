import { describe, expect, it } from 'vitest';
import {
  canShare,
  canWrite,
  isOwnNote,
  notePath,
  shownTitle,
} from '../src/features/notes/note-entity';
import { ALL_PERMISSIONS, ME, note, sharedNote } from './support/notes-app';

describe('a note', () => {
  it('shows its title, else its first five words, else that it has none', () => {
    expect(shownTitle(note({ title: ' Plans ' }), 'Untitled')).toBe('Plans');
    expect(
      shownTitle(note({ title: '', excerpt: 'one two three four five six' }), 'Untitled'),
    ).toBe('one two three four five');
    expect(shownTitle(note({ title: '', excerpt: '' }), 'Untitled')).toBe('Untitled');
  });

  it('says whose it is, and what may be done', () => {
    const own = note();
    const theirs = sharedNote();
    expect(isOwnNote(own, ME)).toBe(true);
    expect(isOwnNote(theirs, ME)).toBe(false);
    expect(canWrite(own, ALL_PERMISSIONS)).toBe(true);
    expect(canShare(own, ALL_PERMISSIONS)).toBe(true);
    expect(canWrite(theirs, ALL_PERMISSIONS)).toBe(false);
    expect(canWrite(own, ['notes.note:read'])).toBe(false);
  });

  it('has a page saying where one came from', () => {
    expect(notePath({ ownerId: 'o', id: 'n' }, 'label:l')).toBe('/notes/o/n?from=label%3Al');
  });
});

import { entityKey } from '@ismou-workspace/app-react';
import { describe, expect, it } from 'vitest';
import {
  shows,
  sortNotes,
  type WallFilter,
  whenLabel,
} from '../src/features/notes/note-arrangement';
import { shownTitle } from '../src/features/notes/note-entity';
import { listNote, ME, note, sharedNote } from './support/notes-app';

const mine = note({ title: 'Mine' });
const theirs = sharedNote({ title: 'Theirs' });
const archived = note({ title: 'Old', mine: { pinned: false, archived: true, labelIds: [] } });
const trashed = note({ title: 'Gone', trashedAt: '2026-12-02T10:00:00.000Z' });
const pictured = note({ title: 'Photo', cover: { id: 'i', width: 1, height: 1 } });
const list = listNote([['Milk', false]]);
const all = [mine, theirs, archived, trashed, pictured, list];

const shown = (filter: Partial<WallFilter>) =>
  all
    .filter((one) =>
      shows(one, { accountId: ME, sharedByMe: new Set([entityKey(mine)]), ...filter }),
    )
    .map((one) => one.data.title);

describe('what a wall shows', () => {
  it('keeps the archive and the trash apart', () => {
    expect(shown({})).toEqual(['Mine', 'Theirs', 'Photo', 'Shopping']);
    expect(shown({ show: 'archive' })).toEqual(['Old']);
    expect(shown({ show: 'trash' })).toEqual(['Gone']);
  });

  it('filters by whose, sharing, picture, kind and label', () => {
    expect(shown({ show: 'mine' })).toEqual(['Mine', 'Photo', 'Shopping']);
    expect(shown({ show: 'shared' })).toEqual(['Theirs']);
    expect(shown({ show: 'by-me' })).toEqual(['Mine']);
    expect(shown({ show: 'image' })).toEqual(['Photo']);
    expect(shown({ lists: true })).toEqual(['Shopping']);
    expect(shown({ labelId: 'l1' })).toEqual([]);
  });
});

describe('order', () => {
  const on = (title: string, day: string, pinned = false) =>
    note(
      { title, mine: { pinned, archived: false, labelIds: [] } },
      { updatedAt: `2026-12-${day}T10:00:00.000Z` },
    );
  const options = { locale: 'fr', untitled: 'Sans titre' };

  it('puts the pinned first, then the latest', () => {
    const notes = [on('a', '01'), on('b', '03'), on('c', '02', true)];
    expect(sortNotes(notes, { sort: 'recent', ...options }).map((n) => n.data.title)).toEqual([
      'c',
      'b',
      'a',
    ]);
  });

  it('sorts titles as French reads them, an untitled note by what it shows', () => {
    const untitled = note({ title: '', excerpt: 'Été à Pornic avec les enfants' });
    const notes = [on('zèbre', '01'), untitled, on('Note 10', '01'), on('note 2', '01')];
    expect(
      sortNotes(notes, { sort: 'title', ...options }).map((n) => shownTitle(n, 'Sans titre')),
    ).toEqual(['Été à Pornic avec les', 'note 2', 'Note 10', 'zèbre']);
  });

  it('says today, yesterday, the weekday, then the date', () => {
    const words = { today: 'Today', yesterday: 'Yesterday' };
    const now = new Date(2026, 11, 28, 12);
    const at = (day: number, year = 2026) =>
      whenLabel(new Date(year, 11, day, 23).getTime(), now, 'en-GB', words);
    expect(at(28)).toBe('Today');
    expect(at(27)).toBe('Yesterday');
    expect(at(23)).toBe('Wednesday');
    expect(at(20)).toBe('20 Dec');
    expect(at(20, 2025)).toBe('20 Dec 2025');
  });
});

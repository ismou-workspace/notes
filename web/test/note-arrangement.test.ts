import type { NoteOrganization } from '@ismou-workspace/notes-contracts/api';
import { describe, expect, it } from 'vitest';
import { normalizeLink } from '../src/features/editor/selection-toolbar';
import { matchCommands, type SlashCommand } from '../src/features/editor/slash-commands';
import { arrangeNotes, matchesSearch } from '../src/features/notes/note-arrangement';
import type { NoteEntity } from '../src/features/notes/note-entity';

const ME = 'me';
const FRIEND = 'friend';

function note(
  id: string,
  ownerId: string,
  updatedAt: string,
  title = id,
  preview = '',
): NoteEntity {
  return {
    type: 'notes.note',
    providerId: 'notes',
    ownerId,
    id,
    url: '',
    parent: null,
    createdAt: updatedAt,
    updatedAt,
    access: { permissions: ['read', 'write'], via: null },
    data: {
      title,
      excerpt: preview,
      preview,
      color: null,
      image: null,
      words: 0,
      tasks: { total: 0, done: 0 },
      trashedAt: null,
      createdBy: { accountId: ownerId, appId: 'notes' },
      updatedBy: null,
      contentType: 'text/markdown',
      size: 0,
    },
  } as unknown as NoteEntity;
}

const notes = [
  note('old', ME, '2026-01-01T00:00:00Z', 'Groceries', '- [ ] Milk'),
  note('new', ME, '2026-03-01T00:00:00Z', 'Ideas'),
  note('shared', FRIEND, '2026-02-01T00:00:00Z', 'Trip plans', 'Visit the **museum**'),
  note('put-aside', ME, '2026-04-01T00:00:00Z', 'Done'),
];

const organization: Pick<NoteOrganization, 'places'> = {
  places: [
    { ownerId: ME, noteId: 'old', pinned: true, archived: false, labelIds: ['home'] },
    { ownerId: ME, noteId: 'put-aside', pinned: false, archived: true, labelIds: [] },
  ],
};

const ids = (list: readonly NoteEntity[]) => list.map((entry) => entry.id);

describe('arranging notes', () => {
  it('lists the pinned first, then the others, the latest changed first', () => {
    const arranged = arrangeNotes(notes, organization, {
      archived: false,
      show: 'all',
      accountId: ME,
    });
    expect(ids(arranged.pinned)).toEqual(['old']);
    expect(ids(arranged.others)).toEqual(['new', 'shared']);
  });

  it('keeps the archive apart, without pins', () => {
    const arranged = arrangeNotes(notes, organization, {
      archived: true,
      show: 'all',
      accountId: ME,
    });
    expect(arranged).toEqual({ pinned: [], others: [notes[3]] });
  });

  it('filters by owner, label and words', () => {
    const list = (filter: Partial<Parameters<typeof arrangeNotes>[2]>) => {
      const arranged = arrangeNotes(notes, organization, {
        archived: false,
        show: 'all',
        accountId: ME,
        ...filter,
      });
      return ids([...arranged.pinned, ...arranged.others]);
    };
    expect(list({ show: 'mine' })).toEqual(['old', 'new']);
    expect(list({ show: 'shared' })).toEqual(['shared']);
    expect(list({ labelId: 'home' })).toEqual(['old']);
    expect(list({ search: 'MUSEUM trip' })).toEqual(['shared']);
    expect(matchesSearch(notes[0] as NoteEntity, 'milk groceries')).toBe(true);
  });
});

describe('the editor', () => {
  it('takes links as typed, refusing other schemes', () => {
    expect(normalizeLink('example.com/a')).toBe('https://example.com/a');
    expect(normalizeLink(' mailto:ada@example.com ')).toBe('mailto:ada@example.com');
    expect(normalizeLink('javascript:alert(1)')).toBeUndefined();
    expect(normalizeLink('  ')).toBeUndefined();
  });

  it('finds blocks by their name or other words, accents ignored', () => {
    const commands = [
      { id: 'h1', label: 'Titre 1', icon: null, keywords: ['h1'], run: () => undefined },
      {
        id: 'todo',
        label: 'Liste de tâches',
        icon: null,
        keywords: ['todo'],
        run: () => undefined,
      },
    ] satisfies SlashCommand[];
    expect(matchCommands(commands, 'taches').map(({ id }) => id)).toEqual(['todo']);
    expect(matchCommands(commands, 'H1').map(({ id }) => id)).toEqual(['h1']);
    expect(matchCommands(commands, '')).toHaveLength(2);
  });
});

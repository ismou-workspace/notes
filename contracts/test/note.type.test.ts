import {
  EntityTypeDefinitionSchema,
  levelPermissions,
  manifestProblems,
  resolveToolPreview,
  shareLevelOf,
  typePermissionsOf,
} from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { collaborationDocumentName, parseCollaborationDocumentName } from '../src/api/index.ts';
import { NOTE_COLORS, NoteInputSchema, NoteItemsChangeSchema, noteType } from '../src/index.ts';

describe('notes.note', () => {
  it('is a valid definition', () => {
    expect(EntityTypeDefinitionSchema.parse(noteType)).toEqual(noteType);
  });

  it('has its permissions as scopes, and the three share levels', () => {
    expect(typePermissionsOf(noteType)).toEqual([
      'notes.note:read',
      'notes.note:write',
      'notes.note:share',
    ]);
    expect(levelPermissions(noteType, 'reader')).toEqual(['read']);
    expect(levelPermissions(noteType, 'writer')).toEqual(['read', 'write']);
    expect(shareLevelOf(noteType, ['write', 'share'])).toBe('manager');
  });

  it('takes its text as Markdown or as a document, not both', () => {
    expect(NoteInputSchema.parse({ title: ' Plans ', markdown: '- a' })).toEqual({
      title: 'Plans',
      markdown: '- a',
    });
    expect(
      NoteInputSchema.safeParse({
        markdown: 'a',
        content: { type: 'doc', content: [{ type: 'title' }] },
      }).success,
    ).toBe(false);
    expect(NoteInputSchema.safeParse({ color: 'brown' }).success).toBe(false);
  });

  it('takes the six tints', () => {
    expect(NOTE_COLORS).toEqual(['blue', 'coral', 'mint', 'butter', 'peach', 'lilac']);
  });

  it('can be provided with its eleven tools, said in both languages', () => {
    const tools = Object.keys(noteType.tools);
    expect(tools).toHaveLength(11);
    const provides = { [noteType.id]: { operations: ['list', 'read'], tools } };
    expect(manifestProblems({ permissions: [], types: [noteType], provides })).toEqual([]);
    for (const locale of ['en', 'fr'] as const) {
      expect(Object.keys(noteType.messages[locale]?.tools ?? {})).toEqual(tools);
    }
  });

  it('shows what a tool is about to do from its input', () => {
    expect(resolveToolPreview(noteType, 'create', { text: 'Milk' }, 'en')).toMatchObject({
      shape: 'note',
      title: 'Untitled',
      excerpt: 'Milk',
    });
  });

  it('names the items it ticks', () => {
    expect(NoteItemsChangeSchema.safeParse({ action: 'check', checked: true }).success).toBe(false);
    expect(NoteItemsChangeSchema.safeParse({ action: 'uncheck-all' }).success).toBe(true);
  });
});

describe('collaboration documents', () => {
  it('name a note by its owner and id', () => {
    const name = collaborationDocumentName({ ownerId: 'ada', noteId: 'n/1' });
    expect(name).toBe('ada/n/1');
    expect(parseCollaborationDocumentName(name)).toEqual({ ownerId: 'ada', noteId: 'n/1' });
    expect(parseCollaborationDocumentName('nothing')).toBeUndefined();
    expect(parseCollaborationDocumentName('/x')).toBeUndefined();
  });
});

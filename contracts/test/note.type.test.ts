import {
  EntityTypeDefinitionSchema,
  levelPermissions,
  shareLevelOf,
  typePermissionsOf,
} from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import { collaborationDocumentName, parseCollaborationDocumentName } from '../src/api/index.ts';
import { NoteInputSchema, noteType } from '../src/index.ts';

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

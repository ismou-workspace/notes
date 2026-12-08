import {
  EntityTypeDefinitionSchema,
  LiveTopicSchema,
  levelPermissions,
  shareLevelOf,
  typePermissionsOf,
} from '@ismou-workspace/contracts';
import { describe, expect, it } from 'vitest';
import {
  collaborationDocumentName,
  NOTES_TOPICS,
  parseCollaborationDocumentName,
} from '../src/api/index.ts';
import { NoteInputSchema, NoteListParamsSchema, noteType } from '../src/index.ts';

describe('notes.note', () => {
  it('is a valid definition, a Markdown file', () => {
    expect(EntityTypeDefinitionSchema.parse(noteType)).toEqual(noteType);
    expect(noteType.file).toEqual({
      operation: 'markdown',
      nameField: 'title',
      contentTypeField: 'contentType',
      sizeField: 'size',
    });
    expect(noteType.schema).toMatchObject({
      properties: expect.objectContaining({ title: expect.anything(), preview: expect.anything() }),
    });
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

  it('lists the trash apart', () => {
    expect(NoteListParamsSchema.parse({ trashed: 'true' })).toEqual({ trashed: 'true' });
    expect(NoteListParamsSchema.safeParse({ trashed: 'maybe' }).success).toBe(false);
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

describe('the topics', () => {
  it('are topics an app may report', () => {
    for (const topic of Object.values(NOTES_TOPICS)) {
      expect(LiveTopicSchema.parse(topic)).toBe(topic);
    }
  });
});

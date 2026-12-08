import type { ProviderEntity, ProviderEntityList } from '@ismou-workspace/contracts';
import {
  NOTE_OPERATIONS,
  NOTE_TYPE_ID,
  type Note,
  type NoteContent,
  type NoteImage,
  type NoteVersion,
  type NoteVersionList,
} from '@ismou-workspace/notes-contracts';
import { attachmentSource, emptyNoteContent } from '@ismou-workspace/notes-contracts/editor';
import { createTestImage } from '@ismou-workspace/test-kit/images';
import { describe, expect, it } from 'vitest';
import {
  ADA,
  createNotesTest,
  GRACE,
  json,
  PROVIDED_NOTES,
  providedNote,
  providedOperation,
} from './support/notes-test-app';

const dataOf = (entity: ProviderEntity) => entity.data as Note;

describe('the notes provider', () => {
  it('creates a note from Markdown, its first heading the title', async () => {
    const test = createNotesTest();
    const note = await test.createNote(ADA, {
      markdown: '# Groceries\n\n- [x] Eggs\n- [ ] Butter\n\nFrom the **market**.',
      color: 'yellow',
    });
    expect(note.url).toBe(`http://localhost:4800/notes/${ADA}/${note.id}`);
    expect(dataOf(note)).toMatchObject({
      title: 'Groceries',
      color: 'yellow',
      tasks: { total: 2, done: 1 },
      trashedAt: null,
      createdBy: { accountId: ADA, appId: 'notes' },
      contentType: 'text/markdown',
    });
    expect(dataOf(note).preview).toContain('**market**');
    expect(dataOf(note).size).toBeGreaterThan(20);
    expect(test.activities).toEqual([
      expect.objectContaining({ action: 'notes:note-created', details: { noteId: note.id } }),
    ]);
  });

  it('creates an empty note, and refuses a document a note cannot hold', async () => {
    const test = createNotesTest();
    expect(dataOf(await test.createNote(ADA))).toMatchObject({ title: '', words: 0 });
    const refused = await test.provider('POST', PROVIDED_NOTES, {
      ownerId: ADA,
      body: { content: { type: 'doc', content: [{ type: 'video' }] } },
    });
    expect(refused.status).toBe(400);
  });

  it('lists the owner’s notes, searches them, and keeps the trash apart', async () => {
    const test = createNotesTest();
    const plans = await test.createNote(ADA, { title: 'Plans', markdown: 'Visit the museum' });
    const ideas = await test.createNote(ADA, { title: 'Ideas' });
    await test.createNote(GRACE, { title: 'Grace’s' });
    const titles = async (query = '') =>
      (
        await json<ProviderEntityList>(test.provider('GET', `${PROVIDED_NOTES}${query}`))
      ).entities.map((entity) => dataOf(entity).title);
    expect((await titles()).sort()).toEqual(['Ideas', 'Plans']);
    expect(await titles('?search=MUSEUM')).toEqual(['Plans']);

    await test.provider('PATCH', providedNote(ideas.id), { ownerId: ADA, body: { trashed: true } });
    expect(await titles()).toEqual(['Plans']);
    expect(await titles('?trashed=true')).toEqual(['Ideas']);
    expect(plans.id).toBeTruthy();
  });

  it('answers a share for the shared note only', async () => {
    const test = createNotesTest();
    const shared = await test.createNote(ADA, { title: 'Shared' });
    const other = await test.createNote(ADA, { title: 'Other' });
    const within = { type: NOTE_TYPE_ID, id: shared.id };
    const list = await json<ProviderEntityList>(
      test.provider('GET', PROVIDED_NOTES, { ownerId: ADA, actorId: GRACE, within }),
    );
    expect(list.entities.map((entity) => entity.id)).toEqual([shared.id]);
    const read = await test.provider('GET', providedNote(other.id), {
      ownerId: ADA,
      actorId: GRACE,
      within,
    });
    expect(read.status).toBe(404);
  });

  it('renames, rewrites and colours a note, recording who changed it', async () => {
    const test = createNotesTest();
    const note = await test.createNote(ADA, { title: 'Draft', markdown: 'First words' });
    const renamed = await json<ProviderEntity>(
      test.provider('PATCH', providedNote(note.id), {
        ownerId: ADA,
        actorId: GRACE,
        body: { title: 'Final', color: 'green' },
      }),
    );
    expect(dataOf(renamed)).toMatchObject({
      title: 'Final',
      color: 'green',
      excerpt: 'First words',
      updatedBy: GRACE,
    });

    const rewritten = await json<ProviderEntity>(
      test.provider('PATCH', providedNote(note.id), {
        ownerId: ADA,
        body: { markdown: '## Section\n\nNew words' },
      }),
    );
    expect(dataOf(rewritten)).toMatchObject({ title: 'Final', excerpt: 'Section New words' });
    const markdown = await test.provider(
      'GET',
      providedOperation(note.id, NOTE_OPERATIONS.markdown),
    );
    expect(markdown.headers.get('content-type')).toContain('text/markdown');
    expect(markdown.headers.get('content-disposition')).toContain('Final.md');
    expect(await markdown.text()).toBe('# Final\n\n## Section\n\nNew words\n');
  });

  it('changes nothing in the trash but taking it out', async () => {
    const test = createNotesTest();
    const note = await test.createNote(ADA, { title: 'Old' });
    const trashed = await json<ProviderEntity>(
      test.provider('PATCH', providedNote(note.id), { ownerId: ADA, body: { trashed: true } }),
    );
    expect(dataOf(trashed).trashedAt).not.toBeNull();
    const edit = await test.provider('PATCH', providedNote(note.id), {
      ownerId: ADA,
      body: { title: 'New' },
    });
    expect(edit.status).toBe(409);
    const restored = await json<ProviderEntity>(
      test.provider('PATCH', providedNote(note.id), {
        ownerId: ADA,
        body: { trashed: false, title: 'New' },
      }),
    );
    expect(dataOf(restored)).toMatchObject({ trashedAt: null, title: 'New' });
    expect(test.activities.map((report) => report.action)).toEqual([
      'notes:note-created',
      'notes:note-trashed',
      'notes:note-restored',
    ]);
  });

  it('keeps images private, served through the note', async () => {
    const test = createNotesTest();
    const note = await test.createNote(ADA, { title: 'Photos' });
    const form = new FormData();
    form.set('file', await createTestImage({ width: 3000, height: 1500 }));
    const upload = await test.provider('POST', providedOperation(note.id, NOTE_OPERATIONS.images), {
      ownerId: ADA,
      body: form,
    });
    expect(upload.status).toBe(201);
    const image = (await upload.json()) as NoteImage;
    expect(image).toMatchObject({ width: 2560, height: 1280 });

    const content: NoteContent = emptyNoteContent('Photos', [
      { type: 'image', attrs: { src: attachmentSource(image.id), alt: 'Sea' } },
      { type: 'paragraph', content: [{ type: 'text', text: 'At the beach' }] },
    ]);
    const updated = await json<ProviderEntity>(
      test.provider('PATCH', providedNote(note.id), { ownerId: ADA, body: { content } }),
    );
    expect(dataOf(updated).image).toEqual(image);

    const bytes = await test.provider(
      'GET',
      `${providedOperation(note.id, NOTE_OPERATIONS.image)}?id=${image.id}`,
    );
    expect(bytes.status).toBe(200);
    expect(bytes.headers.get('content-type')).toBe('image/webp');
    expect(bytes.headers.get('cache-control')).toContain('immutable');

    // Another note's image is none of this one's.
    const other = await test.createNote(ADA);
    const elsewhere = await test.provider(
      'GET',
      `${providedOperation(other.id, NOTE_OPERATIONS.image)}?id=${image.id}`,
    );
    expect(elsewhere.status).toBe(404);

    // Its Markdown points at the image through the core, through the share when there is one.
    const markdown = await test.provider(
      'GET',
      providedOperation(note.id, NOTE_OPERATIONS.markdown),
      { ownerId: ADA, actorId: GRACE, within: { type: NOTE_TYPE_ID, id: note.id } },
    );
    expect(await markdown.text()).toContain(
      `![Sea](http://localhost:4000/api/entities/notes.note/notes/${ADA}/${note.id}/operations/image?id=${image.id}&via=notes.note%3A${note.id})`,
    );
  });

  it('refuses what is no image', async () => {
    const test = createNotesTest();
    const note = await test.createNote(ADA);
    const form = new FormData();
    form.set('file', new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' }));
    const upload = await test.provider('POST', providedOperation(note.id, NOTE_OPERATIONS.images), {
      ownerId: ADA,
      body: form,
    });
    expect(upload.status).toBe(415);
  });

  it('keeps the history of what replaced its text, and restores it', async () => {
    const test = createNotesTest();
    const note = await test.createNote(ADA, { title: 'Essay', markdown: 'First draft' });
    await test.provider('PATCH', providedNote(note.id), {
      ownerId: ADA,
      body: { markdown: 'Second draft' },
    });
    const { versions } = await json<NoteVersionList>(
      test.provider('GET', providedOperation(note.id, NOTE_OPERATIONS.versions)),
    );
    expect(versions).toHaveLength(2);
    const first = versions[1];
    if (!first) throw new Error('Expected the first version.');
    const version = await json<NoteVersion>(
      test.provider('GET', `${providedOperation(note.id, NOTE_OPERATIONS.version)}?id=${first.id}`),
    );
    expect(JSON.stringify(version.content)).toContain('First draft');

    const restore = await test.provider(
      'POST',
      providedOperation(note.id, NOTE_OPERATIONS.restoreVersion),
      { ownerId: ADA, body: { id: first.id } },
    );
    expect(restore.status).toBe(204);
    const restored = await json<ProviderEntity>(test.provider('GET', providedNote(note.id)));
    expect(dataOf(restored).excerpt).toBe('First draft');
    const content = await json<NoteContent>(
      test.provider('GET', providedOperation(note.id, NOTE_OPERATIONS.content)),
    );
    expect(content.content[0]).toEqual({
      type: 'title',
      content: [{ type: 'text', text: 'Essay' }],
    });
  });

  it('deletes a note with its images', async () => {
    const test = createNotesTest();
    const note = await test.createNote(ADA);
    const form = new FormData();
    form.set('file', await createTestImage({ width: 16, height: 16 }));
    await test.provider('POST', providedOperation(note.id, NOTE_OPERATIONS.images), {
      ownerId: ADA,
      body: form,
    });
    expect(test.storage.files.size).toBe(1);
    const deleted = await test.provider('DELETE', providedNote(note.id), { ownerId: ADA });
    expect(deleted.status).toBe(204);
    expect(test.storage.files.size).toBe(0);
    // The platform tells the core it is gone for good.
    expect((await test.provider('GET', providedNote(note.id))).status).toBe(410);
    expect(test.activities.at(-1)).toMatchObject({ action: 'notes:note-deleted' });
  });
});

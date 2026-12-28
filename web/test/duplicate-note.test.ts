import { entityOperationUrl, entityTarget } from '@ismou-workspace/app-react';
import { NOTE_OPERATIONS } from '@ismou-workspace/notes-contracts';
import { attachmentSource } from '@ismou-workspace/notes-contracts/editor';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { NoteEntity } from '../src/features/notes/note-entity';

const uploads = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock('@ismou-workspace/web-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ismou-workspace/web-kit')>()),
  uploadForm: uploads.send,
}));
// The files share their modules: those another loaded would keep the real upload.
vi.resetModules();
const { duplicateNote } = await import('../src/features/notes/duplicate-note');

const noteNamed = (id: string) =>
  ({
    type: 'notes.note',
    providerId: 'notes',
    ownerId: 'ada',
    id,
    access: { permissions: ['read', 'write'], via: null },
    data: { kind: 'page', title: 'Plans', color: 'blue', cover: null },
  }) as unknown as NoteEntity;

const image = (id: string) => ({ type: 'image', attrs: { src: attachmentSource(id), alt: id } });
const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const documentOf = (...body: object[]) => ({
  type: 'doc',
  content: [{ type: 'title', content: [{ type: 'text', text: 'Plans' }] }, ...body],
});

/** The core: the note's text, and its images but those `missing`. */
function serve(content: object, missing: string[] = []) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
    const url = new URL(input instanceof Request ? input.url : String(input), 'http://notes.test');
    const id = url.searchParams.get('id');
    if (id === null) return Response.json(content);
    return missing.includes(id) ? new Response(null, { status: 404 }) : new Response(id);
  });
  vi.stubGlobal('fetch', fetchMock);
}

const create = vi.fn(async (_body: object) => noteNamed('copy'));
const update = vi.fn(async (_note: NoteEntity, _body: object) => undefined);
const duplicate = () =>
  duplicateNote(noteNamed('n1'), { title: 'Copy of Plans', create, update } as never);
const bodyOf = (input: unknown) =>
  (input as { content: { content: object[] } }).content.content.slice(1);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
  uploads.send.mockReset();
});

describe('duplicating a note', () => {
  it('gives the copy its own copy of each image, where the note has them', async () => {
    serve(documentOf(paragraph('Hi'), image('i1'), { type: 'blockquote', content: [image('i2')] }));
    let count = 0;
    uploads.send.mockImplementation(async () => ({ id: `new-${++count}` }));

    expect(await duplicate()).toMatchObject({ note: { id: 'copy' }, complete: true });

    expect(create.mock.calls[0]?.[0]).toMatchObject({ color: 'blue' });
    expect(bodyOf(create.mock.calls[0]?.[0])).toEqual([
      paragraph('Hi'),
      { type: 'blockquote', content: [{ type: 'paragraph' }] },
    ]);
    expect(uploads.send.mock.calls[0]?.[0]).toBe(
      entityOperationUrl(entityTarget(noteNamed('copy')), NOTE_OPERATIONS.images),
    );
    expect(bodyOf(update.mock.calls[0]?.[1])).toMatchObject([
      paragraph('Hi'),
      { attrs: { src: attachmentSource('new-1'), alt: 'i1' } },
      { content: [{ attrs: { src: attachmentSource('new-2') } }] },
    ]);
  });

  it('keeps the copy without the images that could not be copied, and says so', async () => {
    serve(documentOf(image('i1'), image('i2')), ['i1']);
    uploads.send.mockResolvedValue({ id: 'new' });

    expect((await duplicate()).complete).toBe(false);
    expect(bodyOf(update.mock.calls[0]?.[1])).toMatchObject([
      { attrs: { src: attachmentSource('new') } },
    ]);
  });

  it('makes a list of a list, and copies its cover as a picture of the copy', async () => {
    serve(documentOf(paragraph('Hi')));
    uploads.send.mockResolvedValue({ id: 'new-cover' });
    const list = noteNamed('n1');
    Object.assign(list.data, { kind: 'list', cover: { id: 'c1', width: 4, height: 3 } });

    const done = await duplicateNote(list, { title: 'Copy', create, update } as never);

    expect(done.complete).toBe(true);
    expect(create.mock.calls[0]?.[0]).toMatchObject({ kind: 'list' });
    expect(update.mock.calls[0]?.[1]).toEqual({ cover: 'new-cover' });
  });

  it('writes a note without images once', async () => {
    serve(documentOf(paragraph('Hi')));

    expect((await duplicate()).complete).toBe(true);
    expect(update).not.toHaveBeenCalled();
  });
});

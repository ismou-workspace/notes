import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import {
  APP_PROTOCOL_PATHS,
  AppPackageSourceSchema,
  PACKED_FIELDS,
  type ProviderEntityList,
  SECURITY_EVENT_CONTENT_TYPE,
  SECURITY_EVENTS,
} from '@ismou-workspace/contracts';
import { NOTE_OPERATIONS, NOTE_TYPE_ID } from '@ismou-workspace/notes-contracts';
import {
  type Label,
  NOTES_API_PATHS,
  NOTES_TOPICS,
  type NoteOrganization,
  type NotePlace,
} from '@ismou-workspace/notes-contracts/api';
import { attachmentSource, emptyNoteContent } from '@ismou-workspace/notes-contracts/editor';
import { createTestImage } from '@ismou-workspace/test-kit/images';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { noteImages, notes } from '../src/database/schema';
import { ORPHAN_IMAGE_MS } from '../src/modules/notes/note.service';
import { notesManifest } from '../src/notes.manifest';
import {
  ADA,
  createNotesTest,
  GRACE,
  json,
  type NotesTest,
  PROVIDED_NOTES,
  providedNote,
  providedOperation,
} from './support/notes-test-app';

/**
 * The accounts whose arrangement the app reported changed (live updates), sorted, since the
 * last call (reports of the same change, close together, go as one).
 */
async function organizationChanges(test: NotesTest): Promise<string[]> {
  const changes = await test.core.changes();
  test.core.state.changeReports.length = 0;
  const accounts = changes.flatMap((change) =>
    change.kind === 'topic' &&
    change.topic === NOTES_TOPICS.organization &&
    change.accountId !== null
      ? [change.accountId]
      : [],
  );
  return [...new Set(accounts)].sort();
}

describe('how each account arranges notes', () => {
  it('pins, archives and labels notes, each account its own way', async () => {
    const test = createNotesTest();
    const ada = test.signIn(ADA);
    const grace = test.signIn(GRACE);
    const note = await test.createNote(ADA, { title: 'Trip' });
    const member = { ownerId: ADA, noteId: note.id };

    const travel = await json<Label>(
      test.send(ada, 'POST', NOTES_API_PATHS.labels, { name: ' Travel ', color: 'blue' }),
    );
    expect(travel).toMatchObject({ name: 'Travel', color: 'blue' });
    const place = await json<NotePlace>(
      test.send(ada, 'PUT', NOTES_API_PATHS.place, {
        ...member,
        pinned: true,
        labelIds: [travel.id],
      }),
    );
    expect(place).toEqual({ ...member, pinned: true, archived: false, labelIds: [travel.id] });

    // Grace can't use Ada's label, and sees none of Ada's arrangement.
    const foreign = await test.send(grace, 'PUT', NOTES_API_PATHS.place, {
      ...member,
      labelIds: [travel.id],
    });
    expect(foreign.status).toBe(404);
    expect(
      await json<NoteOrganization>(test.send(grace, 'GET', NOTES_API_PATHS.organization)),
    ).toEqual({ labels: [], places: [] });
    // Ada's pages read her arrangement again; Grace's refusal changed nothing.
    expect(await organizationChanges(test)).toEqual([ADA]);

    await test.send(ada, 'PUT', NOTES_API_PATHS.place, {
      ...member,
      pinned: false,
      archived: true,
    });
    expect(
      await json<NoteOrganization>(test.send(ada, 'GET', NOTES_API_PATHS.organization)),
    ).toEqual({
      labels: [travel],
      places: [{ ...member, pinned: false, archived: true, labelIds: [travel.id] }],
    });

    // A label deleted leaves its notes; a note deleted leaves every arrangement.
    await test.send(ada, 'DELETE', NOTES_API_PATHS.label.replace(':labelId', travel.id));
    expect(
      (await json<NoteOrganization>(test.send(ada, 'GET', NOTES_API_PATHS.organization))).places,
    ).toEqual([{ ...member, pinned: false, archived: true, labelIds: [] }]);
    await test.provider('DELETE', providedNote(note.id), { ownerId: ADA });
    expect(
      (await json<NoteOrganization>(test.send(ada, 'GET', NOTES_API_PATHS.organization))).places,
    ).toEqual([]);
  });

  it('renames labels and refuses strangers', async () => {
    const test = createNotesTest();
    const ada = test.signIn(ADA);
    const label = await json<Label>(
      test.send(ada, 'POST', NOTES_API_PATHS.labels, { name: 'Work', color: 'red' }),
    );
    const path = NOTES_API_PATHS.label.replace(':labelId', label.id);
    expect(
      await json<Label>(test.send(ada, 'PATCH', path, { name: 'Office', color: 'violet' })),
    ).toEqual({ id: label.id, name: 'Office', color: 'violet' });
    expect((await test.send(test.signIn(GRACE), 'DELETE', path)).status).toBe(404);
    expect((await test.send({}, 'GET', NOTES_API_PATHS.organization)).status).toBe(401);
    expect(await organizationChanges(test)).toEqual([ADA]);
    await test.send(ada, 'DELETE', path);
    expect(await organizationChanges(test)).toEqual([ADA]);
  });

  it('tells whoever arranged a note gone for good', async () => {
    const test = createNotesTest();
    const note = await test.createNote(ADA, { title: 'Shared' });
    const member = { ownerId: ADA, noteId: note.id };
    const grace = test.signIn(GRACE);
    const label = await json<Label>(
      test.send(grace, 'POST', NOTES_API_PATHS.labels, { name: 'Later', color: 'green' }),
    );
    await test.send(grace, 'PUT', NOTES_API_PATHS.place, { ...member, labelIds: [label.id] });
    await test.send(test.signIn(ADA), 'PUT', NOTES_API_PATHS.place, { ...member, pinned: true });
    expect(await organizationChanges(test)).toEqual([ADA, GRACE].sort());

    await test.provider('DELETE', providedNote(note.id), { ownerId: ADA });
    expect(await organizationChanges(test)).toEqual([ADA, GRACE].sort());
  });
});

describe('maintenance', () => {
  it('empties the trash of notes trashed a month ago', async () => {
    const test = createNotesTest();
    const old = await test.createNote(ADA, { title: 'Old' });
    const recent = await test.createNote(ADA, { title: 'Recent' });
    for (const note of [old, recent]) {
      await test.provider('PATCH', providedNote(note.id), {
        ownerId: ADA,
        body: { trashed: true },
      });
    }
    test.database
      .update(notes)
      .set({ trashedAt: new Date(Date.now() - 31 * 24 * 60 * 60 * 1000) })
      .where(eq(notes.id, old.id))
      .run();
    expect(await test.notes.noteService.emptyTrash()).toBe(1);
    const trash = await json<ProviderEntityList>(
      test.provider('GET', `${PROVIDED_NOTES}?trashed=true`),
    );
    expect(trash.entities.map((entity) => entity.id)).toEqual([recent.id]);
    // The trash's pages read it again (live updates).
    const deleted = (await test.core.changes()).filter(
      (change) => change.kind === 'entity' && change.change === 'deleted',
    );
    expect(deleted).toEqual([
      {
        kind: 'entity',
        type: NOTE_TYPE_ID,
        ownerId: ADA,
        id: old.id,
        change: 'deleted',
        ancestors: [],
      },
    ]);
  });

  it('drops the images nothing shows any more', async () => {
    const test = createNotesTest();
    const note = await test.createNote(ADA);
    const upload = async () => {
      const form = new FormData();
      form.set('file', await createTestImage({ width: 8, height: 8 }));
      return json<{ id: string }>(
        test.provider('POST', providedOperation(note.id, NOTE_OPERATIONS.images), {
          ownerId: ADA,
          body: form,
        }),
      );
    };
    const shown = await upload();
    const dropped = await upload();
    await test.provider('PATCH', providedNote(note.id), {
      ownerId: ADA,
      body: {
        content: emptyNoteContent('', [
          { type: 'image', attrs: { src: attachmentSource(shown.id) } },
        ]),
      },
    });
    test.database
      .update(noteImages)
      .set({ orphanedAt: new Date(Date.now() - ORPHAN_IMAGE_MS - 1000) })
      .where(eq(noteImages.id, dropped.id))
      .run();
    expect(await test.notes.noteService.dropOrphanImages()).toBe(1);
    expect(test.storage.files.size).toBe(1);
    const read = (id: string) =>
      test.provider('GET', `${providedOperation(note.id, NOTE_OPERATIONS.image)}?id=${id}`);
    expect((await read(shown.id)).status).toBe(200);
    expect((await read(dropped.id)).status).toBe(404);
  });
});

describe('account deletion', () => {
  it('drops the deleted account’s notes, their images and its labels', async () => {
    const test = createNotesTest();
    const ada = test.signIn(ADA);
    const grace = test.signIn(GRACE);
    const adas = await test.createNote(ADA, { title: 'Ada’s' });
    const graces = await test.createNote(GRACE, { title: 'Grace’s' });
    const form = new FormData();
    form.set('file', await createTestImage({ width: 8, height: 8 }));
    await test.provider('POST', providedOperation(adas.id, NOTE_OPERATIONS.images), {
      ownerId: ADA,
      body: form,
    });
    await test.send(ada, 'POST', NOTES_API_PATHS.labels, { name: 'Mine', color: 'green' });
    await test.send(grace, 'PUT', NOTES_API_PATHS.place, {
      ownerId: ADA,
      noteId: adas.id,
      pinned: true,
    });
    expect(await organizationChanges(test)).toEqual([ADA, GRACE].sort());

    const notice = async () =>
      test.app.request(APP_PROTOCOL_PATHS.events, {
        method: 'POST',
        headers: { 'content-type': SECURITY_EVENT_CONTENT_TYPE },
        body: await test.core.securityEvent(SECURITY_EVENTS.accountDeleted, ADA),
      });
    // The core may announce it twice.
    expect((await notice()).status).toBe(202);
    expect((await notice()).status).toBe(202);

    const listOf = async (ownerId: string) =>
      (await json<ProviderEntityList>(test.provider('GET', PROVIDED_NOTES, { ownerId }))).entities;
    expect(await listOf(ADA)).toEqual([]);
    expect((await listOf(GRACE)).map((entity) => entity.id)).toEqual([graces.id]);
    expect(test.storage.files.size).toBe(0);
    expect(
      await json<NoteOrganization>(test.send(grace, 'GET', NOTES_API_PATHS.organization)),
    ).toEqual({ labels: [], places: [] });
    expect(
      await json<NoteOrganization>(
        test.send(test.signIn(ADA), 'GET', NOTES_API_PATHS.organization),
      ),
    ).toEqual({ labels: [], places: [] });
    // Grace's pin of Ada's note is gone: her pages read her arrangement again.
    expect(await organizationChanges(test)).toEqual([GRACE]);
  });
});

const require = createRequire(import.meta.url);
/** The app's folder: its package file (each release names its runtime and bundle there). */
const APP_FOLDER = resolve(import.meta.dirname, '../..');

describe('the package file', () => {
  // What is written by hand: each release adds its format, platform, runtime and bundle.
  const written = JSON.parse(readFileSync(resolve(APP_FOLDER, 'ismou-app.json'), 'utf8'));
  for (const field of PACKED_FIELDS) delete written[field];
  const source = AppPackageSourceSchema.parse(written);

  it('describes this app, and ships the mark the design system draws for it', () => {
    expect(source.id).toBe(notesManifest.id);
    const mark = require.resolve('@ismou-workspace/ui/favicons/notes.svg');
    expect(readFileSync(resolve(APP_FOLDER, source.icon ?? ''), 'utf8')).toBe(
      readFileSync(mark, 'utf8'),
    );
  });
});

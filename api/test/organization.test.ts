import {
  APP_PROTOCOL_PATHS,
  type ProviderEntity,
  type ProviderEntityList,
  SECURITY_EVENT_CONTENT_TYPE,
  SECURITY_EVENTS,
} from '@ismou-workspace/contracts';
import { NOTE_OPERATIONS, NOTE_TYPE_ID, type Note } from '@ismou-workspace/notes-contracts';
import {
  LABELS_MAX,
  type Label,
  type LabelDeletion,
  type LabelList,
  NOTES_API_PATHS,
  NOTES_TOPICS,
} from '@ismou-workspace/notes-contracts/api';
import { attachmentSource, emptyNoteContent } from '@ismou-workspace/notes-contracts/editor';
import { createTestImage } from '@ismou-workspace/test-kit/images';
import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { noteImages, notePlaces, notes } from '../src/database/schema';
import { ORPHAN_IMAGE_MS } from '../src/modules/notes/note.service';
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

/** What the app reported changed (live updates) since the last call, each as one line. */
async function reports(test: NotesTest): Promise<string[]> {
  const changes = await test.core.changes();
  test.core.state.changeReports.length = 0;
  const lines = changes.flatMap((change) => {
    if (change.kind === 'topic') return [`${change.topic} of ${change.accountId}`];
    return change.kind === 'entity' ? [`note ${change.id} ${change.change}`] : [];
  });
  return [...new Set(lines)].sort();
}

const labelPath = (id: string) => NOTES_API_PATHS.label.replace(':labelId', id);

/** A test, Ada signed in, two notes of hers, and the reads of how an account keeps them. */
async function setup() {
  const test = createNotesTest();
  const ada = test.signIn(ADA);
  const trip = await test.createNote(ADA, { title: 'Trip' });
  const work = await test.createNote(ADA, { title: 'Work' });
  const member = (id: string) => ({ ownerId: ADA, noteId: id });
  const place = (places: object[], headers = ada) =>
    test.send(headers, 'PUT', NOTES_API_PATHS.places, { places });
  const createLabel = (body: object, headers = ada) =>
    test.send(headers, 'POST', NOTES_API_PATHS.labels, body);
  const mineOf = async (id: string, actorId = ADA) =>
    (
      await json<ProviderEntity>(
        test.provider('GET', providedNote(id), {
          ownerId: ADA,
          actorId,
          ...(actorId !== ADA && { within: { type: NOTE_TYPE_ID, id } }),
        }),
      )
    ).data as Note;
  const labelsOf = async (headers = ada) =>
    (await json<LabelList>(test.send(headers, 'GET', NOTES_API_PATHS.labels))).labels;
  await test.core.changes();
  test.core.state.changeReports.length = 0;
  return { test, ada, trip, work, member, place, createLabel, mineOf, labelsOf };
}

describe('how each account arranges notes', () => {
  it('pins, archives and labels notes, each account its own way, and reports the notes', async () => {
    const { test, trip, work, member, place, createLabel, mineOf } = await setup();
    const travel = await json<Label>(createLabel({ name: ' Travel ', color: 'blue' }));
    expect(travel).toMatchObject({ name: 'Travel', color: 'blue' });
    expect(await reports(test)).toEqual([`${NOTES_TOPICS.labels} of ${ADA}`]);

    const placed = await place([
      { ...member(trip.id), pinned: true, labelIds: [travel.id] },
      { ...member(work.id), archived: true },
    ]);
    expect(placed.status).toBe(204);
    expect((await mineOf(trip.id)).mine).toEqual({
      pinned: true,
      archived: false,
      labelIds: [travel.id],
    });
    expect((await mineOf(work.id)).mine).toMatchObject({ archived: true });
    expect(await reports(test)).toEqual(
      [`note ${trip.id} updated`, `note ${work.id} updated`].sort(),
    );

    test.share(ADA, trip.id, GRACE, ['read']);
    expect((await mineOf(trip.id, GRACE)).mine).toEqual({
      pinned: false,
      archived: false,
      labelIds: [],
    });
  });

  it('applies a batch whole or not at all', async () => {
    const { test, trip, work, member, place, createLabel, mineOf } = await setup();
    const own = await json<Label>(createLabel({ name: 'Mine', color: 'mint' }, test.signIn(GRACE)));
    const refused = await place([
      { ...member(trip.id), pinned: true },
      { ...member(work.id), labelIds: [own.id] },
    ]);
    expect(refused.status).toBe(404);
    expect((await mineOf(trip.id)).mine.pinned).toBe(false);
  });

  it('creates a label with its notes, and again after a deletion', async () => {
    const { test, ada, trip, work, member, createLabel, mineOf, labelsOf } = await setup();
    const notes = [member(trip.id), member(work.id)];
    const label = await json<Label>(createLabel({ name: 'Later', color: 'coral', notes }));
    expect((await mineOf(work.id)).mine.labelIds).toEqual([label.id]);

    const deletion = await json<LabelDeletion>(test.send(ada, 'DELETE', labelPath(label.id)));
    expect(deletion.notes).toEqual(expect.arrayContaining(notes));
    expect(await labelsOf()).toEqual([]);
    expect((await mineOf(work.id)).mine.labelIds).toEqual([]);

    const again = await json<Label>(
      createLabel({ name: 'Later', color: 'coral', notes: deletion.notes }),
    );
    expect((await mineOf(trip.id)).mine.labelIds).toEqual([again.id]);
  });

  it('renames labels, refuses strangers, and holds two hundred at most', async () => {
    const { test, ada, createLabel } = await setup();
    const label = await json<Label>(createLabel({ name: 'Work', color: 'coral' }));
    expect(
      await json<Label>(
        test.send(ada, 'PATCH', labelPath(label.id), { name: 'Office', color: 'lilac' }),
      ),
    ).toEqual({ id: label.id, name: 'Office', color: 'lilac' });
    expect((await test.send(test.signIn(GRACE), 'DELETE', labelPath(label.id))).status).toBe(404);
    expect((await test.send({}, 'GET', NOTES_API_PATHS.labels)).status).toBe(401);
    expect((await test.send(ada, 'GET', '/api/organization')).status).toBe(404);

    for (let index = 1; index < LABELS_MAX; index += 1) {
      expect((await createLabel({ name: `Label ${index}`, color: 'blue' })).status).toBe(201);
    }
    expect((await createLabel({ name: 'One more', color: 'blue' })).status).toBe(409);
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
    await test.send(ada, 'POST', NOTES_API_PATHS.labels, { name: 'Mine', color: 'mint' });
    await test.send(grace, 'PUT', NOTES_API_PATHS.places, {
      places: [{ ownerId: ADA, noteId: adas.id, pinned: true }],
    });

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
    for (const headers of [grace, test.signIn(ADA)]) {
      expect(await json<LabelList>(test.send(headers, 'GET', NOTES_API_PATHS.labels))).toEqual({
        labels: [],
      });
    }
    expect(test.database.select().from(notePlaces).all()).toEqual([]);
  });
});

import { APP_PROTOCOL_PATHS } from '@ismou-workspace/contracts';
import { NOTE_OPERATIONS, type NoteImage } from '@ismou-workspace/notes-contracts';
import { NOTES_API_PATHS } from '@ismou-workspace/notes-contracts/api';
import { createTestImage } from '@ismou-workspace/test-kit/images';
import { describe, expect, it } from 'vitest';
import {
  ADA,
  createNotesTest,
  GRACE,
  json,
  type NotesTest,
  providedNote,
  providedOperation,
} from './support/notes-test-app';

const ask = async (
  test: NotesTest,
  path: string,
  kind: 'usage' | 'export' | 'trash',
  method = 'GET',
) =>
  test.app.request(path, {
    method,
    headers: {
      authorization: `Bearer ${await test.core.accountDataToken({ accountId: ADA, kind })}`,
    },
  });

/** The files of a pax tar, by path. */
function filesOf(tar: Buffer): Record<string, string> {
  const files: Record<string, string> = {};
  let longPath: string | undefined;
  for (let at = 0; at + 512 <= tar.length; ) {
    const header = tar.subarray(at, at + 512);
    if (header.every((byte) => byte === 0)) break;
    const text = (from: number, length: number) =>
      header
        .subarray(from, from + length)
        .toString()
        .replace(/\0.*$/s, '');
    const size = Number.parseInt(text(124, 12), 8);
    const content = tar.subarray(at + 512, at + 512 + size).toString();
    if (text(156, 1) === 'x') longPath = /\d+ path=(.*)\n/.exec(content)?.[1];
    else {
      files[longPath ?? text(0, 100)] = content;
      longPath = undefined;
    }
    at += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}

async function addImage(test: NotesTest, noteId: string) {
  const form = new FormData();
  form.set('file', await createTestImage({ width: 8, height: 8 }));
  return json<NoteImage>(
    test.provider('POST', providedOperation(noteId, NOTE_OPERATIONS.images), {
      ownerId: ADA,
      body: form,
    }),
  );
}

describe('the data of an account', () => {
  it('is weighed, exported with its pictures, and its trash emptied', async () => {
    const test = createNotesTest();
    const first = await test.createNote(ADA, { title: 'Plan', markdown: 'One' });
    const second = await test.createNote(ADA, { title: 'Plan', markdown: 'Two' });
    const gone = await test.createNote(ADA, { title: 'Gone', markdown: 'Three' });
    await test.createNote(GRACE, { title: 'Grace’s' });
    const image = await addImage(test, first.id);
    await test.provider('PATCH', providedNote(first.id), {
      ownerId: ADA,
      body: { cover: image.id },
    });
    await test.send(test.signIn(ADA), 'PUT', NOTES_API_PATHS.places, {
      places: [{ ownerId: ADA, noteId: second.id, archived: true }],
    });
    await test.provider('PATCH', providedNote(gone.id), { ownerId: ADA, body: { trashed: true } });

    const usage = await json<{ bytes: number; trashBytes: number }>(
      ask(test, APP_PROTOCOL_PATHS.usage, 'usage'),
    );
    expect(usage.trashBytes).toBe('# Gone\n\nThree\n'.length);
    expect(usage.bytes).toBeGreaterThan(usage.trashBytes + '# Plan\n\nOne\n'.length * 2);

    const exported = await ask(test, APP_PROTOCOL_PATHS.export, 'export');
    const files = filesOf(Buffer.from(await exported.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual([
      'Archive/Plan.md',
      `Images/${image.id}.webp`,
      'Plan.md',
    ]);
    expect(files['Plan.md']).toBe(`# Plan\n\n![](Images/${image.id}.webp)\n\nOne\n`);

    const emptied = await ask(test, APP_PROTOCOL_PATHS.emptyTrash, 'trash', 'POST');
    expect(await emptied.json()).toEqual({ items: 1, bytes: usage.trashBytes });
    expect((await test.provider('GET', providedNote(gone.id))).status).toBe(410);
  });

  it('numbers two notes of one title', async () => {
    const test = createNotesTest();
    await test.createNote(ADA, { title: 'Plan' });
    await test.createNote(ADA, { title: 'plan' });
    const exported = await ask(test, APP_PROTOCOL_PATHS.export, 'export');
    const files = filesOf(Buffer.from(await exported.arrayBuffer()));
    expect(Object.keys(files).sort()).toEqual(['Plan.md', 'plan (2).md']);
  });
});

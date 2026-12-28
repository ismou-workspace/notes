import { APP_PROTOCOL_PATHS, fillPath, type ToolResult } from '@ismou-workspace/contracts';
import { NOTE_TYPE_ID, type Note } from '@ismou-workspace/notes-contracts';
import { type LabelList, NOTES_API_PATHS } from '@ismou-workspace/notes-contracts/api';
import { describe, expect, it } from 'vitest';
import {
  ADA,
  createNotesTest,
  GRACE,
  json,
  type NotesTest,
  providedNote,
} from './support/notes-test-app';

interface Call {
  entity?: string;
  input?: object;
  actorId?: string;
}

function call(test: NotesTest, tool: string, { entity, input = {}, actorId }: Call) {
  const permission = tool === 'organize' ? 'read' : 'write';
  return test.provider(
    'POST',
    fillPath(APP_PROTOCOL_PATHS.providedTool, { type: NOTE_TYPE_ID, tool }),
    {
      ownerId: ADA,
      actorId,
      appId: 'artemis',
      permission: `${NOTE_TYPE_ID}:${permission}`,
      ...(actorId && entity && { within: { type: NOTE_TYPE_ID, id: entity } }),
      body: { ...(entity && { entity }), input },
    },
  );
}

async function run(test: NotesTest, tool: string, options: Call): Promise<ToolResult> {
  const response = await call(test, tool, options);
  expect(response.status, await response.clone().text()).toBe(200);
  return response.json() as Promise<ToolResult>;
}

/** Calls what a result says takes it back. */
async function undo(test: NotesTest, { undo }: ToolResult) {
  if (!undo) throw new Error('Expected an undo.');
  return run(test, undo.tool, { entity: undo.entity, input: undo.input });
}

/** The note a result answers. */
const answered = (result: ToolResult) => (result.entity as { data: Note }).data;

const noteOf = async (test: NotesTest, id: string) =>
  (await json<{ data: Note }>(test.provider('GET', providedNote(id)))).data;

const itemsOfNote = async (test: NotesTest, id: string) =>
  (await noteOf(test, id)).items.map(({ text, checked }) => `${checked ? 'x' : 'o'} ${text}`);

describe('the tools of a note', () => {
  it('creates a page or a list, and undoes it to the trash', async () => {
    const test = createNotesTest();
    const made = await run(test, 'create', {
      input: { kind: 'list', title: 'Shopping', text: 'Milk\n- [x] Eggs' },
    });
    const id = made.entity?.id ?? '';
    expect(await itemsOfNote(test, id)).toEqual(['o Milk', 'x Eggs']);
    expect((await noteOf(test, id)).createdBy.appId).toBe('artemis');
    await undo(test, made);
    expect((await noteOf(test, id)).trashedAt).not.toBeNull();

    const page = await run(test, 'create', { input: { text: '# Plan\n\nSee the sea' } });
    expect(answered(page).title).toBe('Plan');
  });

  it('adds to a note and replaces its text, both taken back', async () => {
    const test = createNotesTest();
    const list = await test.createNote(ADA, { kind: 'list', markdown: '- Milk' });
    const added = await run(test, 'append', { entity: list.id, input: { text: 'Eggs\nTea' } });
    expect(added.message).toBe('Added 2 items at the end.');
    expect(await itemsOfNote(test, list.id)).toEqual(['o Milk', 'o Eggs', 'o Tea']);
    await undo(test, added);
    expect(await itemsOfNote(test, list.id)).toEqual(['o Milk']);

    const page = await test.createNote(ADA, { title: 'Trip', markdown: 'First' });
    await run(test, 'append', { entity: page.id, input: { text: 'Second' } });
    expect((await noteOf(test, page.id)).excerpt).toBe('First Second');
    const replaced = await run(test, 'replace', { entity: page.id, input: { text: 'Other' } });
    expect(await noteOf(test, page.id)).toMatchObject({ title: 'Trip', excerpt: 'Other' });
    await undo(test, replaced);
    expect((await noteOf(test, page.id)).excerpt).toBe('First Second');
  });

  it('renames and colours, back to what was', async () => {
    const test = createNotesTest();
    const { id } = await test.createNote(ADA, { title: 'Old', color: 'blue' });
    const renamed = await run(test, 'rename', { entity: id, input: { title: 'New' } });
    const coloured = await run(test, 'color', { entity: id, input: { color: null } });
    expect(await noteOf(test, id)).toMatchObject({ title: 'New', color: null });
    await undo(test, coloured);
    await undo(test, renamed);
    expect(await noteOf(test, id)).toMatchObject({ title: 'Old', color: 'blue' });
  });

  it('ticks items by their text, or none of them', async () => {
    const test = createNotesTest();
    const { id } = await test.createNote(ADA, {
      kind: 'list',
      markdown: '- Milk\n- Eggs\n- Eggs',
    });
    for (const items of [['Milk', 'Coffee'], ['Eggs']]) {
      const refused = await call(test, 'tick', { entity: id, input: { items } });
      expect(refused.status).toBe(409);
    }
    expect((await noteOf(test, id)).tasks.done).toBe(0);
    const ticked = await run(test, 'tick', { entity: id, input: { items: ['Milk'] } });
    expect((await noteOf(test, id)).tasks.done).toBe(1);
    await undo(test, ticked);
    expect((await noteOf(test, id)).tasks.done).toBe(0);
  });

  it('arranges a shared note for the one asking, and undoes it', async () => {
    const test = createNotesTest();
    const { id } = await test.createNote(ADA);
    test.share(ADA, id, GRACE, ['read']);
    const filed = await run(test, 'organize', {
      entity: id,
      actorId: GRACE,
      input: { pinned: true, addLabels: ['Later'] },
    });
    expect(answered(filed).mine).toMatchObject({ pinned: true });
    expect(answered(filed).mine.labelIds).toHaveLength(1);
    expect((await noteOf(test, id)).mine.pinned).toBe(false);

    expect(filed.undo?.input).toEqual({ pinned: false, removeLabels: ['Later'] });
    const back = await run(test, 'organize', {
      entity: id,
      actorId: GRACE,
      input: filed.undo?.input ?? {},
    });
    expect(answered(back).mine).toEqual({
      pinned: false,
      archived: false,
      labelIds: [],
    });
    const { labels } = await json<LabelList>(
      test.send(test.signIn(GRACE), 'GET', NOTES_API_PATHS.labels),
    );
    expect(labels.map((label) => label.name)).toEqual(['Later']);
  });

  it('trashes, restores and deletes, for the owner only', async () => {
    const test = createNotesTest();
    const { id } = await test.createNote(ADA);
    test.share(ADA, id, GRACE, ['read', 'write']);
    expect((await call(test, 'trash', { entity: id, actorId: GRACE })).status).toBe(403);
    expect((await call(test, 'delete', { entity: id })).status).toBe(409);

    const trashed = await run(test, 'trash', { entity: id });
    await undo(test, trashed);
    expect((await noteOf(test, id)).trashedAt).toBeNull();
    await run(test, 'trash', { entity: id });
    await run(test, 'delete', { entity: id });
    expect((await test.provider('GET', providedNote(id))).status).toBe(410);
  });

  it('answers for the owner’s notes only', async () => {
    const test = createNotesTest();
    const other = await test.createNote(GRACE);
    const refused = await call(test, 'rename', { entity: other.id, input: { title: 'Mine' } });
    expect([404, 410]).toContain(refused.status);
  });
});

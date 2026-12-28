import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { HocuspocusProvider, HocuspocusProviderWebsocket } from '@hocuspocus/provider';
import { serve } from '@hono/node-server';
import type { ProviderEntity } from '@ismou-workspace/contracts';
import { NOTE_OPERATIONS, NOTE_TYPE_ID, type Note } from '@ismou-workspace/notes-contracts';
import {
  COLLABORATION_REFUSALS,
  CollaborationAccessMessageSchema,
  collaborationDocumentName,
  NOTES_API_PATHS,
} from '@ismou-workspace/notes-contracts/api';
import { emptyNoteContent, itemsOf } from '@ismou-workspace/notes-contracts/editor';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import * as Y from 'yjs';
import { readContent, writeContent } from '../src/modules/notes/note.document';
import {
  ADA,
  createNotesTest,
  GRACE,
  json,
  type NotesTest,
  PUBLIC_URL,
  providedNote,
  providedOperation,
} from './support/notes-test-app';

const cleanups: (() => void | Promise<void>)[] = [];

afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

/** The app on a real port: live editing needs a socket. */
async function listen(test: NotesTest): Promise<string> {
  const server = await new Promise<Server>((resolve) => {
    const started = serve({ fetch: test.app.fetch, port: 0 }, () => resolve(started as Server));
  });
  test.notes.start(server);
  cleanups.push(
    () =>
      new Promise<void>((resolve) => {
        test.notes.stop();
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  );
  const { port } = server.address() as AddressInfo;
  return `ws://127.0.0.1:${port}${NOTES_API_PATHS.collaboration}`;
}

/** A WebSocket of the browser: it sends the session cookie and the page's origin. */
function browserSocket(headers: { cookie: string; origin: string }) {
  return class extends WebSocket {
    constructor(url: string, protocols?: string | string[]) {
      super(url, protocols, { headers });
    }
  };
}

interface Editor {
  provider: HocuspocusProvider;
  document: Y.Doc;
  /** Resolves with the scope it got in with, or the reason it was refused. */
  outcome: Promise<{ scope: string } | { refused: string }>;
  stateless: string[];
}

function openEditor(
  url: string,
  session: { cookie: string; origin: string },
  ownerId: string,
  noteId: string,
  via: { type: string; id: string } | null = null,
): Editor {
  const document = new Y.Doc();
  const stateless: string[] = [];
  let settle: (value: { scope: string } | { refused: string }) => void = () => undefined;
  const outcome = new Promise<{ scope: string } | { refused: string }>((resolve) => {
    settle = resolve;
  });
  const socket = new HocuspocusProviderWebsocket({
    url,
    WebSocketPolyfill: browserSocket(session),
  });
  const provider = new HocuspocusProvider({
    websocketProvider: socket,
    name: collaborationDocumentName({ ownerId, noteId }),
    document,
    token: JSON.stringify({ via }),
    onAuthenticated: ({ scope }) => settle({ scope }),
    onAuthenticationFailed: ({ reason }) => settle({ refused: reason }),
    onStateless: ({ payload }) => stateless.push(payload),
  });
  // A socket of its own, which the provider uses once attached.
  provider.attach();
  cleanups.push(() => {
    provider.destroy();
    socket.destroy();
  });
  return { provider, document, outcome, stateless };
}

/** Waits until `check` holds (live editing is asynchronous). */
async function eventually(check: () => boolean | Promise<boolean>, timeout = 3000) {
  const started = Date.now();
  while (!(await check())) {
    if (Date.now() - started > timeout) throw new Error('Timed out.');
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
}

const synced = (provider: HocuspocusProvider) =>
  eventually(() => provider.isSynced && provider.unsyncedChanges === 0);

describe('live editing', () => {
  it('lets the owner edit, and saves what was typed', async () => {
    const test = createNotesTest();
    const url = await listen(test);
    const note = await test.createNote(ADA, { title: 'Draft', markdown: 'Hello' });
    const ada = openEditor(url, test.signIn(ADA), ADA, note.id);
    expect(await ada.outcome).toEqual({ scope: 'read-write' });
    await synced(ada.provider);
    expect(JSON.stringify(readContent(ada.document))).toContain('Hello');
    // Opening it changes nothing: no save is reported.
    expect(await test.core.changes()).toEqual([
      expect.objectContaining({ id: note.id, change: 'created' }),
    ]);

    writeContent(
      ada.document,
      emptyNoteContent('Final', [
        { type: 'paragraph', content: [{ type: 'text', text: 'Written live' }] },
      ]),
    );
    await synced(ada.provider);
    await eventually(async () => {
      const read = await json<ProviderEntity>(test.provider('GET', providedNote(note.id)));
      return (read.data as Note).title === 'Final';
    });
    const read = await json<ProviderEntity>(test.provider('GET', providedNote(note.id)));
    expect(read.data).toMatchObject({ excerpt: 'Written live', updatedBy: ADA });
    // Its lists read it again (live updates).
    expect(await test.core.changes()).toContainEqual({
      kind: 'entity',
      type: NOTE_TYPE_ID,
      ownerId: ADA,
      id: note.id,
      change: 'updated',
      ancestors: [],
    });
  });

  it('shows changes made through the API to the editors at once', async () => {
    const test = createNotesTest();
    const url = await listen(test);
    const note = await test.createNote(ADA, { title: 'Shared list' });
    const ada = openEditor(url, test.signIn(ADA), ADA, note.id);
    await ada.outcome;
    await synced(ada.provider);
    await test.provider('PATCH', providedNote(note.id), {
      ownerId: ADA,
      body: { markdown: '- [ ] Milk' },
    });
    await eventually(() => JSON.stringify(readContent(ada.document)).includes('Milk'));
  });

  it('shows a tick from a card to an open editor, which keeps its caret', async () => {
    const test = createNotesTest();
    const url = await listen(test);
    const note = await test.createNote(ADA, { kind: 'list', markdown: '- Milk\n- Eggs' });
    const ada = openEditor(url, test.signIn(ADA), ADA, note.id);
    await ada.outcome;
    await synced(ada.provider);
    // A caret in "Eggs", as the editor keeps it.
    const texts: Y.XmlText[] = [];
    const visit = (node: Y.XmlFragment | Y.XmlElement) => {
      for (const child of node.toArray()) {
        if (child instanceof Y.XmlText) texts.push(child);
        else if (child instanceof Y.XmlElement) visit(child);
      }
    };
    visit(ada.document.getXmlFragment('default'));
    const eggs = texts.find((text) => text.toString() === 'Eggs');
    if (!eggs) throw new Error('Expected the item.');
    const caret = Y.createRelativePositionFromTypeIndex(eggs, 2);

    const answer = await test.provider('POST', providedOperation(note.id, NOTE_OPERATIONS.items), {
      ownerId: ADA,
      body: { action: 'check', checked: true, items: [{ index: 0, text: 'Milk' }] },
    });
    expect(answer.status).toBe(200);
    await eventually(() => itemsOf(readContent(ada.document))[0]?.checked === true);
    expect(Y.createAbsolutePositionFromRelativePosition(caret, ada.document)?.index).toBe(2);
  });

  it('lets in whom the note is shared with, as their share allows', async () => {
    const test = createNotesTest();
    const url = await listen(test);
    const note = await test.createNote(ADA, { title: 'Plans' });
    const via = { type: NOTE_TYPE_ID, id: note.id };

    const stranger = openEditor(url, test.signIn(GRACE), ADA, note.id, via);
    expect(await stranger.outcome).toEqual({ refused: COLLABORATION_REFUSALS.notFound });

    test.share(ADA, note.id, GRACE, ['read']);
    const reader = openEditor(url, test.signIn(GRACE), ADA, note.id, via);
    expect(await reader.outcome).toEqual({ scope: 'readonly' });
    await synced(reader.provider);
    // What a reader types reaches nobody.
    writeContent(reader.document, emptyNoteContent('Hijacked'));
    await new Promise((resolve) => setTimeout(resolve, 200));
    const read = await json<ProviderEntity>(test.provider('GET', providedNote(note.id)));
    expect((read.data as Note).title).toBe('Plans');

    test.share(ADA, note.id, GRACE, ['read', 'write']);
    const writer = openEditor(url, test.signIn(GRACE), ADA, note.id, via);
    expect(await writer.outcome).toEqual({ scope: 'read-write' });
  });

  it('takes writing away when the note goes to the trash, and the editor when the share goes', async () => {
    const test = createNotesTest();
    const url = await listen(test);
    const note = await test.createNote(ADA, { title: 'Plans' });
    const via = { type: NOTE_TYPE_ID, id: note.id };
    test.share(ADA, note.id, GRACE, ['read', 'write']);
    const grace = openEditor(url, test.signIn(GRACE), ADA, note.id, via);
    expect(await grace.outcome).toEqual({ scope: 'read-write' });
    await synced(grace.provider);

    await test.provider('PATCH', providedNote(note.id), { ownerId: ADA, body: { trashed: true } });
    await eventually(() => grace.stateless.length > 0);
    expect(CollaborationAccessMessageSchema.parse(JSON.parse(grace.stateless[0] ?? ''))).toEqual({
      type: 'access',
      writable: false,
    });

    test.unshare(ADA, note.id, GRACE);
    let closed = false;
    grace.provider.on('close', () => {
      closed = true;
    });
    await test.notes.collaboration.recheckAll();
    await eventually(() => closed);
  });

  it('refuses another site’s pages and signed-out browsers', async () => {
    const test = createNotesTest();
    const url = await listen(test);
    const upgrade = (headers: Record<string, string>) =>
      new Promise<number>((resolve) => {
        const socket = new WebSocket(url, { headers });
        socket.on('unexpected-response', (_request, response) => resolve(response.statusCode ?? 0));
        socket.on('open', () => {
          socket.close();
          resolve(101);
        });
      });
    const ada = test.signIn(ADA);
    expect(await upgrade({ cookie: ada.cookie, origin: 'https://evil.example' })).toBe(403);
    expect(await upgrade({ origin: PUBLIC_URL })).toBe(401);
    expect(await upgrade({ cookie: ada.cookie, origin: PUBLIC_URL })).toBe(101);
  });

  it('closes the editors of a deleted note', async () => {
    const test = createNotesTest();
    const url = await listen(test);
    const note = await test.createNote(ADA, { title: 'Gone soon' });
    const ada = openEditor(url, test.signIn(ADA), ADA, note.id);
    await ada.outcome;
    await synced(ada.provider);
    let closed = false;
    ada.provider.on('close', () => {
      closed = true;
    });
    await test.provider('DELETE', providedNote(note.id), { ownerId: ADA });
    await eventually(() => closed);
    expect(
      test.notes.collaboration.hocuspocus.documents
        .get(collaborationDocumentName({ ownerId: ADA, noteId: note.id }))
        ?.getConnectionsCount() ?? 0,
    ).toBe(0);
  });
});

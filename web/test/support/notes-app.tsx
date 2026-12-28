import { PlatformProvider, relayed } from '@ismou-workspace/app-react';
import {
  APP_PROTOCOL_PATHS,
  type AppSessionState,
  CORE_API_PATHS,
  DEFAULT_PREFERENCES,
  type DelegablePermission,
  fillPath,
  type ProviderSummary,
} from '@ismou-workspace/contracts';
import { driveItemType } from '@ismou-workspace/drive-contracts';
import { NOTE_TYPE_ID, type Note, NoteSchema, noteType } from '@ismou-workspace/notes-contracts';
import {
  type Label,
  NOTES_API_PATHS,
  type NotePlaceInput,
  type NotePreferences,
} from '@ismou-workspace/notes-contracts/api';
import { createQueryClient } from '@ismou-workspace/web-kit';
import { QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { vi } from 'vitest';
import { appRoutes } from '../../src/app.router';
import { NoteConnectionContext } from '../../src/features/editor/connection';
import type { NoteEntity } from '../../src/features/notes/note-entity';
import { type FakeConnection, fakeLive, fillDocument, fillList } from './live';

/** The signed-in account of the tests, and another. */
export const ME = '1f0c6a52-8a39-4c43-9d55-0f6c1b0e2a11';
export const TOM = '5b9e1f37-2c4d-4e6f-8a1b-3c5d7e9f0a2b';

export const accounts = [
  { id: ME, email: 'ada@example.com', name: 'Ada', avatar: seed() },
  { id: TOM, email: 'tom@example.com', name: 'Tom', avatar: seed() },
];

function seed() {
  return { kind: 'generated' as const, seed: crypto.randomUUID() };
}

export const ALL_PERMISSIONS: DelegablePermission[] = [
  'account:read',
  'directory:read',
  `${NOTE_TYPE_ID}:read`,
  `${NOTE_TYPE_ID}:write`,
  `${NOTE_TYPE_ID}:share`,
  'drive.item:read',
];

const OPERATIONS = [
  'list',
  'read',
  'create',
  'update',
  'delete',
  ...Object.keys(noteType.operations),
];

export const provider: ProviderSummary = {
  id: 'notes',
  name: 'Notes',
  url: 'http://notes.test/',
  iconUrl: 'http://notes.test/icon.svg',
  operations: OPERATIONS,
  available: true,
  consented: true,
  external: false,
  active: true,
  writable: true,
};

/** A note, the account's own, unless told otherwise. */
export function note(
  data: Partial<Note> = {},
  envelope: Partial<Omit<NoteEntity, 'data'>> = {},
): NoteEntity {
  return {
    type: NOTE_TYPE_ID,
    providerId: 'notes',
    ownerId: ME,
    id: crypto.randomUUID(),
    parent: null,
    url: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    place: null,
    access: { permissions: ['read', 'write', 'share'], via: null },
    ...envelope,
    data: NoteSchema.parse({
      kind: 'page',
      title: 'Plans',
      excerpt: 'Build the floor first',
      preview: 'Build the floor first',
      items: [],
      color: null,
      cover: null,
      image: null,
      words: 4,
      tasks: { total: 0, done: 0 },
      revision: 1,
      trashedAt: null,
      createdBy: { accountId: ME, appId: 'notes' },
      updatedBy: ME,
      contentType: 'text/markdown',
      size: 20,
      mine: { pinned: false, archived: false, labelIds: [] },
      ...data,
    }),
  };
}

/** A note Tom shared, to read only unless told otherwise. */
export const sharedNote = (data: Partial<Note> = {}, permissions = ['read']) => {
  const id = crypto.randomUUID();
  return note(data, {
    ownerId: TOM,
    id,
    access: { permissions, via: { type: NOTE_TYPE_ID, id } },
  });
};

export const listNote = (
  items: [string, boolean][],
  data: Partial<Note> = {},
  envelope: Parameters<typeof note>[1] = {},
) =>
  note(
    {
      kind: 'list',
      title: 'Shopping',
      preview: '',
      excerpt: items.map(([text]) => text).join(' '),
      items: items.map(([text, checked], index) => ({ index, text, checked, depth: 0 })),
      tasks: { total: items.length, done: items.filter(([, done]) => done).length },
      ...data,
    },
    envelope,
  );

export const label = (name: string, color: Label['color'] = 'mint'): Label => ({
  id: crypto.randomUUID(),
  name,
  color,
});

export interface SentRequest {
  method: string;
  path: string;
  search: URLSearchParams;
  body: unknown;
}

export interface NotesAppOptions {
  notes?: NoteEntity[];
  labels?: Label[];
  preferences?: Partial<NotePreferences>;
  permissions?: DelegablePermission[];
  path?: string;
  /** Who the account's own notes are shared with, by note. */
  givenShares?: { note: NoteEntity; names: string[] }[];
  /** Answers a note's live connection, instead of letting the account in at once. */
  live?: (connection: FakeConnection) => void;
  /** Answers first: a failure, something slow, an operation. */
  intercept?: (request: SentRequest) => Response | Promise<Response> | undefined;
}

const session = (permissions: DelegablePermission[]): AppSessionState => ({
  status: 'authenticated',
  appId: 'notes',
  account: accounts[0] as (typeof accounts)[number],
  permissions,
  preferences: DEFAULT_PREFERENCES,
  administrator: false,
  coreUrl: 'http://core.test/',
});

export const json = (value: unknown, status = 200) => Response.json(value, { status });
export const failure = (message: string, status: number) => json({ error: { message } }, status);
const notFound = () => failure('Not found.', 404);

/**
 * The web client over a small in-memory platform: the core's entity API through the relay, and the
 * notes app's labels, places, preferences and trash. Writes change it, so refetches see them;
 * every request is recorded.
 */
export function renderNotesApp({
  notes = [],
  labels = [],
  preferences,
  permissions = ALL_PERMISSIONS,
  path = '/',
  givenShares = [],
  intercept,
  live: answerLive,
}: NotesAppOptions = {}) {
  const state = {
    notes: [...notes],
    labels: [...labels],
    preferences: {
      newNoteKind: 'page',
      offline: false,
      spellcheck: true,
      layout: 'grid',
      sort: 'recent',
      ...preferences,
    } as NotePreferences,
  };
  const sent: SentRequest[] = [];
  const entities = relayed(fillPath(CORE_API_PATHS.entities, { type: NOTE_TYPE_ID }));
  const result = (entity: NoteEntity) => ({ provider, entity });
  const find = (ownerId?: string, id?: string) =>
    state.notes.find((one) => one.ownerId === ownerId && one.id === id);
  const replace = (next: NoteEntity) => {
    state.notes = state.notes.map((one) => (one.id === next.id ? next : one));
  };

  function onNote(request: SentRequest, segments: string[]) {
    const { method, body } = request;
    const [, ownerId, id, kind, operation] = segments;
    if (segments.length === 1 && method === 'POST') {
      const input = body as { kind?: Note['kind'] };
      const created = note({ kind: input.kind ?? 'page', title: '', excerpt: '', preview: '' });
      state.notes.push(created);
      return json(result(created), 201);
    }
    const found = find(ownerId, id);
    if (!found) return notFound();
    if (kind === 'operations') {
      if (operation === 'content') {
        return json({
          type: 'doc',
          content: [{ type: 'title', content: [] }, { type: 'paragraph' }],
        });
      }
      return json({ undo: { id: 'v1', revision: found.data.revision + 1 } });
    }
    if (method === 'PATCH') {
      const input = body as { trashed?: boolean; color?: Note['color']; cover?: string | null };
      const next = {
        ...found,
        data: {
          ...found.data,
          ...('color' in input && { color: input.color ?? null }),
          ...(input.trashed !== undefined && {
            trashedAt: input.trashed ? new Date().toISOString() : null,
          }),
          ...('cover' in input && {
            cover: input.cover ? { id: input.cover, width: 1, height: 1 } : null,
          }),
        },
      };
      replace(next);
      return json(result(next));
    }
    if (method === 'DELETE') {
      state.notes = state.notes.filter((one) => one !== found);
      return new Response(null, { status: 204 });
    }
    return json(result(found));
  }

  function onPlaces(places: NotePlaceInput[]) {
    for (const { ownerId, noteId, ...fields } of places) {
      const found = find(ownerId, noteId);
      if (found)
        replace({ ...found, data: { ...found.data, mine: { ...found.data.mine, ...fields } } });
    }
    return new Response(null, { status: 204 });
  }

  function onLabels({ method, path: asked, body }: SentRequest) {
    if (asked === NOTES_API_PATHS.labels) {
      if (method === 'GET') return json({ labels: state.labels });
      const { notes: members = [], ...fields } = body as Omit<Label, 'id'> & {
        notes?: { ownerId: string; noteId: string }[];
      };
      const created: Label = { id: crypto.randomUUID(), ...fields };
      state.labels.push(created);
      for (const { ownerId, noteId } of members) {
        const found = find(ownerId, noteId);
        if (!found) continue;
        replace({
          ...found,
          data: {
            ...found.data,
            mine: { ...found.data.mine, labelIds: [...found.data.mine.labelIds, created.id] },
          },
        });
      }
      return json(created, 201);
    }
    const id = asked.split('/').at(-1);
    if (method === 'DELETE') {
      const members = state.notes.filter((one) => one.data.mine.labelIds.includes(id as string));
      state.labels = state.labels.filter((one) => one.id !== id);
      for (const one of members) {
        replace({
          ...one,
          data: {
            ...one.data,
            mine: {
              ...one.data.mine,
              labelIds: one.data.mine.labelIds.filter((each) => each !== id),
            },
          },
        });
      }
      return json({ notes: members.map(({ ownerId, id }) => ({ ownerId, noteId: id })) });
    }
    state.labels = state.labels.map((one) =>
      one.id === id ? { ...one, ...(body as object) } : one,
    );
    return json(state.labels.find((one) => one.id === id));
  }

  function answer(request: SentRequest): Response | Promise<Response> {
    const early = intercept?.(request);
    if (early) return early;
    const { method, path: asked, search } = request;
    if (asked === APP_PROTOCOL_PATHS.session) return json(session(permissions));
    if (asked === relayed(CORE_API_PATHS.launcher)) {
      return json({
        entries: [],
        bar: { url: 'http://core.test/bar' },
        administers: false,
        opens: ['mailto'],
      });
    }
    if (asked === '/api/core/changes') {
      return new Response(new ReadableStream(), {
        headers: { 'content-type': 'text/event-stream' },
      });
    }
    if (asked === relayed(CORE_API_PATHS.usageSummary)) {
      return json({ usedBytes: 0, totalBytes: null });
    }
    if (asked.startsWith('/api/core/directory')) {
      const ids = search.get('ids')?.split(',');
      return json({ accounts: accounts.filter((one) => !ids || ids.includes(one.id)) });
    }
    if (asked === relayed(CORE_API_PATHS.entityTypes)) {
      return json({ types: [noteType, driveItemType] });
    }
    if (asked.endsWith('/given-shares')) {
      return json({
        shares: givenShares.map(({ note: shared, names }) => ({
          entity: { providerId: shared.providerId, ownerId: shared.ownerId, id: shared.id },
          accounts: accounts.filter((one) => names.includes(one.name)),
        })),
      });
    }
    if (asked === entities && method === 'GET') {
      const trashed = search.get('trashed') === 'true';
      const words = search.get('search')?.toLowerCase().split(/\s+/) ?? [];
      return json({
        providers: [provider],
        entities: state.notes.filter(
          (one) =>
            (one.data.trashedAt !== null) === trashed &&
            words.every((word) =>
              `${one.data.title} ${one.data.excerpt}`.toLowerCase().includes(word),
            ),
        ),
      });
    }
    if (asked.startsWith(`${entities}/`)) {
      const segments = asked
        .slice(entities.length + 1)
        .split('/')
        .map(decodeURIComponent);
      return onNote(request, segments);
    }
    if (asked.startsWith(NOTES_API_PATHS.labels)) return onLabels(request);
    if (asked === NOTES_API_PATHS.places) {
      return onPlaces((request.body as { places: NotePlaceInput[] }).places);
    }
    if (asked === NOTES_API_PATHS.preferences) {
      if (method === 'PATCH') Object.assign(state.preferences, request.body);
      return json(state.preferences);
    }
    if (asked === NOTES_API_PATHS.trash) {
      const count = state.notes.filter((one) => one.data.trashedAt !== null).length;
      state.notes = state.notes.filter((one) => one.data.trashedAt === null);
      return json({ deleted: count });
    }
    throw new Error(`Unexpected request: ${method} ${asked}`);
  }

  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input, init) => {
      const url = new URL(String(input), 'http://web.test');
      const body =
        init?.body instanceof FormData
          ? init.body
          : typeof init?.body === 'string'
            ? (JSON.parse(init.body) as unknown)
            : undefined;
      const request = {
        method: init?.method ?? 'GET',
        path: url.pathname,
        search: url.searchParams,
        body,
      };
      sent.push(request);
      return answer(request);
    }),
  );

  /** The server lets the account in as far as the note's share does, with its text. */
  const letIn = ({ options, document, events }: FakeConnection) => {
    const found = state.notes.find((one) => `${one.ownerId}/${one.id}` === options.name);
    if (!found) return events.refused('not-found');
    if (found.data.kind === 'list') {
      fillList(
        document,
        found.data.title,
        found.data.items.map((item) => [item.text, item.checked]),
      );
    } else fillDocument(document, found.data.title, [found.data.excerpt]);
    events.access(found.access.permissions.includes('write'));
    events.connected(true);
    events.synced();
  };
  const { connect, connections } = fakeLive(answerLive ?? letIn);

  const router = createMemoryRouter(appRoutes, { initialEntries: [path] });
  const queryClient = createQueryClient();
  render(
    <QueryClientProvider client={queryClient}>
      <PlatformProvider>
        <NoteConnectionContext.Provider value={connect}>
          <RouterProvider router={router} />
        </NoteConnectionContext.Provider>
      </PlatformProvider>
    </QueryClientProvider>,
  );

  /** The requests made with `method`, to paths holding `part`. */
  const requests = (method: string, part = '') =>
    sent.filter((one) => one.method === method && one.path.includes(part));

  return { router, state, requests, queryClient, connections };
}

import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import {
  type CoreActivityClient,
  type CoreStorageClient,
  publicFileUrl,
} from '@ismou-workspace/app-server';
import {
  createTestAppSession,
  createTestCore,
  type ProviderTokenOptions,
} from '@ismou-workspace/app-server/testing';
import {
  type ActivityReport,
  APP_PROTOCOL_PATHS,
  CORE_API_PATHS,
  type DelegablePermission,
  ENTITY_PARAMS,
  type EntityPointer,
  type EntityResult,
  fillPath,
  type ProviderEntity,
  parsePointer,
} from '@ismou-workspace/contracts';
import { NOTE_TYPE_ID } from '@ismou-workspace/notes-contracts';
import { IN_MEMORY_DATABASE, sha256 } from '@ismou-workspace/server-kit';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import { openNotesDatabase } from '../../src/database/notes-database';
import { appSessions } from '../../src/database/schema';
import { createNotesApp, notesPlatformConfig } from '../../src/notes.app';
import { loadNotesConfig } from '../../src/notes.config';

export const PUBLIC_URL = 'http://localhost:4800';
export const CORE_URL = 'http://localhost:4000';

/** Account ids (the core's UUIDs) of the test accounts. */
export const ADA = '0a7d3c52-6f1e-4b8a-9c2d-1e4f5a6b7c8d';
export const GRACE = '5b9e1f37-2c4d-4e6f-8a1b-3c5d7e9f0a2b';

/** Where the core reaches the notes app's notes, as a provider. */
export const PROVIDED_NOTES = fillPath(APP_PROTOCOL_PATHS.providedEntities, { type: NOTE_TYPE_ID });

export const providedNote = (entityId: string) =>
  fillPath(APP_PROTOCOL_PATHS.providedEntity, { type: NOTE_TYPE_ID, entityId });

export const providedOperation = (entityId: string, operation: string) =>
  fillPath(APP_PROTOCOL_PATHS.providedOperation, { type: NOTE_TYPE_ID, entityId, operation });

/** A fake core storage: files kept in memory, deletions recorded. */
function createStorageStub() {
  const files = new Map<string, Blob>();
  const deleted: string[] = [];
  const storage: CoreStorageClient = {
    upload: async ({ file, visibility }) => {
      const id = randomUUID();
      files.set(id, file);
      return {
        id,
        visibility,
        contentType: file.type,
        size: file.size,
        createdAt: new Date().toISOString(),
        publicUrl: storage.publicUrl(id),
      };
    },
    read: async (fileId) => {
      const file = files.get(fileId);
      return file
        ? new Response(file, { headers: { 'content-type': file.type } })
        : new Response(null, { status: 404 });
    },
    delete: async (fileId) => {
      files.delete(fileId);
      deleted.push(fileId);
    },
    publicUrl: (fileId) => publicFileUrl(CORE_URL, fileId),
  };
  return { storage, files, deleted };
}

type ProviderCallOptions = Omit<ProviderTokenOptions, 'permission'> & {
  permission?: ProviderTokenOptions['permission'];
};

const ALL = ['read', 'write', 'share'];

/**
 * The notes app, a test core answering note reads (its owner holds everything; anyone else, what
 * `share` gave), a fake storage and a recorded activity log.
 */
export function createNotesTest() {
  const { database } = openNotesDatabase({
    databasePath: IN_MEMORY_DATABASE,
    migrationsFolder: resolve(import.meta.dirname, '../../drizzle'),
  });
  const config = loadNotesConfig({ PUBLIC_URL, CORE_URL, WEB_ROOT: 'missing-web-build' });
  const storage = createStorageStub();
  const activities: ActivityReport[] = [];
  const activity: CoreActivityClient = {
    record: async (report) => {
      activities.push(report);
    },
  };

  /** Shares of notes: `<ownerId>/<noteId>/<accountId>` → its permissions. */
  const shares = new Map<string, string[]>();

  // The core's read of a note for an account (the access token names it), through the provider.
  const coreRoutes = new Hono().get(CORE_API_PATHS.entity, async (context) => {
    const caller = context.req.header('authorization')?.replace('Bearer account:', '');
    const { ownerId, entityId, providerId } = context.req.param();
    if (!caller) return context.body(null, 401);
    const permissions = caller === ownerId ? ALL : shares.get(`${ownerId}/${entityId}/${caller}`);
    if (!permissions) return context.json({ error: 'Not found' }, 404);
    const via: EntityPointer | null =
      caller === ownerId
        ? null
        : (parsePointer(context.req.query(ENTITY_PARAMS.via)) ?? {
            type: NOTE_TYPE_ID,
            id: entityId,
          });
    const answer = await provider('GET', providedNote(entityId), {
      ownerId,
      actorId: caller,
      within: via ?? undefined,
    });
    if (!answer.ok) return context.json({ error: 'Not found' }, 404);
    const entity = (await answer.json()) as ProviderEntity;
    return context.json({
      provider: {
        id: providerId,
        name: 'Notes',
        url: PUBLIC_URL,
        iconUrl: `${PUBLIC_URL}/icon.svg`,
        operations: [],
        available: true,
        consented: true,
        external: false,
        active: true,
        writable: true,
      },
      entity: {
        ...entity,
        type: NOTE_TYPE_ID,
        providerId,
        ownerId,
        parent: null,
        place: null,
        access: { permissions, via },
      },
    } satisfies EntityResult);
  });

  const core = createTestCore({ coreUrl: CORE_URL, appId: 'notes', routes: coreRoutes });
  const notes = createNotesApp({
    database,
    config,
    storage: storage.storage,
    activity,
    fetch: core.fetch,
    saveDelayMs: 20,
  });
  const { app } = notes;

  /**
   * A call of the core to the provider, with a token it minted for that one call (by default,
   * Ada's own, with the permission `method` needs).
   */
  async function provider(
    method: string,
    path: string,
    { body, ...token }: ProviderCallOptions & { body?: unknown } = { ownerId: ADA },
  ) {
    const permission = token.permission ?? `${NOTE_TYPE_ID}:${method === 'GET' ? 'read' : 'write'}`;
    const headers = new Headers({
      authorization: `Bearer ${await core.providerToken({ ...token, permission })}`,
    });
    let payload: FormData | string | undefined;
    if (body instanceof FormData) payload = body;
    else if (body !== undefined) {
      headers.set('content-type', 'application/json');
      payload = JSON.stringify(body);
    }
    return app.request(path, { method, headers, body: payload });
  }

  /** Creates a note of `ownerId` through the provider. */
  async function createNote(ownerId: string, body: unknown = {}): Promise<ProviderEntity> {
    const response = await provider('POST', PROVIDED_NOTES, { ownerId, appId: 'notes', body });
    if (response.status !== 201 && response.status !== 200) {
      throw new Error(`Creating a note failed: ${response.status} ${await response.text()}`);
    }
    return (await response.json()) as ProviderEntity;
  }

  /**
   * Signs an account in; returns the headers a same-origin browser request carries. Its access
   * token names it, so the test core knows who reads.
   */
  function signIn(
    accountId: string,
    permissions: DelegablePermission[] = [`${NOTE_TYPE_ID}:read`, `${NOTE_TYPE_ID}:write`],
  ) {
    const cookie = createTestAppSession({
      database,
      config: notesPlatformConfig(config),
      account: {
        id: accountId,
        email: `${accountId}@example.com`,
        name: accountId,
        avatar: { kind: 'generated', seed: randomUUID() },
      },
      permissions,
    });
    const token = cookie.slice(cookie.indexOf('=') + 1);
    database
      .update(appSessions)
      .set({ accessToken: `account:${accountId}` })
      .where(eq(appSessions.tokenHash, sha256(token)))
      .run();
    return { cookie, origin: PUBLIC_URL };
  }

  /** A request of the web client, with a session's headers. */
  function send(headers: Record<string, string>, method: string, path: string, body?: unknown) {
    return app.request(path, {
      method,
      headers: body === undefined ? headers : { ...headers, 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  /** Shares a note with an account. */
  function share(ownerId: string, noteId: string, accountId: string, permissions: string[]) {
    shares.set(`${ownerId}/${noteId}/${accountId}`, permissions);
  }

  function unshare(ownerId: string, noteId: string, accountId: string) {
    shares.delete(`${ownerId}/${noteId}/${accountId}`);
  }

  return {
    app,
    notes,
    core,
    database,
    storage,
    activities,
    provider,
    createNote,
    signIn,
    send,
    share,
    unshare,
  };
}

export type NotesTest = ReturnType<typeof createNotesTest>;

export async function json<T>(response: Response | Promise<Response>): Promise<T> {
  return (await (await response).json()) as T;
}

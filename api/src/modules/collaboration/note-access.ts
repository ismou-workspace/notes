import type { Platform } from '@ismou-workspace/app-server';
import {
  CORE_API_PATHS,
  ENTITY_PARAMS,
  type EntityPointer,
  EntityResultSchema,
  fillPath,
  formatPointer,
  typePermission,
} from '@ismou-workspace/contracts';
import { NOTE_TYPE_ID, NoteSchema } from '@ismou-workspace/notes-contracts';
import type { NoteMember } from '@ismou-workspace/notes-contracts/api';
import { Hono } from 'hono';
import { z } from 'zod';

/** What an account may do on a note now, as its editor needs it. */
export type NoteAccess =
  | { status: 'allowed'; accountId: string; writable: boolean }
  /** No session, or one that ended: sign in again. */
  | { status: 'unauthorized' }
  /** The note isn't reachable by the account (or this app may not read notes for it). */
  | { status: 'forbidden' }
  /** The note is gone. */
  | { status: 'gone' };

/** The note, as the core answers it: the access it adds, and whether it is in the trash. */
const NoteResultSchema = EntityResultSchema.extend({
  entity: EntityResultSchema.shape.entity.extend({
    data: NoteSchema.pick({ trashedAt: true }),
  }),
});

const AccessSchema = z.object({ accountId: z.string(), writable: z.boolean() });

const CHECK_PATH = '/access';

/**
 * Checks what the account behind a cookie may do on a note: its session (as every route of the
 * app checks it), then the note through the core, which knows its shares. Editing needs the
 * note's `write`, this app's `notes.note:write`, and the note out of the trash.
 */
export function createNoteAccess({
  appId,
  platform,
}: {
  appId: string;
  platform: Pick<Platform, 'requirePermissions' | 'core'>;
}) {
  const readNotes = typePermission(NOTE_TYPE_ID, 'read');
  const writeNotes = typePermission(NOTE_TYPE_ID, 'write');

  // A route of its own, so the session is checked (and renewed) the way every request's is.
  const checker = new Hono().get(CHECK_PATH, platform.requirePermissions(readNotes), async (c) => {
    const session = c.get('appSession');
    if (!session) return c.body(null, 401);
    const query = new URL(c.req.url).searchParams;
    const path = new URL(
      fillPath(CORE_API_PATHS.entity, {
        type: NOTE_TYPE_ID,
        providerId: appId,
        ownerId: query.get('ownerId') ?? '',
        entityId: query.get('noteId') ?? '',
      }),
      'http://core',
    );
    const via = query.get(ENTITY_PARAMS.via);
    if (via) path.searchParams.set(ENTITY_PARAMS.via, via);
    const answer = await platform.core.forAccount(session, `${path.pathname}${path.search}`);
    if (answer.status === 404 || answer.status === 410) return c.body(null, 404);
    if (answer.status === 401) return c.body(null, 401);
    if (!answer.ok) return c.body(null, answer.status === 403 ? 403 : 502);
    const parsed = NoteResultSchema.safeParse(await answer.json());
    if (!parsed.success) return c.body(null, 502);
    const { entity } = parsed.data;
    const current = c.get('current');
    const writable =
      entity.access.permissions.includes('write') &&
      current.permissions.includes(writeNotes) &&
      entity.data.trashedAt === null;
    return c.json({ accountId: current.account.id, writable });
  });

  return async function check(
    cookie: string,
    member: NoteMember,
    via: EntityPointer | null,
  ): Promise<NoteAccess> {
    const query = new URLSearchParams({ ownerId: member.ownerId, noteId: member.noteId });
    if (via) query.set(ENTITY_PARAMS.via, formatPointer(via));
    const answer = await checker.request(`${CHECK_PATH}?${query}`, { headers: { cookie } });
    if (answer.status === 401) return { status: 'unauthorized' };
    if (answer.status === 403) return { status: 'forbidden' };
    if (answer.status === 404) return { status: 'gone' };
    if (!answer.ok) throw new Error(`The core could not check the note (${answer.status}).`);
    return { status: 'allowed', ...AccessSchema.parse(await answer.json()) };
  };
}

export type NoteAccessCheck = ReturnType<typeof createNoteAccess>;

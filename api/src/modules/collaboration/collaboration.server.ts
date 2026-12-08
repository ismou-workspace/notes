import { type Connection, Hocuspocus, type WebSocketLike } from '@hocuspocus/server';
import type { EntityPointer } from '@ismou-workspace/contracts';
import {
  COLLABORATION_REFUSALS,
  type CollaborationAccessMessage,
  type CollaborationRefusal,
  CollaborationTokenSchema,
  collaborationDocumentName,
  type NoteMember,
  parseCollaborationDocumentName,
} from '@ismou-workspace/notes-contracts/api';
import type { Logger } from '@ismou-workspace/server-kit';
import * as Y from 'yjs';
import type { LiveDocuments, NoteService } from '../notes/note.service';
import type { NoteAccess, NoteAccessCheck } from './note-access';

/** Each editor's connection, as its authentication set it. */
interface CollaborationContext {
  /** The cookie it opened with: checked again while it stays. */
  cookie: string;
  accountId: string;
  member: NoteMember;
  via: EntityPointer | null;
  writable: boolean;
}

/** Saves wait this long after the last change, but never longer than `MAX_SAVE_DELAY_MS`. */
const SAVE_DELAY_MS = 2_000;
const MAX_SAVE_DELAY_MS = 10_000;
/** How often each editor's access is checked again (a share removed, a session ended). */
export const RECHECK_INTERVAL_MS = 60_000;

/** Why a connection is refused or ends, as the web client reads it. */
function refusalOf(access: Exclude<NoteAccess, { status: 'allowed' }>): CollaborationRefusal {
  switch (access.status) {
    case 'unauthorized':
      return COLLABORATION_REFUSALS.unauthorized;
    case 'forbidden':
      return COLLABORATION_REFUSALS.forbidden;
    case 'gone':
      return COLLABORATION_REFUSALS.notFound;
  }
}

/** Hocuspocus sends the `reason` of what `onAuthenticate` throws to the refused editor. */
class RefusedConnection extends Error {
  readonly reason: CollaborationRefusal;
  constructor(access: Exclude<NoteAccess, { status: 'allowed' }>) {
    const reason = refusalOf(access);
    super(reason);
    this.reason = reason;
  }
}

/** Ends an editor's connection: the editor reconnects, and is refused for that reason. */
function closeWith(connection: Connection, reason: CollaborationRefusal): void {
  connection.close({ code: 4000, reason } as CloseEvent);
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

export interface CollaborationServerOptions {
  noteService: () => NoteService;
  /** How long saves wait after the last change (shorter in tests). */
  saveDelayMs?: number;
  checkAccess: NoteAccessCheck;
  logger?: Logger;
}

/**
 * The live editing of notes (Hocuspocus over the app's own WebSocket route): each note is a Yjs
 * document its editors share. An editor gets in with the session cookie and the note's share
 * (`via`), as read-only when it may not write; its access is checked again every minute and
 * whenever the note is trashed or restored. Documents load from and save to the notes table.
 */
export function createCollaborationServer({
  noteService,
  checkAccess,
  logger,
  saveDelayMs = SAVE_DELAY_MS,
}: CollaborationServerOptions) {
  const hocuspocus = new Hocuspocus<CollaborationContext>({
    name: 'notes',
    quiet: true,
    debounce: saveDelayMs,
    maxDebounce: Math.max(saveDelayMs, MAX_SAVE_DELAY_MS),
    unloadImmediately: false,

    async onAuthenticate({ documentName, token, requestHeaders, connectionConfig }) {
      const member = parseCollaborationDocumentName(documentName);
      const parsed = CollaborationTokenSchema.safeParse(parseJson(token));
      if (!member || !parsed.success) throw new RefusedConnection({ status: 'gone' });
      const cookie = requestHeaders.get('cookie') ?? '';
      const access = await checkAccess(cookie, member, parsed.data.via);
      if (access.status !== 'allowed') throw new RefusedConnection(access);
      connectionConfig.readOnly = !access.writable;
      return {
        cookie,
        accountId: access.accountId,
        member,
        via: parsed.data.via,
        writable: access.writable,
      } satisfies CollaborationContext;
    },

    async onLoadDocument({ documentName, document }) {
      const member = parseCollaborationDocumentName(documentName);
      const state = member && noteService().loadState(member);
      if (!state) throw new Error('Note not found.');
      Y.applyUpdate(document, state);
      return document;
    },

    async onStoreDocument({ documentName, document, lastContext }) {
      const member = parseCollaborationDocumentName(documentName);
      if (member) noteService().saveDocument(member, document, lastContext?.accountId ?? null);
    },

    async afterUnloadDocument({ documentName }) {
      const member = parseCollaborationDocumentName(documentName);
      if (member) noteService().documentClosed(member);
    },
  });

  /** Checks one editor again: closes it, or changes whether it may write. */
  async function recheckConnection(connection: Connection<CollaborationContext>): Promise<void> {
    const { cookie, member, via } = connection.context;
    let access: NoteAccess;
    try {
      access = await checkAccess(cookie, member, via);
    } catch (error) {
      // The core is unreachable: the editor keeps what it had until the next check.
      logger?.warn({ err: error }, 'The access of a note editor could not be checked.');
      return;
    }
    if (access.status !== 'allowed') {
      closeWith(connection, refusalOf(access));
      return;
    }
    if (connection.context.writable === access.writable) return;
    connection.context.writable = access.writable;
    connection.readOnly = !access.writable;
    const message: CollaborationAccessMessage = { type: 'access', writable: access.writable };
    connection.sendStateless(JSON.stringify(message));
  }

  function connectionsOf(member?: NoteMember): Connection<CollaborationContext>[] {
    const documents = member
      ? [hocuspocus.documents.get(collaborationDocumentName(member))].filter(
          (document) => document !== undefined,
        )
      : [...hocuspocus.documents.values()];
    return documents.flatMap((document) => document.getConnections());
  }

  let recheckTimer: NodeJS.Timeout | undefined;

  const documents: LiveDocuments = {
    async change(member, actorId, change) {
      const connection = await hocuspocus.openDirectConnection(collaborationDocumentName(member), {
        accountId: actorId,
      } as CollaborationContext);
      try {
        await connection.transact((document) => change(document));
      } finally {
        // Saved at once (`DisconnectOptions.unloadImmediately` defaults to true).
        await connection.disconnect();
      }
    },

    recheck(member) {
      for (const connection of connectionsOf(member)) void recheckConnection(connection);
    },

    close(member) {
      const name = collaborationDocumentName(member);
      const document = hocuspocus.documents.get(name);
      if (!document) return;
      for (const connection of document.getConnections()) {
        closeWith(connection, COLLABORATION_REFUSALS.notFound);
      }
    },
  };

  return {
    documents,

    /**
     * A WebSocket the route accepted: Hocuspocus takes it. Feed it the socket's messages and
     * its closing.
     */
    connect(socket: WebSocketLike, request: Request) {
      return hocuspocus.handleConnection(socket, request);
    },

    /** Starts checking every editor's access again, every `RECHECK_INTERVAL_MS`. */
    start(): void {
      recheckTimer ??= setInterval(() => {
        for (const connection of connectionsOf()) void recheckConnection(connection);
      }, RECHECK_INTERVAL_MS);
      recheckTimer.unref();
    },

    /** Stops the checks and saves every document being edited. */
    stop(): void {
      clearInterval(recheckTimer);
      recheckTimer = undefined;
      hocuspocus.isShuttingDown = true;
      hocuspocus.flushPendingStores();
      hocuspocus.closeConnections();
    },

    /** Every editor of every note, checked again now (tests). */
    async recheckAll(): Promise<void> {
      await Promise.all(connectionsOf().map(recheckConnection));
    },

    hocuspocus,
  };
}

export type CollaborationServer = ReturnType<typeof createCollaborationServer>;

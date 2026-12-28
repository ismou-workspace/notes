import type { Server } from 'node:http';
import { createNodeWebSocket } from '@hono/node-ws';
import {
  type CoreActivityClient,
  type CoreStorageClient,
  createPlatform,
  type PlatformConfig,
} from '@ismou-workspace/app-server';
import { createApiApp, type Logger } from '@ismou-workspace/server-kit';
import { appIconSvg } from '@ismou-workspace/ui/brand';
import type { Hono } from 'hono';
import type { NotesDatabase } from './database/notes-database';
import {
  COLLABORATION_MAX_MESSAGE_BYTES,
  createCollaborationRoutes,
} from './modules/collaboration/collaboration.routes';
import { createCollaborationServer } from './modules/collaboration/collaboration.server';
import { createNoteAccess } from './modules/collaboration/note-access';
import { createMaintenance } from './modules/maintenance/maintenance';
import { createNoteProviders } from './modules/notes/note.providers';
import { createNoteRepository } from './modules/notes/note.repository';
import { createNoteRoutes } from './modules/notes/note.routes';
import { createNoteService } from './modules/notes/note.service';
import { createOrganizationRoutes } from './modules/organization/organization.routes';
import { createOrganizationService } from './modules/organization/organization.service';
import { createNoteArchive } from './modules/platform-data/note-archive';
import { createNoteUsage } from './modules/platform-data/note-usage';
import { createPreferencesRoutes } from './modules/preferences/preferences.routes';
import { createPreferencesService } from './modules/preferences/preferences.service';
import { createNoteSettings } from './modules/preferences/preferences.settings';
import type { NotesConfig } from './notes.config';
import { notesManifest } from './notes.manifest';

export interface NotesAppOptions {
  database: NotesDatabase;
  config: NotesConfig;
  /** Logs every request and platform failures. Without one (tests), nothing is logged. */
  logger?: Logger;
  /** Replaces the activity reporting to the core (tests). Defaults to the platform's. */
  activity?: CoreActivityClient;
  /** Replaces the core storage (tests). Defaults to the platform's. */
  storage?: CoreStorageClient;
  /** Outbound HTTP to the core (tests). Defaults to the global `fetch`. */
  fetch?: typeof globalThis.fetch;
  /** How long live edits wait to be saved (tests save sooner). */
  saveDelayMs?: number;
}

/** What `@ismou-workspace/app-server` needs to know about the notes app. */
export function notesPlatformConfig(
  config: NotesConfig,
  fetch?: typeof globalThis.fetch,
): PlatformConfig {
  return {
    appUrl: config.publicUrl,
    coreUrl: config.coreUrl,
    coreInternalUrl: config.coreInternalUrl,
    manifest: notesManifest,
    icon: appIconSvg('notes'),
    fetch,
  };
}

/**
 * Composition root of the notes API: its notes, served to the core as a provider (its own web
 * client reaches them through the relay too), their live editing over a WebSocket, and how each
 * account arranges them.
 */
export function createNotesApp({
  database,
  config,
  logger,
  activity,
  storage,
  fetch,
  saveDelayMs,
}: NotesAppOptions) {
  const notes = createNoteRepository(database);
  // The platform takes the providers, while the notes take the platform's storage, activity and
  // changes: what it takes reaches the services once requests come in.
  const platform = createPlatform({
    database,
    config: notesPlatformConfig(config, fetch),
    logger,
    providers: createNoteProviders({
      appId: notesManifest.id,
      appUrl: config.publicUrl,
      coreUrl: config.coreUrl,
      noteService: () => noteService,
      organizationService: () => organizationService,
    }),
    onAccountDeleted: async (accountId) => {
      await noteService.deleteOwnedBy(accountId);
      organizationService.deleteForAccount(accountId);
      preferencesService.deleteForAccount(accountId);
    },
    settings: {
      account: createNoteSettings({
        preferences: () => preferencesService,
        files: (accountId) => archive(accountId),
      }),
    },
    accountData: {
      usage: createNoteUsage(notes),
      export: (accountId) => archive(accountId),
      emptyTrash: (accountId) => noteService.emptyTrashOf(accountId),
    },
  });
  const organizationService = createOrganizationService({ database, changes: platform.changes });
  const preferencesService = createPreferencesService({ database, changes: platform.changes });
  const collaboration = createCollaborationServer({
    noteService: () => noteService,
    checkAccess: createNoteAccess({ appId: notesManifest.id, platform }),
    logger,
    saveDelayMs,
  });
  const noteService = createNoteService({
    notes,
    storage: storage ?? platform.storage,
    activity: activity ?? platform.activity,
    changes: platform.changes,
    documents: () => collaboration.documents,
    onNoteGone: (member) => organizationService.forgetNote(member),
  });
  const archive = createNoteArchive({
    notes,
    organization: organizationService,
    storage: storage ?? platform.storage,
  });
  const maintenance = createMaintenance({ noteService, logger });

  // Upgrades go through the app's whole stack (its guards): the socket helper needs the app,
  // which needs its routes first.
  let app: Hono | undefined;
  const sockets = createNodeWebSocket({
    app: { request: (...args: Parameters<Hono['request']>) => app?.request(...args) } as Hono,
  });
  sockets.wss.options.maxPayload = COLLABORATION_MAX_MESSAGE_BYTES;

  app = createApiApp({
    publicUrl: config.publicUrl,
    routes: [
      platform.routes,
      createOrganizationRoutes({
        organizationService,
        requirePermissions: platform.requirePermissions,
      }),
      createPreferencesRoutes({
        preferencesService,
        requirePermissions: platform.requirePermissions,
      }),
      createNoteRoutes({ noteService, requirePermissions: platform.requirePermissions }),
      createCollaborationRoutes({
        publicUrl: config.publicUrl,
        requirePermissions: platform.requirePermissions,
        upgradeWebSocket: sockets.upgradeWebSocket,
        collaboration,
      }),
    ],
    webClient: config.webRoot
      ? { root: config.webRoot, serverPrefixes: ['/api/', '/.well-known/'] }
      : undefined,
    logger,
  });

  return {
    app,
    noteService,
    collaboration,
    /** Serves the WebSocket of live editing on the server, and starts the background work. */
    start(server: Server): void {
      sockets.injectWebSocket(server);
      collaboration.start();
      maintenance.start();
    },
    /** Saves what is being edited and stops the background work (shutting down). */
    stop(): void {
      maintenance.stop();
      collaboration.stop();
      for (const socket of sockets.wss.clients) socket.terminate();
    },
  };
}

export type NotesApp = ReturnType<typeof createNotesApp>;

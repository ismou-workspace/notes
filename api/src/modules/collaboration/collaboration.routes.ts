import type { RequirePermissions } from '@ismou-workspace/app-server';
import { typePermission } from '@ismou-workspace/contracts';
import { NOTE_TYPE_ID } from '@ismou-workspace/notes-contracts';
import { NOTES_API_PATHS } from '@ismou-workspace/notes-contracts/api';
import { Hono } from 'hono';
import { HTTPException } from 'hono/http-exception';
import type { UpgradeWebSocket } from 'hono/ws';
import type { WebSocket } from 'ws';
import type { CollaborationServer } from './collaboration.server';

/** Largest message an editor may send: a large paste of text and formatting. */
export const COLLABORATION_MAX_MESSAGE_BYTES = 16 * 1024 * 1024;

export interface CollaborationRoutesOptions {
  publicUrl: string;
  requirePermissions: RequirePermissions;
  upgradeWebSocket: UpgradeWebSocket<WebSocket>;
  collaboration: CollaborationServer;
}

/**
 * The WebSocket of live editing (`NOTES_API_PATHS.collaboration`): a signed-in account of the
 * app's own pages only (a WebSocket ignores CORS, so the origin is checked here), which may read
 * notes. Which note, and whether it may write, its editor's authentication says.
 */
export function createCollaborationRoutes({
  publicUrl,
  requirePermissions,
  upgradeWebSocket,
  collaboration,
}: CollaborationRoutesOptions) {
  const origin = new URL(publicUrl).origin;

  return new Hono().get(
    NOTES_API_PATHS.collaboration,
    async (context, next) => {
      if (context.req.header('origin') !== origin) {
        throw new HTTPException(403, { message: 'Live editing is open to this app’s pages only.' });
      }
      await next();
    },
    requirePermissions(typePermission(NOTE_TYPE_ID, 'read')),
    upgradeWebSocket((context) => {
      let connection: ReturnType<CollaborationServer['connect']> | undefined;
      return {
        onOpen(_event, socket) {
          if (!socket.raw) return socket.close(1011, 'No socket');
          connection = collaboration.connect(socket.raw, context.req.raw);
        },
        onMessage(event) {
          if (event.data instanceof ArrayBuffer)
            connection?.handleMessage(new Uint8Array(event.data));
        },
        onClose(event) {
          connection?.handleClose(event as CloseEvent);
        },
      };
    }),
  );
}

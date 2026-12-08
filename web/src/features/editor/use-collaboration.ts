import { HocuspocusProvider } from '@hocuspocus/provider';
import {
  COLLABORATION_REFUSALS,
  CollaborationAccessMessageSchema,
  type CollaborationRefusal,
  type Collaborator,
  CollaboratorSchema,
  collaborationDocumentName,
  NOTES_API_PATHS,
} from '@ismou-workspace/notes-contracts/api';
import { appPath } from '@ismou-workspace/web-kit';
import { useEffect, useState } from 'react';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';

/** The WebSocket of live editing, on the app's own origin (its session cookie goes with it). */
function collaborationUrl(): string {
  const url = new URL(appPath(NOTES_API_PATHS.collaboration), window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.href;
}

const REFUSALS = Object.values(COLLABORATION_REFUSALS) as readonly string[];
const isRefusal = (reason: string): reason is CollaborationRefusal => REFUSALS.includes(reason);

export interface LiveNote {
  document: Y.Doc;
  provider: HocuspocusProvider;
}

export type ConnectionStatus = 'connecting' | 'connected' | 'disconnected';

export interface Collaboration {
  /** The shared document and its connection; `undefined` before the first render's effect. */
  live: LiveNote | undefined;
  /** What the server let in: `pending` until it answered. */
  access: 'pending' | 'read' | 'write';
  /** Why the server refused the note (gone, unshared, signed out). */
  refusal: CollaborationRefusal | undefined;
  status: ConnectionStatus;
  /** The server holds everything typed here. */
  saved: boolean;
  /** The others editing the note now, each once. */
  peers: Collaborator[];
}

export interface CollaborationOptions {
  ownerId: string;
  noteId: string;
  /** The share the note is reached through (`null`: the account's own), as JSON for the server. */
  token: string;
  /** Keys the copy kept on this device: each account its own. */
  accountId: string;
}

/**
 * The note's live document: shared with everyone editing it through the server (Hocuspocus),
 * kept on this device too (IndexedDB), so it opens at once and survives going offline.
 */
export function useCollaboration({
  ownerId,
  noteId,
  token,
  accountId,
}: CollaborationOptions): Collaboration {
  const [live, setLive] = useState<LiveNote>();
  const [access, setAccess] = useState<Collaboration['access']>('pending');
  const [refusal, setRefusal] = useState<CollaborationRefusal>();
  const [status, setStatus] = useState<ConnectionStatus>('connecting');
  const [synced, setSynced] = useState(false);
  const [unsynced, setUnsynced] = useState(0);
  const [peers, setPeers] = useState<Collaborator[]>([]);

  useEffect(() => {
    const document = new Y.Doc();
    const name = collaborationDocumentName({ ownerId, noteId });
    const cache = new IndexeddbPersistence(`ismou-notes/${accountId}/${name}`, document);
    setAccess('pending');
    setRefusal(undefined);
    const provider = new HocuspocusProvider({
      url: collaborationUrl(),
      name,
      document,
      token,
      onAuthenticated: ({ scope }) => {
        setRefusal(undefined);
        setAccess(scope === 'read-write' ? 'write' : 'read');
      },
      onAuthenticationFailed: ({ reason }) => {
        const refused = isRefusal(reason) ? reason : COLLABORATION_REFUSALS.forbidden;
        setRefusal(refused);
        provider.disconnect();
        // What this device kept of a note it may no longer read goes too.
        if (refused !== COLLABORATION_REFUSALS.unauthorized) void cache.clearData();
      },
      onStateless: ({ payload }) => {
        try {
          const message = CollaborationAccessMessageSchema.parse(JSON.parse(payload));
          setAccess(message.writable ? 'write' : 'read');
        } catch {
          // Another kind of message: none yet.
        }
      },
      onStatus: ({ status: next }) => setStatus(next as ConnectionStatus),
      onSynced: ({ state }) => setSynced(state),
      onUnsyncedChanges: ({ number }) => setUnsynced(number),
    });

    const awareness = provider.awareness;
    const updatePeers = () => {
      if (!awareness) return;
      const byId = new Map<string, Collaborator>();
      for (const [clientId, state] of awareness.getStates()) {
        if (clientId === awareness.clientID) continue;
        const user = CollaboratorSchema.safeParse((state as { user?: unknown }).user);
        if (user.success && user.data.id !== accountId) byId.set(user.data.id, user.data);
      }
      setPeers([...byId.values()]);
    };
    awareness?.on('change', updatePeers);
    setLive({ document, provider });

    return () => {
      awareness?.off('change', updatePeers);
      provider.destroy();
      void cache.destroy();
      document.destroy();
      setLive(undefined);
    };
  }, [ownerId, noteId, token, accountId]);

  return {
    live,
    access,
    refusal,
    status,
    saved: synced && unsynced === 0,
    peers,
  };
}

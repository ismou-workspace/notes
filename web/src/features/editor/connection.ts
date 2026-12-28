import { HocuspocusProvider } from '@hocuspocus/provider';
import {
  COLLABORATION_REFUSALS,
  CollaborationAccessMessageSchema,
  type CollaborationRefusal,
  NOTES_API_PATHS,
} from '@ismou-workspace/notes-contracts/api';
import { createContext } from 'react';
import { IndexeddbPersistence } from 'y-indexeddb';
import * as Y from 'yjs';

export type Awareness = NonNullable<HocuspocusProvider['awareness']>;

/** A note's live document: shared with everyone editing it, and kept on this device if asked. */
export interface LiveNote {
  document: Y.Doc;
  awareness: Awareness;
  /** Forgets the copy kept on this device. */
  forget: () => Promise<void>;
  destroy: () => void;
}

export interface LiveEvents {
  /** What the server let in, at first and whenever it changes. */
  access: (writable: boolean) => void;
  refused: (reason: CollaborationRefusal) => void;
  connected: (connected: boolean) => void;
  /** The server's text is here. */
  synced: () => void;
  /** How much typed here the server doesn't have yet. */
  unsynced: (changes: number) => void;
  /** The copy kept on this device is here, with what the server last let in, if it said. */
  loaded: (writable?: boolean) => void;
}

export interface ConnectOptions {
  /** `collaborationDocumentName`. */
  name: string;
  token: string;
  /** Where the device keeps its copy; none when offline work is off. */
  store: string | undefined;
}

export type Connect = (options: ConnectOptions, events: LiveEvents) => LiveNote;

/** The WebSocket of live editing, on the app's own origin (its session cookie goes with it). */
function collaborationUrl(): string {
  const url = new URL(NOTES_API_PATHS.collaboration, window.location.href);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.href;
}

const REFUSALS = Object.values(COLLABORATION_REFUSALS) as readonly string[];
const isRefusal = (reason: string): reason is CollaborationRefusal => REFUSALS.includes(reason);

const ACCESS = 'access';

/** The server (Hocuspocus) and the device's own copy (IndexedDB). */
export const connectNote: Connect = ({ name, token, store }, events) => {
  const document = new Y.Doc();
  const cache = store ? new IndexeddbPersistence(store, document) : undefined;
  cache?.once('synced', async () => {
    const kept = await cache.get(ACCESS);
    events.loaded(typeof kept === 'number' ? kept === 1 : undefined);
  });
  // Kept beside the text, for the next time the server can't be asked.
  const access = (writable: boolean) => {
    void cache?.set(ACCESS, writable ? 1 : 0);
    events.access(writable);
  };
  const forget = async () => void (await cache?.clearData());
  const provider = new HocuspocusProvider({
    url: collaborationUrl(),
    name,
    document,
    token,
    onAuthenticated: ({ scope }) => access(scope === 'read-write'),
    onAuthenticationFailed: ({ reason }) => {
      const refused = isRefusal(reason) ? reason : COLLABORATION_REFUSALS.forbidden;
      provider.disconnect();
      // What this device kept of a note it may no longer read goes too.
      if (refused !== COLLABORATION_REFUSALS.unauthorized) void forget();
      events.refused(refused);
    },
    onStateless: ({ payload }) => {
      try {
        access(CollaborationAccessMessageSchema.parse(JSON.parse(payload)).writable);
      } catch {
        // Another kind of message: none yet.
      }
    },
    onStatus: ({ status }) => events.connected(status === 'connected'),
    onSynced: ({ state }) => {
      if (state) events.synced();
    },
    onUnsyncedChanges: ({ number }) => events.unsynced(number),
  });
  return {
    document,
    // A provider given its url always makes one.
    awareness: provider.awareness as Awareness,
    forget,
    destroy: () => {
      provider.destroy();
      void cache?.destroy();
      document.destroy();
    },
  };
};

export const NoteConnectionContext = createContext<Connect>(connectNote);

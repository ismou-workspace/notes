import { TINTS } from '@ismou-workspace/contracts';
import {
  type CollaborationRefusal,
  type Collaborator,
  CollaboratorSchema,
  collaborationDocumentName,
} from '@ismou-workspace/notes-contracts/api';
import { useContext, useEffect, useState } from 'react';
import { type LiveNote, NoteConnectionContext } from './connection';
import { storePrefix } from './device-copies';

/** The same tint for one account on every screen. */
export function caretTint(accountId: string): Collaborator['color'] {
  let hash = 0;
  for (const sign of accountId) hash = (hash * 31 + (sign.codePointAt(0) ?? 0)) >>> 0;
  return TINTS[hash % TINTS.length] as Collaborator['color'];
}

export interface Collaboration {
  /** `undefined` before the first effect. */
  live: LiveNote | undefined;
  /** What the server let in: `pending` until it answered. */
  access: 'pending' | 'read' | 'write';
  /** Why the server refused the note (gone, unshared, signed out). */
  refusal: CollaborationRefusal | undefined;
  connected: boolean;
  /** The server holds everything typed here. */
  saved: boolean;
  /** The text is here, from the server or from this device. */
  ready: boolean;
  /** This device has no copy to show: the server's text is the only one. */
  absent: boolean;
  /** Something typed here is only in this page: it would be lost on leaving. */
  unsent: boolean;
  /** The others editing the note now, each once, in the order they came. */
  peers: Collaborator[];
}

export interface CollaborationOptions {
  ownerId: string;
  noteId: string;
  /** The share the note is reached through (`null`: the account's own), as JSON for the server. */
  token: string;
  /** Keys the copy kept on this device: each account its own. */
  accountId: string;
  /** Keep that copy. `undefined` while the preference isn't known: nothing opens yet. */
  offline: boolean | undefined;
}

const START = {
  access: 'pending' as Collaboration['access'],
  refusal: undefined as CollaborationRefusal | undefined,
  connected: false,
  synced: false,
  loaded: false,
  unsynced: 0,
  peers: [] as Collaborator[],
};

export function useCollaboration({
  ownerId,
  noteId,
  token,
  accountId,
  offline,
}: CollaborationOptions): Collaboration {
  const connect = useContext(NoteConnectionContext);
  const [live, setLive] = useState<LiveNote>();
  const [state, setState] = useState(START);

  useEffect(() => {
    if (offline === undefined) return;
    setState(START);
    const set = (next: Partial<typeof START>) => setState((current) => ({ ...current, ...next }));
    const name = collaborationDocumentName({ ownerId, noteId });
    const note = connect(
      { name, token, store: offline ? `${storePrefix(accountId)}${name}` : undefined },
      {
        access: (writable) => set({ access: writable ? 'write' : 'read', refusal: undefined }),
        refused: (refusal) => set({ refusal }),
        connected: (connected) => set({ connected }),
        synced: () => set({ synced: true }),
        unsynced: (unsynced) => set({ unsynced }),
        loaded: (writable) =>
          setState((current) => ({
            ...current,
            loaded: true,
            // Until the server says: what it said last.
            ...(current.access === 'pending' &&
              writable !== undefined && { access: writable ? 'write' : 'read' }),
          })),
      },
    );
    const { awareness } = note;
    const updatePeers = () => {
      const byId = new Map<string, Collaborator>();
      for (const [clientId, value] of awareness.getStates()) {
        if (clientId === awareness.clientID) continue;
        const user = CollaboratorSchema.safeParse((value as { user?: unknown }).user);
        if (user.success && user.data.id !== accountId) byId.set(user.data.id, user.data);
      }
      // Those already there keep their place.
      setState((current) => ({
        ...current,
        peers: [
          ...current.peers.flatMap((peer) => byId.get(peer.id) ?? []),
          ...[...byId.values()].filter((one) => !current.peers.some((peer) => peer.id === one.id)),
        ],
      }));
    };
    awareness.on('change', updatePeers);
    setLive(note);
    return () => {
      awareness.off('change', updatePeers);
      note.destroy();
      setLive(undefined);
    };
  }, [connect, ownerId, noteId, token, accountId, offline]);

  const hasText = (live?.document.getXmlFragment('default').length ?? 0) > 0;
  return {
    live,
    access: state.access,
    refusal: state.refusal,
    connected: state.connected,
    saved: state.synced && state.unsynced === 0,
    ready: state.synced || (state.loaded && hasText),
    absent: !state.synced && !hasText && (offline === false || state.loaded),
    unsent: offline === false && state.unsynced > 0,
    peers: state.peers,
  };
}

/** What the line under a note's title says of its saving. */
export type SaveState = 'connecting' | 'saving' | 'saved' | 'rest' | 'offline' | 'offlineUnsaved';

export function saveState({
  access,
  saved,
  offline,
  keptOffline,
  justSaved,
}: {
  access: 'pending' | 'read' | 'write';
  saved: boolean;
  /** No network. */
  offline: boolean;
  /** The device keeps a copy. */
  keptOffline: boolean;
  justSaved: boolean;
}): SaveState {
  if (offline) return keptOffline ? 'offline' : 'offlineUnsaved';
  if (access === 'pending') return 'connecting';
  if (access === 'write' && !saved) return 'saving';
  return justSaved ? 'saved' : 'rest';
}

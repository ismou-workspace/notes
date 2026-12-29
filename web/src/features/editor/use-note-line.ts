import { entityKey, useAppSession } from '@ismou-workspace/app-react';
import type { Collaborator } from '@ismou-workspace/notes-contracts/api';
import { useFormatLocale } from '@ismou-workspace/translations/react';
import { useMessages } from '../../translations';
import { changedAt, whenLabel } from '../notes/note-arrangement';
import { isOwnNote, type NoteEntity } from '../notes/note-entity';
import { useOwnerNames } from '../notes/note-words';
import { useSharedNotes } from '../notes/use-notes';
import type { SaveState } from './note-state';

export interface NoteLineOptions {
  note: NoteEntity;
  state: SaveState;
  peers: readonly Collaborator[];
  tasks: { total: number; done: number };
}

/** The line under the title: how it is saved, then who else it concerns. */
export function useNoteLine({ note, state, peers, tasks }: NoteLineOptions): string {
  const t = useMessages();
  const locale = useFormatLocale();
  const { account } = useAppSession();
  const ownerName = useOwnerNames([note]);
  const { people } = useSharedNotes();
  const list = note.data.kind === 'list';

  const states: Record<SaveState, string> = {
    connecting: t.state.connecting,
    saving: t.state.saving,
    offline: t.state.offline,
    offlineUnsaved: t.state.offlineUnsaved,
    saved: list ? t.state.listSaved(tasks.done, tasks.total) : t.state.saved,
    rest: list
      ? tasks.total > 0
        ? t.notes.done(tasks.done, tasks.total)
        : t.notes.empty
      : whenLabel(changedAt(note), new Date(), locale, t.notes),
  };

  /** "A, B and C". */
  const together = (names: readonly string[]) =>
    names.length < 2
      ? (names[0] ?? '')
      : t.state.pair(names.slice(0, -1).join(', '), names.at(-1) as string);

  const who = () => {
    const names = peers.map((peer) => peer.name);
    const [first = '', second = ''] = names;
    if (names.length === 1) return t.state.editingOne(first);
    if (names.length === 2) return t.state.editingTwo(first, second);
    if (names.length > 4) return t.state.editingMany(names.length);
    if (names.length > 2) {
      return t.state.editingSome(names.slice(0, -1).join(', '), names.at(-1) as string);
    }
    if (!isOwnNote(note, account.id)) return t.notes.from(ownerName(note.ownerId));
    const shared = people.get(entityKey(note)) ?? [];
    return shared.length ? t.state.sharedWith(together(shared.map((one) => one.name))) : '';
  };

  return [states[state], who()].filter(Boolean).join('. ');
}

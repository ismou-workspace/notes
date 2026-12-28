import {
  entityKey,
  useAppSession,
  useOpenBar,
  usePlatformShortcuts,
} from '@ismou-workspace/app-react';
import { useSharedMessages } from '@ismou-workspace/translations/react';
import { type Action, SelectionBar, useRowSelection } from '@ismou-workspace/ui';
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  PaletteIcon,
  PushPinIcon,
  TagIcon,
  TrashIcon,
  TrayIcon,
} from '@phosphor-icons/react';
import { useEffect, useMemo } from 'react';
import { useMessages } from '../../translations';
import { pageEntity } from '../artemis/page-notes';
import { useNotesDialogs } from '../shell/notes-dialogs';
import { canWrite, isOwnNote, type NoteEntity, noteKey } from './note-entity';
import { useNoteActions } from './use-note-actions';

/** Most notes the bar is asked about. */
const ASKED_MAX = 20;

const focusedNote = () => document.activeElement?.closest<HTMLElement>('[data-note]')?.dataset.note;

/** Moves the keyboard along the cards as they stand on screen. */
function step(by: number) {
  const links = [...document.querySelectorAll<HTMLElement>('[data-note] a')];
  const at = links.indexOf(document.activeElement as HTMLElement);
  links[at < 0 ? 0 : Math.min(links.length - 1, Math.max(0, at + by))]?.focus();
}

/**
 * Choosing several notes of a wall, what the bar then offers, and the keys of a card: `E`
 * archives, `Del` trashes one's own, on the chosen notes or else the one the keyboard is on.
 */
export function useNoteSelection(notes: readonly NoteEntity[], { trash = false } = {}) {
  const t = useMessages();
  const shared = useSharedMessages();
  const { account, permissions } = useAppSession();
  const actions = useNoteActions();
  const dialogs = useNotesDialogs();
  const openBar = useOpenBar();
  const keys = useMemo(() => notes.map(entityKey), [notes]);
  const selection = useRowSelection(keys);
  const chosen = notes.filter((note) => selection.selected.has(entityKey(note)));

  // What is no longer listed is no longer chosen.
  const { selected, select, clear } = selection;
  useEffect(() => {
    const listed = [...selected].filter((key) => keys.includes(key));
    if (listed.length !== selected.size) select(listed);
  }, [keys, selected, select]);

  const allOwn = (of: readonly NoteEntity[]) => of.every((note) => isOwnNote(note, account.id));
  const allWritable = (of: readonly NoteEntity[]) =>
    of.every((note) => canWrite(note, permissions));
  const then = (act: () => unknown) => () => {
    clear();
    void act();
  };

  const acted = () =>
    chosen.length > 0 ? chosen : notes.filter((note) => noteKey(note) === focusedNote());
  const archive = () => {
    const all = acted();
    if (trash || all.length === 0) return;
    clear();
    void actions.archive(all, !all.every((note) => note.data.mine.archived));
  };
  const throwAway = () => {
    const all = acted();
    if (all.length === 0 || !allOwn(all) || !allWritable(all)) return;
    clear();
    if (trash) dialogs.deleteForever(all);
    else void actions.trash(all);
  };

  usePlatformShortcuts(
    [
      { keys: 'J', label: shared.common.next, run: () => step(1) },
      { keys: 'K', label: shared.common.previous, run: () => step(-1) },
      { keys: 'X', label: shared.common.select(t.frame.group) },
      { keys: 'E', label: t.menu.archive, when: !trash, run: archive },
      { keys: 'Delete', label: t.menu.trash, run: throwAway },
    ],
    { group: t.frame.group },
  );

  const pinned = chosen.every((note) => note.data.mine.pinned);
  const archived = chosen.every((note) => note.data.mine.archived);
  const inTrash: Action[] = allOwn(chosen)
    ? [
        {
          id: 'restore',
          label: t.menu.restore,
          icon: ArrowCounterClockwiseIcon,
          onAct: then(() => actions.restore(chosen)),
        },
        {
          id: 'delete',
          label: t.menu.deleteForever,
          icon: TrashIcon,
          danger: true,
          onAct: () => dialogs.deleteForever(chosen, clear),
        },
      ]
    : [];
  const anywhere: Action[] = [
    {
      id: 'pin',
      label: pinned ? t.menu.unpin : t.menu.pin,
      icon: PushPinIcon,
      onAct: then(() => actions.pin(chosen, !pinned)),
    },
    {
      id: 'labels',
      label: t.menu.labels,
      icon: TagIcon,
      onAct: () => dialogs.labels(chosen),
    },
    ...(allWritable(chosen)
      ? [
          {
            id: 'colour',
            label: t.menu.colour,
            icon: PaletteIcon,
            onAct: () => dialogs.colour(chosen),
          },
        ]
      : []),
    {
      id: 'archive',
      label: archived ? t.menu.unarchive : t.menu.archive,
      icon: archived ? TrayIcon : ArchiveIcon,
      onAct: then(() => actions.archive(chosen, !archived)),
    },
    ...(allOwn(chosen) && allWritable(chosen)
      ? [
          {
            id: 'trash',
            label: t.menu.trash,
            icon: TrashIcon,
            danger: true,
            onAct: then(() => actions.trash(chosen)),
          },
        ]
      : []),
  ];

  const bar = selection.choosing ? (
    <SelectionBar
      count={chosen.length}
      actions={trash ? inTrash : anywhere}
      {...(!trash && {
        onAskArtemis: () =>
          openBar({
            mode: 'ask',
            attach: chosen.slice(0, ASKED_MAX).map((note) => pageEntity(note, true)),
          }),
      })}
      onDone={clear}
    />
  ) : undefined;

  return {
    selectionOf: (note: NoteEntity) => selection.rowPick(entityKey(note)),
    selected: selection.selected,
    bar,
  };
}

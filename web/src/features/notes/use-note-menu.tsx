import { useAppSession } from '@ismou-workspace/app-react';
import type { NoteContent } from '@ismou-workspace/notes-contracts';
import type { MenuItem } from '@ismou-workspace/ui';
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  ArrowSquareOutIcon,
  ArrowsDownUpIcon,
  BroomIcon,
  ClockCounterClockwiseIcon,
  CopyIcon,
  ExportIcon,
  ImageBrokenIcon,
  ImageIcon,
  ListChecksIcon,
  PaletteIcon,
  PushPinIcon,
  SignOutIcon,
  SquareIcon,
  TagIcon,
  TrashIcon,
  TrayIcon,
  UserPlusIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import { useCallback } from 'react';
import { useMessages } from '../../translations';
import { useExportItems } from '../export/note-export';
import { useNotesDialogs } from '../shell/notes-dialogs';
import { canShare, canWrite, isOwnNote, type NoteEntity, WRITE_NOTES } from './note-entity';
import { useNoteActions } from './use-note-actions';

export interface NoteMenuOptions {
  /** On a card: "Open" comes first. */
  onOpen?: () => void;
  /** The note on screen left: trashed, archived or deleted. */
  onGone?: () => void;
  /** The text as the open page holds it, for what exports it. */
  content?: () => NoteContent | undefined;
}

/** The groups that hold something, a rule between each. */
const groups = (...all: (MenuItem | false)[][]): MenuItem[] =>
  all
    .map((group) => group.filter((item): item is MenuItem => item !== false))
    .filter((group) => group.length > 0)
    .flatMap((group, index) => (index ? ['line' as const, ...group] : group));

/** One menu for the card, the right click and the page's three dots. */
export function useNoteMenu(): (note: NoteEntity, options?: NoteMenuOptions) => MenuItem[] {
  const t = useMessages();
  const { account, permissions } = useAppSession();
  const actions = useNoteActions();
  const dialogs = useNotesDialogs();
  const exportItems = useExportItems();

  return useCallback(
    (note, { onOpen, onGone, content } = {}) => {
      const { data } = note;
      const own = isOwnNote(note, account.id);
      const writable = canWrite(note, permissions);
      const open: MenuItem | false = !!onOpen && {
        id: 'open',
        label: t.menu.open,
        icon: ArrowSquareOutIcon,
        onSelect: onOpen,
      };
      const gone = async (done: Promise<boolean>) => {
        if (await done) onGone?.();
      };

      if (data.trashedAt !== null) {
        return groups(
          [
            open,
            own && {
              id: 'restore',
              label: t.menu.restore,
              icon: ArrowCounterClockwiseIcon,
              onSelect: () => actions.restore([note]),
            },
          ],
          [
            own && {
              id: 'delete',
              label: t.menu.deleteForever,
              icon: TrashIcon,
              danger: true,
              onSelect: () => dialogs.deleteForever([note], onGone),
            },
          ],
        );
      }

      const look = groups([
        {
          id: 'labels',
          label: t.menu.labels,
          icon: TagIcon,
          onSelect: () => dialogs.labels([note]),
        },
        writable && {
          id: 'colour',
          label: t.menu.colour,
          icon: PaletteIcon,
          onSelect: () => dialogs.colour([note]),
        },
        writable &&
          (data.cover
            ? {
                id: 'remove-cover',
                label: t.menu.removeImage,
                icon: ImageBrokenIcon,
                onSelect: () => actions.removeCover(note),
              }
            : {
                id: 'cover',
                label: t.menu.addCover,
                icon: ImageIcon,
                onSelect: () => dialogs.pickCover(note),
              }),
      ]);
      const change = (action: 'completed-last' | 'uncheck-all' | 'remove-completed') => () =>
        actions.changeList(note, action);

      return groups(
        [
          open,
          {
            id: 'pin',
            label: data.mine.pinned ? t.menu.unpin : t.menu.pin,
            icon: PushPinIcon,
            onSelect: () => actions.pin([note], !data.mine.pinned),
          },
          {
            id: 'share',
            ...(canShare(note, permissions)
              ? { label: t.menu.share, icon: UserPlusIcon }
              : { label: t.menu.seeAccess, icon: UsersIcon }),
            onSelect: () => dialogs.share(note, onGone),
          },
          {
            id: 'look',
            label: t.menu.labelsAndColour,
            icon: TagIcon,
            items: look,
          },
          writable &&
            data.kind === 'list' && {
              id: 'checklist',
              label: t.menu.checklist,
              icon: ListChecksIcon,
              items: [
                {
                  id: 'completed-last',
                  label: t.menu.completedLast,
                  icon: ArrowsDownUpIcon,
                  onSelect: change('completed-last'),
                },
                {
                  id: 'uncheck-all',
                  label: t.menu.uncheckAll,
                  icon: SquareIcon,
                  onSelect: change('uncheck-all'),
                },
                {
                  id: 'remove-completed',
                  label: t.menu.removeCompleted,
                  icon: BroomIcon,
                  onSelect: change('remove-completed'),
                },
              ],
            },
        ],
        [
          permissions.includes(WRITE_NOTES) && {
            id: 'duplicate',
            label: t.menu.duplicate,
            icon: CopyIcon,
            onSelect: () => actions.duplicate(note),
          },
          {
            id: 'export',
            label: t.menu.exportNote,
            icon: ExportIcon,
            items: exportItems(note, content),
          },
          data.kind === 'page' && {
            id: 'versions',
            label: t.menu.versions,
            icon: ClockCounterClockwiseIcon,
            onSelect: () => dialogs.versions(note),
          },
        ],
        [
          {
            id: 'archive',
            label: data.mine.archived ? t.menu.unarchive : t.menu.archive,
            icon: data.mine.archived ? TrayIcon : ArchiveIcon,
            shortcut: 'E',
            onSelect: () => gone(actions.archive([note], !data.mine.archived)),
          },
          own &&
            writable && {
              id: 'trash',
              label: t.menu.trash,
              icon: TrashIcon,
              shortcut: 'Del',
              danger: true,
              onSelect: () => gone(actions.trash([note])),
            },
          !own && {
            id: 'leave',
            label: t.menu.leave,
            icon: SignOutIcon,
            danger: true,
            onSelect: () => dialogs.leave(note, onGone),
          },
        ],
      );
    },
    [t, account.id, permissions, actions, dialogs, exportItems],
  );
}

import {
  callEntityOperationJson,
  EntityShareDialog,
  entityOperationUrl,
  entityTarget,
  invalidateEntities,
  useAppSession,
} from '@ismou-workspace/app-react';
import {
  NOTE_COLORS,
  NOTE_OPERATIONS,
  NOTE_TYPE_ID,
  type NoteColor,
  type NoteContent,
  NoteContentSchema,
} from '@ismou-workspace/notes-contracts';
import { noteFileName, withTitle } from '@ismou-workspace/notes-contracts/editor';
import { ColorDot, type EntityMenuAction, toast } from '@ismou-workspace/ui';
import {
  ArchiveIcon,
  ArrowCounterClockwiseIcon,
  ClockCounterClockwiseIcon,
  CopyIcon,
  DownloadSimpleIcon,
  PaletteIcon,
  PrinterIcon,
  PushPinIcon,
  PushPinSlashIcon,
  ShareNetworkIcon,
  TagIcon,
  TrashIcon,
  XIcon,
} from '@phosphor-icons/react';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { NOTES_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { DeleteNoteDialog, NoteLabelsDialog } from './note-dialogs';
import {
  canShare,
  canWrite,
  isOwnNote,
  memberOf,
  type NoteEntity,
  notePath,
  titleOf,
} from './note-entity';
import { useCreateNote, useUpdateNote } from './use-notes';
import { placeOf, useOrganization, useSetPlace } from './use-organization';

type Block = NonNullable<NoteContent['content']>[number];

/** The note's blocks without its images: a copy is another note, which holds none of them yet. */
function withoutImages(content: NoteContent): NoteContent {
  const strip = (blocks: readonly Block[]): Block[] =>
    blocks
      .filter((block) => block.type !== 'image')
      .map((block) =>
        block.content ? { ...block, content: strip(block.content as Block[]) } : block,
      );
  const [title, ...body] = content.content;
  const kept = strip(body);
  return {
    ...content,
    content: [
      title,
      ...(kept.length > 0 ? kept : [{ type: 'paragraph' }]),
    ] as NoteContent['content'],
  };
}

/** Saves the note's Markdown (its images linked through the core). */
export function downloadMarkdown(note: NoteEntity, untitled: string) {
  const link = document.createElement('a');
  link.href = entityOperationUrl(entityTarget(note), NOTE_OPERATIONS.markdown);
  link.download = noteFileName(note.data.title, untitled);
  link.click();
}

export interface NoteMenuOptions {
  /** The menu of the open note's page: it prints, and opens the history. */
  onHistory?: () => void;
  /** The note is open: going to the trash leaves its page. */
  open?: boolean;
}

/**
 * What the account may do with a note, for its menus (its card, its sidebar item, its page),
 * and the dialogs its actions open, to render beside the menu.
 */
export function useNoteMenu(note: NoteEntity, { onHistory, open = false }: NoteMenuOptions = {}) {
  const t = useMessages();
  const session = useAppSession();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const organization = useOrganization().data;
  const setPlace = useSetPlace();
  const update = useUpdateNote();
  const create = useCreateNote();
  const [dialog, setDialog] = useState<'share' | 'labels' | 'delete'>();

  const title = titleOf(note, t.notes.untitled);
  const member = memberOf(note);
  const place = placeOf(organization, member);
  const writable = canWrite(note, session.permissions);
  const own = isOwnNote(note, session.account.id);
  const trashed = note.data.trashedAt !== null;
  const failed = () => toast.error(t.menu.failed);

  function moveToTrash(trash: boolean) {
    update.mutate(
      { note, body: { trashed: trash } },
      {
        onSuccess: () => {
          if (!trash) {
            toast(t.trash.restored(title));
            return;
          }
          toast(t.trash.trashed(title), {
            action: {
              label: t.common.undo,
              onClick: () => update.mutate({ note, body: { trashed: false } }),
            },
          });
          if (open) navigate(NOTES_WEB_PATHS.overview);
        },
        onError: failed,
      },
    );
  }

  function archive(archived: boolean) {
    setPlace.mutate(
      { ...member, archived, pinned: archived ? false : undefined },
      {
        onSuccess: () => {
          if (!archived) return;
          toast(t.menu.archived(title), {
            action: {
              label: t.common.undo,
              onClick: () => setPlace.mutate({ ...member, archived: false, pinned: place.pinned }),
            },
          });
        },
        onError: failed,
      },
    );
  }

  async function copy() {
    try {
      const content = await callEntityOperationJson(
        entityTarget(note),
        NOTE_OPERATIONS.content,
        NoteContentSchema,
        { method: 'GET' },
      );
      const created = await create.mutateAsync({
        content: withTitle(withoutImages(content as NoteContent), t.menu.copyOf(title)),
        color: note.data.color ?? undefined,
      });
      toast(t.menu.copied, {
        action: { label: t.menu.open, onClick: () => navigate(notePath(created)) },
      });
    } catch {
      toast.error(t.menu.copyFailed);
    }
  }

  const colorChoices = [
    {
      id: 'none',
      label: t.menu.noColor,
      icon: <XIcon />,
      checked: note.data.color === null,
      onSelect: () => update.mutate({ note, body: { color: null } }, { onError: failed }),
    },
    ...NOTE_COLORS.map((color: NoteColor) => ({
      id: color,
      label: t.colors[color],
      icon: <ColorDot color={color} />,
      checked: note.data.color === color,
      onSelect: () => update.mutate({ note, body: { color } }, { onError: failed }),
    })),
  ];

  const actions: EntityMenuAction[] = trashed
    ? [
        ...(own && writable
          ? [
              {
                id: 'restore',
                label: t.trash.restore,
                icon: <ArrowCounterClockwiseIcon />,
                onSelect: () => moveToTrash(false),
              },
              {
                id: 'delete',
                label: t.trash.deleteForever,
                icon: <TrashIcon />,
                destructive: true,
                onSelect: () => setDialog('delete'),
              },
            ]
          : []),
      ]
    : [
        ...(place.archived
          ? []
          : [
              {
                id: 'pin',
                label: place.pinned ? t.menu.unpin : t.menu.pin,
                icon: place.pinned ? <PushPinSlashIcon /> : <PushPinIcon />,
                onSelect: () =>
                  setPlace.mutate({ ...member, pinned: !place.pinned }, { onError: failed }),
              },
            ]),
        {
          id: 'archive',
          label: place.archived ? t.menu.unarchive : t.menu.archive,
          icon: <ArchiveIcon />,
          onSelect: () => archive(!place.archived),
        },
        ...(writable
          ? [{ id: 'color', label: t.menu.color, icon: <PaletteIcon />, choices: colorChoices }]
          : []),
        {
          id: 'labels',
          label: t.menu.labels,
          icon: <TagIcon />,
          onSelect: () => setDialog('labels'),
        },
        ...(canShare(note, session.permissions)
          ? [
              {
                id: 'share',
                label: t.menu.share,
                icon: <ShareNetworkIcon />,
                onSelect: () => setDialog('share'),
              },
            ]
          : []),
        ...(session.permissions.includes(`${NOTE_TYPE_ID}:write`)
          ? [{ id: 'copy', label: t.menu.copy, icon: <CopyIcon />, onSelect: () => void copy() }]
          : []),
        {
          id: 'download',
          label: t.menu.download,
          icon: <DownloadSimpleIcon />,
          onSelect: () => downloadMarkdown(note, t.notes.untitled),
        },
        ...(open
          ? [
              {
                id: 'print',
                label: t.menu.print,
                icon: <PrinterIcon />,
                onSelect: () => window.print(),
              },
            ]
          : []),
        ...(onHistory
          ? [
              {
                id: 'history',
                label: t.menu.history,
                icon: <ClockCounterClockwiseIcon />,
                onSelect: onHistory,
              },
            ]
          : []),
        ...(own && writable
          ? [
              {
                id: 'trash',
                label: t.menu.trash,
                icon: <TrashIcon />,
                destructive: true,
                onSelect: () => moveToTrash(true),
              },
            ]
          : []),
      ];

  const close = (next: boolean) => !next && setDialog(undefined);
  const dialogs = (
    <>
      <NoteLabelsDialog note={note} open={dialog === 'labels'} onOpenChange={close} />
      <DeleteNoteDialog note={note} open={dialog === 'delete'} onOpenChange={close} />
      <EntityShareDialog
        open={dialog === 'share'}
        onOpenChange={close}
        title={t.share.title(title)}
        description={t.share.description}
        entity={note}
        onChanged={() => invalidateEntities(queryClient, NOTE_TYPE_ID)}
        onLeft={() => {
          invalidateEntities(queryClient, NOTE_TYPE_ID);
          if (open) navigate(NOTES_WEB_PATHS.overview);
        }}
      />
    </>
  );

  return {
    title,
    actions,
    dialogs,
    place,
    writable,
    own,
    trashed,
    restore: () => moveToTrash(false),
  };
}

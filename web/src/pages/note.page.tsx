import {
  deleteEntity,
  entityTarget,
  invalidateEntities,
  readEntity,
  useAppSession,
  useDirectoryAccounts,
} from '@ismou-workspace/app-react';
import { NOTE_TYPE_ID, NoteSchema } from '@ismou-workspace/notes-contracts';
import { COLLABORATION_REFUSALS } from '@ismou-workspace/notes-contracts/api';
import {
  AVATAR_PALETTE,
  AvatarStack,
  Button,
  EntityMenu,
  EntityMenuButton,
  ErrorAlert,
  FullPageMessage,
  Inline,
  InlineNote,
  Panel,
  Stack,
  usePageTitle,
} from '@ismou-workspace/ui';
import { ApiError } from '@ismou-workspace/web-kit';
import {
  ArrowLeftIcon,
  CloudCheckIcon,
  CloudSlashIcon,
  EyeIcon,
  SpinnerIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { Editor } from '@tiptap/core';
import type * as React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { NOTES_WEB_PATHS } from '../app.paths';
import { useNotesAssistant } from '../features/assistant/use-notes-assistant';
import { NoteEditor } from '../features/editor/note-editor';
import type { NoteEditorUser } from '../features/editor/note-editor-extensions';
import { NoteExportMenu } from '../features/editor/note-export';
import { type Collaboration, useCollaboration } from '../features/editor/use-collaboration';
import { usePageAroundText } from '../features/editor/use-page-around-text';
import { HistoryDialog } from '../features/history/history-dialog';
import { canWrite, type NoteEntity } from '../features/notes/note-entity';
import { forgetFreshNote, isFreshNote } from '../features/notes/use-new-note';
import { useNoteMenu } from '../features/notes/use-note-menu';
import { findNote, useNotes } from '../features/notes/use-notes';
import { useOrganization } from '../features/notes/use-organization';
import { useMessages } from '../translations';

/** A colour of its own for each account's caret, the same everywhere. */
function caretColor(accountId: string): string {
  let hash = 0;
  for (const char of accountId) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length] ?? '#6f9cf2';
}

/** Where the text stands, as an icon: being saved, saved, or kept here while offline. */
function SaveStatus({ collaboration }: { collaboration: Collaboration }) {
  const t = useMessages().note.status;
  const { status, saved, access } = collaboration;
  if (access === 'read') return null;
  const [icon, label] =
    status === 'disconnected'
      ? [<CloudSlashIcon key="icon" />, t.offline]
      : status === 'connecting' || access === 'pending'
        ? [<SpinnerIcon key="icon" className="motion-safe:animate-spin" />, t.connecting]
        : saved
          ? [<CloudCheckIcon key="icon" />, t.saved]
          : [<SpinnerIcon key="icon" className="motion-safe:animate-spin" />, t.saving];
  return (
    <span
      role="status"
      aria-label={label}
      title={label}
      className="flex size-8 items-center justify-center text-muted-foreground [&_svg]:size-4"
    >
      {icon}
    </span>
  );
}

/**
 * Focus mode: the bar over the note hides as soon as typing starts, and comes back when the
 * pointer really moves (not when the text scrolls under a still pointer) or the bar takes the
 * keyboard focus.
 */
function useCalmWhileTyping() {
  const [calm, setCalm] = useState(false);
  const pointer = useRef<{ x: number; y: number }>(undefined);

  useEffect(() => {
    const onMove = (event: MouseEvent) => {
      const last = pointer.current;
      pointer.current = { x: event.screenX, y: event.screenY };
      if (!last) return;
      if (Math.abs(event.screenX - last.x) + Math.abs(event.screenY - last.y) > 3) setCalm(false);
    };
    window.addEventListener('mousemove', onMove);
    return () => window.removeEventListener('mousemove', onMove);
  }, []);

  const onKeyDown = useCallback((event: React.KeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    if (event.key.length === 1 || ['Enter', 'Backspace', 'Delete', 'Tab'].includes(event.key)) {
      setCalm(true);
    }
  }, []);

  return { calm, onKeyDown };
}

/** The people editing the note now, with their faces. */
function Editing({ collaboration }: { collaboration: Collaboration }) {
  const t = useMessages().note;
  const accounts = useDirectoryAccounts(collaboration.peers.map((peer) => peer.id));
  if (collaboration.peers.length === 0) return null;
  const people = collaboration.peers.map((peer) => {
    const account = accounts.get(peer.id);
    return {
      id: account?.avatar.kind === 'generated' ? account.avatar.seed : peer.id,
      name: account?.name ?? peer.name,
      imageUrl: account?.avatar.kind === 'file' ? account.avatar.url : peer.imageUrl,
    };
  });
  return (
    <AvatarStack
      people={people}
      max={4}
      size={28}
      label={t.editing(people.length)}
      moreLabel={t.moreEditing}
    />
  );
}

interface NoteViewProps {
  note: NoteEntity;
  fresh: boolean;
}

/** The note open: its live editor under a bar of its state, its people and its menu. */
function NoteView({ note, fresh }: NoteViewProps) {
  const t = useMessages();
  const { account, permissions } = useAppSession();
  const queryClient = useQueryClient();
  const labels = useOrganization().data?.labels;
  const [history, setHistory] = useState(false);
  const menu = useNoteMenu(note, { open: true, onHistory: () => setHistory(true) });
  const collaboration = useCollaboration({
    ownerId: note.ownerId,
    noteId: note.id,
    token: JSON.stringify({ via: note.access.via }),
    accountId: account.id,
  });
  const focus = useCalmWhileTyping();
  const [editor, setEditor] = useState<Editor | null>(null);
  const writable = collaboration.access === 'write' && !menu.trashed && canWrite(note, permissions);
  const around = usePageAroundText(editor, writable);
  usePageTitle(menu.title);
  useNotesAssistant({
    title: menu.title,
    description: 'One note, open in its editor.',
    notes: [note],
    open: note,
    labels,
  });

  const user = useMemo<NoteEditorUser>(
    () => ({
      id: account.id,
      name: account.name,
      color: caretColor(account.id),
      imageUrl: account.avatar.kind === 'file' ? account.avatar.url : undefined,
    }),
    [account],
  );

  // A note created here and left blank goes: "New note" by mistake leaves nothing behind.
  const blank = useRef(fresh);
  const noteRef = useRef(note);
  noteRef.current = note;
  const onBlankChange = useCallback((next: boolean) => {
    blank.current = next;
  }, []);
  useEffect(() => {
    let alive = true;
    const noteId = noteRef.current.id;
    return () => {
      alive = false;
      // Strict mode remounts at once: only a page really left drops its note.
      setTimeout(() => {
        if (alive || !isFreshNote(noteId)) return;
        forgetFreshNote(noteId);
        if (!blank.current) return;
        void deleteEntity(entityTarget(noteRef.current))
          .catch(() => undefined)
          .then(() => invalidateEntities(queryClient, NOTE_TYPE_ID));
      }, 0);
    };
  }, [queryClient]);

  const refusal = collaboration.refusal;
  if (refusal) {
    const message =
      refusal === COLLABORATION_REFUSALS.unauthorized
        ? t.note.signedOut
        : refusal === COLLABORATION_REFUSALS.forbidden
          ? t.note.forbidden
          : t.note.notFound;
    return (
      <FullPageMessage
        title={message.title}
        description={message.description}
        action={
          <Button variant="outline" asChild>
            <Link to={NOTES_WEB_PATHS.overview}>{t.layout.backToNotes}</Link>
          </Button>
        }
      />
    );
  }

  return (
    <div className="relative flex h-full min-h-0 flex-col">
      {/* Over the text, without a ground of its own; gone while typing. */}
      <EntityMenu label={t.note.menu} actions={menu.actions}>
        <div
          data-calm={focus.calm || undefined}
          className="absolute inset-x-0 top-0 z-10 p-3 transition-opacity duration-300 ease-out motion-reduce:transition-none data-calm:not-focus-within:pointer-events-none data-calm:not-focus-within:opacity-0"
        >
          <Inline justify="between" gap="sm">
            <Button variant="ghost" size="icon-sm" asChild>
              <Link to={NOTES_WEB_PATHS.overview} aria-label={t.note.back} title={t.note.back}>
                <ArrowLeftIcon />
              </Link>
            </Button>
            <Inline gap="sm">
              <SaveStatus collaboration={collaboration} />
              <NoteExportMenu editor={editor} note={note} />
              <Editing collaboration={collaboration} />
              {menu.actions.length > 0 && <EntityMenuButton size="icon-sm" />}
            </Inline>
          </Inline>
        </div>
      </EntityMenu>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the page around the text forwards the pointer to it; the text itself takes the keyboard. */}
      <div
        className="min-h-0 flex-1 overflow-y-auto pb-(--frame-clearance)"
        onKeyDownCapture={focus.onKeyDown}
        onMouseMove={around.onMouseMove}
        onMouseDown={around.onMouseDown}
      >
        <Stack gap="lg" className="px-(--frame-gutter) pt-16 pb-16">
          {menu.trashed ? (
            <InlineNote icon={<TrashIcon />} className="mx-auto w-full max-w-3xl">
              <Inline justify="between" gap="sm" wrap>
                <span>{t.trash.inTrash}</span>
                {menu.own && (
                  <Button size="sm" variant="outline" onClick={menu.restore}>
                    {t.trash.restore}
                  </Button>
                )}
              </Inline>
            </InlineNote>
          ) : (
            collaboration.access === 'read' && (
              <InlineNote icon={<EyeIcon />} className="mx-auto w-full max-w-3xl">
                {t.note.readOnly}
              </InlineNote>
            )
          )}
          {collaboration.live && (
            <NoteEditor
              note={note}
              live={collaboration.live}
              writable={writable}
              user={user}
              autoFocus={fresh}
              onBlankChange={onBlankChange}
              onEditor={setEditor}
            />
          )}
        </Stack>
      </div>
      {menu.dialogs}
      <HistoryDialog note={note} open={history} onOpenChange={setHistory} />
    </div>
  );
}

/** One note, open in its editor, wherever it was listed from (or a link). */
export function NotePage() {
  const t = useMessages();
  const { ownerId = '', noteId = '' } = useParams();
  const { account, appId } = useAppSession();
  const listed = findNote(useNotes().data?.entities, ownerId, noteId);
  const via =
    listed?.access.via ?? (ownerId === account.id ? null : { type: NOTE_TYPE_ID, id: noteId });
  // Read on its own too: a note in the trash, or opened from a link, is in no list.
  const read = useQuery({
    queryKey: ['entities', NOTE_TYPE_ID, 'read', ownerId, noteId],
    queryFn: ({ signal }) =>
      readEntity(
        { type: NOTE_TYPE_ID, providerId: appId, ownerId, id: noteId, via },
        NoteSchema,
        signal,
      ),
    retry: (count, error) =>
      !(error instanceof ApiError && [403, 404, 410].includes(error.status)) && count < 2,
  });
  const note = read.data?.entity ?? listed;
  const [fresh] = useState(() => isFreshNote(noteId));

  return (
    <Panel className="flex-1">
      {note ? (
        <NoteView key={`${ownerId}/${noteId}`} note={note} fresh={fresh} />
      ) : read.isError ? (
        read.error instanceof ApiError && [403, 404, 410].includes(read.error.status) ? (
          <FullPageMessage
            title={t.note.notFound.title}
            description={t.note.notFound.description}
            action={
              <Button variant="outline" asChild>
                <Link to={NOTES_WEB_PATHS.overview}>{t.layout.backToNotes}</Link>
              </Button>
            }
          />
        ) : (
          <div className="px-(--frame-gutter) py-8">
            <ErrorAlert title={t.notes.loadFailed} error={read.error} />
          </div>
        )
      ) : (
        <FullPageMessage title={t.note.loading} loading />
      )}
    </Panel>
  );
}

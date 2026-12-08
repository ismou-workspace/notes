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
  Text,
  usePageTitle,
} from '@ismou-workspace/ui';
import { ApiError } from '@ismou-workspace/web-kit';
import {
  ArrowLeftIcon,
  CheckIcon,
  CloudSlashIcon,
  EyeIcon,
  SpinnerIcon,
  TrashIcon,
} from '@phosphor-icons/react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { NOTES_WEB_PATHS } from '../app.paths';
import { useNotesAssistant } from '../features/assistant/use-notes-assistant';
import { NoteEditor } from '../features/editor/note-editor';
import type { NoteEditorUser } from '../features/editor/note-editor-extensions';
import { type Collaboration, useCollaboration } from '../features/editor/use-collaboration';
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

/** Where the text stands: being saved, saved, or kept here while offline. */
function SaveStatus({ collaboration }: { collaboration: Collaboration }) {
  const t = useMessages().note.status;
  const { status, saved, access } = collaboration;
  if (access === 'read') return null;
  const [icon, label] =
    status === 'disconnected'
      ? [<CloudSlashIcon key="icon" />, t.offline]
      : status === 'connecting' || access === 'pending'
        ? [<SpinnerIcon key="icon" />, t.connecting]
        : saved
          ? [<CheckIcon key="icon" />, t.saved]
          : [<SpinnerIcon key="icon" />, t.saving];
  return (
    <Text muted icon={icon} role="status" className="truncate text-sm">
      {label}
    </Text>
  );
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
  const writable = collaboration.access === 'write' && !menu.trashed && canWrite(note, permissions);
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
    <div className="flex h-full min-h-0 flex-col">
      <EntityMenu label={t.note.menu} actions={menu.actions}>
        <div className="shrink-0 px-(--frame-gutter) pt-3 pb-2">
          <Inline justify="between" gap="sm">
            <Inline gap="sm" className="min-w-0">
              <Button variant="ghost" size="icon-sm" asChild>
                <Link to={NOTES_WEB_PATHS.overview} aria-label={t.note.back} title={t.note.back}>
                  <ArrowLeftIcon />
                </Link>
              </Button>
              <SaveStatus collaboration={collaboration} />
            </Inline>
            <Inline gap="sm">
              <Editing collaboration={collaboration} />
              {menu.actions.length > 0 && <EntityMenuButton size="icon-sm" />}
            </Inline>
          </Inline>
        </div>
      </EntityMenu>
      <div className="min-h-0 flex-1 overflow-y-auto pb-(--frame-clearance)">
        <Stack gap="lg" className="px-(--frame-gutter) pt-6 pb-16">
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

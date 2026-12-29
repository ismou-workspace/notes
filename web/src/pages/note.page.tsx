import {
  AppAccount,
  AppBar,
  entityKey,
  useAppSession,
  usePageContext,
  usePlatformShortcuts,
  useUndoable,
} from '@ismou-workspace/app-react';
import type { NoteContent } from '@ismou-workspace/notes-contracts';
import {
  AppPage,
  AvatarStack,
  Button,
  Empty,
  PageHead,
  PageState,
  Skeleton,
} from '@ismou-workspace/ui';
import { NamedCursors, NotePage as Sheet } from '@ismou-workspace/ui/editor';
import { SquaresFourIcon } from '@phosphor-icons/react';
import type { Editor } from '@tiptap/core';
import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { pageEntity } from '../features/artemis/page-notes';
import { useEditorPage } from '../features/artemis/use-editor-page';
import { caretBlock } from '../features/editor/block-actions';
import { blockMenu } from '../features/editor/block-menu';
import { goToLastLine } from '../features/editor/last-line';
import { isBlank, tasksOf } from '../features/editor/note-content';
import { NoteEditor } from '../features/editor/note-editor';
import { NoteNotices } from '../features/editor/note-notices';
import { saveState } from '../features/editor/note-state';
import { NoteTitle } from '../features/editor/note-title';
import { CALM_CLASSES, useCalmPage } from '../features/editor/use-calm-page';
import { useCollaboration } from '../features/editor/use-collaboration';
import { useDiscardBlank } from '../features/editor/use-discard-blank';
import { useJustSaved } from '../features/editor/use-just-saved';
import { useNoteLine } from '../features/editor/use-note-line';
import { useOnline } from '../features/editor/use-online';
import {
  canWrite,
  isOwnNote,
  type NoteEntity,
  noteImageUrl,
  noteKey,
  shownTitle,
} from '../features/notes/note-entity';
import { useAddNote } from '../features/notes/use-add-note';
import { useNoteActions } from '../features/notes/use-note-actions';
import { useNoteLocation } from '../features/notes/use-note-location';
import { useNoteMenu } from '../features/notes/use-note-menu';
import { useNotes, useSharedNotes } from '../features/notes/use-notes';
import { usePreferences } from '../features/notes/use-preferences';
import { useNotesDialogs } from '../features/shell/notes-dialogs';
import { useMessages } from '../translations';

export function NotePage() {
  const t = useMessages();
  const navigate = useNavigate();
  const { opened, backPath } = useNoteLocation();
  const active = useNotes();
  const find = (notes: readonly NoteEntity[] | undefined) =>
    notes?.find((one) => one.ownerId === opened?.ownerId && one.id === opened?.noteId);
  const here = find(active.notes);
  const trashed = useNotes({ trashed: true, enabled: active.notes !== undefined && !here });
  const note = here ?? find(trashed.notes);

  if (note) return <OpenNote key={noteKey(note)} note={note} />;

  const failed = active.failed || trashed.failed;
  const loading = !failed && (active.isPending || trashed.isPending);
  return (
    <Instead>
      {loading ? (
        <PageSkeleton />
      ) : failed ? (
        <PageState
          state="broken"
          title={t.page.failedTitle}
          text={t.page.failedText}
          action={{
            onAct: () => {
              void active.refetch();
              void trashed.refetch();
            },
          }}
        />
      ) : (
        <GoneNote onSeeAll={() => navigate(backPath)} />
      )}
    </Instead>
  );
}

/** A note that can't be opened: its words, and a white button to the notes. */
function GoneNote({ onSeeAll }: { onSeeAll: () => void }) {
  const t = useMessages();
  return (
    <Empty
      title={t.page.goneTitle}
      action={
        <Button variant="white" onClick={onSeeAll}>
          {t.page.seeAll}
        </Button>
      }
    >
      {t.page.goneText}
    </Empty>
  );
}

/** The page with no note to show: the way back and the bar stay. */
function Instead({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate();
  const { backPath } = useNoteLocation();
  return (
    <AppPage
      head={<PageHead title="" onBack={() => navigate(backPath)} account={<AppAccount />} />}
      bar={<AppBar />}
    >
      {children}
    </AppPage>
  );
}

function PageSkeleton() {
  return (
    <div role="status" aria-busy="true" className="mx-auto max-w-190">
      <Skeleton className="h-105 w-full rounded-box" />
    </div>
  );
}

function OpenNote({ note }: { note: NoteEntity }) {
  const t = useMessages();
  const navigate = useNavigate();
  const { account, permissions } = useAppSession();
  const { section, backPath } = useNoteLocation();
  const preferences = usePreferences();
  const fresh = (useLocation().state as { fresh?: boolean } | null)?.fresh === true;
  const token = useMemo(() => JSON.stringify({ via: note.access.via }), [note.access.via]);
  const { live, access, refusal, connected, saved, ready, absent, unsent, peers } =
    useCollaboration({
      ownerId: note.ownerId,
      noteId: note.id,
      token,
      accountId: account.id,
      offline: preferences.loaded ? preferences.offline : undefined,
    });
  const [editor, setEditor] = useState<Editor | null>(null);
  const [content, setContent] = useState<ReturnType<Editor['getJSON']>>();
  useEffect(() => {
    if (!editor || !ready) return;
    const read = () => setContent(editor.getJSON());
    read();
    editor.on('update', read);
    return () => {
      editor.off('update', read);
    };
  }, [editor, ready]);

  useEffect(() => {
    if (!unsent) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [unsent]);

  useEditorPage(editor, note.data.kind === 'list');

  const own = isOwnNote(note, account.id);
  const allowed = canWrite(note, permissions);
  const writable = access === 'write' && allowed && note.data.trashedAt === null;
  const online = useOnline();
  const justSaved = useJustSaved(saved, connected);
  const line = useNoteLine({
    note,
    state: saveState({
      access,
      saved,
      offline: !online || (access !== 'pending' && !connected),
      keptOffline: preferences.offline,
      justSaved,
    }),
    peers,
    tasks: content ? tasksOf(content) : note.data.tasks,
  });
  useDiscardBlank(note, fresh, content && isBlank(content));

  const { calm, hush } = useCalmPage();
  const back = () => navigate(backPath);
  const menuOfNote = useNoteMenu()(note, {
    onGone: back,
    content: () => (editor && ready ? (editor.getJSON() as NoteContent) : undefined),
  });
  const dialogs = useNotesDialogs();
  const shares = useSharedNotes().people.get(entityKey(note)) ?? [];
  const { done } = useUndoable();
  // A phone has no grip: the page's menu acts on the block being written.
  const block =
    editor?.isEditable && window.matchMedia?.('(width <= 700px)').matches
      ? blockMenu(editor, caretBlock(editor), { t, done })
      : [];
  const menu =
    block.length > 0
      ? [
          { id: 'block', label: t.menu.thisBlock, icon: SquaresFourIcon, items: block },
          'line' as const,
          ...menuOfNote,
        ]
      : menuOfNote;
  const actions = useNoteActions();
  const add = useAddNote();
  usePlatformShortcuts(
    [
      {
        keys: 'E',
        label: t.menu.archive,
        when: note.data.trashedAt === null,
        run: async () => {
          if (await actions.archive([note], !note.data.mine.archived)) back();
        },
      },
      {
        keys: 'Delete',
        label: t.menu.trash,
        when: own && allowed && note.data.trashedAt === null,
        run: async () => {
          if (await actions.trash([note])) back();
        },
      },
    ],
    { group: t.frame.group },
  );
  const title = shownTitle(note, t.notes.untitled);
  usePageContext({
    title,
    description: `The note “${title}” is open.`,
    entities: [pageEntity(note, true)],
  });

  if (refusal) {
    return (
      <Instead>
        {refusal === 'unauthorized' ? (
          <PageState
            state="sessionOver"
            title={t.page.signedOutTitle}
            text={t.page.signedOutText}
            action={{ label: t.page.signIn, onAct: () => window.location.reload() }}
          />
        ) : (
          <GoneNote onSeeAll={back} />
        )}
      </Instead>
    );
  }

  const start = () => {
    if (!editor?.isEditable) return;
    const empty = editor.state.doc.childCount === 2 && !editor.state.doc.lastChild?.content.size;
    if (empty) goToLastLine(editor);
    else editor.commands.focus((editor.state.doc.firstChild?.nodeSize ?? 0) + 1);
  };

  return (
    <AppPage
      {...(calm && { className: CALM_CLASSES })}
      head={
        <PageHead
          title={
            live && ready ? (
              <NoteTitle
                document={live.document}
                editable={writable}
                autoFocus={fresh}
                onLeave={start}
                onUndo={() => editor?.commands.undo()}
                onRedo={() => editor?.commands.redo()}
                onType={hush}
              />
            ) : (
              title
            )
          }
          path={[{ label: t.places[section], onSelect: back }]}
          sentence={line}
          onBack={back}
          tools={
            <>
              {own && shares.length > 0 && (
                <button
                  type="button"
                  aria-label={t.state.sharedWith(shares.map((one) => one.name).join(', '))}
                  onClick={() => dialogs.share(note, back)}
                  className="grid min-h-11 place-items-center rounded-full"
                >
                  <AvatarStack people={[...shares]} size={28} />
                </button>
              )}
              <NamedCursors
                people={peers.map((peer) => ({
                  name: peer.name,
                  ...(peer.imageUrl ? { photo: peer.imageUrl } : { seed: peer.id }),
                }))}
              />
            </>
          }
          menu={menu}
          account={<AppAccount />}
        />
      }
      bar={<AppBar {...(add && { add })} />}
    >
      <div className="mx-auto max-w-190">
        <NoteNotices
          note={note}
          own={own}
          access={access}
          saved={saved}
          allowed={allowed}
          editor={editor}
        />
      </div>
      {live && ready ? (
        <Sheet {...(note.data.cover && { image: noteImageUrl(note, note.data.cover.id) })}>
          <NoteEditor
            note={note}
            live={live}
            writable={writable}
            spellcheck={preferences.spellcheck}
            onEditor={setEditor}
            onType={hush}
          />
        </Sheet>
      ) : absent && !online ? (
        <PageState state="gone" title={t.page.absentTitle} text={t.page.absentText} />
      ) : (
        <PageSkeleton />
      )}
    </AppPage>
  );
}

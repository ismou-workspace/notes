import { invalidateEntities, usePageContext, useUndoable } from '@ismou-workspace/app-react';
import { NOTE_TYPE_ID } from '@ismou-workspace/notes-contracts';
import { Empty, TrashHead } from '@ismou-workspace/ui';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { emptyTrash } from '../api/trash.api';
import { pageNotes } from '../features/artemis/page-notes';
import { NoteWall, WallSkeleton } from '../features/notes/note-wall';
import { useArrangedNotes } from '../features/notes/use-arranged-notes';
import { useNoteLocation } from '../features/notes/use-note-location';
import { useNoteMenu } from '../features/notes/use-note-menu';
import { useNoteSelection } from '../features/notes/use-note-selection';
import { useNotes, useSharedNotes } from '../features/notes/use-notes';
import { usePreferences } from '../features/notes/use-preferences';
import { PlacesPage } from '../features/shell/places-page';
import { WallFailed, WallNotice } from '../features/shell/wall-states';
import { useMessages } from '../translations';

export function WallPage() {
  const t = useMessages();
  const location = useNoteLocation();
  const { layout } = usePreferences();
  const lists = location.section === 'lists';
  const { show } = location;
  const trash = show === 'trash';

  const active = useNotes({ enabled: !trash });
  const trashed = useNotes({ trashed: true, enabled: trash });
  const shares = useSharedNotes();
  const menuOf = useNoteMenu();
  const byMe = show === 'by-me';
  const query = trash ? trashed : active;
  const notes = useArrangedNotes(query.notes, { lists, show });

  const names = {
    archive: t.display.archive,
    trash: t.display.trash,
    mine: t.display.mine,
    shared: t.display.shared,
    'by-me': t.display.byMe,
    image: t.display.image,
  };
  const selection = useNoteSelection(notes, { trash });
  usePageContext(
    pageNotes(
      lists ? t.places.lists : t.places.notes,
      show ? names[show] : undefined,
      notes,
      selection.selected,
    ),
  );

  // "Shared by you" is only as good as the shares: it waits for them, and fails with them.
  const loading = query.isPending || (byMe && shares.isPending);
  const failed = query.failed || (byMe && shares.failed);
  const retry = async () => {
    const results = await Promise.all([query.refetch(), ...(byMe ? [shares.refetch()] : [])]);
    return { isError: results.some((result) => result.isError) };
  };

  const empty = () => {
    const words = show
      ? t.states[show === 'by-me' ? 'byMe' : show]
      : t.states[lists ? 'lists' : 'notes'];
    return <Empty title={words.title}>{words.text}</Empty>;
  };

  return (
    <PlacesPage instead={selection.bar}>
      {failed && query.notes && <WallNotice onRetry={retry} />}
      {failed && !query.notes ? (
        <WallFailed onRetry={retry} />
      ) : loading ? (
        <WallSkeleton layout={layout} />
      ) : notes.length === 0 ? (
        empty()
      ) : (
        <>
          {trash && <EmptyTrash />}
          <NoteWall
            notes={notes}
            layout={layout}
            menuOf={(note) => menuOf(note, { onOpen: () => location.openNote(note) })}
            selectionOf={selection.selectionOf}
          />
        </>
      )}
    </PlacesPage>
  );
}

/** "Empty trash", above what is in it. */
function EmptyTrash() {
  const t = useMessages();
  const { done } = useUndoable();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const empty = async () => {
    if (!navigator.onLine) return done({ message: t.notes.offline });
    setBusy(true);
    try {
      await emptyTrash();
      done({ message: t.toasts.trashEmptied });
    } catch {
      done({ message: t.notes.notSaved });
    }
    await invalidateEntities(queryClient, NOTE_TYPE_ID);
    setBusy(false);
  };
  return <TrashHead onEmpty={empty} busy={busy} className="mb-4" />;
}

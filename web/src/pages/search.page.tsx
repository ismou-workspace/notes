import { AppAccount, AppBar, usePageContext } from '@ismou-workspace/app-react';
import { useLocale } from '@ismou-workspace/translations/react';
import { AppPage, Button, Empty, PageHead } from '@ismou-workspace/ui';
import { useNavigate } from 'react-router';
import { NOTES_WEB_PATHS } from '../app.paths';
import { pageNotes } from '../features/artemis/page-notes';
import { sortNotes } from '../features/notes/note-arrangement';
import { NoteWall, WallSkeleton } from '../features/notes/note-wall';
import { useNoteLocation } from '../features/notes/use-note-location';
import { useNoteMenu } from '../features/notes/use-note-menu';
import { useNoteSelection } from '../features/notes/use-note-selection';
import { useNotes } from '../features/notes/use-notes';
import { usePreferences } from '../features/notes/use-preferences';
import { WallFailed, WallNotice } from '../features/shell/wall-states';
import { useMessages } from '../translations';

/** Every note a search finds, the archived ones too. */
export function SearchPage() {
  const t = useMessages();
  const locale = useLocale();
  const navigate = useNavigate();
  const { search, openNote } = useNoteLocation();
  const menuOf = useNoteMenu();
  const { layout, sort } = usePreferences();
  // The previous answer stays while the next one loads.
  const query = useNotes({ search: search || undefined, enabled: search !== '' });
  const notes = sortNotes(search ? (query.notes ?? []) : [], {
    sort,
    locale,
    untitled: t.notes.untitled,
  });
  const home = () => navigate(NOTES_WEB_PATHS.notes);
  const selection = useNoteSelection(notes);
  usePageContext(pageNotes('Search', search, notes, selection.selected));

  return (
    <AppPage
      head={
        <PageHead
          title={t.search.title(search)}
          sentence={query.isPending && search ? undefined : t.search.count(notes.length)}
          onBack={home}
          account={<AppAccount />}
        />
      }
      bar={<AppBar {...(selection.bar && { instead: selection.bar })} />}
    >
      {query.failed && query.notes && <WallNotice onRetry={query.refetch} />}
      {query.failed && !query.notes ? (
        <WallFailed onRetry={query.refetch} />
      ) : query.isPending && search ? (
        <WallSkeleton layout={layout} />
      ) : notes.length === 0 ? (
        <Empty
          title={t.search.noResultTitle(search)}
          action={
            <Button variant="white" onClick={home}>
              {t.search.clear}
            </Button>
          }
        >
          {t.search.noResultText}
        </Empty>
      ) : (
        <NoteWall
          notes={notes}
          layout={layout}
          menuOf={(note) => menuOf(note, { onOpen: () => openNote(note) })}
          selectionOf={selection.selectionOf}
        />
      )}
    </AppPage>
  );
}

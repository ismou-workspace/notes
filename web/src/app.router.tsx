import type { RouteObject } from 'react-router';
import { NOTES_WEB_PATHS } from './app.paths';
import { NotesLayout } from './features/layout/notes-layout';
import { ErrorPage } from './pages/error.page';
import { NotesListPage } from './pages/notes-list.page';
import { TrashPage } from './pages/trash.page';

function ArchivePage() {
  return <NotesListPage archived />;
}

export const appRoutes: RouteObject[] = [
  {
    Component: NotesLayout,
    ErrorBoundary: ErrorPage,
    children: [
      { path: NOTES_WEB_PATHS.overview, Component: NotesListPage },
      { path: NOTES_WEB_PATHS.archive, Component: ArchivePage },
      { path: NOTES_WEB_PATHS.trash, Component: TrashPage },
      {
        path: NOTES_WEB_PATHS.note,
        // The editor (Tiptap, Yjs) loads with the first note opened.
        lazy: async () => ({ Component: (await import('./pages/note.page')).NotePage }),
      },
    ],
  },
];

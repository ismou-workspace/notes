import type { RouteObject } from 'react-router';
import { NOTES_WEB_PATHS } from './app.paths';
import { NotesShell } from './features/shell/notes-shell';
import { ErrorPage, NotFoundPage } from './pages/error.page';
import { LabelPage } from './pages/label.page';
import { LabelsPage } from './pages/labels.page';
import { NewNotePage } from './pages/new-note.page';
import { NotePage } from './pages/note.page';
import { SearchPage } from './pages/search.page';
import { WallPage } from './pages/wall.page';

export const appRoutes: RouteObject[] = [
  {
    Component: NotesShell,
    ErrorBoundary: ErrorPage,
    children: [
      { path: NOTES_WEB_PATHS.notes, Component: WallPage },
      { path: NOTES_WEB_PATHS.lists, Component: WallPage },
      { path: NOTES_WEB_PATHS.labels, Component: LabelsPage },
      { path: NOTES_WEB_PATHS.label, Component: LabelPage },
      { path: NOTES_WEB_PATHS.search, Component: SearchPage },
      { path: NOTES_WEB_PATHS.note, Component: NotePage },
      { path: NOTES_WEB_PATHS.new, Component: NewNotePage },
      { path: '*', Component: NotFoundPage },
    ],
  },
];

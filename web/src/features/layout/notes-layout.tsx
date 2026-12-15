import {
  AppAccountMenu,
  AssistantDock,
  useHasPermission,
  useLauncherApps,
} from '@ismou-workspace/app-react';
import { NOTE_TYPE_ID } from '@ismou-workspace/notes-contracts';
import { AppFrame, AppIcon, SidebarNavNote } from '@ismou-workspace/ui';
import { LockIcon } from '@phosphor-icons/react';
import { Link, Outlet, useLocation, useNavigationType } from 'react-router';
import { NOTES_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { NewNoteAction } from '../notes/new-note-action';
import { NoteSearchPalette } from '../search/note-search-palette';
import { NotesNavigation } from './notes-navigation';

/** Tells read-only accounts why nothing is editable. */
function ReadOnlyNotice() {
  const t = useMessages();
  return (
    <SidebarNavNote asChild icon={<LockIcon />}>
      <p>{t.layout.readOnly}</p>
    </SidebarNavNote>
  );
}

export function NotesLayout() {
  const t = useMessages();
  const canWrite = useHasPermission(`${NOTE_TYPE_ID}:write`);
  const apps = useLauncherApps();
  const { pathname } = useLocation();
  const navigation = useNavigationType();

  return (
    <>
      <AppFrame
        appIcon={<AppIcon brand="notes" />}
        appName={t.layout.appName}
        apps={apps}
        brandLink={<Link to={NOTES_WEB_PATHS.overview} />}
        navigation={<NotesNavigation />}
        action={canWrite ? <NewNoteAction /> : undefined}
        sidebarFooter={canWrite ? undefined : <ReadOnlyNotice />}
        search={<NoteSearchPalette />}
        account={<AppAccountMenu />}
        pageKey={pathname}
        pageDirection={navigation === 'POP' ? 'back' : 'forward'}
        layout="panels"
      >
        <Outlet />
      </AppFrame>
      <AssistantDock />
    </>
  );
}

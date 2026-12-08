import { entityKey, useAppSession } from '@ismou-workspace/app-react';
import {
  Button,
  EntityMenu,
  EntityMenuButton,
  SidebarNav,
  SidebarNavItem,
  SidebarNavSection,
} from '@ismou-workspace/ui';
import {
  ArchiveIcon,
  NoteIcon,
  PlusIcon,
  PushPinIcon,
  SquaresFourIcon,
  TrashIcon,
  UsersIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';
import { Link } from 'react-router';
import { NOTES_WEB_PATHS } from '../../app.paths';
import { useMessages } from '../../translations';
import { LabelsNavigation } from '../labels/labels-navigation';
import { arrangeNotes } from '../notes/note-arrangement';
import { isOwnNote, type NoteEntity, notePath } from '../notes/note-entity';
import { useNewNote } from '../notes/use-new-note';
import { useNoteLocation } from '../notes/use-note-location';
import { useNoteMenu } from '../notes/use-note-menu';
import { useNotes } from '../notes/use-notes';
import { useOrganization } from '../notes/use-organization';

/** One note under the overview: opens it, and has its menu. */
function NoteItem({ note, pinned }: { note: NoteEntity; pinned: boolean }) {
  const t = useMessages();
  const { account } = useAppSession();
  const { opened } = useNoteLocation();
  const menu = useNoteMenu(note, {
    open: opened?.ownerId === note.ownerId && opened.noteId === note.id,
  });
  const icon = pinned ? (
    <PushPinIcon />
  ) : isOwnNote(note, account.id) ? (
    <NoteIcon />
  ) : (
    <UsersIcon />
  );

  return (
    <>
      <EntityMenu label={t.notes.actionsFor(menu.title)} actions={menu.actions}>
        <SidebarNavItem
          asChild
          level={1}
          icon={icon}
          active={opened?.ownerId === note.ownerId && opened.noteId === note.id}
          action={menu.actions.length > 0 ? <EntityMenuButton size="icon-xs" /> : undefined}
        >
          <Link to={notePath(note)}>
            <span className="truncate">{menu.title}</span>
          </Link>
        </SidebarNavItem>
      </EntityMenu>
      {menu.dialogs}
    </>
  );
}

/** The sidebar: the overview with every note under it, the archive, the trash and the labels. */
export function NotesNavigation() {
  const t = useMessages();
  const { account } = useAppSession();
  const { page, labelId } = useNoteLocation();
  const notes = useNotes().data?.entities;
  const organization = useOrganization().data;
  const { allowed, newNote, pending } = useNewNote();
  const [expanded, setExpanded] = useState(true);

  const arranged =
    notes &&
    arrangeNotes(notes, organization, { archived: false, show: 'all', accountId: account.id });
  const count = arranged && arranged.pinned.length + arranged.others.length;

  return (
    <SidebarNav label={t.layout.navigation}>
      <SidebarNavSection
        label={t.layout.notes}
        action={
          allowed ? (
            <Button
              variant="ghost"
              size="icon-xs"
              className="text-muted-foreground"
              aria-label={t.notes.new}
              title={t.notes.new}
              disabled={pending}
              onClick={() => newNote({ labelId })}
            >
              <PlusIcon />
            </Button>
          ) : undefined
        }
      >
        <SidebarNavItem
          asChild
          icon={<SquaresFourIcon />}
          active={page === 'overview' && !labelId}
          badge={count}
          badgeLabel={count === undefined ? undefined : t.notes.count(count)}
          expanded={expanded}
          onExpandedChange={setExpanded}
          expandLabel={t.layout.showNotes}
        >
          <Link to={NOTES_WEB_PATHS.overview}>{t.views.overview}</Link>
        </SidebarNavItem>
        {expanded &&
          arranged &&
          [...arranged.pinned, ...arranged.others].map((note) => (
            <NoteItem key={entityKey(note)} note={note} pinned={arranged.pinned.includes(note)} />
          ))}
        <SidebarNavItem asChild icon={<ArchiveIcon />} active={page === 'archive'}>
          <Link to={NOTES_WEB_PATHS.archive}>{t.views.archive}</Link>
        </SidebarNavItem>
        <SidebarNavItem asChild icon={<TrashIcon />} active={page === 'trash'}>
          <Link to={NOTES_WEB_PATHS.trash}>{t.views.trash}</Link>
        </SidebarNavItem>
      </SidebarNavSection>
      <LabelsNavigation notes={notes} />
    </SidebarNav>
  );
}

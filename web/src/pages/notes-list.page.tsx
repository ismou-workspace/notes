import { useAppSession } from '@ismou-workspace/app-react';
import {
  Button,
  EmptyState,
  EntityMenu,
  type EntityMenuAction,
  ErrorAlert,
  Fab,
  Inline,
  PageHeader,
  Panel,
  SegmentedControl,
  Stack,
  TileGridSkeleton,
} from '@ismou-workspace/ui';
import {
  ArchiveIcon,
  LightbulbIcon,
  MagnifyingGlassIcon,
  NotePencilIcon,
  TagIcon,
} from '@phosphor-icons/react';
import { Link, useNavigate } from 'react-router';
import { NOTES_WEB_PATHS } from '../app.paths';
import { useNotesAssistant } from '../features/assistant/use-notes-assistant';
import { arrangeNotes, NOTE_SHOWS, type NoteShow } from '../features/notes/note-arrangement';
import { NoteGrid } from '../features/notes/note-grid';
import { useNewNote } from '../features/notes/use-new-note';
import { useNoteLocation } from '../features/notes/use-note-location';
import { useNotes } from '../features/notes/use-notes';
import { useOrganization } from '../features/notes/use-organization';
import { useMessages } from '../translations';

/** The notes as cards: the overview (pinned first; of a label, whose notes, searched), or the archive. */
export function NotesListPage({ archived = false }: { archived?: boolean }) {
  const t = useMessages();
  const { account } = useAppSession();
  const navigate = useNavigate();
  const { labelId, show, search, overviewTo } = useNoteLocation();
  const notes = useNotes();
  const organization = useOrganization().data;
  const { allowed, newNote, pending } = useNewNote();
  const label = labelId
    ? organization?.labels.find((candidate) => candidate.id === labelId)
    : undefined;

  const arranged =
    notes.data &&
    arrangeNotes(notes.data.entities, organization, {
      archived,
      labelId,
      show,
      search,
      accountId: account.id,
    });
  const listed = arranged && [...arranged.pinned, ...arranged.others];
  const title = archived ? t.views.archive : (label?.name ?? t.views.overview);

  useNotesAssistant({
    title,
    description: archived
      ? 'The archive: the notes the person put aside, the latest changed first.'
      : [
          label ? `The notes of the label "${label.name}".` : 'Every note the person reaches.',
          show === 'mine' && 'Only their own.',
          show === 'shared' && 'Only those others shared with them.',
          search && `Only those matching "${search}".`,
          'Pinned notes first, then the latest changed.',
        ]
          .filter(Boolean)
          .join(' '),
    notes: listed,
    labels: organization?.labels,
  });

  const description = listed
    ? search
      ? t.notes.results(listed.length, search)
      : t.notes.count(listed.length)
    : undefined;

  const empty = search
    ? {
        icon: <MagnifyingGlassIcon />,
        title: t.notes.empty.search.title(search),
        description: t.notes.empty.search.description,
      }
    : archived
      ? { icon: <ArchiveIcon />, ...t.notes.empty.archive }
      : label
        ? { icon: <TagIcon />, ...t.notes.empty.label }
        : show !== 'all'
          ? { icon: <LightbulbIcon />, ...t.notes.empty[show] }
          : { icon: <LightbulbIcon />, ...t.notes.empty.overview };

  const showOptions = NOTE_SHOWS.map((value) => ({ value, label: t.notes.show[value] }));
  const canCreate = allowed && !archived;
  const pageActions: EntityMenuAction[] = canCreate
    ? [
        {
          id: 'new',
          label: t.notes.new,
          icon: <NotePencilIcon />,
          onSelect: () => newNote({ labelId }),
        },
      ]
    : [];

  return (
    <Panel className="flex-1">
      <div className="flex h-full min-h-0 flex-col">
        <div className="max-w-6xl shrink-0 px-(--frame-gutter) pt-8 pb-6">
          <Stack>
            <PageHeader
              title={title}
              description={description}
              actions={
                <Inline gap="sm">
                  {search && (
                    <Button variant="outline" asChild>
                      <Link to={archived ? NOTES_WEB_PATHS.archive : overviewTo({ labelId, show })}>
                        {t.notes.clearSearch}
                      </Link>
                    </Button>
                  )}
                  {!archived && (
                    <SegmentedControl<NoteShow>
                      id="note-show"
                      label={t.notes.show.label}
                      value={show}
                      onValueChange={(next) => navigate(overviewTo({ labelId, show: next }))}
                      options={showOptions}
                    />
                  )}
                </Inline>
              }
            />
          </Stack>
        </div>
        {/* A right-click beside the notes offers a new one. */}
        <EntityMenu label={t.notes.pageMenu} actions={pageActions}>
          <div className="min-h-0 flex-1 overflow-y-auto pb-(--frame-clearance)">
            <div className="max-w-6xl px-(--frame-gutter) pb-10">
              {notes.isError ? (
                <ErrorAlert title={t.notes.loadFailed} error={notes.error} />
              ) : !arranged || !listed ? (
                <TileGridSkeleton label={t.notes.loading} />
              ) : listed.length === 0 ? (
                <EmptyState
                  {...empty}
                  action={
                    canCreate && !search ? (
                      <Button onClick={() => newNote({ labelId })} loading={pending}>
                        {t.notes.new}
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <NoteGrid
                  sections={
                    arranged.pinned.length > 0
                      ? [
                          { id: 'pinned', label: t.notes.pinned, notes: arranged.pinned },
                          { id: 'others', label: t.notes.others, notes: arranged.others },
                        ]
                      : [{ id: 'all', notes: arranged.others }]
                  }
                />
              )}
            </div>
          </div>
        </EntityMenu>
      </div>
      {canCreate && (
        <Fab
          label={t.notes.new}
          icon={<NotePencilIcon />}
          extended
          disabled={pending}
          onClick={() => newNote({ labelId })}
        />
      )}
    </Panel>
  );
}

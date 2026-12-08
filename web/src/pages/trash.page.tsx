import { useAppSession } from '@ismou-workspace/app-react';
import {
  Button,
  EmptyState,
  ErrorAlert,
  PageHeader,
  Panel,
  Stack,
  TileGridSkeleton,
} from '@ismou-workspace/ui';
import { TrashIcon } from '@phosphor-icons/react';
import { useState } from 'react';
import { useNotesAssistant } from '../features/assistant/use-notes-assistant';
import { latestFirst, matchesSearch } from '../features/notes/note-arrangement';
import { EmptyTrashDialog } from '../features/notes/note-dialogs';
import { isOwnNote } from '../features/notes/note-entity';
import { NoteGrid } from '../features/notes/note-grid';
import { useNoteLocation } from '../features/notes/use-note-location';
import { useNotes } from '../features/notes/use-notes';
import { useOrganization } from '../features/notes/use-organization';
import { useMessages } from '../translations';

/** The account's notes in the trash: restored, or deleted for good (by itself after 30 days). */
export function TrashPage() {
  const t = useMessages();
  const { account } = useAppSession();
  const { search } = useNoteLocation();
  const notes = useNotes({ trashed: true });
  const labels = useOrganization().data?.labels;
  const [emptying, setEmptying] = useState(false);
  const listed = notes.data?.entities
    .filter((note) => isOwnNote(note, account.id) && (!search || matchesSearch(note, search)))
    .sort(latestFirst);

  useNotesAssistant({
    title: t.views.trash,
    description:
      'The trash: the notes the person moved there, deleted for good 30 days later. They can be restored from their menu.',
    notes: listed,
    labels,
  });

  return (
    <Panel className="flex-1">
      <div className="flex h-full min-h-0 flex-col">
        <div className="max-w-6xl shrink-0 px-(--frame-gutter) pt-8 pb-6">
          <Stack>
            <PageHeader
              title={t.views.trash}
              description={t.trash.description}
              actions={
                listed && listed.length > 0 ? (
                  <Button variant="outline" onClick={() => setEmptying(true)}>
                    {t.trash.empty}
                  </Button>
                ) : undefined
              }
            />
          </Stack>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto pb-(--frame-clearance)">
          <div className="max-w-6xl px-(--frame-gutter) pb-10">
            {notes.isError ? (
              <ErrorAlert title={t.notes.loadFailed} error={notes.error} />
            ) : !listed ? (
              <TileGridSkeleton label={t.notes.loading} />
            ) : listed.length === 0 ? (
              <EmptyState icon={<TrashIcon />} {...t.notes.empty.trash} />
            ) : (
              <NoteGrid sections={[{ id: 'trash', notes: listed }]} />
            )}
          </div>
        </div>
      </div>
      <EmptyTrashDialog notes={listed ?? []} open={emptying} onOpenChange={setEmptying} />
    </Panel>
  );
}

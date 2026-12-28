import { usePageContext } from '@ismou-workspace/app-react';
import { Button, Empty, FolderGrid } from '@ismou-workspace/ui';
import { PlusIcon } from '@phosphor-icons/react';
import { useNavigate } from 'react-router';
import { LabelFolder } from '../features/labels/label-folder';
import { useLabelMenu } from '../features/labels/use-label-menu';
import { useLabels } from '../features/labels/use-labels';
import { WallSkeleton } from '../features/notes/note-wall';
import { useArrangedNotes } from '../features/notes/use-arranged-notes';
import { labelPath } from '../features/notes/use-note-location';
import { useNotes } from '../features/notes/use-notes';
import { useNotesDialogs } from '../features/shell/notes-dialogs';
import { PlacesPage } from '../features/shell/places-page';
import { WallFailed } from '../features/shell/wall-states';
import { useMessages } from '../translations';

export function LabelsPage() {
  const t = useMessages();
  const navigate = useNavigate();
  const labels = useLabels();
  const query = useNotes();
  const notes = useArrangedNotes(query.notes, {});
  const dialogs = useNotesDialogs();
  const menu = useLabelMenu();
  usePageContext({
    title: t.places.labels,
    description: `Labels: ${labels.labels.map((label) => label.name).join(', ')}.`,
  });

  const retry = async () => {
    const results = await Promise.all([labels.refetch(), query.refetch()]);
    return { isError: results.some((result) => result.isError) };
  };
  const add = (
    <Button variant="white" icon={PlusIcon} onClick={() => dialogs.editLabel()}>
      {t.labels.add}
    </Button>
  );

  return (
    <PlacesPage>
      {labels.failed || (query.failed && !query.notes) ? (
        <WallFailed onRetry={retry} />
      ) : labels.isPending || query.isPending ? (
        <WallSkeleton layout="grid" />
      ) : labels.labels.length === 0 ? (
        <Empty title={t.labels.noneTitle} action={add}>
          {t.labels.noneText}
        </Empty>
      ) : (
        <div className="grid justify-items-start gap-4">
          <FolderGrid className="w-full">
            {labels.labels.map((label) => (
              <LabelFolder
                key={label.id}
                label={label}
                notes={notes.filter((note) => note.data.mine.labelIds.includes(label.id))}
                menu={menu(label)}
                onOpen={() => navigate(labelPath(label.id))}
              />
            ))}
          </FolderGrid>
          {add}
        </div>
      )}
    </PlacesPage>
  );
}

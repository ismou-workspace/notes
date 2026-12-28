import { AppAccount, AppBar, usePageContext } from '@ismou-workspace/app-react';
import { AppPage, Button, Display, Empty, FilterTags, PageHead } from '@ismou-workspace/ui';
import { useNavigate } from 'react-router';
import { NOTES_WEB_PATHS } from '../app.paths';
import { pageNotes } from '../features/artemis/page-notes';
import { useLabelMenu } from '../features/labels/use-label-menu';
import { useLabels } from '../features/labels/use-labels';
import { useDisplayItems } from '../features/notes/note-filters';
import { NoteWall, WallSkeleton } from '../features/notes/note-wall';
import { useAddNote } from '../features/notes/use-add-note';
import { useArrangedNotes } from '../features/notes/use-arranged-notes';
import { useNoteLocation } from '../features/notes/use-note-location';
import { useNoteMenu } from '../features/notes/use-note-menu';
import { useNoteSelection } from '../features/notes/use-note-selection';
import { useNotes } from '../features/notes/use-notes';
import { usePreferences } from '../features/notes/use-preferences';
import { WallFailed, WallNotice } from '../features/shell/wall-states';
import { useMessages } from '../translations';

/** The notes under one label. */
export function LabelPage() {
  const t = useMessages();
  const navigate = useNavigate();
  const { labelId, openNote } = useNoteLocation();
  const labels = useLabels();
  const query = useNotes();
  const { layout } = usePreferences();
  const label = labels.labels.find((one) => one.id === labelId);
  const notes = useArrangedNotes(label ? query.notes : [], { labelId });
  const noteMenu = useNoteMenu();
  const labelMenu = useLabelMenu();
  const selection = useNoteSelection(notes);
  const display = useDisplayItems();
  const add = useAddNote();
  const toLabels = () => navigate(NOTES_WEB_PATHS.labels);
  usePageContext(pageNotes(t.places.labels, label?.name, notes, selection.selected));

  const gone = !label && !labels.isPending && !labels.failed;
  const failed = labels.failed || query.failed;
  const retry = async () => {
    const results = await Promise.all([labels.refetch(), query.refetch()]);
    return { isError: results.some((result) => result.isError) };
  };

  return (
    <AppPage
      head={
        <PageHead
          title={label?.name ?? t.places.labels}
          sentence={label && !query.isPending ? t.labels.count(notes.length) : undefined}
          onBack={toLabels}
          {...(label && { menu: labelMenu(label, toLabels) })}
          tools={<Display items={display.items} active={display.active} />}
          account={<AppAccount />}
        />
      }
      bar={
        <AppBar {...(add && label && { add })} {...(selection.bar && { instead: selection.bar })} />
      }
    >
      <FilterTags tags={display.tags} className="mb-4" />
      {gone ? (
        <Empty
          title={t.labels.goneTitle}
          action={
            <Button variant="white" onClick={toLabels}>
              {t.labels.seeAll}
            </Button>
          }
        >
          {t.labels.goneText}
        </Empty>
      ) : labels.failed || (failed && !query.notes) ? (
        <WallFailed onRetry={retry} />
      ) : !label || query.isPending ? (
        <WallSkeleton layout={layout} />
      ) : (
        <>
          {failed && <WallNotice onRetry={retry} />}
          {notes.length === 0 ? (
            <Empty title={t.labels.emptyTitle}>{t.labels.emptyText}</Empty>
          ) : (
            <NoteWall
              notes={notes}
              layout={layout}
              menuOf={(note) => noteMenu(note, { onOpen: () => openNote(note) })}
              selectionOf={selection.selectionOf}
            />
          )}
        </>
      )}
    </AppPage>
  );
}

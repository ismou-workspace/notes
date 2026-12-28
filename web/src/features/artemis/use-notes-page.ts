import { PageActionError, usePageAction, usePageContext } from '@ismou-workspace/app-react';
import { foldText } from '@ismou-workspace/notes-contracts/editor';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { NOTES_WEB_PARAMS, NOTES_WEB_PATHS } from '../../app.paths';
import { useLabels } from '../labels/use-labels';
import { notePath } from '../notes/note-entity';
import { labelPath, SHOWS, useNoteLocation } from '../notes/use-note-location';

const OpenInput = z.object({
  ownerId: z.string().describe('The note’s owner, from its reference.'),
  noteId: z.string().describe('The note’s id, from its reference.'),
});

const ShowInput = z.object({
  place: z.enum(['notes', 'lists', 'labels']).optional(),
  show: z
    .enum(SHOWS)
    .optional()
    .describe(
      'A filter of Notes or Lists: mine, shared with me, by me, with images, archive, trash.',
    ),
  labelName: z.string().optional().describe('Show the notes of this label.'),
  search: z.string().optional().describe('Search the notes for these words.'),
});

const PLACES = {
  notes: NOTES_WEB_PATHS.notes,
  lists: NOTES_WEB_PATHS.lists,
  labels: NOTES_WEB_PATHS.labels,
};

/** What Artemis can do from any page of Notes: it moves what is shown, never data. */
export function useNotesPage() {
  const navigate = useNavigate();
  const { origin } = useNoteLocation();
  const { labels } = useLabels();

  usePageContext({
    description: 'In Notes: notes and checklists, filed under labels, with an archive and a trash.',
  });
  usePageAction({
    name: 'open_note',
    description: 'Opens a note or a list on the page.',
    input: OpenInput,
    run: ({ ownerId, noteId }) => {
      navigate(notePath({ ownerId, id: noteId }, origin));
    },
  });
  usePageAction({
    name: 'show_notes',
    description:
      'Shows a place of Notes: all notes, lists, labels, one label, a filter or a search.',
    input: ShowInput,
    run: ({ place = 'notes', show, labelName, search }) => {
      if (search) {
        const params = new URLSearchParams({ [NOTES_WEB_PARAMS.search]: search });
        navigate(`${NOTES_WEB_PATHS.search}?${params}`);
      } else if (labelName) {
        const wanted = foldText(labelName.trim());
        const label = labels?.find((one) => foldText(one.name) === wanted);
        if (!label) throw new PageActionError(`There is no label “${labelName}”.`);
        navigate(labelPath(label.id));
      } else if (show) {
        const wall = place === 'lists' ? NOTES_WEB_PATHS.lists : NOTES_WEB_PATHS.notes;
        navigate(`${wall}?${NOTES_WEB_PARAMS.show}=${show}`);
      } else {
        navigate(PLACES[place]);
      }
    },
  });
}

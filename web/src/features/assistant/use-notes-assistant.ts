import {
  AssistantActionError,
  useAssistantAction,
  useAssistantContext,
} from '@ismou-workspace/app-react';
import type { PageEntity } from '@ismou-workspace/contracts';
import type { Label } from '@ismou-workspace/notes-contracts/api';
import { useNavigate } from 'react-router';
import { z } from 'zod';
import { NOTES_WEB_PATHS } from '../../app.paths';
import { type NoteEntity, notePath } from '../notes/note-entity';
import { useNoteLocation } from '../notes/use-note-location';
import { useNotes } from '../notes/use-notes';

const OpenNoteInput = z.object({
  ownerId: z.string().min(1),
  id: z.string().min(1),
});

const ShowNotesInput = z.object({
  /** Which list: the overview, the archive or the trash. */
  list: z.enum(['overview', 'archive', 'trash']),
  /** Only the notes of a label (its name or its id), in the overview; `null`: every note. */
  label: z.string().trim().min(1).nullable(),
});

const pageEntity = (note: NoteEntity, open: boolean): PageEntity => ({
  type: note.type,
  providerId: note.providerId,
  ownerId: note.ownerId,
  id: note.id,
  via: note.access.via,
  title: note.data.title,
  selected: open,
});

/**
 * Tells the platform's assistant what the page shows (a list of notes, or the open note) and
 * lets it open a note and show a list.
 */
export function useNotesAssistant({
  title,
  description,
  notes,
  open,
  labels,
}: {
  title: string;
  /** What the page shows, for the model, in English. */
  description: string;
  /** The notes listed, in their order; `undefined` while loading. */
  notes: readonly NoteEntity[] | undefined;
  /** The note open on its page. */
  open?: NoteEntity;
  /** The account's labels; `undefined` while loading. */
  labels: readonly Label[] | undefined;
}) {
  const navigate = useNavigate();
  const { overviewTo } = useNoteLocation();
  const everyNote = useNotes().data?.entities;
  const listed = notes ?? [];

  useAssistantContext({
    title,
    description: [
      description,
      notes === undefined ? 'They are loading.' : `${listed.length} notes listed.`,
      labels &&
        (labels.length > 0
          ? `The person's labels: ${labels.map(({ name }) => `"${name}"`).join(', ')}.`
          : 'The person has no labels.'),
      open && `Open: the note "${open.data.title}". Its text: ${open.data.excerpt}`,
    ]
      .filter(Boolean)
      .join(' '),
    entities: [
      ...(open ? [pageEntity(open, true)] : []),
      ...listed.filter((note) => note !== open).map((note) => pageEntity(note, false)),
    ],
  });

  useAssistantAction({
    name: 'open_note',
    description: 'Opens a note the person reaches, in its editor.',
    input: OpenNoteInput,
    run: ({ ownerId, id }) => {
      const note = [...(everyNote ?? []), ...listed].find(
        (candidate) => candidate.ownerId === ownerId && candidate.id === id,
      );
      if (!note) throw new AssistantActionError('No such note: it is gone, or out of reach.');
      navigate(notePath(note));
      return { opened: note.data.title };
    },
  });

  useAssistantAction({
    name: 'show_notes',
    description:
      'Shows a list of notes as cards: the overview (optionally only the notes of a label, given its name or its id), the archive or the trash.',
    input: ShowNotesInput,
    run: ({ list, label }) => {
      if (list !== 'overview') {
        navigate(list === 'archive' ? NOTES_WEB_PATHS.archive : NOTES_WEB_PATHS.trash);
        return { shown: list };
      }
      if (label === null) {
        navigate(overviewTo());
        return { shown: 'overview' };
      }
      const wanted = label.toLocaleLowerCase();
      const found = labels?.find(
        (candidate) => candidate.id === label || candidate.name.toLocaleLowerCase() === wanted,
      );
      if (!found) throw new AssistantActionError(`No label "${label}".`);
      navigate(overviewTo({ labelId: found.id }));
      return { shown: `label "${found.name}"` };
    },
  });
}

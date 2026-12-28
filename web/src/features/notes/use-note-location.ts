import { useCallback, useMemo } from 'react';
import { matchPath, useLocation, useNavigate, useSearchParams } from 'react-router';
import { NOTES_WEB_PARAMS, NOTES_WEB_PATHS } from '../../app.paths';
import { type NoteEntity, notePath } from './note-entity';

export const SHOWS = ['mine', 'shared', 'by-me', 'image', 'archive', 'trash'] as const;
export type Show = (typeof SHOWS)[number];

export type Section = 'notes' | 'lists' | 'labels';

const sectionPath: Record<Section, string> = {
  notes: NOTES_WEB_PATHS.notes,
  lists: NOTES_WEB_PATHS.lists,
  labels: NOTES_WEB_PATHS.labels,
};

const LABEL_FROM = 'label:';

const labelPathOf = (labelId: string) =>
  NOTES_WEB_PATHS.label.replace(':labelId', encodeURIComponent(labelId));

/** The page shown and what filters it, as the address holds them. */
export function useNoteLocation() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();

  const opened = matchPath(NOTES_WEB_PATHS.note, pathname)?.params;
  const labelId = matchPath(NOTES_WEB_PATHS.label, pathname)?.params.labelId;
  const from = params.get(NOTES_WEB_PARAMS.from) ?? undefined;
  const asked = params.get(NOTES_WEB_PARAMS.show);
  const show = SHOWS.find((value) => value === asked);

  const section: Section =
    pathname === NOTES_WEB_PATHS.lists || (opened && from === 'lists')
      ? 'lists'
      : pathname.startsWith(NOTES_WEB_PATHS.labels) || (opened && from?.startsWith(LABEL_FROM))
        ? 'labels'
        : 'notes';

  /** Where Back goes from a note: the place it was opened from. */
  const backPath =
    from === 'lists'
      ? NOTES_WEB_PATHS.lists
      : from?.startsWith(LABEL_FROM)
        ? labelPathOf(from.slice(LABEL_FROM.length))
        : NOTES_WEB_PATHS.notes;

  /** What the notes opened from here say they came from. */
  const origin = labelId
    ? `${LABEL_FROM}${labelId}`
    : pathname === NOTES_WEB_PATHS.lists
      ? 'lists'
      : from;

  /** A filter stays on the walls; from anywhere else it goes to Notes. */
  const showTo = useCallback(
    (next: Show | undefined) => {
      const wall = pathname === NOTES_WEB_PATHS.lists ? NOTES_WEB_PATHS.lists : '/';
      navigate(next ? `${wall}?${NOTES_WEB_PARAMS.show}=${next}` : wall);
    },
    [navigate, pathname],
  );

  const openNote = useCallback(
    (note: Pick<NoteEntity, 'ownerId' | 'id'>) => navigate(notePath(note, origin)),
    [navigate, origin],
  );

  const goTo = useCallback((place: Section) => navigate(sectionPath[place]), [navigate]);

  return useMemo(
    () => ({
      section,
      opened:
        opened?.ownerId && opened.noteId
          ? { ownerId: opened.ownerId, noteId: opened.noteId }
          : undefined,
      labelId,
      show,
      origin,
      backPath,
      search: params.get(NOTES_WEB_PARAMS.search)?.trim() ?? '',
      showTo,
      openNote,
      goTo,
    }),
    [section, opened, labelId, show, origin, backPath, params, showTo, openNote, goTo],
  );
}

export const labelPath = labelPathOf;

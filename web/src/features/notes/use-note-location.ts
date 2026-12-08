import { useCallback } from 'react';
import { matchPath, useLocation, useNavigate, useSearchParams } from 'react-router';
import { NOTES_WEB_PARAMS, NOTES_WEB_PATHS } from '../../app.paths';
import { isNoteShow, type NoteShow } from './note-arrangement';
import { type NoteEntity, notePath } from './note-entity';

/** The page shown, and the overview's filters, as the URL holds them. */
export function useNoteLocation() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const show = params.get(NOTES_WEB_PARAMS.show);
  const opened = matchPath(NOTES_WEB_PATHS.note, pathname)?.params;

  const page: 'overview' | 'archive' | 'trash' | 'note' = opened
    ? 'note'
    : pathname === NOTES_WEB_PATHS.archive
      ? 'archive'
      : pathname === NOTES_WEB_PATHS.trash
        ? 'trash'
        : 'overview';

  const overviewTo = useCallback(
    ({ labelId, show: nextShow }: { labelId?: string; show?: NoteShow } = {}) => {
      const query = new URLSearchParams();
      if (labelId) query.set(NOTES_WEB_PARAMS.label, labelId);
      if (nextShow && nextShow !== 'all') query.set(NOTES_WEB_PARAMS.show, nextShow);
      const search = query.toString();
      return search ? `${NOTES_WEB_PATHS.overview}?${search}` : NOTES_WEB_PATHS.overview;
    },
    [],
  );

  const openNote = useCallback(
    (note: Pick<NoteEntity, 'ownerId' | 'id'>) => navigate(notePath(note)),
    [navigate],
  );

  return {
    page,
    /** The note open, on its page. */
    opened:
      opened?.ownerId && opened.noteId
        ? { ownerId: opened.ownerId, noteId: opened.noteId }
        : undefined,
    labelId: page === 'overview' ? (params.get(NOTES_WEB_PARAMS.label) ?? undefined) : undefined,
    show: isNoteShow(show) ? show : ('all' as NoteShow),
    search: params.get(NOTES_WEB_PARAMS.search)?.trim() ?? '',
    overviewTo,
    openNote,
  };
}

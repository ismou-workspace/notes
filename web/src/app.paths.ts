import { NOTE_PAGE_PATH } from '@ismou-workspace/notes-contracts/api';

/** Pages of the notes web client. */
export const NOTES_WEB_PATHS = {
  notes: '/',
  lists: '/lists',
  labels: '/labels',
  label: '/labels/:labelId',
  note: NOTE_PAGE_PATH,
  /** Every note a search finds. */
  search: '/search',
  /** Makes a note, then replaces itself by its address. */
  new: '/new',
} as const;

/** Query parameters, so a refresh restores the screen. */
export const NOTES_WEB_PARAMS = {
  /** What the wall shows (`mine`, `shared`, `by-me`, `image`, `archive`, `trash`). */
  show: 'show',
  /** On a note: which word is current and where Back goes (`lists`, `label:<id>`). */
  from: 'from',
  /** On `/search`: the words searched. */
  search: 'q',
  /** On `/new`. */
  kind: 'kind',
  label: 'label',
  text: 'text',
} as const;

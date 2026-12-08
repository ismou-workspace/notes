import { NOTE_PAGE_PATH } from '@ismou-workspace/notes-contracts/api';

/** Pages of the notes web client. */
export const NOTES_WEB_PATHS = {
  /** Every note, as cards. */
  overview: '/',
  /** The notes put aside. */
  archive: '/archive',
  /** The notes in the trash, deleted for good after a while. */
  trash: '/trash',
  /** One note, open in its editor. */
  note: NOTE_PAGE_PATH,
} as const;

/** Query parameters of the overview, kept so a refresh restores the screen. */
export const NOTES_WEB_PARAMS = {
  /** The open label (`?label=<id>`): only its notes. */
  label: 'label',
  /** Whose notes (`?show=mine|shared`): every one by default. */
  show: 'show',
  /** The search text (`?q=`). */
  search: 'q',
} as const;

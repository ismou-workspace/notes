/* A note's document: its editor's extensions, and how it reads without one (Markdown, summary). */

export {
  emptyNoteContent,
  imageIdsOf,
  type NoteSummary,
  noteContentFromMarkdown,
  noteFileName,
  noteSchema,
  noteToMarkdown,
  parseNoteContent,
  summarizeNote,
  titleOf,
  withTitle,
} from './note-document.ts';
export {
  ATTACHMENT_SCHEME,
  attachmentIdOf,
  attachmentSource,
  isAllowedLink,
  NoteDocument,
  NoteHighlight,
  NoteImage,
  noteBodyExtensions,
  noteExtensions,
  Title,
} from './note-extensions.ts';

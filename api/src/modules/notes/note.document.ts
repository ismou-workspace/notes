import type { NoteContent } from '@ismou-workspace/notes-contracts';
import { COLLABORATION_FIELD } from '@ismou-workspace/notes-contracts/api';
import { noteSchema } from '@ismou-workspace/notes-contracts/editor';
import { prosemirrorJSONToYXmlFragment, yXmlFragmentToProsemirrorJSON } from '@tiptap/y-tiptap';
import * as Y from 'yjs';

/*
 * A note's text as a Yjs document, the field the collaborative editor binds to (Tiptap's
 * `Collaboration`, `field: 'default'`).
 */

export const NOTE_FRAGMENT = COLLABORATION_FIELD;

/** Makes the document hold `content`, changing only what differs (live editors keep their place). */
export function writeContent(document: Y.Doc, content: NoteContent): void {
  document.transact(() => {
    prosemirrorJSONToYXmlFragment(noteSchema(), content, document.getXmlFragment(NOTE_FRAGMENT));
  });
}

/** The document's text, as ProseMirror JSON. */
export function readContent(document: Y.Doc): NoteContent {
  return yXmlFragmentToProsemirrorJSON(document.getXmlFragment(NOTE_FRAGMENT)) as NoteContent;
}

/** A new document holding `content`, as one update. */
export function stateOf(content: NoteContent): Buffer {
  const document = new Y.Doc();
  writeContent(document, content);
  const state = Buffer.from(Y.encodeStateAsUpdate(document));
  document.destroy();
  return state;
}

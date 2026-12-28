import { emptyNoteContent } from '@ismou-workspace/notes-contracts/editor';
import { Editor, type JSONContent } from '@tiptap/core';
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { insertMarkdown, readSelection } from '../src/features/artemis/use-editor-page';
import { createCarets } from '../src/features/editor/carets';
import { noteEditorExtensions } from '../src/features/editor/note-editor-extensions';
import { fakeLive } from './support/live';

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

function editorOn(...blocks: JSONContent[]) {
  const document = new Y.Doc();
  const { connect } = fakeLive(() => {});
  const live = connect({ name: 'a/b', token: '{}', store: undefined }, {} as never);
  const editor = new Editor({
    extensions: noteEditorExtensions({
      live: { ...live, document },
      user: { id: 'me', name: 'Me', color: 'mint' },
      carets: createCarets(live.awareness),
      placeholder: '',
      imageSource: () => '',
    }),
  });
  prosemirrorJSONToYXmlFragment(
    editor.schema,
    emptyNoteContent('T', blocks),
    document.getXmlFragment('default'),
  );
  editors.push(editor);
  return editor;
}

const paragraph = (text: string) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
/** The document's position of a word. */
function select(editor: Editor, word: string, { caret = false } = {}) {
  let at = 0;
  editor.state.doc.descendants((node, position) => {
    const found = node.isText ? (node.text?.indexOf(word) ?? -1) : -1;
    if (found >= 0) at = position + found;
  });
  editor.commands.setTextSelection(caret ? at + word.length : { from: at, to: at + word.length });
}
const body = (editor: Editor) =>
  editor
    .getJSON()
    .content?.slice(1)
    .map((block) =>
      JSON.stringify(block)
        .match(/"text":"[^"]*"/g)
        ?.join(' '),
    );

describe('reading the selection', () => {
  it('answers the words and the block around them', () => {
    const editor = editorOn(paragraph('one two'), paragraph('three'));
    select(editor, 'two');
    expect(readSelection(editor)).toEqual({ text: 'two', block: 'one two' });
  });
});

describe('writing into the note', () => {
  it('writes a line at the caret, taken back in one step', () => {
    const editor = editorOn(paragraph('one three'));
    select(editor, 'one', { caret: true });
    insertMarkdown(editor, { markdown: ' two', where: 'cursor' }, false);
    expect(editor.getText()).toContain('one two three');
    expect(editor.state.doc.childCount).toBe(2);
    editor.commands.undo();
    expect(body(editor)).toEqual(['"text":"one three"']);
  });

  it('writes in place of the selection', () => {
    const editor = editorOn(paragraph('old words'));
    select(editor, 'old');
    insertMarkdown(editor, { markdown: 'new', where: 'selection' }, false);
    expect(body(editor)).toEqual(['"text":"new words"']);
  });

  it('is refused without the right to write', () => {
    const editor = editorOn(paragraph('one'));
    editor.setEditable(false);
    expect(() => insertMarkdown(editor, { markdown: 'x', where: 'cursor' }, false)).toThrow(
      'can’t be written',
    );
  });
});

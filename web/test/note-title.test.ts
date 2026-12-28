import { noteSchema } from '@ismou-workspace/notes-contracts/editor';
import { Editor } from '@tiptap/core';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createCarets } from '../src/features/editor/carets';
import { noteEditorExtensions } from '../src/features/editor/note-editor-extensions';
import {
  caretAfter,
  changeBetween,
  cleanTitle,
  readTitle,
  writeTitle,
} from '../src/features/editor/title-binding';
import { caretTint } from '../src/features/editor/use-collaboration';
import { fakeLive, fillDocument } from './support/live';

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

/** Two documents that hear each other. */
function joined(title: string, body = 'Text') {
  const left = new Y.Doc();
  const right = new Y.Doc();
  const link = (from: Y.Doc, to: Y.Doc) =>
    from.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin !== 'remote') Y.applyUpdate(to, update, 'remote');
    });
  link(left, right);
  link(right, left);
  fillDocument(left, title, [body]);
  return { left, right };
}

const fragment = (document: Y.Doc) => document.getXmlFragment('default');

/** An editor over `document`, as the note's page makes it. */
function editorOn(document: Y.Doc) {
  const { connect } = fakeLive(() => {});
  const live = connect({ name: 'a/b', token: '{}', store: undefined }, {} as never);
  const editor = new Editor({
    extensions: noteEditorExtensions({
      live: { ...live, document },
      user: { id: 'me', name: 'Me', color: caretTint('me') },
      carets: createCarets(live.awareness),
      placeholder: 'Write',
      imageSource: () => '',
    }),
  });
  editors.push(editor);
  return editor;
}

describe('the title in the shared document', () => {
  it('takes what both sides type', () => {
    const { left, right } = joined('Plans');
    writeTitle(fragment(left), 'Our Plans');
    writeTitle(fragment(right), 'Our Plans for May');

    expect(readTitle(fragment(left))).toBe('Our Plans for May');
    expect(readTitle(fragment(right))).toBe('Our Plans for May');
  });

  it('writes into a title that was empty, and empties one', () => {
    const { left, right } = joined('');
    writeTitle(fragment(left), 'New');
    expect(readTitle(fragment(right))).toBe('New');
    writeTitle(fragment(right), '');
    expect(readTitle(fragment(left))).toBe('');
  });

  it('is undone by the editor, the others’ words kept', () => {
    const { left, right } = joined('Plans');
    const editor = editorOn(left);
    writeTitle(fragment(left), 'Plans for May');
    writeTitle(fragment(right), 'Big Plans for May');
    editor.commands.undo();

    expect(readTitle(fragment(right))).toBe('Big Plans');
  });

  it('is cut at 300 signs, a pasted line break a space', () => {
    expect(cleanTitle('a'.repeat(400))).toHaveLength(300);
    expect(cleanTitle('one\r\ntwo\nthree')).toBe('one two three');
    expect(cleanTitle(`${'a'.repeat(299)}😀`)).toHaveLength(299);
  });

  it('changes one stretch, and keeps a caret where its words are', () => {
    const change = changeBetween('Plans', 'Our Plans');
    expect(change).toEqual({ start: 0, removed: 0, inserted: 'Our ' });
    expect(caretAfter(5, change)).toBe(9);
    expect(changeBetween('a😀b', 'a😃b')).toEqual({ start: 1, removed: 2, inserted: '😃' });
  });
});

describe('the editor beside its title', () => {
  const inBody = (editor: Editor) =>
    editor.state.selection.from >= (editor.state.doc.firstChild?.nodeSize ?? 0);

  it('never lets a selection into the title', () => {
    const { left } = joined('Plans');
    const editor = editorOn(left);
    editor.commands.setTextSelection(2);
    expect(inBody(editor)).toBe(true);
    editor.commands.selectAll();
    expect(inBody(editor)).toBe(true);
    expect(noteSchema().nodes.title?.spec.isolating).toBeFalsy();
  });

  it('keeps the title when the first block is emptied from its start', () => {
    const { left } = joined('Plans', '');
    const editor = editorOn(left);
    editor.commands.setTextSelection((editor.state.doc.firstChild?.nodeSize ?? 0) + 1);
    editor.commands.keyboardShortcut('Backspace');

    expect(readTitle(fragment(left))).toBe('Plans');
    expect(editor.state.doc.childCount).toBe(2);
  });
});

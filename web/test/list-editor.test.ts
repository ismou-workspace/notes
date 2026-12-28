import { emptyNoteContent, itemsOf } from '@ismou-workspace/notes-contracts/editor';
import { Editor, type JSONContent } from '@tiptap/core';
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { createCarets } from '../src/features/editor/carets';
import { addItem, settleList } from '../src/features/editor/list-editor';
import { noteEditorExtensions } from '../src/features/editor/note-editor-extensions';
import { fakeLive } from './support/live';

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

type Line = [text: string, checked?: boolean, nested?: Line[]];

const paragraph = (text: string): JSONContent => ({
  type: 'paragraph',
  ...(text && { content: [{ type: 'text', text }] }),
});

const listOf = (lines: Line[]): JSONContent => ({
  type: 'taskList',
  content: lines.map(([text, checked = false, nested]) => ({
    type: 'taskItem',
    attrs: { checked },
    content: [paragraph(text), ...(nested ? [listOf(nested)] : [])],
  })),
});

function editorOn(...blocks: JSONContent[]) {
  const document = new Y.Doc();
  const { connect } = fakeLive(() => {});
  const live = connect({ name: 'a/b', token: '{}', store: undefined }, {} as never);
  const moved = vi.fn();
  const editor = new Editor({
    extensions: noteEditorExtensions({
      live: { ...live, document },
      user: { id: 'me', name: 'Me', color: 'mint' },
      carets: createCarets(live.awareness),
      placeholder: '',
      imageSource: () => '',
      list: { onMoved: moved, onRefused: () => {} },
    }),
  });
  prosemirrorJSONToYXmlFragment(
    editor.schema,
    emptyNoteContent('T', blocks),
    document.getXmlFragment('default'),
  );
  editors.push(editor);
  return { editor, document, moved };
}

/** "text", "text x" when ticked, indented by its depth. */
const shown = (editor: Editor) =>
  itemsOf(editor.getJSON()).map(
    (item) => `${'  '.repeat(item.depth)}${item.text}${item.checked ? ' x' : ''}`,
  );

/** The caret `offset` signs into the item saying `text`. */
function caret(editor: Editor, text: string, offset = text.length) {
  let at = 0;
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name === 'paragraph' && node.textContent === text) at = pos + 1 + offset;
  });
  editor.commands.setTextSelection(at);
}

/** A real key press, as the editor hears it (`keyboardShortcut` would lose the caret). */
function key(editor: Editor, name: string) {
  const parts = name.split('-');
  const event = new KeyboardEvent('keydown', {
    key: parts.at(-1) as string,
    ctrlKey: parts.includes('Mod'),
    altKey: parts.includes('Alt'),
    shiftKey: parts.includes('Shift'),
  });
  editor.view.someProp('handleKeyDown', (handle) => handle(editor.view, event));
}
const start = (...lines: Line[]) => editorOn(listOf(lines));

describe('the keys of a list', () => {
  it('Enter makes an item under this one, cutting its words', () => {
    const { editor } = start(['bread', true], ['milk']);
    caret(editor, 'bread', 3);
    key(editor, 'Enter');
    expect(shown(editor)).toEqual(['bre x', 'ad', 'milk']);
  });

  it('Enter at the end of an empty item still makes one', () => {
    const { editor } = start(['']);
    key(editor, 'Enter');
    expect(shown(editor)).toEqual(['', '']);
  });

  it('Ctrl Enter ticks', () => {
    const { editor } = start(['milk']);
    caret(editor, 'milk');
    key(editor, 'Mod-Enter');
    expect(shown(editor)).toEqual(['milk x']);
  });

  it('Tab and Shift Tab go in and out, three levels at most', () => {
    const { editor } = start(['a'], ['b'], ['c'], ['d']);
    for (const [text, times] of [
      ['b', 1],
      ['c', 2],
      ['d', 3],
    ] as const) {
      caret(editor, text);
      for (let at = 0; at < times; at += 1) key(editor, 'Tab');
    }
    expect(shown(editor)).toEqual(['a', '  b', '    c', '    d']);
    caret(editor, 'd');
    key(editor, 'Shift-Tab');
    key(editor, 'Shift-Tab');
    key(editor, 'Shift-Tab');
    expect(shown(editor)).toEqual(['a', '  b', '    c', 'd']);
  });

  it('Backspace removes an empty item, the last one staying', () => {
    const { editor } = start(['a'], ['']);
    caret(editor, '', 0);
    key(editor, 'Backspace');
    expect(shown(editor)).toEqual(['a']);
    expect(editor.state.selection.$from.parent.textContent).toBe('a');

    const last = start(['']).editor;
    key(last, 'Backspace');
    expect(shown(last)).toEqual(['']);
  });

  it('Alt and an arrow move the item with what is under it', () => {
    const { editor, moved } = start(['a'], ['b', false, [['b1']]]);
    caret(editor, 'b');
    key(editor, 'Alt-ArrowUp');
    expect(shown(editor)).toEqual(['b', '  b1', 'a']);
    expect(editor.state.selection.$from.parent.textContent).toBe('b');
    key(editor, 'Alt-ArrowUp');
    expect(moved).toHaveBeenCalledTimes(1);
  });

  it('the arrows go to the item above and below', () => {
    const { editor } = start(['a'], ['b']);
    caret(editor, 'b');
    key(editor, 'ArrowUp');
    expect(editor.state.selection.$from.parent.textContent).toBe('a');
    key(editor, 'ArrowDown');
    expect(editor.state.selection.$from.parent.textContent).toBe('b');
  });
});

describe('what a list holds', () => {
  it('takes several lines pasted as as many items', () => {
    const { editor } = start(['a'], ['']);
    caret(editor, '', 0);
    const data = { files: [], getData: () => '- milk\n[x] eggs\n\nbread', types: [] };
    const event = Object.assign(new Event('paste'), { clipboardData: data });
    editor.view.someProp('handlePaste', (handle) =>
      handle(editor.view, event as unknown as ClipboardEvent, null as never),
    );
    expect(shown(editor)).toEqual(['a', 'milk', 'eggs x', 'bread']);
  });

  it('brings stray blocks back into the list', () => {
    const { editor } = editorOn(listOf([['a']]), paragraph('stray'));
    settleList(editor);
    expect(shown(editor)).toEqual(['a', 'stray']);
    expect(editor.state.doc.childCount).toBe(2);
  });

  it('is written by nothing from a reader’s page', () => {
    const { editor, document } = editorOn(listOf([['a']]), paragraph('stray'));
    editor.setEditable(false);
    const before = Y.encodeStateAsUpdate(document);
    settleList(editor);
    expect(Y.encodeStateAsUpdate(document)).toEqual(before);
  });

  it('gets one more item at its end', () => {
    const { editor } = start(['a']);
    addItem(editor);
    expect(shown(editor)).toEqual(['a', '']);
  });

  it('keeps what two people tick and move at once', () => {
    const left = start(['a'], ['b'], ['c']);
    const right = new Y.Doc();
    Y.applyUpdate(right, Y.encodeStateAsUpdate(left.document));
    const item = (document: Y.Doc, index: number) =>
      (document.getXmlFragment('default').get(1) as Y.XmlElement).get(index) as Y.XmlElement;
    item(right, 0).setAttribute('checked', true as unknown as string);
    caret(left.editor, 'c');
    key(left.editor, 'Alt-ArrowUp');
    Y.applyUpdate(left.document, Y.encodeStateAsUpdate(right));

    expect(shown(left.editor)).toEqual(['a x', 'c', 'b']);
  });
});

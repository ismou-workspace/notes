import { emptyNoteContent } from '@ismou-workspace/notes-contracts/editor';
import { Editor, type JSONContent } from '@tiptap/core';
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import {
  BLOCK_KINDS,
  duplicateBlock,
  kindOf,
  moveBlock,
  removeBlock,
  turned,
  turnInto,
} from '../src/features/editor/block-actions';
import { createCarets } from '../src/features/editor/carets';
import { noteEditorExtensions } from '../src/features/editor/note-editor-extensions';
import { matchBlocks, slashBlocks } from '../src/features/editor/slash-commands';
import { changeTable } from '../src/features/editor/table-actions';
import { en } from '../src/translations/en';
import { fr as french } from '../src/translations/fr';
import { fakeLive } from './support/live';

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

const text = (value: string) => ({ type: 'text', text: value });
const paragraph = (value: string) => ({ type: 'paragraph', content: [text(value)] });
const heading = (value: string) => ({
  type: 'heading',
  attrs: { level: 2 },
  content: [text(value)],
});

/** An editor over a shared document holding those blocks. */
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
    emptyNoteContent('Title', blocks),
    document.getXmlFragment('default'),
  );
  editors.push(editor);
  return { editor, document };
}

const body = (editor: Editor) => (editor.getJSON().content ?? []).slice(1);
const texts = (editor: Editor) =>
  body(editor).map((node) =>
    JSON.stringify(node)
      .match(/"text":"[^"]*"/g)
      ?.join(),
  );

describe('turning a block into another', () => {
  it('goes from each kind to each other, and back to its words', () => {
    for (const from of BLOCK_KINDS) {
      const [source] = turned(paragraph('words'), from);
      for (const to of BLOCK_KINDS) {
        const [made] = turned(source as JSONContent, to);
        const { editor } = editorOn(made as JSONContent);
        expect(kindOf(editor.state.doc.child(1))).toBe(to);
        expect(editor.state.doc.child(1).textContent).toBe('words');
      }
    }
  });

  it('keeps a list’s nesting and ticks between lists', () => {
    const nested = {
      type: 'taskList',
      content: [
        {
          type: 'taskItem',
          attrs: { checked: true },
          content: [
            paragraph('a'),
            {
              type: 'taskList',
              content: [{ type: 'taskItem', content: [paragraph('b')] }],
            },
          ],
        },
      ],
    };
    const [bullets] = turned(nested, 'bulletList');
    expect(bullets?.content?.[0]?.content?.[1]?.type).toBe('bulletList');
  });

  it('is one step of the history, the others’ words untouched by its undo', () => {
    const { editor, document } = editorOn(paragraph('mine'), paragraph('theirs'));
    turnInto(editor, 1, 'heading2');
    const theirs = document.getXmlFragment('default').get(2) as Y.XmlElement;
    (theirs.get(0) as Y.XmlText).insert(6, ' too');
    editor.commands.undo();

    expect(body(editor)[0]?.type).toBe('paragraph');
    expect(editor.state.doc.child(2).textContent).toBe('theirs too');
  });
});

describe('moving, copying and removing blocks', () => {
  it('moves up and down, not past the ends', () => {
    const { editor } = editorOn(paragraph('a'), paragraph('b'));
    expect(moveBlock(editor, 1, -1)).toBe(false);
    expect(moveBlock(editor, 2, 1)).toBe(false);
    expect(moveBlock(editor, 2, -1)).toBe(true);
    expect(texts(editor)).toEqual(['"text":"b"', '"text":"a"']);
    editor.commands.undo();
    expect(texts(editor)).toEqual(['"text":"a"', '"text":"b"']);
  });

  it('copies one, and keeps a line when the last goes', () => {
    const { editor } = editorOn(heading('a'));
    duplicateBlock(editor, 1);
    expect(body(editor)).toHaveLength(2);
    removeBlock(editor, 1);
    removeBlock(editor, 1);
    expect(body(editor)).toEqual([{ type: 'paragraph' }]);
  });
});

describe('a table', () => {
  const cell = (type: string, value: string) => ({ type, content: [paragraph(value)] });
  const row = (type: string, ...values: string[]) => ({
    type: 'tableRow',
    content: values.map((value) => cell(type, value)),
  });
  const table = {
    type: 'table',
    content: [row('tableHeader', 'Item', 'Qty'), row('tableCell', 'Milk', '2')],
  };
  const size = (editor: Editor) => [
    editor.state.doc.child(1).childCount,
    editor.state.doc.child(1).child(0).childCount,
  ];

  it('gains and loses rows and columns, never its header', () => {
    const { editor } = editorOn(table);
    changeTable(editor, 1, 'removeRow');
    expect(size(editor)).toEqual([2, 2]);
    changeTable(editor, 1, 'addRow');
    changeTable(editor, 1, 'addColumn');
    expect(size(editor)).toEqual([3, 3]);
    editor.commands.setTextSelection((editor.state.doc.firstChild?.nodeSize ?? 0) + 4);
    changeTable(editor, 1, 'removeRow');
    expect(editor.state.doc.child(1).child(0).textContent).toContain('Item');
    changeTable(editor, 1, 'removeColumn');
    expect(size(editor)).toEqual([2, 2]);
  });
});

describe('the search of /', () => {
  // Every word is translated (`translations.test.ts`).
  const fr = french as typeof en;

  const found = (messages: typeof en, query: string) =>
    matchBlocks(slashBlocks(messages, { drive: false }), query).map((block) => block.id);

  it('matches the start of a word, without accents, in both languages', () => {
    expect(found(en, 'sub')).toEqual(['heading2']);
    expect(found(fr, 'sous')).toEqual(['heading2']);
    expect(found(fr, 'liste a')).toContain('bulletList');
    expect(found(fr, 'todo')).toEqual(['taskList']);
    expect(found(fr, 'ligne')).toEqual(['divider']);
    expect(found(en, 'eading')).toEqual([]);
  });

  it('offers Drive only where it can be reached', () => {
    expect(found(en, 'drive')).toEqual([]);
    expect(matchBlocks(slashBlocks(en, { drive: true }), 'drive').map((one) => one.id)).toEqual([
      'drive',
    ]);
  });
});

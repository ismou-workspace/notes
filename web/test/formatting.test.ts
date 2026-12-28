import { emptyNoteContent } from '@ismou-workspace/notes-contracts/editor';
import { Editor, type JSONContent } from '@tiptap/core';
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap';
import { afterEach, describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { createCarets } from '../src/features/editor/carets';
import { highlight, highlightOf, textFormats } from '../src/features/editor/formats';
import { linkAddress } from '../src/features/editor/link';
import { noteEditorExtensions } from '../src/features/editor/note-editor-extensions';
import { en } from '../src/translations/en';
import { fakeLive } from './support/live';

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

const paragraph = (text: string, marks?: JSONContent['marks']) => ({
  type: 'paragraph',
  content: [{ type: 'text', text, ...(marks && { marks }) }],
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

const all = (editor: Editor) => editor.commands.selectAll();
const types = (editor: Editor) =>
  editor
    .getJSON()
    .content?.slice(1)
    .map((node) => node.type);
const press = (editor: Editor, id: string) =>
  textFormats(editor, en.editor.formats, { list: false, onLink: () => {} })
    .find((format) => format.id === id)
    ?.onSelect();

describe('the formats over a selection', () => {
  it.each(['bulletList', 'taskList', 'quote'])(
    '%s takes every paragraph, and gives text back',
    (id) => {
      const editor = editorOn(paragraph('one'), paragraph('two'));
      all(editor);
      press(editor, id);
      expect(types(editor)).toEqual([id === 'quote' ? 'blockquote' : id]);
      all(editor);
      press(editor, id);
      expect(types(editor)).toEqual(['paragraph', 'paragraph']);
    },
  );

  it('shows a colour from before the six as butter, and marks in the six', () => {
    const editor = editorOn(paragraph('old', [{ type: 'highlight', attrs: { color: 'yellow' } }]));
    all(editor);
    expect(highlightOf(editor)).toBe('butter');
    highlight(editor, 'mint');
    expect(highlightOf(editor)).toBe('mint');
    highlight(editor, undefined);
    expect(highlightOf(editor)).toBeUndefined();
  });

  it('links the words an address is pasted on', () => {
    const editor = editorOn(paragraph('garden'));
    all(editor);
    editor.view.pasteText('https://garden.example', new Event('paste') as ClipboardEvent);

    expect(editor.getHTML()).toContain('href="https://garden.example"');
    expect(editor.state.doc.textContent).toContain('garden');
  });
});

describe('a link typed', () => {
  it('takes an address without its scheme', () => {
    expect(linkAddress(' garden.example ')).toEqual({ url: 'https://garden.example' });
    expect(linkAddress('mailto:ada@example.com')).toEqual({ url: 'mailto:ada@example.com' });
    expect(linkAddress('garden.example:8080/a')).toEqual({
      url: 'https://garden.example:8080/a',
    });
  });

  it('says what is wrong with it', () => {
    expect(linkAddress('javascript:alert(1)')).toEqual({ error: 'badProtocol' });
    expect(linkAddress('ftp://example.com')).toEqual({ error: 'badProtocol' });
    expect(linkAddress('garden')).toEqual({ error: 'incomplete' });
    expect(linkAddress('https://')).toEqual({ error: 'incomplete' });
    expect(linkAddress('mailto:ada')).toEqual({ error: 'incomplete' });
  });
});

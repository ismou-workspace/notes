import { emptyNoteContent } from '@ismou-workspace/notes-contracts/editor';
import { Editor } from '@tiptap/core';
import { prosemirrorJSONToYXmlFragment } from '@tiptap/y-tiptap';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as Y from 'yjs';
import { createCarets } from '../src/features/editor/carets';
import type { UploadOptions } from '../src/features/editor/image-uploads';
import { fakeLive } from './support/live';

const uploads = vi.hoisted(() => ({ send: vi.fn() }));

vi.mock('@ismou-workspace/web-kit', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@ismou-workspace/web-kit')>()),
  uploadForm: uploads.send,
}));
// The files share their modules: those another loaded would keep the real upload.
vi.resetModules();
const { addImages } = await import('../src/features/editor/image-uploads');
const { noteEditorExtensions } = await import('../src/features/editor/note-editor-extensions');

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
  uploads.send.mockReset();
});

function editorWith(options: Partial<UploadOptions>) {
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
      uploads: {
        url: () => '/images',
        words: {
          uploading: (name) => `Adding ${name}`,
          badType: (name) => `${name}: type`,
          tooBig: (name) => `${name}: size`,
          failed: (name) => `${name}: failed`,
          retry: 'Retry',
        },
        refused: () => {},
        pending: () => {},
        ...options,
      },
    }),
  });
  prosemirrorJSONToYXmlFragment(
    editor.schema,
    emptyNoteContent('T', [{ type: 'paragraph', content: [{ type: 'text', text: 'first' }] }]),
    document.getXmlFragment('default'),
  );
  editors.push(editor);
  return editor;
}

const file = (name: string, type: string) => new File(['x'], name, { type });
const images = (editor: Editor) =>
  editor.getJSON().content?.filter((node) => node.type === 'image') ?? [];
const settled = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('pictures added to a note', () => {
  it('show where they will be, then stand there', async () => {
    let answer: (value: { id: string }) => void = () => {};
    uploads.send.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const pending = vi.fn();
    const editor = editorWith({ pending });
    addImages(editor, [file('shed.png', 'image/png')], editor.state.doc.content.size);
    await settled();
    expect(editor.view.dom.textContent).toContain('Adding shed.png');
    expect(pending).toHaveBeenLastCalledWith(1);

    answer({ id: 'i1' });
    await settled();
    expect(images(editor)).toMatchObject([{ attrs: { src: 'attachment:i1', alt: 'shed' } }]);
    expect(editor.view.dom.textContent).not.toContain('Adding');
    expect(pending).toHaveBeenLastCalledWith(0);
  });

  it('are refused by their type, and can be sent again after a failure', async () => {
    const refused = vi.fn();
    const editor = editorWith({ refused });
    addImages(editor, [file('notes.txt', 'text/plain')], 0);
    await settled();
    expect(refused).toHaveBeenCalledWith('notes.txt: type');

    uploads.send.mockRejectedValueOnce(new Error('down')).mockResolvedValue({ id: 'i2' });
    addImages(editor, [file('a.png', 'image/png')], 0);
    await settled();
    editor.view.dom.querySelector<HTMLButtonElement>('[data-upload] button')?.click();
    await settled();
    expect(images(editor)).toMatchObject([{ attrs: { src: 'attachment:i2' } }]);
  });
});

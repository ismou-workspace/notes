import { attachmentSource } from '@ismou-workspace/notes-contracts/editor';
import { type Editor, Extension } from '@tiptap/core';
import { Fragment, type Node, Slice } from '@tiptap/pm/model';
import { type EditorState, Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import {
  absolutePositionToRelativePosition,
  relativePositionToAbsolutePosition,
  ySyncPluginKey,
} from '@tiptap/y-tiptap';
import type * as Y from 'yjs';
import { ImageRefusal, prepareImage, uploadImage } from '../notes/image-files';

/*
 * Pictures on their way into the text: each shows where it will be, following the text around it,
 * others' changes included.
 */

export interface UploadWords {
  uploading: (name: string) => string;
  badType: (name: string) => string;
  tooBig: (name: string) => string;
  failed: (name: string) => string;
  retry: string;
}

export interface UploadOptions {
  /** The note's `images` operation. */
  url: () => string;
  words: UploadWords;
  /** A refusal: said, nothing kept in the text. */
  refused: (message: string) => void;
  /** How many are on their way, as it changes. */
  pending: (count: number) => void;
}

interface Upload {
  id: number;
  name: string;
  at: Y.RelativePosition;
  failed?: () => void;
}

const key = new PluginKey<Upload[]>('imageUploads');

function relative(state: EditorState, position: number): Y.RelativePosition {
  // The note's editor is always a shared one.
  const sync = ySyncPluginKey.getState(state) as NonNullable<
    ReturnType<typeof ySyncPluginKey.getState>
  >;
  return absolutePositionToRelativePosition(position, sync.type, sync.binding.mapping);
}

function absolute(state: EditorState, at: Y.RelativePosition): number | null {
  const sync = ySyncPluginKey.getState(state);
  return sync?.binding
    ? relativePositionToAbsolutePosition(sync.doc, sync.type, at, sync.binding.mapping)
    : null;
}

/** The place between blocks nearest to `position`, never before the text. */
function betweenBlocks(state: EditorState, position: number): number {
  const body = state.doc.firstChild?.nodeSize ?? 0;
  const at = state.doc.resolve(Math.min(Math.max(position, body), state.doc.content.size));
  return at.depth === 0 ? at.pos : at.after(1);
}

function placeholder(upload: Upload, words: UploadWords): HTMLElement {
  const box = document.createElement('div');
  box.contentEditable = 'false';
  box.dataset.upload = '';
  box.role = 'status';
  box.className = 'my-4 flex items-center gap-3 rounded-inner bg-mist px-4 py-3 text-small';
  const text = document.createElement('span');
  text.className = 'flex-1';
  if (upload.failed) {
    text.textContent = words.failed(upload.name);
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'min-h-11 px-2 font-medium underline';
    retry.textContent = words.retry;
    retry.addEventListener('click', upload.failed);
    box.append(text, retry);
  } else {
    const ring = document.createElement('span');
    ring.className = 'size-4 animate-spin rounded-full border-2 border-ink border-t-transparent';
    text.textContent = words.uploading(upload.name);
    box.append(ring, text);
  }
  return box;
}

/** Adds the files to the note at `position`, each as it arrives. */
export function addImages(editor: Editor, files: readonly File[], position: number): void {
  const options = editor.extensionManager.extensions.find((one) => one.name === 'imageUploads')
    ?.options as UploadOptions | undefined;
  if (!options || !editor.isEditable) return;
  const next = betweenBlocks(editor.state, position);
  for (const file of files) void addOne(editor, options, file, next);
}

let count = 0;

async function addOne(editor: Editor, options: UploadOptions, file: File, position: number) {
  count += 1;
  const upload: Upload = { id: count, name: file.name, at: relative(editor.state, position) };
  const set = (change: (uploads: Upload[]) => Upload[]) => {
    if (editor.isDestroyed) return;
    editor.view.dispatch(editor.state.tr.setMeta(key, change));
    options.pending(key.getState(editor.state)?.filter((one) => !one.failed).length ?? 0);
  };
  const forget = () => set((uploads) => uploads.filter((one) => one.id !== upload.id));
  const where = () => key.getState(editor.state)?.find((one) => one.id === upload.id);
  set((uploads) => [...uploads, upload]);

  let picture: Blob;
  try {
    picture = await prepareImage(file);
  } catch (error) {
    forget();
    const tooBig = error instanceof ImageRefusal && error.reason === 'size';
    options.refused((tooBig ? options.words.tooBig : options.words.badType)(file.name));
    return;
  }

  const send = async () => {
    set((uploads) =>
      uploads.map((one) => (one.id === upload.id ? { ...one, failed: undefined } : one)),
    );
    let id: string;
    try {
      id = await uploadImage(options.url(), picture);
    } catch {
      set((uploads) =>
        uploads.map((one) => (one.id === upload.id ? { ...one, failed: send } : one)),
      );
      return;
    }
    const held = editor.isDestroyed ? undefined : where();
    const at = held && absolute(editor.state, held.at);
    forget();
    // The right to write lost meanwhile: the picture stays unused, and is dropped later.
    if (at === undefined || at === null || !editor.isEditable) return;
    editor
      .chain()
      .insertContentAt(betweenBlocks(editor.state, at), {
        type: 'image',
        attrs: { src: attachmentSource(id), alt: file.name.replace(/\.[^.]+$/, '') },
      })
      .run();
  };
  await send();
}

/** Pictures from elsewhere in pasted HTML are left out: a note never loads from another place. */
function withoutRemoteImages(fragment: Fragment): Fragment {
  const kept: Node[] = [];
  fragment.forEach((node) => {
    if (node.type.name === 'image' && !String(node.attrs.src).startsWith('attachment:')) return;
    kept.push(node.isText ? node : node.copy(withoutRemoteImages(node.content)));
  });
  return Fragment.fromArray(kept);
}

/** Pictures pasted or dropped in, and their places while they are sent. */
export const ImageUploads = Extension.create<UploadOptions>({
  name: 'imageUploads',
  addProseMirrorPlugins() {
    const { editor } = this;
    const { words } = this.options;
    return [
      new Plugin<Upload[]>({
        key,
        state: {
          init: () => [],
          apply: (tr, uploads) => tr.getMeta(key)?.(uploads) ?? uploads,
        },
        props: {
          decorations: (state) =>
            DecorationSet.create(
              state.doc,
              (key.getState(state) ?? []).flatMap((upload) => {
                const at = absolute(state, upload.at);
                if (at === null) return [];
                return Decoration.widget(at, () => placeholder(upload, words), {
                  key: `${upload.id}-${upload.failed ? 'failed' : 'sending'}`,
                  side: -1,
                });
              }),
            ),
          transformPasted: (slice) =>
            new Slice(withoutRemoteImages(slice.content), slice.openStart, slice.openEnd),
          handlePaste: (_view, event) => {
            const data = event.clipboardData;
            const files = [...(data?.files ?? [])];
            // Text copied with its picture keeps to its text.
            if (files.length === 0 || data?.types.includes('text/html')) return false;
            addImages(editor, files, editor.state.selection.to);
            return true;
          },
          handleDrop: (view, event) => {
            const files = [...(event.dataTransfer?.files ?? [])];
            if (files.length === 0) return false;
            event.preventDefault();
            const at = view.posAtCoords({ left: event.clientX, top: event.clientY });
            addImages(editor, files, at?.pos ?? editor.state.doc.content.size);
            return true;
          },
        },
      }),
    ];
  },
});

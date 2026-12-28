import { COLLABORATION_FIELD, type Collaborator } from '@ismou-workspace/notes-contracts/api';
import { NoteImage, noteExtensions } from '@ismou-workspace/notes-contracts/editor';
import type { AnyExtension } from '@tiptap/core';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import { Placeholder } from '@tiptap/extensions';
import type { createCarets } from './carets';
import type { LiveNote } from './connection';
import { FormatKeys } from './formats';
import { ImageUploads, type UploadOptions } from './image-uploads';
import { type ListOptions, listExtensions } from './list-editor';
import { SlashCommands, type SlashStore } from './slash-commands';
import { TITLE_ORIGIN } from './title-binding';
import { HeadTitle } from './title-guard';

export interface NoteEditorExtensionOptions {
  live: LiveNote;
  user: Collaborator;
  carets: ReturnType<typeof createCarets>;
  placeholder: string;
  /** Where an image of the note is served, from its `src` (`attachment:<id>`). */
  imageSource: (src: unknown) => string;
  /** `/`, when the page offers it. */
  slash?: SlashStore | undefined;
  uploads?: UploadOptions | undefined;
  /** `Ctrl K` on words or a link. */
  onLink?: (() => void) | undefined;
  /** For a list note. */
  list?: ListOptions | undefined;
}

/** Images drawn from where the note keeps them. */
export const imageView = (imageSource: (src: unknown) => string) =>
  NoteImage.extend({
    addNodeView() {
      return ({ node }) => {
        const image = window.document.createElement('img');
        image.loading = 'lazy';
        const show = (current: typeof node) => {
          const { src, alt, title, width, height } = current.attrs as Record<string, unknown>;
          image.src = imageSource(src);
          image.alt = typeof alt === 'string' ? alt : '';
          if (typeof title === 'string') image.title = title;
          if (typeof width === 'number') image.width = width;
          if (typeof height === 'number') image.height = height;
        };
        show(node);
        return {
          dom: image,
          update: (next) => {
            if (next.type !== node.type) return false;
            show(next);
            return true;
          },
        };
      };
    },
  });

/** A note's nodes and marks, live-edited with the others. */
export function noteEditorExtensions({
  live,
  user,
  carets,
  placeholder,
  imageSource,
  slash,
  uploads,
  onLink,
  list,
}: NoteEditorExtensionOptions): AnyExtension[] {
  const image = imageView(imageSource);
  const extensions = [
    ...noteExtensions().map((extension) => {
      if (extension.name === 'image') return image;
      return extension.name === 'title' ? HeadTitle : extension;
    }),
    Collaboration.configure({
      document: live.document,
      field: COLLABORATION_FIELD,
      yUndoOptions: { trackedOrigins: [TITLE_ORIGIN] },
    }),
    CollaborationCaret.configure({
      provider: { awareness: live.awareness },
      user,
      render: carets.render,
      selectionRender: carets.selectionRender,
    }),
    Placeholder.configure({
      showOnlyCurrent: false,
      includeChildren: false,
      // Only on an empty note: later empty lines say nothing.
      placeholder: ({ editor, node, pos }) => {
        const { doc } = editor.state;
        const first = doc.childCount === 2 && pos === doc.child(0).nodeSize;
        return first && node.type.name === 'paragraph' ? placeholder : '';
      },
    }),
    ...(slash ? [SlashCommands.configure({ store: slash })] : []),
    ...(uploads ? [ImageUploads.configure(uploads)] : []),
    FormatKeys.configure({ onLink: onLink ?? (() => {}) }),
  ];
  return list ? listExtensions(extensions, list) : extensions;
}

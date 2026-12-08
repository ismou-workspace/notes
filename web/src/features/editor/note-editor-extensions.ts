import type { HocuspocusProvider } from '@hocuspocus/provider';
import { COLLABORATION_FIELD } from '@ismou-workspace/notes-contracts/api';
import { NoteImage, noteExtensions } from '@ismou-workspace/notes-contracts/editor';
import { type AnyExtension, Extension } from '@tiptap/core';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import FileHandler from '@tiptap/extension-file-handler';
import { Placeholder } from '@tiptap/extensions';
import { TextSelection } from '@tiptap/pm/state';
import type * as Y from 'yjs';
import { SlashCommands, type SlashStore } from './slash-commands';

/** The pictures a note takes: those its server can read and resize. */
export const NOTE_IMAGE_TYPES = [
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'image/avif',
  'image/heic',
  'image/heif',
];

/**
 * Enter in the title starts the text: what follows the caret goes to a new first paragraph (or
 * the caret goes to the empty one already there).
 */
const TitleKeys = Extension.create({
  name: 'titleKeys',
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { state } = editor;
        const { $from, $to } = state.selection;
        if ($from.parent.type.name !== 'title' || $to.parent !== $from.parent) return false;
        const rest = $from.parent.textBetween($from.parentOffset, $from.parent.content.size);
        return editor
          .chain()
          .command(({ tr }) => {
            tr.delete($from.pos, $from.end());
            const bodyStart = tr.doc.child(0).nodeSize;
            const first = tr.doc.child(1);
            if (!rest && first.type.name === 'paragraph' && first.content.size === 0) {
              tr.setSelection(TextSelection.create(tr.doc, bodyStart + 1));
              return true;
            }
            const paragraph = state.schema.nodes.paragraph;
            if (!paragraph) return false;
            tr.insert(bodyStart, paragraph.create(null, rest ? state.schema.text(rest) : null));
            tr.setSelection(TextSelection.create(tr.doc, bodyStart + 1));
            return true;
          })
          .scrollIntoView()
          .run();
      },
    };
  },
});

export interface NoteEditorUser {
  id: string;
  name: string;
  color: string;
  imageUrl?: string;
}

export interface NoteEditorExtensionOptions {
  document: Y.Doc;
  provider: HocuspocusProvider;
  user: NoteEditorUser;
  placeholders: { title: string; body: string; emptyLine: string };
  /** Where an image of the note is served, from its `src` (`attachment:<id>`). */
  imageSource: (src: string) => string;
  /** Adds dropped or pasted pictures to the note, at `position`. */
  onImages: (files: File[], position: number) => void;
  slash: SlashStore;
}

/** A note's nodes and marks, live-edited with the others, its images served through the core. */
export function noteEditorExtensions({
  document,
  provider,
  user,
  placeholders,
  imageSource,
  onImages,
  slash,
}: NoteEditorExtensionOptions): AnyExtension[] {
  const ImageView = NoteImage.extend({
    addNodeView() {
      return ({ node }) => {
        const image = window.document.createElement('img');
        const show = (current: typeof node) => {
          const { src, alt, title, width, height } = current.attrs as Record<string, unknown>;
          image.src = typeof src === 'string' ? imageSource(src) : '';
          image.alt = typeof alt === 'string' ? alt : '';
          if (typeof title === 'string') image.title = title;
          if (typeof width === 'number') image.width = width;
          if (typeof height === 'number') image.height = height;
        };
        show(node);
        image.loading = 'lazy';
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

  return [
    ...noteExtensions().map((extension) => (extension.name === 'image' ? ImageView : extension)),
    TitleKeys,
    Collaboration.configure({ document, field: COLLABORATION_FIELD }),
    CollaborationCaret.configure({ provider, user }),
    Placeholder.configure({
      showOnlyCurrent: false,
      includeChildren: false,
      placeholder: ({ editor, node, pos, hasAnchor }) => {
        if (node.type.name === 'title') return placeholders.title;
        const { doc } = editor.state;
        if (doc.childCount === 2 && pos === doc.child(0).nodeSize) return placeholders.body;
        return hasAnchor && node.type.name === 'paragraph' ? placeholders.emptyLine : '';
      },
    }),
    FileHandler.configure({
      allowedMimeTypes: NOTE_IMAGE_TYPES,
      onDrop: (_editor, files, position) => onImages(files, position),
      onPaste: (editor, files) => onImages(files, editor.state.selection.to),
    }),
    SlashCommands.configure({ store: slash }),
  ];
}

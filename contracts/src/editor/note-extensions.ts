import { type AnyExtension, mergeAttributes, Node } from '@tiptap/core';
import { Highlight } from '@tiptap/extension-highlight';
import { Image } from '@tiptap/extension-image';
import { TaskItem, TaskList } from '@tiptap/extension-list';
import { Table, TableCell, TableHeader, TableRow } from '@tiptap/extension-table';
import { StarterKit } from '@tiptap/starter-kit';
import { NOTE_COLORS, type NoteColor } from '../note.type.ts';

/*
 * The document of a note, the same for its editor (the web client) and its provider (the server
 * converting it to Markdown and summarising it): a title, then blocks. Changing a node here
 * changes what stored documents may hold: only ever add.
 */

/** An image's `src` in a note: its id among the note's images, never a URL. */
export const ATTACHMENT_SCHEME = 'attachment:';

export const attachmentSource = (imageId: string) => `${ATTACHMENT_SCHEME}${imageId}`;

export function attachmentIdOf(src: unknown): string | undefined {
  if (typeof src !== 'string' || !src.startsWith(ATTACHMENT_SCHEME)) return undefined;
  const id = src.slice(ATTACHMENT_SCHEME.length);
  return id || undefined;
}

/** Link protocols a note may hold: anything else (`javascript:`) is dropped. */
const LINK_PROTOCOLS = ['http', 'https', 'mailto'];

export function isAllowedLink(url: string): boolean {
  try {
    return LINK_PROTOCOLS.includes(new URL(url).protocol.slice(0, -1));
  } catch {
    return false;
  }
}

/** The note's first line: plain text, its own node so the editor shows it as the title. */
export const Title = Node.create({
  name: 'title',
  content: 'text*',
  marks: '',
  defining: true,
  parseHTML: () => [{ tag: 'h1[data-type="title"]', priority: 60 }],
  renderHTML: ({ HTMLAttributes }) => [
    'h1',
    mergeAttributes(HTMLAttributes, { 'data-type': 'title' }),
    0,
  ],
});

/** A note: its title, then at least one block. */
export const NoteDocument = Node.create({
  name: 'doc',
  topNode: true,
  content: 'title block+',
  renderMarkdown: (node, helpers) =>
    node.content ? helpers.renderChildren(node.content, '\n\n') : '',
});

const isNoteColor = (value: unknown): value is NoteColor =>
  (NOTE_COLORS as readonly unknown[]).includes(value);

/** Highlights take a colour of the palette (`data-color`), drawn by the design system. */
export const NoteHighlight = Highlight.extend({
  addAttributes() {
    return {
      color: {
        default: null,
        parseHTML: (element: { getAttribute(name: string): string | null }) => {
          const color = element.getAttribute('data-color');
          return isNoteColor(color) ? color : null;
        },
        renderHTML: (attributes: { color?: unknown }) =>
          isNoteColor(attributes.color) ? { 'data-color': attributes.color } : {},
      },
    };
  },
}).configure({ multicolor: true });

/** Images are the note's own (`attachment:<id>`), with their size to reserve their place. */
export const NoteImage = Image.extend({
  addAttributes() {
    const parent = this.parent?.() ?? {};
    return {
      ...parent,
      width: { default: null },
      height: { default: null },
    };
  },
}).configure({ inline: false, allowBase64: false });

/** Every node and mark of a note but its document and title (Markdown knows none of them). */
export function noteBodyExtensions(): AnyExtension[] {
  return [
    StarterKit.configure({
      document: false,
      heading: { levels: [1, 2, 3] },
      // The collaborative editor keeps its own history (Yjs): ProseMirror's would undo others.
      undoRedo: false,
      link: {
        openOnClick: false,
        autolink: true,
        defaultProtocol: 'https',
        protocols: LINK_PROTOCOLS,
        isAllowedUri: (url) => isAllowedLink(url),
        HTMLAttributes: { rel: 'noopener noreferrer nofollow', target: '_blank' },
      },
    }),
    TaskList,
    TaskItem.configure({ nested: true }),
    NoteHighlight,
    NoteImage,
    Table.configure({ resizable: false }),
    TableRow,
    TableHeader,
    TableCell,
  ];
}

/** Every node and mark of a note: what its editor and its provider build their schema from. */
export function noteExtensions(): AnyExtension[] {
  return [NoteDocument, Title, ...noteBodyExtensions()];
}

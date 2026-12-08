import { entityOperationUrl, entityTarget } from '@ismou-workspace/app-react';
import {
  NOTE_IMAGE_MAX_BYTES,
  NOTE_OPERATIONS,
  NoteImageSchema,
} from '@ismou-workspace/notes-contracts';
import { attachmentIdOf, attachmentSource } from '@ismou-workspace/notes-contracts/editor';
import { toast } from '@ismou-workspace/ui';
import { EditorBlockHandle, EditorSurface } from '@ismou-workspace/ui/editor';
import { uploadForm } from '@ismou-workspace/web-kit';
import {
  CheckSquareIcon,
  CodeBlockIcon,
  DotsSixVerticalIcon,
  ImageIcon,
  ListBulletsIcon,
  ListNumbersIcon,
  MinusIcon,
  QuotesIcon,
  TableIcon,
  TextHOneIcon,
  TextHThreeIcon,
  TextHTwoIcon,
  TextTIcon,
} from '@phosphor-icons/react';
import type { Editor, Range } from '@tiptap/core';
import { DragHandle } from '@tiptap/extension-drag-handle-react';
import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMessages } from '../../translations';
import { NoteReadingAssistant, NoteWritingAssistant } from '../assistant/note-editing-assistant';
import { type NoteEntity, noteImageUrl } from '../notes/note-entity';
import {
  NOTE_IMAGE_TYPES,
  type NoteEditorUser,
  noteEditorExtensions,
} from './note-editor-extensions';
import { SelectionToolbar } from './selection-toolbar';
import { createSlashStore, type SlashCommand, SlashMenu } from './slash-commands';
import type { LiveNote } from './use-collaboration';

/** Where the note's text starts: right after its title. */
const bodyStart = (editor: Editor) => editor.state.doc.child(0).nodeSize;

/** Whether the note holds nothing yet: no title, one empty paragraph. */
export function isBlankNote(editor: Editor): boolean {
  const { doc } = editor.state;
  if (doc.childCount > 2 || doc.textContent.trim() !== '') return false;
  const body = doc.maybeChild(1);
  return !body || (body.type.name === 'paragraph' && body.content.size === 0);
}

export interface NoteEditorProps {
  note: NoteEntity;
  live: LiveNote;
  writable: boolean;
  user: NoteEditorUser;
  /** A note just created: the caret starts in its title. */
  autoFocus?: boolean;
  /** Told whether the note still holds nothing, as it changes (to drop it when left blank). */
  onBlankChange?: (blank: boolean) => void;
  /** The editor, once made (its export, beside the note). */
  onEditor?: (editor: Editor | null) => void;
}

/**
 * The note's page of text: edited live with the others, formatted from the bar over a selection
 * and from `/`, blocks moved by their grip, pictures dropped or pasted in.
 */
export function NoteEditor({
  note,
  live,
  writable,
  user,
  autoFocus,
  onBlankChange,
  onEditor,
}: NoteEditorProps) {
  const messages = useMessages();
  const t = messages.editor;
  const slash = useMemo(() => createSlashStore(), []);
  const noteRef = useRef(note);
  noteRef.current = note;
  const fileInput = useRef<HTMLInputElement>(null);
  const editorRef = useRef<Editor | null>(null);

  /** Uploads pictures to the note, then puts them in the text at `position`, in order. */
  async function addImages(files: File[], position: number) {
    for (const file of files) {
      if (file.size > NOTE_IMAGE_MAX_BYTES || !NOTE_IMAGE_TYPES.includes(file.type)) {
        toast.error(t.uploadFailed(file.name));
        continue;
      }
      const toastId = toast.loading(t.uploading(file.name));
      try {
        const form = new FormData();
        form.set('file', file);
        const image = await uploadForm(
          entityOperationUrl(entityTarget(noteRef.current), NOTE_OPERATIONS.images),
          NoteImageSchema,
          form,
        );
        const editor = editorRef.current;
        if (!editor || editor.isDestroyed) return;
        const size = editor.state.doc.content.size;
        const at = Math.max(bodyStart(editor), Math.min(position, size));
        editor
          .chain()
          .insertContentAt(at, {
            type: 'image',
            attrs: {
              src: attachmentSource(image.id),
              alt: file.name.replace(/\.[^.]+$/, ''),
              width: image.width,
              height: image.height,
            },
          })
          .run();
        position = at + 1;
        toast.dismiss(toastId);
      } catch {
        toast.error(t.uploadFailed(file.name), { id: toastId });
      }
    }
  }
  const addImagesRef = useRef(addImages);
  addImagesRef.current = addImages;

  const c = t.commands;
  const block = (run: (editor: Editor) => void) => (editor: Editor, range: Range) => {
    editor.chain().focus().deleteRange(range).run();
    run(editor);
  };
  slash.commands = [
    {
      id: 'paragraph',
      ...c.paragraph,
      group: c.groups.text,
      icon: <TextTIcon />,
      keywords: ['p', 'text'],
      run: block((editor) => editor.chain().setParagraph().run()),
    },
    {
      id: 'heading1',
      ...c.heading1,
      group: c.groups.text,
      icon: <TextHOneIcon />,
      keywords: ['h1', '#'],
      run: block((editor) => editor.chain().setHeading({ level: 1 }).run()),
    },
    {
      id: 'heading2',
      ...c.heading2,
      group: c.groups.text,
      icon: <TextHTwoIcon />,
      keywords: ['h2', '##'],
      run: block((editor) => editor.chain().setHeading({ level: 2 }).run()),
    },
    {
      id: 'heading3',
      ...c.heading3,
      group: c.groups.text,
      icon: <TextHThreeIcon />,
      keywords: ['h3', '###'],
      run: block((editor) => editor.chain().setHeading({ level: 3 }).run()),
    },
    {
      id: 'quote',
      ...c.quote,
      group: c.groups.text,
      icon: <QuotesIcon />,
      keywords: ['blockquote', '>'],
      run: block((editor) => editor.chain().setBlockquote().run()),
    },
    {
      id: 'code',
      ...c.code,
      group: c.groups.text,
      icon: <CodeBlockIcon />,
      keywords: ['```', 'pre'],
      run: block((editor) => editor.chain().setCodeBlock().run()),
    },
    {
      id: 'bulletList',
      ...c.bulletList,
      group: c.groups.lists,
      icon: <ListBulletsIcon />,
      keywords: ['ul', '-'],
      run: block((editor) => editor.chain().toggleBulletList().run()),
    },
    {
      id: 'orderedList',
      ...c.orderedList,
      group: c.groups.lists,
      icon: <ListNumbersIcon />,
      keywords: ['ol', '1.'],
      run: block((editor) => editor.chain().toggleOrderedList().run()),
    },
    {
      id: 'taskList',
      ...c.taskList,
      group: c.groups.lists,
      icon: <CheckSquareIcon />,
      keywords: ['todo', 'task', '[]'],
      run: block((editor) => editor.chain().toggleTaskList().run()),
    },
    {
      id: 'image',
      ...c.image,
      group: c.groups.insert,
      icon: <ImageIcon />,
      keywords: ['picture', 'photo', 'img'],
      run: block(() => fileInput.current?.click()),
    },
    {
      id: 'table',
      ...c.table,
      group: c.groups.insert,
      icon: <TableIcon />,
      keywords: ['grid'],
      run: block((editor) =>
        editor.chain().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run(),
      ),
    },
    {
      id: 'divider',
      ...c.divider,
      group: c.groups.insert,
      icon: <MinusIcon />,
      keywords: ['hr', '---', 'line'],
      run: block((editor) => editor.chain().setHorizontalRule().run()),
    },
  ] satisfies SlashCommand[];

  const [onTitle, setOnTitle] = useState(false);
  const editor = useEditor(
    {
      editable: false,
      extensions: noteEditorExtensions({
        document: live.document,
        provider: live.provider,
        user,
        placeholders: {
          title: t.titlePlaceholder,
          body: t.bodyPlaceholder,
          emptyLine: t.emptyLinePlaceholder,
        },
        imageSource: (src) => {
          const id = attachmentIdOf(src);
          if (id) return noteImageUrl(noteRef.current, id);
          return /^https?:\/\//.test(src) ? src : '';
        },
        onImages: (files, position) => void addImagesRef.current(files, position),
        slash,
      }),
      editorProps: {
        attributes: { 'aria-label': messages.layout.appName, spellcheck: 'true' },
        handleDOMEvents: {
          // Links open with Ctrl/⌘ while writing, with a click while reading.
          click: (view, event) => {
            const link = (event.target as HTMLElement).closest('a[href]');
            if (!(link instanceof HTMLAnchorElement)) return false;
            if (view.editable && !(event.metaKey || event.ctrlKey)) return false;
            event.preventDefault();
            window.open(link.href, '_blank', 'noopener,noreferrer');
            return true;
          },
        },
      },
    },
    [live],
  );

  useEffect(() => {
    onEditor?.(editor);
    return () => onEditor?.(null);
  }, [editor, onEditor]);

  useEffect(() => {
    editorRef.current = editor;
    if (!editor || !onBlankChange) return;
    const report = () => onBlankChange(isBlankNote(editor));
    editor.on('update', report);
    return () => {
      editor.off('update', report);
    };
  }, [editor, onBlankChange]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setEditable(writable);
    if (writable && autoFocus) editor.commands.focus('start');
  }, [editor, writable, autoFocus]);

  if (!editor) return null;
  return (
    <EditorSurface readOnly={!writable}>
      <EditorContent editor={editor} />
      <NoteReadingAssistant editor={editor} writable={writable} />
      {writable && <NoteWritingAssistant editor={editor} />}
      {writable && (
        <>
          <SelectionToolbar editor={editor} />
          <SlashMenu store={slash} label={c.label} emptyLabel={c.empty} />
          {/* The title is no block: it has no grip, and stays first. */}
          <DragHandle
            editor={editor}
            className={onTitle ? 'invisible pr-2' : 'pr-2'}
            onNodeChange={({ node }) => setOnTitle(node?.type.name === 'title')}
          >
            <EditorBlockHandle label={t.dragHandle} icon={<DotsSixVerticalIcon />} />
          </DragHandle>
          <input
            ref={fileInput}
            type="file"
            accept={NOTE_IMAGE_TYPES.join(',')}
            multiple
            hidden
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = '';
              void addImages(files, editor.state.selection.to);
            }}
          />
        </>
      )}
    </EditorSurface>
  );
}

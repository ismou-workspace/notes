import {
  entityOperationUrl,
  entityTarget,
  useAppSession,
  useUndoable,
} from '@ismou-workspace/app-react';
import { NOTE_OPERATIONS } from '@ismou-workspace/notes-contracts';
import type { Collaborator } from '@ismou-workspace/notes-contracts/api';
import { attachmentIdOf } from '@ismou-workspace/notes-contracts/editor';
import { useSharedMessages } from '@ismou-workspace/translations/react';
import { Editor as EditorFrame, NotePage } from '@ismou-workspace/ui/editor';
import type { Editor } from '@tiptap/core';
import { EditorContent, useEditor } from '@tiptap/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useMessages } from '../../translations';
import { IMAGE_ACCEPT } from '../notes/image-files';
import { type NoteEntity, noteImageUrl } from '../notes/note-entity';
import { BlockGrip } from './block-grip';
import { createCarets } from './carets';
import type { LiveNote } from './connection';
import { DriveDialog, useHasDrive } from './drive-insert';
import { highlight, highlightOf, textFormats } from './formats';
import { undoOfLast } from './history';
import { addImages } from './image-uploads';
import { underTheText } from './last-line';
import { LinkDialog } from './link-dialog';
import { addItem, settleList } from './list-editor';
import { noteEditorExtensions } from './note-editor-extensions';
import { useSelectedWords } from './selection-toolbar';
import { createSlashStore, insertBlock, type SlashId, slashBlocks } from './slash-commands';
import { SlashMenuView } from './slash-menu-view';
import { caretTint } from './use-collaboration';

export interface NoteEditorProps {
  note: NoteEntity;
  live: LiveNote;
  writable: boolean;
  spellcheck: boolean;
  /** The editor, once made. */
  onEditor: (editor: Editor | null) => void;
  /** Something was typed. */
  onType: () => void;
}

/** The note's page of text, edited live with the others. */
export function NoteEditor({
  note,
  live,
  writable,
  spellcheck,
  onEditor,
  onType,
}: NoteEditorProps) {
  const t = useMessages();
  const shared = useSharedMessages();
  const { account } = useAppSession();
  const latest = useRef(note);
  latest.current = note;
  const list = note.data.kind === 'list';
  const user = useMemo<Collaborator>(
    () => ({
      id: account.id,
      name: account.name,
      color: caretTint(account.id),
      ...(account.avatar.kind === 'file' && { imageUrl: account.avatar.url }),
    }),
    [account],
  );
  const { done } = useUndoable();
  const fileInput = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [over, setOver] = useState(false);
  const context = useRef({ t, done });
  context.current = { t, done };
  const editorRef = useRef<Editor>(null);
  const [linking, setLinking] = useState(false);
  const [picking, setPicking] = useState(false);
  const drive = useRef(false);
  drive.current = useHasDrive();
  const slash = useMemo(
    () =>
      createSlashStore({
        blocks: () => slashBlocks(context.current.t, { drive: drive.current }),
        choose: (chosen: Editor, range, id: SlashId) =>
          insertBlock(chosen, range, id, context.current.t, {
            pickImages: () => fileInput.current?.click(),
            pickFromDrive: () => setPicking(true),
          }),
      }),
    [],
  );
  const carets = useMemo(() => createCarets(live.awareness), [live]);
  useEffect(() => () => carets.destroy(), [carets]);

  const editor = useEditor(
    {
      editable: false,
      extensions: noteEditorExtensions({
        live,
        user,
        carets,
        placeholder: t.editor.placeholder,
        imageSource: (src) => {
          const id = attachmentIdOf(src);
          return id ? noteImageUrl(latest.current, id) : '';
        },
        onLink: () => setLinking(true),
        ...(list && {
          list: {
            onMoved: () => {
              const chosen = editorRef.current;
              if (!chosen) return;
              context.current.done({
                message: context.current.t.editor.itemMoved,
                undo: undoOfLast(chosen),
              });
            },
            onRefused: () => context.current.done({ message: context.current.t.editor.listOnly }),
          },
        }),
        slash: list ? undefined : slash,
        uploads: list
          ? undefined
          : {
              url: () => entityOperationUrl(entityTarget(latest.current), NOTE_OPERATIONS.images),
              words: { ...t.editor.images, retry: shared.common.retry },
              refused: (message) => context.current.done({ message }),
              pending: setUploading,
            },
      }),
      editorProps: {
        attributes: { 'aria-label': t.editor.text },
        handleDOMEvents: {
          // Links open with Ctrl or ⌘ while writing, with a click while reading.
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

  editorRef.current = editor;
  const { box } = useSelectedWords(editor);

  // Leaving with a picture on its way: the browser asks.
  useEffect(() => {
    if (uploading === 0) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [uploading]);

  useEffect(() => {
    onEditor(editor);
    return () => onEditor(null);
  }, [editor, onEditor]);

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setEditable(writable);
    if (writable && list) settleList(editor);
  }, [editor, writable, list]);

  useEffect(() => {
    editor?.view.dom.setAttribute('spellcheck', String(spellcheck));
  }, [editor, spellcheck]);

  if (!editor) return null;
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: the space under the text writes there.
    <div
      data-note-page
      data-files-over={over || undefined}
      onMouseDown={underTheText(editor)}
      onKeyDownCapture={typed(onType)}
      onDragOver={(event) => setOver(writable && event.dataTransfer.types.includes('Files'))}
      onDragLeave={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(false);
      }}
      onDrop={() => setOver(false)}
    >
      <EditorFrame
        className="note-editor"
        selection={writable ? box : null}
        formats={textFormats(editor, t.editor.formats, {
          list,
          onLink: () => setLinking(true),
        })}
        {...(!list && {
          highlight: {
            current: highlightOf(editor),
            onPick: (tint) => highlight(editor, tint),
            after: 'code',
          },
        })}
        {...(writable && !box && !list && { onInsert: () => openBlocks(editor) })}
        overlay={
          writable &&
          !list && (
            <>
              <BlockGrip editor={editor} />
              <SlashMenuView editor={editor} store={slash} />
            </>
          )
        }
      >
        <EditorContent editor={editor} />
        {list && writable && <NotePage.AddItem onAdd={() => addItem(editor)} />}
      </EditorFrame>
      {picking && <DriveDialog editor={editor} onClose={() => setPicking(false)} />}
      {linking && <LinkDialog editor={editor} onClose={() => setLinking(false)} />}
      <input
        ref={fileInput}
        type="file"
        accept={IMAGE_ACCEPT}
        multiple
        hidden
        data-testid="picture-files"
        onChange={(event) => {
          const files = [...(event.target.files ?? [])];
          event.target.value = '';
          if (editorRef.current) {
            addImages(editorRef.current, files, editorRef.current.state.selection.to);
          }
        }}
      />
    </div>
  );
}

/** The phone's `+`: types the `/` that opens the blocks. */
function openBlocks(editor: Editor) {
  const { $from } = editor.state.selection;
  const before = $from.parent.textBetween(0, $from.parentOffset);
  const space = before && !before.endsWith(' ') ? ' ' : '';
  editor.chain().focus().insertContent(`${space}/`).run();
}

/** A sign typed, not a shortcut or a move. */
export const typed = (onType: () => void) => (event: React.KeyboardEvent) => {
  if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) onType();
};

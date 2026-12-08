import {
  callEntityOperationJson,
  entityOperationUrl,
  entityTarget,
} from '@ismou-workspace/app-react';
import {
  NOTE_OPERATIONS,
  type NoteContent,
  NoteContentSchema,
} from '@ismou-workspace/notes-contracts';
import {
  ATTACHMENT_SCHEME,
  noteExtensions,
  noteFileName,
  noteToMarkdown,
} from '@ismou-workspace/notes-contracts/editor';
import {
  Button,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  type EntityMenuChoice,
  toast,
} from '@ismou-workspace/ui';
import { CopyIcon, DownloadSimpleIcon, ExportIcon, PrinterIcon } from '@phosphor-icons/react';
import { type Editor, generateHTML, type JSONContent } from '@tiptap/core';
import { useMessages } from '../../translations';
import { type NoteEntity, noteImageUrl } from '../notes/note-entity';

/** Saves the note's Markdown (its images linked through the core). */
export function downloadMarkdown(note: NoteEntity, untitled: string) {
  const link = document.createElement('a');
  link.href = entityOperationUrl(entityTarget(note), NOTE_OPERATIONS.markdown);
  link.download = noteFileName(note.data.title, untitled);
  link.click();
}

/** Where an image of the note is served, as a whole address (for what leaves the page). */
const absoluteImageUrl = (note: NoteEntity, imageId: string) =>
  new URL(noteImageUrl(note, imageId), window.location.origin).href;

/** The note's document as saved (where no editor holds it). */
export async function savedContent(note: NoteEntity): Promise<NoteContent> {
  return (await callEntityOperationJson(
    entityTarget(note),
    NOTE_OPERATIONS.content,
    NoteContentSchema,
    { method: 'GET' },
  )) as NoteContent;
}

/** The note's HTML, its images pointing at where they are served. */
function noteHtml(content: NoteContent, note: NoteEntity): string {
  const page = new DOMParser().parseFromString(
    generateHTML(content as JSONContent, noteExtensions()),
    'text/html',
  );
  for (const image of page.querySelectorAll('img')) {
    const src = image.getAttribute('src') ?? '';
    if (src.startsWith(ATTACHMENT_SCHEME)) {
      image.setAttribute('src', absoluteImageUrl(note, src.slice(ATTACHMENT_SCHEME.length)));
    } else if (!/^https?:\/\//.test(src)) image.remove();
  }
  return page.body.innerHTML;
}

/**
 * Copies the note: Markdown as text, HTML for the apps pasting rich text. The clipboard is
 * written at once (within the click), its content arriving after.
 */
async function copyNote(content: Promise<NoteContent>, note: NoteEntity) {
  const markdown = content.then((document) =>
    noteToMarkdown(document, (imageId) => absoluteImageUrl(note, imageId)),
  );
  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard.write) {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/plain': markdown.then((text) => new Blob([text], { type: 'text/plain' })),
        'text/html': content.then(
          (document) => new Blob([noteHtml(document, note)], { type: 'text/html' }),
        ),
      }),
    ]);
    return;
  }
  await navigator.clipboard.writeText(await markdown);
}

/**
 * Prints the note alone: its text, drawn by the page's own styles, in a frame of its own (the
 * app around it stays off the paper).
 */
async function printNote(content: Promise<NoteContent>, note: NoteEntity, title: string) {
  const html = noteHtml(await content, note);
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.position = 'fixed';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  document.body.append(frame);
  const target = frame.contentDocument;
  const view = frame.contentWindow;
  if (!target || !view) {
    frame.remove();
    return;
  }
  target.title = title;
  for (const style of document.querySelectorAll('link[rel="stylesheet"], style')) {
    target.head.append(style.cloneNode(true));
  }
  for (const { name, value } of document.documentElement.attributes) {
    if (name === 'class' || name.startsWith('data-')) {
      target.documentElement.setAttribute(name, value);
    }
  }
  const surface = target.createElement('div');
  surface.dataset.slot = 'editor-surface';
  surface.dataset.readonly = 'true';
  const text = target.createElement('div');
  text.className = 'ProseMirror';
  text.innerHTML = html;
  surface.append(text);
  target.body.append(surface);

  const ready = [...target.querySelectorAll('link[rel="stylesheet"]'), ...target.images].map(
    (element) =>
      new Promise<void>((resolve) => {
        if (element instanceof HTMLImageElement && element.complete) resolve();
        element.addEventListener('load', () => resolve(), { once: true });
        element.addEventListener('error', () => resolve(), { once: true });
        // Never waits long for a stylesheet already loaded (no event comes then).
        setTimeout(resolve, 1500);
      }),
  );
  await Promise.all(ready);
  view.addEventListener('afterprint', () => frame.remove(), { once: true });
  view.focus();
  view.print();
  // Browsers not telling when printing ends: the frame goes a minute later.
  setTimeout(() => frame.remove(), 60_000);
}

export interface NoteExport {
  copy: () => void;
  download: () => void;
  print: () => void;
}

/** The note's exports, from what `content` gives (the editor's, or the saved one). */
export function useNoteExport(note: NoteEntity, content: () => Promise<NoteContent>): NoteExport {
  const t = useMessages();
  const title = note.data.title.trim() || t.notes.untitled;
  return {
    copy: () =>
      void copyNote(content(), note).then(
        () => toast(t.note.export.copied),
        () => toast.error(t.note.export.copyFailed),
      ),
    download: () => downloadMarkdown(note, t.notes.untitled),
    print: () => void printNote(content(), note, title).catch(() => toast.error(t.menu.failed)),
  };
}

/** The choices of the "Export" action of a note's menu. */
export function useNoteExportChoices(note: NoteEntity): EntityMenuChoice[] {
  const t = useMessages();
  const exports = useNoteExport(note, () => savedContent(note));
  return [
    { id: 'copy', label: t.note.export.copy, icon: <CopyIcon />, onSelect: exports.copy },
    {
      id: 'download',
      label: t.menu.download,
      icon: <DownloadSimpleIcon />,
      onSelect: exports.download,
    },
    { id: 'print', label: t.menu.print, icon: <PrinterIcon />, onSelect: exports.print },
  ];
}

/** The open note's export, beside its save state: copied, downloaded as Markdown, or printed. */
export function NoteExportMenu({ editor, note }: { editor: Editor | null; note: NoteEntity }) {
  const t = useMessages();
  const exports = useNoteExport(note, async () =>
    editor && !editor.isDestroyed ? (editor.getJSON() as NoteContent) : savedContent(note),
  );

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t.note.export.label}
          title={t.note.export.label}
        >
          <ExportIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onSelect={exports.copy}>
          <CopyIcon />
          {t.note.export.copy}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={exports.download}>
          <DownloadSimpleIcon />
          {t.menu.download}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={exports.print}>
          <PrinterIcon />
          {t.menu.print}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

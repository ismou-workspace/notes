import {
  callEntityOperationJson,
  entityTarget,
  useAppSession,
  useLauncher,
  useUndoable,
} from '@ismou-workspace/app-react';
import {
  NOTE_OPERATIONS,
  type NoteContent,
  NoteContentSchema,
} from '@ismou-workspace/notes-contracts';
import {
  attachmentIdOf,
  noteExtensions,
  noteFileName,
  noteToMarkdown,
  withTitle,
} from '@ismou-workspace/notes-contracts/editor';
import type { MenuItem } from '@ismou-workspace/ui';
import {
  CopyIcon,
  DownloadSimpleIcon,
  EnvelopeSimpleIcon,
  PrinterIcon,
} from '@phosphor-icons/react';
import { generateHTML, type JSONContent } from '@tiptap/core';
import { useCallback } from 'react';
import { useMessages } from '../../translations';
import { type NoteEntity, noteImageUrl, noteOperationUrl, shownTitle } from '../notes/note-entity';
import { printPage } from './print';
import { emailAddress } from './send-by-email';

/** Where an image of the note is served, as a whole address: for what leaves the page. */
const absoluteImage = (note: NoteEntity, imageId: string) =>
  new URL(noteImageUrl(note, imageId), window.location.origin).href;

/** The note's HTML, its images pointing at where they are served. */
function noteHtml(content: NoteContent, note: NoteEntity): string {
  const page = new DOMParser().parseFromString(
    generateHTML(content as JSONContent, noteExtensions()),
    'text/html',
  );
  for (const image of page.querySelectorAll('img')) {
    const id = attachmentIdOf(image.getAttribute('src'));
    if (id) image.setAttribute('src', absoluteImage(note, id));
    else image.remove();
  }
  return page.body.innerHTML;
}

const markdownOf = (content: NoteContent, note: NoteEntity) =>
  noteToMarkdown(content, (id) => absoluteImage(note, id));

/** Markdown as text, HTML for what pastes rich text. Asked within the click, filled after. */
async function copy(content: Promise<NoteContent>, note: NoteEntity) {
  const markdown = content.then((document) => markdownOf(document, note));
  if (typeof ClipboardItem === 'undefined' || !navigator.clipboard.write) {
    await navigator.clipboard.writeText(await markdown);
    return;
  }
  await navigator.clipboard.write([
    new ClipboardItem({
      'text/plain': markdown.then((text) => new Blob([text], { type: 'text/plain' })),
      'text/html': content.then(
        (document) => new Blob([noteHtml(document, note)], { type: 'text/html' }),
      ),
    }),
  ]);
}

/** The "Export" list of a note's menu. `content`: the text as the open page holds it. */
export function useExportItems() {
  const t = useMessages();
  const { coreUrl } = useAppSession();
  const launcher = useLauncher();
  const { done } = useUndoable();
  const mails = launcher.data?.opens.includes('mailto') ?? false;

  return useCallback(
    (note: NoteEntity, held?: () => NoteContent | undefined): MenuItem[] => {
      const content = async () =>
        held?.() ??
        ((await callEntityOperationJson(
          entityTarget(note),
          NOTE_OPERATIONS.content,
          NoteContentSchema,
          { method: 'GET' },
        )) as NoteContent);
      const title = shownTitle(note, t.notes.untitled);
      const failed = (message: string) => () => done({ message });

      const email = () => {
        // Opened within the click; filled once the text is read.
        const tab = window.open('', '_blank');
        if (tab) tab.opener = null;
        void content()
          .then(async (document) => {
            // The title is the subject: the body says it no second time.
            const body = markdownOf(withTitle(document, ''), note);
            const address = emailAddress(coreUrl, title, body);
            if (address.copy) {
              await navigator.clipboard.writeText(body);
              done({ message: t.exports.tooLong });
            }
            if (tab) tab.location.href = address.url;
          })
          .catch(() => {
            tab?.close();
            done({ message: t.exports.copyFailed });
          });
      };

      const download = async () => {
        const response = await fetch(noteOperationUrl(note, NOTE_OPERATIONS.markdown));
        if (!response.ok) throw new Error(String(response.status));
        const link = document.createElement('a');
        link.href = URL.createObjectURL(await response.blob());
        link.download = noteFileName(note.data.title, t.notes.untitled);
        link.click();
        URL.revokeObjectURL(link.href);
      };

      return [
        {
          id: 'copy',
          label: t.exports.copy,
          icon: CopyIcon,
          onSelect: () =>
            void copy(content(), note).then(
              () => done({ message: t.exports.copied }),
              failed(t.exports.copyFailed),
            ),
        },
        ...(mails
          ? [{ id: 'email', label: t.exports.email, icon: EnvelopeSimpleIcon, onSelect: email }]
          : []),
        {
          id: 'download',
          label: t.exports.download,
          icon: DownloadSimpleIcon,
          onSelect: () => void download().catch(failed(t.exports.downloadFailed)),
        },
        {
          id: 'print',
          label: t.exports.print,
          icon: PrinterIcon,
          onSelect: () =>
            void content()
              .then((document) =>
                printPage({
                  title,
                  cover: note.data.cover && absoluteImage(note, note.data.cover.id),
                  // The page writes its title itself.
                  html: noteHtml(withTitle(document, ''), note),
                }),
              )
              .catch(failed(t.exports.printFailed)),
        },
      ];
    },
    [t, coreUrl, mails, done],
  );
}

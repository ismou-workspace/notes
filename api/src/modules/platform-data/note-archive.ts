import type { CoreStorageClient } from '@ismou-workspace/app-server';
import { noteFileName, noteToMarkdown } from '@ismou-workspace/notes-contracts/editor';
import type { ExportFile } from '@ismou-workspace/server-kit';
import type { NoteRepository } from '../notes/note.repository';
import type { OrganizationService } from '../organization/organization.service';

export interface NoteArchiveOptions {
  notes: Pick<NoteRepository, 'liveIdsOf' | 'find' | 'findDocument' | 'findImage'>;
  organization: Pick<OrganizationService, 'mine'>;
  storage: Pick<CoreStorageClient, 'read'>;
}

const ARCHIVE = 'Archive/';

/** A name not taken yet in its folder: "Plan.md", "Plan (2).md"... */
function freeName(taken: Set<string>, folder: string, name: string): string {
  const stem = name.slice(0, -'.md'.length);
  let free = name;
  for (let count = 2; taken.has(`${folder}${free}`.toLowerCase()); count += 1) {
    free = `${stem} (${count}).md`;
  }
  taken.add(`${folder}${free}`.toLowerCase());
  return `${folder}${free}`;
}

/**
 * The account's own notes outside the trash, as Markdown files (the archived ones apart), each
 * picture beside them in `Images/`.
 */
export function createNoteArchive({ notes, organization, storage }: NoteArchiveOptions) {
  async function bytesOf(fileId: string): Promise<Uint8Array | undefined> {
    const response = await storage.read(fileId).catch(() => undefined);
    return response?.ok ? new Uint8Array(await response.arrayBuffer()) : undefined;
  }

  return async function* files(accountId: string): AsyncIterable<ExportFile> {
    const taken = new Set<string>();
    for (const noteId of notes.liveIdsOf(accountId)) {
      const note = notes.find(accountId, noteId);
      const document = notes.findDocument(accountId, noteId);
      if (!note || !document) continue;
      const modifiedAt = new Date(note.updatedAt);
      const folder = organization.mine(accountId, { ownerId: accountId, noteId }).archived
        ? ARCHIVE
        : '';
      const imageFolder = `${folder ? '../' : ''}Images/`;

      const shown = new Set<string>();
      const pathOf = (imageId: string) => {
        shown.add(imageId);
        return `${imageFolder}${imageId}.webp`;
      };
      const body = noteToMarkdown(document.content, pathOf);
      const cover = note.data.cover ? `![](${pathOf(note.data.cover.id)})` : '';
      const [title, ...rest] = body.split('\n');
      const text = !cover
        ? body
        : note.data.title
          ? [title, '', cover, ...rest].join('\n')
          : `${cover}\n\n${body}`;

      const content = new TextEncoder().encode(text);
      yield {
        path: freeName(taken, folder, noteFileName(note.data.title, 'Note')),
        modifiedAt,
        size: content.length,
        content,
      };
      for (const imageId of shown) {
        const path = `Images/${imageId}.webp`;
        const image = notes.findImage(accountId, noteId, imageId);
        const bytes = image && (await bytesOf(image.fileId));
        // A picture the storage doesn't give is left out; the text keeps its name.
        if (bytes) yield { path, modifiedAt, size: bytes.length, content: bytes };
      }
    }
  };
}

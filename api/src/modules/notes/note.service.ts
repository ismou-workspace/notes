import type {
  CoreActivityClient,
  CoreChangesClient,
  CoreStorageClient,
} from '@ismou-workspace/app-server';
import {
  NOTE_IMAGE_MAX_BYTES,
  NOTE_IMAGE_MAX_SIDE,
  NOTE_TRASH_DAYS,
  NOTE_TYPE_ID,
  type NoteContent,
  type NoteImage,
  type NoteProvenance,
  type NoteVersion,
  type NoteVersionSummary,
  type ParsedNoteInput,
} from '@ismou-workspace/notes-contracts';
import type { NoteMember } from '@ismou-workspace/notes-contracts/api';
import {
  emptyNoteContent,
  imageIdsOf,
  noteContentFromMarkdown,
  noteToMarkdown,
  parseNoteContent,
  summarizeNote,
  titleOf,
  withTitle,
} from '@ismou-workspace/notes-contracts/editor';
import { normalizeImage } from '@ismou-workspace/server-kit/images';
import { HTTPException } from 'hono/http-exception';
import sharp from 'sharp';
import * as Y from 'yjs';
import { readContent, stateOf, writeContent } from './note.document';
import type { DocumentFields, NoteListFilter, NoteRecord, NoteRepository } from './note.repository';

const notFound = () => new HTTPException(404, { message: 'Note not found.' });

/** A version follows the note this long, then the next change starts another. */
export const VERSION_WINDOW_MS = 10 * 60 * 1000;
/** Versions kept per note, newest first. */
export const VERSIONS_KEPT = 100;
/** An image out of its note (and of every version) is deleted after this long. */
export const ORPHAN_IMAGE_MS = 7 * 24 * 60 * 60 * 1000;
const TRASH_MS = NOTE_TRASH_DAYS * 24 * 60 * 60 * 1000;

/** The notes being edited live (the collaboration server): their changes reach every editor. */
export interface LiveDocuments {
  /** Changes a note's document as `actorId` (`null`: the platform), then saves it. */
  change(
    member: NoteMember,
    actorId: string | null,
    change: (document: Y.Doc) => void,
  ): Promise<void>;
  /** Checks again what each editor of the note may do (it was trashed or restored). */
  recheck(member: NoteMember): void;
  /** Closes the note's editors: it is gone. */
  close(member: NoteMember): void;
}

export interface NoteServiceOptions {
  notes: NoteRepository;
  /** Note images are private files of this app on the core storage. */
  storage: Pick<CoreStorageClient, 'upload' | 'read' | 'delete'>;
  /** Reports to the core's activity log (fire and forget). */
  activity?: Pick<CoreActivityClient, 'record'>;
  /**
   * Reports to the core what changed outside the provider routes, for live updates (fire and
   * forget): the live editing's saves, the maintenance's deletions.
   */
  changes?: Pick<CoreChangesClient, 'entity'>;
  /** The collaboration server, once it exists. */
  documents: () => LiveDocuments;
  /** A note is gone for good: every account's arrangement of it goes too. */
  onNoteGone?: (member: NoteMember) => void;
}

/** Everything a save stores of a document. */
function documentFieldsOf(content: NoteContent, state?: Buffer): DocumentFields {
  return {
    state: state ?? stateOf(content),
    content,
    summary: summarizeNote(content),
    size: Buffer.byteLength(noteToMarkdown(content)),
  };
}

const sameContent = (a: NoteContent, b: NoteContent) => JSON.stringify(a) === JSON.stringify(b);

/** The document a client sent: a 400 when a note can't hold it. */
function parseContent(content: NoteContent): NoteContent {
  try {
    return parseNoteContent(content);
  } catch (error) {
    throw new HTTPException(400, {
      message: `This is no note's document: ${error instanceof Error ? error.message : error}`,
    });
  }
}

/**
 * The notes of each owner. Whoever acts (the owner, or someone a note is shared with) was let
 * through by the core: the service only keeps every note to its owner.
 */
export function createNoteService({
  notes,
  storage,
  activity,
  changes,
  documents,
  onNoteGone,
}: NoteServiceOptions) {
  function get(ownerId: string, noteId: string): NoteRecord {
    const note = notes.find(ownerId, noteId);
    if (!note) throw notFound();
    return note;
  }

  function documentOf(ownerId: string, noteId: string) {
    const document = notes.findDocument(ownerId, noteId);
    if (!document) throw notFound();
    return document;
  }

  /** The current text becomes a version of its own, which no later edit changes. */
  function sealCurrent(noteId: string, content: NoteContent, createdBy: string | null): void {
    const latest = notes.latestVersion(noteId);
    if (!latest || !sameContent(latest.content, content)) {
      const { title, words } = summarizeNote(content);
      notes.addVersion(noteId, { content, title, words, createdBy });
    }
    notes.sealVersions(noteId);
  }

  /** Replaces the note's text, live editors included: what it was stays in the history. */
  async function replaceContent(
    member: NoteMember,
    actorId: string | null,
    current: NoteContent,
    next: NoteContent,
  ): Promise<void> {
    sealCurrent(member.noteId, current, null);
    await documents().change(member, actorId, (document) => writeContent(document, next));
    notes.sealVersions(member.noteId);
  }

  async function discardFiles(fileIds: readonly string[]): Promise<void> {
    // The note is gone: a core failing to delete a file only leaves it behind.
    await Promise.all(fileIds.map((fileId) => storage.delete(fileId).catch(() => undefined)));
  }

  async function deleteNote(ownerId: string, noteId: string): Promise<boolean> {
    const files = notes.delete(ownerId, noteId);
    if (!files) return false;
    const member = { ownerId, noteId };
    documents().close(member);
    onNoteGone?.(member);
    await discardFiles(files);
    return true;
  }

  return {
    get,

    list(ownerId: string, filter: NoteListFilter): NoteRecord[] {
      return notes.list(ownerId, filter);
    },

    create(ownerId: string, createdBy: NoteProvenance, input: ParsedNoteInput): NoteRecord {
      let content: NoteContent;
      if (input.content) {
        content = parseContent(input.content);
        if (input.title !== undefined) content = withTitle(content, input.title);
      } else if (input.markdown !== undefined) {
        content = noteContentFromMarkdown(input.markdown, input.title);
      } else {
        content = emptyNoteContent(input.title ?? '');
      }
      const note = notes.create(ownerId, createdBy, documentFieldsOf(content), input.color ?? null);
      void activity?.record({
        level: 'info',
        action: 'notes:note-created',
        accountId: createdBy.accountId,
        details: { noteId: note.id },
      });
      return note;
    },

    /** What the input leaves out stays; a note in the trash changes nothing but leaving it. */
    async update(
      ownerId: string,
      noteId: string,
      actorId: string,
      input: ParsedNoteInput,
    ): Promise<NoteRecord> {
      const before = get(ownerId, noteId);
      const member = { ownerId, noteId };
      const trashed = input.trashed ?? before.data.trashedAt !== null;
      const changesText =
        input.title !== undefined || input.markdown !== undefined || input.content !== undefined;
      if (trashed && (changesText || input.color !== undefined)) {
        throw new HTTPException(409, { message: 'The note is in the trash: restore it first.' });
      }

      if (input.trashed !== undefined && input.trashed !== (before.data.trashedAt !== null)) {
        notes.update(ownerId, noteId, { trashedAt: input.trashed ? new Date() : null }, actorId);
        void activity?.record({
          level: 'info',
          action: input.trashed ? 'notes:note-trashed' : 'notes:note-restored',
          accountId: actorId,
          details: { noteId },
        });
        documents().recheck(member);
      }
      if (input.color !== undefined) notes.update(ownerId, noteId, { color: input.color }, actorId);

      if (changesText) {
        const current = documentOf(ownerId, noteId).content;
        let next: NoteContent;
        if (input.content) {
          next = parseContent(input.content);
          if (input.title !== undefined) next = withTitle(next, input.title);
        } else if (input.markdown !== undefined) {
          next = noteContentFromMarkdown(input.markdown, input.title ?? titleOf(current));
        } else {
          next = withTitle(current, input.title ?? '');
        }
        if (!sameContent(current, next)) await replaceContent(member, actorId, current, next);
      }
      return get(ownerId, noteId);
    },

    /** `actorId`: the account deleting it, for the activity log. */
    async delete(ownerId: string, noteId: string, actorId: string): Promise<void> {
      if (!(await deleteNote(ownerId, noteId))) throw notFound();
      void activity?.record({
        level: 'info',
        action: 'notes:note-deleted',
        accountId: actorId,
        details: { noteId },
      });
    },

    // The live document ---------------------------------------------------------------------------

    /** The stored document of a note, for the collaboration server; `undefined` when gone. */
    loadState({ ownerId, noteId }: NoteMember): Buffer | undefined {
      return notes.findDocument(ownerId, noteId)?.state;
    },

    /**
     * Saves what the collaboration server holds of a note: its text, what follows from it, its
     * images, its history. `accountId`: who edited it last (`null`: the platform).
     */
    saveDocument({ ownerId, noteId }: NoteMember, document: Y.Doc, accountId: string | null): void {
      const stored = notes.findDocument(ownerId, noteId);
      if (!stored) return;
      const state = Buffer.from(Y.encodeStateAsUpdate(document));
      const content = readContent(document);
      if (sameContent(stored.content, content)) {
        if (!stored.state.equals(state)) notes.saveState(ownerId, noteId, state);
        return;
      }
      const fields = documentFieldsOf(content, state);
      if (!notes.saveDocument(ownerId, noteId, fields, accountId)) return;
      notes.adoptImages(noteId, imageIdsOf(content));
      // Its title, excerpt and preview changed: the lists showing it read it again.
      void changes?.entity({ type: NOTE_TYPE_ID, ownerId, id: noteId, change: 'updated' });

      const latest = notes.latestVersion(noteId);
      const version = {
        content,
        title: fields.summary.title,
        words: fields.summary.words,
        createdBy: accountId,
      };
      if (latest && !latest.sealed && Date.now() - latest.createdAt.getTime() < VERSION_WINDOW_MS) {
        notes.updateVersion(latest.id, version);
      } else {
        notes.addVersion(noteId, version);
        notes.pruneVersions(noteId, VERSIONS_KEPT);
      }
    },

    /** Nobody edits the note any more: its latest version stays as it is. */
    documentClosed({ noteId }: NoteMember): void {
      notes.sealVersions(noteId);
    },

    // Its own operations ------------------------------------------------------------------------

    content(ownerId: string, noteId: string): NoteContent {
      return documentOf(ownerId, noteId).content;
    },

    /** Its Markdown; `imageUrl` says where each of its images is. */
    markdown(
      ownerId: string,
      noteId: string,
      imageUrl: (imageId: string) => string,
    ): { title: string; text: string } {
      const { content } = documentOf(ownerId, noteId);
      return { title: titleOf(content), text: noteToMarkdown(content, imageUrl) };
    },

    /**
     * Stores an image the note may show: shrunk to `NOTE_IMAGE_MAX_SIDE`, a WebP without
     * metadata, private. Until the note shows it, it is an orphan.
     */
    async addImage(ownerId: string, noteId: string, file: Blob): Promise<NoteImage> {
      if (get(ownerId, noteId).data.trashedAt) {
        throw new HTTPException(409, { message: 'The note is in the trash: restore it first.' });
      }
      const image = await normalizeImage(file, {
        maxSide: NOTE_IMAGE_MAX_SIDE,
        maxBytes: NOTE_IMAGE_MAX_BYTES,
      });
      const { width, height } = await sharp(Buffer.from(await image.arrayBuffer())).metadata();
      const stored = await storage.upload({ file: image, visibility: 'private' });
      // Read again after the upload: the note may be gone meanwhile.
      if (!notes.find(ownerId, noteId)) {
        await storage.delete(stored.id).catch(() => undefined);
        throw notFound();
      }
      const record = notes.addImage({
        ownerId,
        noteId,
        fileId: stored.id,
        width: width ?? 1,
        height: height ?? 1,
        size: image.size,
      });
      return { id: record.id, width: record.width, height: record.height };
    },

    /** The image's bytes, from the core storage: an image never changes, so it caches for good. */
    async image(ownerId: string, noteId: string, imageId: string): Promise<Response> {
      const image = notes.findImage(ownerId, noteId, imageId);
      if (!image) throw new HTTPException(404, { message: 'Image not found.' });
      const file = await storage.read(image.fileId);
      if (!file.ok) throw new HTTPException(502, { message: 'The image could not be read.' });
      return new Response(file.body, {
        headers: {
          'Content-Type': file.headers.get('content-type') ?? 'image/webp',
          'Cache-Control': 'private, max-age=31536000, immutable',
        },
      });
    },

    versions(ownerId: string, noteId: string): NoteVersionSummary[] {
      get(ownerId, noteId);
      return notes.listVersions(noteId);
    },

    version(ownerId: string, noteId: string, versionId: string): NoteVersion {
      get(ownerId, noteId);
      const version = notes.findVersion(noteId, versionId);
      if (!version) throw new HTTPException(404, { message: 'Version not found.' });
      return version;
    },

    async restoreVersion(
      ownerId: string,
      noteId: string,
      versionId: string,
      actorId: string,
    ): Promise<void> {
      if (get(ownerId, noteId).data.trashedAt) {
        throw new HTTPException(409, { message: 'The note is in the trash: restore it first.' });
      }
      const version = notes.findVersion(noteId, versionId);
      if (!version) throw new HTTPException(404, { message: 'Version not found.' });
      const current = documentOf(ownerId, noteId).content;
      if (sameContent(current, version.content)) return;
      await replaceContent({ ownerId, noteId }, actorId, current, version.content);
    },

    // Maintenance -------------------------------------------------------------------------------

    /** Deletes the notes trashed `NOTE_TRASH_DAYS` ago; returns how many. */
    async emptyTrash(now = new Date()): Promise<number> {
      const expired = notes.trashedBefore(new Date(now.getTime() - TRASH_MS));
      for (const { ownerId, id } of expired) {
        if (!(await deleteNote(ownerId, id))) continue;
        void changes?.entity({
          type: NOTE_TYPE_ID,
          ownerId,
          id,
          change: 'deleted',
          parentId: null,
        });
      }
      return expired.length;
    },

    /** Deletes the images no note nor version showed for `ORPHAN_IMAGE_MS`; returns how many. */
    async dropOrphanImages(now = new Date()): Promise<number> {
      const orphans = notes.orphansBefore(new Date(now.getTime() - ORPHAN_IMAGE_MS));
      for (const orphan of orphans) {
        // The note may show it again: its document is what counts.
        const document = notes.findDocument(orphan.ownerId, orphan.noteId);
        if (document && imageIdsOf(document.content).includes(orphan.id)) {
          notes.adoptImages(orphan.noteId, imageIdsOf(document.content));
          continue;
        }
        notes.deleteImage(orphan.id);
        await discardFiles([orphan.fileId]);
      }
      return orphans.length;
    },

    /** Everything the account owned, with its images (its account is gone). */
    async deleteOwnedBy(ownerId: string): Promise<void> {
      for (const noteId of notes.idsOfOwner(ownerId)) await deleteNote(ownerId, noteId);
    },
  };
}

export type NoteService = ReturnType<typeof createNoteService>;

import type {
  CoreActivityClient,
  CoreChangesClient,
  CoreStorageClient,
} from '@ismou-workspace/app-server';
import type { TrashEmptied } from '@ismou-workspace/contracts';
import {
  NOTE_IMAGE_MAX_BYTES,
  NOTE_IMAGE_MAX_SIDE,
  NOTE_TRASH_DAYS,
  NOTE_TYPE_ID,
  type NoteContent,
  type NoteImage,
  type NoteItemsChange,
  type NoteKind,
  type NoteProvenance,
  type NoteTextChange,
  type NoteVersion,
  type NoteVersionSummary,
  type ParsedNoteInput,
} from '@ismou-workspace/notes-contracts';
import type { NoteMember } from '@ismou-workspace/notes-contracts/api';
import {
  changeItems,
  emptyNoteContent,
  imageIdsOf,
  itemsOf,
  noteContentFromMarkdown,
  noteToMarkdown,
  parseNoteContent,
  summarizeNote,
  titleOf,
  toListContent,
  withTitle,
} from '@ismou-workspace/notes-contracts/editor';
import { normalizeImage } from '@ismou-workspace/server-kit/images';
import { HTTPException } from 'hono/http-exception';
import sharp from 'sharp';
import * as Y from 'yjs';
import { readContent, stateOf, writeContent } from './note.document';
import type { DocumentFields, NoteListFilter, NoteRecord, NoteRepository } from './note.repository';

const notFound = () => new HTTPException(404, { message: 'Note not found.' });
const conflict = (message: string) => new HTTPException(409, { message });
const inTrash = () => conflict('The note is in the trash: restore it first.');
const itemChanged = () => conflict('This item changed. Look again.');
const changedSince = () => conflict('The note changed since.');

/** Trash and deletion are the owner's alone, whatever a share allows. */
function requireOwner(ownerId: string, actorId: string): void {
  if (ownerId !== actorId) {
    throw new HTTPException(403, { message: 'Only the note’s owner can do this.' });
  }
}

/** Searches made again at a time. */
const REINDEX_BATCH = 200;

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
function documentFieldsOf(content: NoteContent, kind: NoteKind, state?: Buffer): DocumentFields {
  return {
    state: state ?? stateOf(content),
    content,
    summary: summarizeNote(content, kind),
    size: Buffer.byteLength(noteToMarkdown(content)),
  };
}

const sameContent = (a: NoteContent, b: NoteContent) => JSON.stringify(a) === JSON.stringify(b);

/** The document as a list note holds it: a 400 for a picture. */
function asList(content: NoteContent): NoteContent {
  try {
    return toListContent(content);
  } catch {
    throw new HTTPException(400, { message: 'A list holds items only.' });
  }
}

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

  /** The text becomes a version of its own, which no later edit changes; its id. */
  function sealCurrent(noteId: string, content: NoteContent, createdBy: string | null): string {
    const latest = notes.latestVersion(noteId);
    let id = latest?.id;
    if (!id || !latest || !sameContent(latest.content, content)) {
      const { title, words } = summarizeNote(content, 'page');
      id = notes.addVersion(noteId, { content, title, words, createdBy });
    }
    notes.sealVersions(noteId);
    return id;
  }

  /**
   * Changes the note's live document, then saves it: `edit` answers what the current text becomes,
   * people writing in it keeping their place. What it answers is the text before, when it changed.
   */
  async function editDocument(
    member: NoteMember,
    actorId: string | null,
    edit: (current: NoteContent) => NoteContent,
    before?: (current: NoteContent) => void,
  ): Promise<NoteContent | undefined> {
    let previous: NoteContent | undefined;
    let refusal: unknown;
    await documents().change(member, actorId, (document) => {
      try {
        const current = readContent(document);
        const next = edit(current);
        if (sameContent(current, next)) return;
        previous = current;
        before?.(current);
        writeContent(document, next);
      } catch (error) {
        refusal = error;
      }
    });
    if (refusal) throw refusal;
    return previous;
  }

  /** Replaces the note's text: what it was stays in the history, and takes it back. */
  async function replaceContent(
    { ownerId, noteId }: NoteMember,
    actorId: string | null,
    edit: (current: NoteContent) => NoteContent,
  ): Promise<NoteTextChange> {
    let versionId: string | undefined;
    await editDocument({ ownerId, noteId }, actorId, edit, (current) => {
      versionId = sealCurrent(noteId, current, null);
    });
    if (!versionId) return { undo: null };
    notes.sealVersions(noteId);
    notes.pruneVersions(noteId, VERSIONS_KEPT);
    return { undo: { id: versionId, revision: get(ownerId, noteId).data.revision } };
  }

  /** Images the note shows, its cover among them: the others are orphaned from now on. */
  function adoptImages(noteId: string, content: NoteContent, coverId: string | null): void {
    notes.adoptImages(noteId, [...imageIdsOf(content), ...(coverId ? [coverId] : [])]);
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

  /** A note deleted outside the provider routes is reported gone. */
  const reportDeleted = (ownerId: string, id: string) =>
    void changes?.entity({
      type: NOTE_TYPE_ID,
      ownerId,
      id,
      change: 'deleted',
      parentId: null,
    });

  return {
    get,

    list(ownerId: string, filter: NoteListFilter): NoteRecord[] {
      return notes.list(ownerId, filter);
    },

    create(ownerId: string, createdBy: NoteProvenance, input: ParsedNoteInput): NoteRecord {
      if (input.cover !== undefined) {
        throw new HTTPException(400, { message: 'A cover is set once the note has its picture.' });
      }
      const kind = input.kind ?? 'page';
      let content: NoteContent;
      if (input.content) {
        content = parseContent(input.content);
        if (input.title !== undefined) content = withTitle(content, input.title);
      } else if (input.markdown !== undefined) {
        content = noteContentFromMarkdown(input.markdown, input.title);
      } else {
        content = emptyNoteContent(input.title ?? '');
      }
      if (kind === 'list') content = asList(content);
      const note = notes.create(ownerId, createdBy, documentFieldsOf(content, kind), {
        kind,
        color: input.color ?? null,
      });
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
      if (input.kind !== undefined) {
        throw new HTTPException(400, { message: 'A note keeps its kind.' });
      }
      if (input.trashed !== undefined) requireOwner(ownerId, actorId);
      const trashed = input.trashed ?? before.data.trashedAt !== null;
      const changesText =
        input.title !== undefined || input.markdown !== undefined || input.content !== undefined;
      if (trashed && (changesText || input.color !== undefined || input.cover !== undefined)) {
        throw inTrash();
      }
      if (input.cover && !notes.findImage(ownerId, noteId, input.cover)) {
        throw new HTTPException(404, { message: 'Image not found.' });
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
      if (input.cover !== undefined) {
        notes.update(ownerId, noteId, { coverImageId: input.cover }, actorId);
        adoptImages(noteId, documentOf(ownerId, noteId).content, input.cover);
      }

      if (changesText) {
        await replaceContent(member, actorId, (current) => {
          let next: NoteContent;
          if (input.content) {
            next = parseContent(input.content);
            if (input.title !== undefined) next = withTitle(next, input.title);
          } else if (input.markdown !== undefined) {
            next = noteContentFromMarkdown(input.markdown, input.title ?? titleOf(current));
          } else {
            return withTitle(current, input.title ?? '');
          }
          return before.data.kind === 'list' ? asList(next) : next;
        });
      }
      return get(ownerId, noteId);
    },

    /** Replaces the note's text with what `edit` makes of it (a tool adding to it). */
    async edit(
      ownerId: string,
      noteId: string,
      actorId: string,
      edit: (current: NoteContent) => NoteContent,
    ): Promise<NoteTextChange> {
      if (get(ownerId, noteId).data.trashedAt) throw inTrash();
      return replaceContent({ ownerId, noteId }, actorId, edit);
    },

    /**
     * Ticks and tidies a list without opening it. Ticks seal no version (ticking again takes
     * them back); the rest does.
     */
    async changeItems(
      ownerId: string,
      noteId: string,
      actorId: string,
      change: NoteItemsChange,
    ): Promise<NoteTextChange> {
      if (get(ownerId, noteId).data.trashedAt) throw inTrash();
      const apply = (current: NoteContent) => {
        const next = changeItems(current, change);
        if (!next) throw itemChanged();
        return next;
      };
      if (change.action !== 'check') {
        return replaceContent({ ownerId, noteId }, actorId, apply);
      }
      await editDocument({ ownerId, noteId }, actorId, apply);
      return { undo: null };
    },

    /**
     * Ticks or unticks the items of these texts, each naming one item: all or none. Answers
     * those it changed.
     */
    async tick(
      ownerId: string,
      noteId: string,
      actorId: string,
      texts: readonly string[],
      checked: boolean,
    ): Promise<string[]> {
      if (get(ownerId, noteId).data.trashedAt) throw inTrash();
      let changed: string[] = [];
      await editDocument({ ownerId, noteId }, actorId, (current) => {
        const items = itemsOf(current);
        const named = texts.map((text) => {
          const [item, ...others] = items.filter((each) => each.text === text.trim());
          if (!item) throw conflict(`There is no item “${text}”.`);
          if (others.length) throw conflict(`Several items read “${text}”.`);
          return item;
        });
        changed = named.filter((item) => item.checked !== checked).map(({ text }) => text);
        return changeItems(current, { action: 'check', checked, items: named }) ?? current;
      });
      return changed;
    },

    /** Deletes the note for good, with its images: its owner only. */
    async delete(ownerId: string, noteId: string, actorId: string): Promise<void> {
      get(ownerId, noteId);
      requireOwner(ownerId, actorId);
      if (!(await deleteNote(ownerId, noteId))) throw notFound();
      void activity?.record({
        level: 'info',
        action: 'notes:note-deleted',
        accountId: actorId,
        details: { noteId },
      });
    },

    /** Deletes for good what the owner threw away. */
    async emptyTrashOf(ownerId: string): Promise<TrashEmptied> {
      const trashed = notes.trashOf(ownerId);
      let items = 0;
      let bytes = 0;
      for (const note of trashed) {
        if (!(await deleteNote(ownerId, note.id))) continue;
        reportDeleted(ownerId, note.id);
        items += 1;
        bytes += note.bytes;
      }
      if (items) {
        void activity?.record({
          level: 'info',
          action: 'notes:trash-emptied',
          accountId: ownerId,
          details: { count: items },
        });
      }
      return { items, bytes };
    },

    usage: (ownerId: string) => notes.usage(ownerId),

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
      const note = notes.find(ownerId, noteId);
      if (!stored || !note) return;
      const state = Buffer.from(Y.encodeStateAsUpdate(document));
      const content = readContent(document);
      if (sameContent(stored.content, content)) {
        if (!stored.state.equals(state)) notes.saveState(ownerId, noteId, state);
        return;
      }
      const fields = documentFieldsOf(content, note.data.kind, state);
      if (!notes.saveDocument(ownerId, noteId, fields, accountId)) return;
      adoptImages(noteId, content, note.data.cover?.id ?? null);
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

    /**
     * Makes a version's text the note's. With `revision`, it is an undo: refused when the text
     * changed since, unsaved typing included.
     */
    async restoreVersion(
      ownerId: string,
      noteId: string,
      versionId: string,
      actorId: string,
      revision?: number,
    ): Promise<NoteTextChange> {
      const note = get(ownerId, noteId);
      if (note.data.trashedAt) throw inTrash();
      const version = notes.findVersion(noteId, versionId);
      if (!version) throw new HTTPException(404, { message: 'Version not found.' });
      if (revision !== undefined && revision !== note.data.revision) throw changedSince();
      const saved = documentOf(ownerId, noteId).content;
      return replaceContent({ ownerId, noteId }, actorId, (current) => {
        if (revision !== undefined && !sameContent(current, saved)) throw changedSince();
        return version.content;
      });
    },

    // Maintenance -------------------------------------------------------------------------------

    /** Deletes the notes trashed `NOTE_TRASH_DAYS` ago; returns how many. */
    async emptyTrash(now = new Date()): Promise<number> {
      const expired = notes.trashedBefore(new Date(now.getTime() - TRASH_MS));
      for (const { ownerId, id } of expired) {
        if (await deleteNote(ownerId, id)) reportDeleted(ownerId, id);
      }
      return expired.length;
    },

    /** Makes again the search texts an older folding made. */
    reindexSearches(): void {
      for (;;) {
        const stale = notes.staleSearches(REINDEX_BATCH);
        if (!stale.length) return;
        for (const { id, content, kind } of stale) {
          notes.setSearchText(id, summarizeNote(content, kind).searchText);
        }
      }
    },

    /** Deletes the images no note nor version showed for `ORPHAN_IMAGE_MS`; returns how many. */
    async dropOrphanImages(now = new Date()): Promise<number> {
      const orphans = notes.orphansBefore(new Date(now.getTime() - ORPHAN_IMAGE_MS));
      for (const orphan of orphans) {
        // The note may show it again: its document is what counts.
        const document = notes.findDocument(orphan.ownerId, orphan.noteId);
        const cover = notes.find(orphan.ownerId, orphan.noteId)?.data.cover?.id ?? null;
        if (document && (cover === orphan.id || imageIdsOf(document.content).includes(orphan.id))) {
          adoptImages(orphan.noteId, document.content, cover);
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

import {
  NOTE_CONTENT_TYPE,
  type Note,
  type NoteColor,
  type NoteContent,
  type NoteProvenance,
  type NoteVersion,
  type NoteVersionSummary,
} from '@ismou-workspace/notes-contracts';
import type { NoteSummary } from '@ismou-workspace/notes-contracts/editor';
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, notInArray, sql } from 'drizzle-orm';
import type { NotesDatabase } from '../../database/notes-database';
import { noteImages, notes, noteVersions } from './note.entity';

/** A stored note: its data, with what the envelope carries around it. */
export interface NoteRecord {
  id: string;
  ownerId: string;
  data: Note;
  createdAt: string;
  updatedAt: string;
}

/** A note's document, as stored. */
export interface NoteDocumentRecord {
  state: Buffer;
  content: NoteContent;
}

/** What a save of the document changes. */
export interface DocumentFields {
  state: Buffer;
  content: NoteContent;
  summary: NoteSummary;
  /** Bytes of its Markdown. */
  size: number;
}

export interface NoteImageRecord {
  id: string;
  ownerId: string;
  noteId: string;
  fileId: string;
  width: number;
  height: number;
}

/** The columns of a note but its document: what lists read. */
const recordColumns = {
  id: notes.id,
  ownerId: notes.ownerId,
  title: notes.title,
  excerpt: notes.excerpt,
  preview: notes.preview,
  color: notes.color,
  imageId: notes.imageId,
  imageWidth: notes.imageWidth,
  imageHeight: notes.imageHeight,
  words: notes.words,
  tasksTotal: notes.tasksTotal,
  tasksDone: notes.tasksDone,
  size: notes.size,
  trashedAt: notes.trashedAt,
  createdByAccountId: notes.createdByAccountId,
  createdByAppId: notes.createdByAppId,
  updatedBy: notes.updatedBy,
  createdAt: notes.createdAt,
  updatedAt: notes.updatedAt,
};

type RecordRow = {
  [Column in keyof typeof recordColumns]: (typeof notes.$inferSelect)[Column];
};

const toRecord = (row: RecordRow): NoteRecord => ({
  id: row.id,
  ownerId: row.ownerId,
  data: {
    title: row.title,
    excerpt: row.excerpt,
    preview: row.preview,
    color: row.color,
    image:
      row.imageId && row.imageWidth && row.imageHeight
        ? { id: row.imageId, width: row.imageWidth, height: row.imageHeight }
        : null,
    words: row.words,
    tasks: { total: row.tasksTotal, done: row.tasksDone },
    trashedAt: row.trashedAt?.toISOString() ?? null,
    createdBy: { accountId: row.createdByAccountId, appId: row.createdByAppId },
    updatedBy: row.updatedBy,
    contentType: NOTE_CONTENT_TYPE,
    size: row.size,
  },
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

/** The columns a save of the document sets. */
function documentColumns({ state, content, summary, size }: DocumentFields) {
  return {
    state,
    content,
    title: summary.title,
    excerpt: summary.excerpt,
    preview: summary.preview,
    searchText: summary.searchText,
    imageId: summary.image?.id ?? null,
    imageWidth: summary.image?.width ?? null,
    imageHeight: summary.image?.height ?? null,
    words: summary.words,
    tasksTotal: summary.tasks.total,
    tasksDone: summary.tasks.done,
    size,
  };
}

export interface NoteListFilter {
  search?: string;
  /** `true`: the trash only; `false`: everything but. */
  trashed: boolean;
  /** One note only (a share). */
  noteId?: string;
}

/** Every read is scoped to one owner: a note of another owner is indistinguishable from none. */
export function createNoteRepository(database: NotesDatabase) {
  const ofOwner = (ownerId: string, noteId: string) =>
    and(eq(notes.ownerId, ownerId), eq(notes.id, noteId));

  function find(ownerId: string, noteId: string): NoteRecord | undefined {
    const row = database.select(recordColumns).from(notes).where(ofOwner(ownerId, noteId)).get();
    return row && toRecord(row);
  }

  /** The first image of a note keeps its size from the images table. */
  function withImageSize(fields: DocumentFields, noteId: string): DocumentFields {
    const image = fields.summary.image;
    if (!image || (image.width && image.height)) return fields;
    const stored = database
      .select({ width: noteImages.width, height: noteImages.height })
      .from(noteImages)
      .where(and(eq(noteImages.noteId, noteId), eq(noteImages.id, image.id)))
      .get();
    return {
      ...fields,
      summary: { ...fields.summary, image: stored ? { ...image, ...stored } : null },
    };
  }

  return {
    find,

    /** Most recently changed first. */
    list(ownerId: string, { search, trashed, noteId }: NoteListFilter): NoteRecord[] {
      const needle = search?.toLowerCase();
      return database
        .select(recordColumns)
        .from(notes)
        .where(
          and(
            eq(notes.ownerId, ownerId),
            trashed ? isNotNull(notes.trashedAt) : isNull(notes.trashedAt),
            noteId === undefined ? undefined : eq(notes.id, noteId),
            // Plain substring match (`instr`): `%` and `_` typed by the account are no wildcards.
            needle ? sql`instr(${notes.searchText}, ${needle}) > 0` : undefined,
          ),
        )
        .orderBy(desc(notes.updatedAt))
        .all()
        .map(toRecord);
    },

    findDocument(ownerId: string, noteId: string): NoteDocumentRecord | undefined {
      return database
        .select({ state: notes.state, content: notes.content })
        .from(notes)
        .where(ofOwner(ownerId, noteId))
        .get();
    },

    create(
      ownerId: string,
      createdBy: NoteProvenance,
      fields: DocumentFields,
      color: NoteColor | null,
    ): NoteRecord {
      const now = new Date();
      const row = database
        .insert(notes)
        .values({
          ...documentColumns(fields),
          ownerId,
          color,
          createdByAccountId: createdBy.accountId,
          createdByAppId: createdBy.appId,
          updatedBy: createdBy.accountId,
          createdAt: now,
          updatedAt: now,
        })
        .returning(recordColumns)
        .get();
      return toRecord(row);
    },

    /** A save of the document; `undefined` when the note is gone. */
    saveDocument(
      ownerId: string,
      noteId: string,
      fields: DocumentFields,
      updatedBy: string | null,
    ): NoteRecord | undefined {
      const row = database
        .update(notes)
        .set({
          ...documentColumns(withImageSize(fields, noteId)),
          updatedBy,
          updatedAt: new Date(),
        })
        .where(ofOwner(ownerId, noteId))
        .returning(recordColumns)
        .get();
      return row && toRecord(row);
    },

    /** The document's bytes only: the same text, encoded another way (no change to show). */
    saveState(ownerId: string, noteId: string, state: Buffer): void {
      database.update(notes).set({ state }).where(ofOwner(ownerId, noteId)).run();
    },

    update(
      ownerId: string,
      noteId: string,
      fields: { color?: NoteColor | null; trashedAt?: Date | null },
      updatedBy: string,
    ): NoteRecord | undefined {
      const row = database
        .update(notes)
        .set({ ...fields, updatedBy, updatedAt: new Date() })
        .where(ofOwner(ownerId, noteId))
        .returning(recordColumns)
        .get();
      return row && toRecord(row);
    },

    /** Returns the files of its images, to delete them, or `undefined` when there was no note. */
    delete(ownerId: string, noteId: string): string[] | undefined {
      return database.transaction((transaction) => {
        const files = transaction
          .select({ fileId: noteImages.fileId })
          .from(noteImages)
          .where(eq(noteImages.noteId, noteId))
          .all()
          .map(({ fileId }) => fileId);
        const deleted = transaction
          .delete(notes)
          .where(ofOwner(ownerId, noteId))
          .returning({ id: notes.id })
          .get();
        return deleted ? files : undefined;
      });
    },

    /** The ids of the owner's notes. */
    idsOfOwner(ownerId: string): string[] {
      return database
        .select({ id: notes.id })
        .from(notes)
        .where(eq(notes.ownerId, ownerId))
        .all()
        .map(({ id }) => id);
    },

    /** Notes in the trash since before `date`. */
    trashedBefore(date: Date): { ownerId: string; id: string }[] {
      return database
        .select({ ownerId: notes.ownerId, id: notes.id })
        .from(notes)
        .where(lt(notes.trashedAt, date))
        .all();
    },

    // Images ------------------------------------------------------------------------------------

    addImage(image: Omit<NoteImageRecord, 'id'> & { size: number }): NoteImageRecord {
      const now = new Date();
      // Not in the note yet: the next save of its document adopts it.
      return database
        .insert(noteImages)
        .values({ ...image, createdAt: now, orphanedAt: now })
        .returning()
        .get();
    },

    findImage(ownerId: string, noteId: string, imageId: string): NoteImageRecord | undefined {
      return database
        .select()
        .from(noteImages)
        .where(
          and(
            eq(noteImages.ownerId, ownerId),
            eq(noteImages.noteId, noteId),
            eq(noteImages.id, imageId),
          ),
        )
        .get();
    },

    /** The note shows these images: the others are orphaned from now on. */
    adoptImages(noteId: string, imageIds: readonly string[]): void {
      const now = new Date();
      database.transaction((transaction) => {
        transaction
          .update(noteImages)
          .set({ orphanedAt: now })
          .where(
            and(
              eq(noteImages.noteId, noteId),
              isNull(noteImages.orphanedAt),
              imageIds.length ? notInArray(noteImages.id, [...imageIds]) : undefined,
            ),
          )
          .run();
        if (imageIds.length) {
          transaction
            .update(noteImages)
            .set({ orphanedAt: null })
            .where(and(eq(noteImages.noteId, noteId), inArray(noteImages.id, [...imageIds])))
            .run();
        }
      });
    },

    /** Images orphaned since before `date` that no version of their note shows. */
    orphansBefore(date: Date): NoteImageRecord[] {
      const shownByAVersion = sql`exists (select 1 from ${noteVersions} where ${noteVersions.noteId} = ${noteImages.noteId} and instr(${noteVersions.content}, 'attachment:' || ${noteImages.id}) > 0)`;
      return database
        .select()
        .from(noteImages)
        .where(and(lt(noteImages.orphanedAt, date), sql`not ${shownByAVersion}`))
        .all();
    },

    deleteImage(imageId: string): void {
      database.delete(noteImages).where(eq(noteImages.id, imageId)).run();
    },

    // Versions ----------------------------------------------------------------------------------

    latestVersion(noteId: string) {
      return database
        .select()
        .from(noteVersions)
        .where(eq(noteVersions.noteId, noteId))
        .orderBy(desc(noteVersions.createdAt))
        .limit(1)
        .get();
    },

    addVersion(
      noteId: string,
      version: { content: NoteContent; title: string; words: number; createdBy: string | null },
    ): void {
      const now = new Date();
      database
        .insert(noteVersions)
        .values({ ...version, noteId, createdAt: now, updatedAt: now })
        .run();
    },

    updateVersion(
      versionId: string,
      version: { content: NoteContent; title: string; words: number; createdBy: string | null },
    ): void {
      database
        .update(noteVersions)
        .set({ ...version, updatedAt: new Date() })
        .where(eq(noteVersions.id, versionId))
        .run();
    },

    /** The latest version stops following the note: the next change starts another. */
    sealVersions(noteId: string): void {
      database
        .update(noteVersions)
        .set({ sealed: true })
        .where(and(eq(noteVersions.noteId, noteId), eq(noteVersions.sealed, false)))
        .run();
    },

    /** Keeps the `keep` latest versions of the note. */
    pruneVersions(noteId: string, keep: number): void {
      const kept = database
        .select({ id: noteVersions.id })
        .from(noteVersions)
        .where(eq(noteVersions.noteId, noteId))
        .orderBy(desc(noteVersions.createdAt))
        .limit(keep)
        .all()
        .map(({ id }) => id);
      if (!kept.length) return;
      database
        .delete(noteVersions)
        .where(and(eq(noteVersions.noteId, noteId), notInArray(noteVersions.id, kept)))
        .run();
    },

    listVersions(noteId: string): NoteVersionSummary[] {
      return database
        .select({
          id: noteVersions.id,
          createdAt: noteVersions.updatedAt,
          createdBy: noteVersions.createdBy,
          title: noteVersions.title,
          words: noteVersions.words,
        })
        .from(noteVersions)
        .where(eq(noteVersions.noteId, noteId))
        .orderBy(desc(noteVersions.createdAt))
        .all()
        .map((row) => ({ ...row, createdAt: row.createdAt.toISOString() }));
    },

    findVersion(noteId: string, versionId: string): NoteVersion | undefined {
      const row = database
        .select()
        .from(noteVersions)
        .where(and(eq(noteVersions.noteId, noteId), eq(noteVersions.id, versionId)))
        .get();
      return (
        row && {
          id: row.id,
          createdAt: row.updatedAt.toISOString(),
          createdBy: row.createdBy,
          title: row.title,
          words: row.words,
          content: row.content,
        }
      );
    },

    /** Oldest first: what the owner's notes were, for tests and maintenance. */
    allOf(ownerId: string): NoteRecord[] {
      return database
        .select(recordColumns)
        .from(notes)
        .where(eq(notes.ownerId, ownerId))
        .orderBy(asc(notes.createdAt))
        .all()
        .map(toRecord);
    },
  };
}

export type NoteRepository = ReturnType<typeof createNoteRepository>;

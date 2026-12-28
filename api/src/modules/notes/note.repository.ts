import {
  NOTE_CONTENT_TYPE,
  type Note,
  type NoteColor,
  type NoteContent,
  type NoteKind,
  type NoteProvenance,
  type NoteVersion,
  type NoteVersionSummary,
} from '@ismou-workspace/notes-contracts';
import { foldText, type NoteSummary } from '@ismou-workspace/notes-contracts/editor';
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  notInArray,
  type SQL,
  sql,
} from 'drizzle-orm';
import type { NotesDatabase } from '../../database/notes-database';
import { noteImages, notes, noteVersions } from './note.entity';

/** A stored note: its data, with what the envelope carries around it. */
export interface NoteRecord {
  id: string;
  ownerId: string;
  /** Everything but how the reader keeps it (`mine`). */
  data: Omit<Note, 'mine'>;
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

/** Which `foldText` makes `searchText`: raised when it changes, so that old ones are redone. */
export const NOTE_SEARCH_VERSION = 1;

/** The columns of a note but its document: what lists read. */
const recordColumns = {
  id: notes.id,
  ownerId: notes.ownerId,
  kind: notes.kind,
  items: notes.items,
  title: notes.title,
  excerpt: notes.excerpt,
  preview: notes.preview,
  color: notes.color,
  imageId: notes.imageId,
  imageWidth: notes.imageWidth,
  imageHeight: notes.imageHeight,
  coverImageId: notes.coverImageId,
  coverWidth: noteImages.width,
  coverHeight: noteImages.height,
  revision: notes.revision,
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

type RecordRow = Omit<typeof notes.$inferSelect, 'state' | 'content'> & {
  coverWidth: number | null;
  coverHeight: number | null;
};

const imageOf = (id: string | null, width: number | null, height: number | null) =>
  id && width && height ? { id, width, height } : null;

const toRecord = (row: Omit<RecordRow, 'searchText' | 'searchVersion'>): NoteRecord => ({
  id: row.id,
  ownerId: row.ownerId,
  data: {
    kind: row.kind,
    items: row.items,
    title: row.title,
    excerpt: row.excerpt,
    preview: row.preview,
    color: row.color,
    cover: imageOf(row.coverImageId, row.coverWidth, row.coverHeight),
    image: imageOf(row.imageId, row.imageWidth, row.imageHeight),
    revision: row.revision,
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
    items: summary.items,
    searchText: summary.searchText,
    searchVersion: NOTE_SEARCH_VERSION,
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
  /** Every word is in the title or the text. */
  search?: string;
  /** `true`: the trash only; `false`: everything but. */
  trashed: boolean;
  kind?: NoteKind;
  limit?: number;
  /** One note only (a share). */
  noteId?: string;
}

/** A note's text and pictures, in bytes. */
const noteBytes = sql<number>`${notes.size} + coalesce((select sum(${noteImages.size}) from ${noteImages} where ${noteImages.noteId} = ${notes}.${sql.identifier('id')}), 0)`;

/** Every read is scoped to one owner: a note of another owner is indistinguishable from none. */
export function createNoteRepository(database: NotesDatabase) {
  const ofOwner = (ownerId: string, noteId: string) =>
    and(eq(notes.ownerId, ownerId), eq(notes.id, noteId));

  /** Notes' columns, their cover's size joined. */
  const records = () =>
    database
      .select(recordColumns)
      .from(notes)
      .leftJoin(noteImages, eq(noteImages.id, notes.coverImageId));

  function find(ownerId: string, noteId: string): NoteRecord | undefined {
    const row = records().where(ofOwner(ownerId, noteId)).get();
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

    /**
     * The notes whose title holds every word first, then the most recently changed; the trash,
     * the last thrown away first.
     */
    list(ownerId: string, { search, trashed, kind, limit, noteId }: NoteListFilter): NoteRecord[] {
      const words = foldText(search ?? '')
        .split(/\s+/)
        .filter(Boolean);
      // Plain substring matches (`instr`): `%` and `_` typed by the account are no wildcards.
      const holds = (text: SQL | typeof notes.searchText) =>
        words.map((word) => sql`instr(${text}, ${word}) > 0`);
      const title = sql`substr(${notes.searchText}, 1, instr(${notes.searchText}, char(10)))`;
      const query = records()
        .where(
          and(
            eq(notes.ownerId, ownerId),
            trashed ? isNotNull(notes.trashedAt) : isNull(notes.trashedAt),
            noteId === undefined ? undefined : eq(notes.id, noteId),
            kind === undefined ? undefined : eq(notes.kind, kind),
            ...holds(notes.searchText),
          ),
        )
        .orderBy(
          ...(words.length ? [desc(sql`(${sql.join(holds(title), sql` and `)})`)] : []),
          desc(trashed ? notes.trashedAt : notes.updatedAt),
        )
        .$dynamic();
      return (limit ? query.limit(limit) : query).all().map(toRecord);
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
      { kind, color }: { kind: NoteKind; color: NoteColor | null },
    ): NoteRecord {
      const now = new Date();
      const { id } = database
        .insert(notes)
        .values({
          ...documentColumns(fields),
          ownerId,
          kind,
          color,
          createdByAccountId: createdBy.accountId,
          createdByAppId: createdBy.appId,
          updatedBy: createdBy.accountId,
          createdAt: now,
          updatedAt: now,
        })
        .returning({ id: notes.id })
        .get();
      return find(ownerId, id) as NoteRecord;
    },

    /** A save of a changed text; `false` when the note is gone. */
    saveDocument(
      ownerId: string,
      noteId: string,
      fields: DocumentFields,
      updatedBy: string | null,
    ): boolean {
      const { changes } = database
        .update(notes)
        .set({
          ...documentColumns(withImageSize(fields, noteId)),
          revision: sql`${notes.revision} + 1`,
          updatedBy,
          updatedAt: new Date(),
        })
        .where(ofOwner(ownerId, noteId))
        .run();
      return changes > 0;
    },

    /** The document's bytes only: the same text, encoded another way (no change to show). */
    saveState(ownerId: string, noteId: string, state: Buffer): void {
      database.update(notes).set({ state }).where(ofOwner(ownerId, noteId)).run();
    },

    /** What a note holds beside its text: its date stays the text's. */
    update(
      ownerId: string,
      noteId: string,
      fields: { color?: NoteColor | null; coverImageId?: string | null; trashedAt?: Date | null },
      updatedBy: string,
    ): void {
      database
        .update(notes)
        .set({ ...fields, updatedBy })
        .where(ofOwner(ownerId, noteId))
        .run();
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

    /** The owner's notes in the trash, with what their text and pictures weigh. */
    trashOf(ownerId: string): { id: string; bytes: number }[] {
      return database
        .select({ id: notes.id, bytes: noteBytes })
        .from(notes)
        .where(and(eq(notes.ownerId, ownerId), isNotNull(notes.trashedAt)))
        .all();
    },

    /** What the owner's notes weigh, and the part of it in the trash. */
    usage(ownerId: string): { bytes: number; trashBytes: number } {
      return database
        .select({
          bytes: sql<number>`coalesce(sum(${noteBytes}), 0)`,
          trashBytes: sql<number>`coalesce(sum(case when ${notes.trashedAt} is null then 0 else ${noteBytes} end), 0)`,
        })
        .from(notes)
        .where(eq(notes.ownerId, ownerId))
        .get() as { bytes: number; trashBytes: number };
    },

    /** The ids of the owner's notes outside the trash, oldest first. */
    liveIdsOf(ownerId: string): string[] {
      return database
        .select({ id: notes.id })
        .from(notes)
        .where(and(eq(notes.ownerId, ownerId), isNull(notes.trashedAt)))
        .orderBy(asc(notes.createdAt))
        .all()
        .map(({ id }) => id);
    },

    /** Notes whose search text an older `foldText` made. */
    staleSearches(limit: number): { id: string; content: NoteContent; kind: NoteKind }[] {
      return database
        .select({ id: notes.id, content: notes.content, kind: notes.kind })
        .from(notes)
        .where(ne(notes.searchVersion, NOTE_SEARCH_VERSION))
        .limit(limit)
        .all();
    },

    setSearchText(noteId: string, searchText: string): void {
      database
        .update(notes)
        .set({ searchText, searchVersion: NOTE_SEARCH_VERSION })
        .where(eq(notes.id, noteId))
        .run();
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
    ): string {
      const now = new Date();
      return database
        .insert(noteVersions)
        .values({ ...version, noteId, createdAt: now, updatedAt: now })
        .returning({ id: noteVersions.id })
        .get().id;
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
  };
}

export type NoteRepository = ReturnType<typeof createNoteRepository>;

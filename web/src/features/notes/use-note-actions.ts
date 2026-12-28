import {
  callEntityOperationJson,
  createEntity,
  deleteEntity,
  entityOperationUrl,
  entityTarget,
  invalidateEntities,
  updateEntity,
  useAppSession,
  useUndoable,
} from '@ismou-workspace/app-react';
import {
  NOTE_OPERATIONS,
  NOTE_TYPE_ID,
  type NoteColor,
  type NoteInput,
  type NoteItemsChange,
  NoteSchema,
  NoteTextChangeSchema,
} from '@ismou-workspace/notes-contracts';
import type { NotePlaceInput } from '@ismou-workspace/notes-contracts/api';
import { ApiError } from '@ismou-workspace/web-kit';
import { useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { putPlaces } from '../../api/places.api';
import { useMessages } from '../../translations';
import { duplicateNote } from './duplicate-note';
import { ImageRefusal, prepareImage, uploadImage } from './image-files';
import { memberOf, type NoteEntity, shownTitle } from './note-entity';

/** Requests at a time for what takes one a note. */
const AT_ONCE = 6;
const TITLE_MAX = 300;

/** Runs `change` on each note, a few at a time; answers those it worked on. */
async function onEach(
  notes: readonly NoteEntity[],
  change: (note: NoteEntity) => Promise<unknown>,
): Promise<NoteEntity[]> {
  const done = new Set<NoteEntity>();
  const waiting = [...notes];
  const worker = async () => {
    for (let note = waiting.shift(); note; note = waiting.shift()) {
      await change(note).then(
        () => done.add(note as NoteEntity),
        () => {},
      );
    }
  };
  await Promise.all(Array.from({ length: Math.min(AT_ONCE, notes.length) }, worker));
  return notes.filter((note) => done.has(note));
}

/** What a place holds that a change replaces, to put it back. */
type Place = Omit<NotePlaceInput, 'ownerId' | 'noteId'>;

const formerPlace = (note: NoteEntity, place: Place): Place => ({
  ...(place.pinned !== undefined && { pinned: note.data.mine.pinned }),
  ...(place.archived !== undefined && { archived: note.data.mine.archived }),
  ...(place.labelIds !== undefined && { labelIds: note.data.mine.labelIds }),
});

const placeAll = (notes: readonly NoteEntity[], place: (note: NoteEntity) => Place) =>
  putPlaces(notes.map((note) => ({ ...memberOf(note), ...place(note) })));

const update = (note: NoteEntity, body: NoteInput) =>
  updateEntity(entityTarget(note), { body }, NoteSchema);

interface Words {
  one: string;
  many: (count: number) => string;
}

/**
 * Everything done to notes from outside their text: at once, said in a toast, and undone by the
 * inverse call. Nothing of it is queued without the network.
 */
export function useNoteActions() {
  const t = useMessages();
  const { appId } = useAppSession();
  const { done } = useUndoable();
  const queryClient = useQueryClient();

  return useMemo(() => {
    const refresh = () => invalidateEntities(queryClient, NOTE_TYPE_ID);
    const offline = () => {
      if (navigator.onLine) return false;
      done({ message: t.notes.offline });
      return true;
    };

    /** The toast after `worked` of `asked` notes changed, with the way back. */
    const report = (
      asked: readonly NoteEntity[],
      worked: readonly NoteEntity[],
      words: Words,
      undo?: (notes: readonly NoteEntity[]) => Promise<unknown>,
    ) => {
      const failed = asked.length - worked.length;
      const message = failed
        ? asked.length === 1
          ? t.notes.notSaved
          : t.toasts.partly(failed, asked.length)
        : asked.length === 1
          ? words.one
          : words.many(asked.length);
      done({
        message,
        ...(undo &&
          worked.length > 0 && {
            undo: async () => {
              await undo(worked);
              await refresh();
            },
          }),
      });
    };

    /** One change a note. */
    const each = async (
      notes: readonly NoteEntity[],
      change: (note: NoteEntity) => Promise<unknown>,
      back: ((note: NoteEntity) => Promise<unknown>) | undefined,
      words: Words,
    ) => {
      if (offline()) return false;
      const worked = await onEach(notes, change);
      await refresh();
      report(notes, worked, words, back && (async (changed) => void (await onEach(changed, back))));
      return worked.length > 0;
    };

    /** Pins, archives and labels: one request for all. */
    const place = async (
      notes: readonly NoteEntity[],
      next: (note: NoteEntity) => Place,
      words: Words,
    ) => {
      if (offline()) return false;
      let worked = notes;
      try {
        await placeAll(notes, next);
      } catch {
        worked = [];
      }
      await refresh();
      report(notes, worked, words, (changed) =>
        placeAll(changed, (note) => formerPlace(note, next(note))),
      );
      return worked.length > 0;
    };

    const pin = (notes: readonly NoteEntity[], pinned: boolean) =>
      place(notes, () => ({ pinned }), {
        one: pinned ? t.toasts.pinned : t.toasts.unpinned,
        many: pinned ? t.toasts.pinnedMany : t.toasts.unpinnedMany,
      });

    const archive = (notes: readonly NoteEntity[], archived: boolean) =>
      place(notes, () => ({ archived }), {
        one: archived ? t.toasts.archived : t.toasts.unarchived,
        many: archived ? t.toasts.archivedMany : t.toasts.unarchivedMany,
      });

    const trash = (notes: readonly NoteEntity[]) =>
      each(
        notes,
        (note) => update(note, { trashed: true }),
        (note) => update(note, { trashed: false }),
        { one: t.toasts.trashed, many: t.toasts.trashedMany },
      );

    const restore = (notes: readonly NoteEntity[]) =>
      each(
        notes,
        (note) => update(note, { trashed: false }),
        (note) => update(note, { trashed: true }),
        { one: t.toasts.restored, many: t.toasts.restoredMany },
      );

    /** For good: asked first, never undone. */
    const deleteForever = (notes: readonly NoteEntity[]) =>
      each(notes, (note) => deleteEntity(entityTarget(note)), undefined, {
        one: t.toasts.deleted,
        many: t.toasts.deletedMany,
      });

    const colour = (notes: readonly NoteEntity[], color: NoteColor | null) =>
      each(
        notes,
        (note) => update(note, { color }),
        (note) => update(note, { color: note.data.color }),
        { one: t.toasts.coloured, many: t.toasts.colouredMany },
      );

    const setCover = async (note: NoteEntity, file: File) => {
      if (offline()) return;
      try {
        const url = entityOperationUrl(entityTarget(note), NOTE_OPERATIONS.images);
        await update(note, { cover: await uploadImage(url, await prepareImage(file)) });
      } catch (error) {
        const { images } = t.editor;
        const words =
          error instanceof ImageRefusal
            ? error.reason === 'type'
              ? images.badType
              : images.tooBig
            : images.failed;
        return done({ message: words(file.name) });
      }
      await refresh();
      done({
        message: t.toasts.coverAdded,
        undo: () => update(note, { cover: note.data.cover?.id ?? null }).then(refresh),
      });
    };

    const removeCover = (note: NoteEntity) =>
      each(
        [note],
        () => update(note, { cover: null }),
        () => update(note, { cover: note.data.cover?.id ?? null }),
        { one: t.toasts.coverRemoved, many: () => t.toasts.coverRemoved },
      );

    /** A change of a list's items; its undo is refused if the text changed since. */
    const changeList = async (
      note: NoteEntity,
      action: Exclude<NoteItemsChange['action'], 'check'>,
    ) => {
      if (offline()) return;
      const call = (operation: string, body: unknown) =>
        callEntityOperationJson(entityTarget(note), operation, NoteTextChangeSchema, { body });
      let undo: { id: string; revision: number } | null;
      try {
        undo = (await call(NOTE_OPERATIONS.items, { action })).undo;
      } catch {
        return done({ message: t.notes.notSaved });
      }
      await refresh();
      const words = {
        'completed-last': t.toasts.completedLast,
        'uncheck-all': t.toasts.unchecked,
        'remove-completed': t.toasts.removedCompleted,
      };
      done({
        message: words[action],
        ...(undo && {
          undo: async () => {
            try {
              await call(NOTE_OPERATIONS.restoreVersion, undo);
            } catch (error) {
              if (!(error instanceof ApiError && error.status === 409)) throw error;
              done({ message: t.toasts.changedSince });
            }
            await refresh();
          },
        }),
      });
    };

    /** A copy of one's own, unpinned, under the same labels. */
    const duplicate = async (note: NoteEntity) => {
      if (offline()) return;
      try {
        const copy = await duplicateNote(note, {
          title: t.toasts.copyTitle(shownTitle(note, t.notes.untitled)).slice(0, TITLE_MAX),
          create: async (body) =>
            (await createEntity({ type: NOTE_TYPE_ID, providerId: appId, body }, NoteSchema))
              .entity,
          update,
        });
        const { labelIds } = note.data.mine;
        if (labelIds.length > 0) await putPlaces([{ ...memberOf(copy.note), labelIds }]);
        await refresh();
        done({
          message: copy.complete ? t.toasts.duplicated : t.toasts.duplicatedPartly,
          undo: () => update(copy.note, { trashed: true }).then(refresh),
        });
      } catch {
        await refresh();
        done({ message: t.notes.notSaved });
      }
    };

    return {
      pin,
      archive,
      place,
      trash,
      restore,
      deleteForever,
      colour,
      setCover,
      removeCover,
      changeList,
      duplicate,
    };
  }, [t, appId, done, queryClient]);
}

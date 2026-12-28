import type { CoreChangesClient } from '@ismou-workspace/app-server';
import { NOTE_TYPE_ID, type NoteMine } from '@ismou-workspace/notes-contracts';
import {
  LABELS_MAX,
  type Label,
  type LabelFields,
  NOTES_TOPICS,
  type NoteMember,
  type NotePlaceInput,
} from '@ismou-workspace/notes-contracts/api';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import type { NotesDatabase } from '../../database/notes-database';
import { labels, notePlaceLabels, notePlaces } from './organization.entity';

const labelNotFound = () => new HTTPException(404, { message: 'Label not found.' });

/** A note arranged nowhere. */
const UNPLACED: NoteMine = { pinned: false, archived: false, labelIds: [] };

/** How a note is named among others. */
export const memberKey = ({ ownerId, noteId }: NoteMember) => `${ownerId}/${noteId}`;

export interface OrganizationServiceOptions {
  database: NotesDatabase;
  /**
   * Reports to the core what the arrangement changes: the account's labels (the `labels` topic),
   * and the notes it arranged, which its devices read again (fire and forget).
   */
  changes?: Pick<CoreChangesClient, 'topic' | 'entity'>;
}

/**
 * How each account arranges notes: its labels, and the notes it pinned, archived or labelled.
 * Each account's own: arranging a shared note changes nothing for the others.
 */
export function createOrganizationService({ database, changes }: OrganizationServiceOptions) {
  const labelsChanged = (accountId: string) => void changes?.topic(accountId, NOTES_TOPICS.labels);

  const arranged = (members: readonly NoteMember[]) => {
    for (const { ownerId, noteId } of members) {
      void changes?.entity({ type: NOTE_TYPE_ID, ownerId, id: noteId, change: 'updated' });
    }
  };

  const toLabel = ({ id, name, color }: typeof labels.$inferSelect): Label => ({ id, name, color });

  const rowsOf = (accountId: string) =>
    database
      .select()
      .from(labels)
      .where(eq(labels.accountId, accountId))
      .orderBy(asc(labels.name))
      .all();

  /** Where the account keeps each of these notes. */
  function mineOf(accountId: string, members: readonly NoteMember[]): Map<string, NoteMine> {
    const mine = new Map(members.map((member) => [memberKey(member), structuredClone(UNPLACED)]));
    if (members.length === 0) return mine;
    const noteIds = members.map(({ noteId }) => noteId);
    for (const row of database
      .select()
      .from(notePlaces)
      .where(and(eq(notePlaces.accountId, accountId), inArray(notePlaces.noteId, noteIds)))
      .all()) {
      const place = mine.get(memberKey(row));
      if (place) Object.assign(place, { pinned: row.pinned, archived: row.archived });
    }
    for (const row of database
      .select({
        ownerId: notePlaceLabels.ownerId,
        noteId: notePlaceLabels.noteId,
        labelId: labels.id,
      })
      .from(notePlaceLabels)
      .innerJoin(labels, eq(labels.id, notePlaceLabels.labelId))
      .where(and(eq(labels.accountId, accountId), inArray(notePlaceLabels.noteId, noteIds)))
      .orderBy(asc(labels.name))
      .all()) {
      mine.get(memberKey(row))?.labelIds.push(row.labelId);
    }
    return mine;
  }

  const mine = (accountId: string, member: NoteMember): NoteMine =>
    mineOf(accountId, [member]).get(memberKey(member)) ?? structuredClone(UNPLACED);

  /** Pins, archives or labels notes for the account, all or none: what a place leaves out stays. */
  function setPlaces(accountId: string, places: readonly NotePlaceInput[]): void {
    const own = new Set(rowsOf(accountId).map(({ id }) => id));
    if (places.some((place) => place.labelIds?.some((id) => !own.has(id)))) throw labelNotFound();
    database.transaction((transaction) => {
      for (const { ownerId, noteId, ...input } of places) {
        const member = { ownerId, noteId };
        const current = mine(accountId, member);
        const pinned = input.pinned ?? current.pinned;
        const archived = input.archived ?? current.archived;
        if (pinned || archived) {
          transaction
            .insert(notePlaces)
            .values({ accountId, ...member, pinned, archived })
            .onConflictDoUpdate({
              target: [notePlaces.accountId, notePlaces.ownerId, notePlaces.noteId],
              set: { pinned, archived },
            })
            .run();
        } else {
          transaction
            .delete(notePlaces)
            .where(
              and(
                eq(notePlaces.accountId, accountId),
                eq(notePlaces.ownerId, ownerId),
                eq(notePlaces.noteId, noteId),
              ),
            )
            .run();
        }
        if (input.labelIds && own.size) {
          transaction
            .delete(notePlaceLabels)
            .where(
              and(
                inArray(notePlaceLabels.labelId, [...own]),
                eq(notePlaceLabels.ownerId, ownerId),
                eq(notePlaceLabels.noteId, noteId),
              ),
            )
            .run();
          for (const labelId of new Set(input.labelIds)) {
            transaction
              .insert(notePlaceLabels)
              .values({ labelId, ...member })
              .run();
          }
        }
      }
    });
    arranged(places);
  }

  return {
    labels: (accountId: string): Label[] => rowsOf(accountId).map(toLabel),

    mineOf,
    mine,
    setPlaces,

    /** A label, and the notes that get it at once. */
    createLabel(accountId: string, { notes = [], ...fields }: LabelFields): Label {
      if (rowsOf(accountId).length >= LABELS_MAX) {
        throw new HTTPException(409, { message: `An account has at most ${LABELS_MAX} labels.` });
      }
      const row = database.transaction((transaction) => {
        const label = transaction
          .insert(labels)
          .values({ ...fields, accountId, createdAt: new Date() })
          .returning()
          .get();
        for (const member of new Map(notes.map((note) => [memberKey(note), note])).values()) {
          transaction
            .insert(notePlaceLabels)
            .values({ labelId: label.id, ...member })
            .run();
        }
        return label;
      });
      labelsChanged(accountId);
      arranged(notes);
      return toLabel(row);
    },

    updateLabel(accountId: string, labelId: string, { name, color }: LabelFields): Label {
      const row = database
        .update(labels)
        .set({ name, color })
        .where(and(eq(labels.accountId, accountId), eq(labels.id, labelId)))
        .returning()
        .get();
      if (!row) throw labelNotFound();
      labelsChanged(accountId);
      return toLabel(row);
    },

    /** Its notes lose it, and stay: answered, for the deletion to be undone. */
    deleteLabel(accountId: string, labelId: string): NoteMember[] {
      const found = and(eq(labels.accountId, accountId), eq(labels.id, labelId));
      if (!database.select().from(labels).where(found).get()) throw labelNotFound();
      const members = database
        .select({ ownerId: notePlaceLabels.ownerId, noteId: notePlaceLabels.noteId })
        .from(notePlaceLabels)
        .where(eq(notePlaceLabels.labelId, labelId))
        .all();
      database.delete(labels).where(found).run();
      labelsChanged(accountId);
      arranged(members);
      return members;
    },

    /** The note is gone: nobody keeps it anywhere any more. */
    forgetNote({ ownerId, noteId }: NoteMember): void {
      database
        .delete(notePlaces)
        .where(and(eq(notePlaces.ownerId, ownerId), eq(notePlaces.noteId, noteId)))
        .run();
      database
        .delete(notePlaceLabels)
        .where(and(eq(notePlaceLabels.ownerId, ownerId), eq(notePlaceLabels.noteId, noteId)))
        .run();
    },

    /** The account is gone: its labels and places too. */
    deleteForAccount(accountId: string): void {
      database.delete(labels).where(eq(labels.accountId, accountId)).run();
      database.delete(notePlaces).where(eq(notePlaces.accountId, accountId)).run();
    },
  };
}

export type OrganizationService = ReturnType<typeof createOrganizationService>;

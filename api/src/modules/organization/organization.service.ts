import type { CoreChangesClient } from '@ismou-workspace/app-server';
import {
  type Label,
  type LabelFields,
  NOTES_TOPICS,
  type NoteMember,
  type NoteOrganization,
  type NotePlace,
  type NotePlaceInput,
} from '@ismou-workspace/notes-contracts/api';
import { and, asc, eq, inArray } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import type { NotesDatabase } from '../../database/notes-database';
import { labels, notePlaceLabels, notePlaces } from './organization.entity';

const labelNotFound = () => new HTTPException(404, { message: 'Label not found.' });

/** Labels an account may have. */
export const LABELS_MAX = 200;

export interface OrganizationServiceOptions {
  database: NotesDatabase;
  /**
   * Reports to the core whose arrangement changed (the `organization` topic), for live updates
   * (fire and forget).
   */
  changes?: Pick<CoreChangesClient, 'topic'>;
}

/**
 * How each account arranges notes: its labels, and the notes it pinned, archived or labelled.
 * Each account's own: arranging a shared note changes nothing for the others.
 */
export function createOrganizationService({ database, changes }: OrganizationServiceOptions) {
  /** The account's arrangement changed: its pages read it again. */
  const changed = (accountId: string) => void changes?.topic(accountId, NOTES_TOPICS.organization);

  const toLabel = ({ id, name, color }: typeof labels.$inferSelect): Label => ({ id, name, color });

  function labelIdsOf(accountId: string): Set<string> {
    return new Set(
      database
        .select({ id: labels.id })
        .from(labels)
        .where(eq(labels.accountId, accountId))
        .all()
        .map(({ id }) => id),
    );
  }

  function placeOf(accountId: string, { ownerId, noteId }: NoteMember): NotePlace {
    const row = database
      .select()
      .from(notePlaces)
      .where(
        and(
          eq(notePlaces.accountId, accountId),
          eq(notePlaces.ownerId, ownerId),
          eq(notePlaces.noteId, noteId),
        ),
      )
      .get();
    const own = [...labelIdsOf(accountId)];
    const labelIds = own.length
      ? database
          .select({ labelId: notePlaceLabels.labelId })
          .from(notePlaceLabels)
          .where(
            and(
              inArray(notePlaceLabels.labelId, own),
              eq(notePlaceLabels.ownerId, ownerId),
              eq(notePlaceLabels.noteId, noteId),
            ),
          )
          .all()
          .map(({ labelId }) => labelId)
      : [];
    return {
      ownerId,
      noteId,
      pinned: row?.pinned ?? false,
      archived: row?.archived ?? false,
      labelIds,
    };
  }

  return {
    organization(accountId: string): NoteOrganization {
      const accountLabels = database
        .select()
        .from(labels)
        .where(eq(labels.accountId, accountId))
        .orderBy(asc(labels.name))
        .all();
      const labelIds = accountLabels.map(({ id }) => id);
      const places = new Map<string, NotePlace>();
      const key = (ownerId: string, noteId: string) => `${ownerId}/${noteId}`;
      for (const row of database
        .select()
        .from(notePlaces)
        .where(eq(notePlaces.accountId, accountId))
        .all()) {
        places.set(key(row.ownerId, row.noteId), {
          ownerId: row.ownerId,
          noteId: row.noteId,
          pinned: row.pinned,
          archived: row.archived,
          labelIds: [],
        });
      }
      if (labelIds.length) {
        for (const row of database
          .select()
          .from(notePlaceLabels)
          .where(inArray(notePlaceLabels.labelId, labelIds))
          .all()) {
          const place = places.get(key(row.ownerId, row.noteId)) ?? {
            ownerId: row.ownerId,
            noteId: row.noteId,
            pinned: false,
            archived: false,
            labelIds: [],
          };
          place.labelIds.push(row.labelId);
          places.set(key(row.ownerId, row.noteId), place);
        }
      }
      return { labels: accountLabels.map(toLabel), places: [...places.values()] };
    },

    createLabel(accountId: string, fields: LabelFields): Label {
      if (labelIdsOf(accountId).size >= LABELS_MAX) {
        throw new HTTPException(409, { message: `An account has at most ${LABELS_MAX} labels.` });
      }
      const row = database
        .insert(labels)
        .values({ ...fields, accountId, createdAt: new Date() })
        .returning()
        .get();
      changed(accountId);
      return toLabel(row);
    },

    updateLabel(accountId: string, labelId: string, fields: LabelFields): Label {
      const row = database
        .update(labels)
        .set(fields)
        .where(and(eq(labels.accountId, accountId), eq(labels.id, labelId)))
        .returning()
        .get();
      if (!row) throw labelNotFound();
      changed(accountId);
      return toLabel(row);
    },

    /** Its notes lose it; they stay. */
    deleteLabel(accountId: string, labelId: string): void {
      const row = database
        .delete(labels)
        .where(and(eq(labels.accountId, accountId), eq(labels.id, labelId)))
        .returning({ id: labels.id })
        .get();
      if (!row) throw labelNotFound();
      changed(accountId);
    },

    /** Pins, archives or labels a note for the account: what the input leaves out stays. */
    setPlace(accountId: string, input: NotePlaceInput): NotePlace {
      const member = { ownerId: input.ownerId, noteId: input.noteId };
      const current = placeOf(accountId, member);
      const own = labelIdsOf(accountId);
      const unknown = input.labelIds?.find((id) => !own.has(id));
      if (unknown) throw labelNotFound();
      const next: NotePlace = {
        ...member,
        pinned: input.pinned ?? current.pinned,
        archived: input.archived ?? current.archived,
        labelIds: input.labelIds ? [...new Set(input.labelIds)] : current.labelIds,
      };
      database.transaction((transaction) => {
        const where = and(
          eq(notePlaces.accountId, accountId),
          eq(notePlaces.ownerId, member.ownerId),
          eq(notePlaces.noteId, member.noteId),
        );
        if (next.pinned || next.archived) {
          transaction
            .insert(notePlaces)
            .values({ accountId, ...member, pinned: next.pinned, archived: next.archived })
            .onConflictDoUpdate({
              target: [notePlaces.accountId, notePlaces.ownerId, notePlaces.noteId],
              set: { pinned: next.pinned, archived: next.archived },
            })
            .run();
        } else {
          transaction.delete(notePlaces).where(where).run();
        }
        if (input.labelIds && own.size) {
          transaction
            .delete(notePlaceLabels)
            .where(
              and(
                inArray(notePlaceLabels.labelId, [...own]),
                eq(notePlaceLabels.ownerId, member.ownerId),
                eq(notePlaceLabels.noteId, member.noteId),
              ),
            )
            .run();
          for (const labelId of next.labelIds) {
            transaction
              .insert(notePlaceLabels)
              .values({ labelId, ...member })
              .run();
          }
        }
      });
      changed(accountId);
      return next;
    },

    /** The note is gone: nobody keeps it anywhere any more. */
    forgetNote({ ownerId, noteId }: NoteMember): void {
      const placed = database
        .delete(notePlaces)
        .where(and(eq(notePlaces.ownerId, ownerId), eq(notePlaces.noteId, noteId)))
        .returning({ accountId: notePlaces.accountId })
        .all();
      const labelled = database
        .delete(notePlaceLabels)
        .where(and(eq(notePlaceLabels.ownerId, ownerId), eq(notePlaceLabels.noteId, noteId)))
        .returning({ labelId: notePlaceLabels.labelId })
        .all();
      const labelOwners = labelled.length
        ? database
            .select({ accountId: labels.accountId })
            .from(labels)
            .where(
              inArray(
                labels.id,
                labelled.map(({ labelId }) => labelId),
              ),
            )
            .all()
        : [];
      const accounts = new Set([...placed, ...labelOwners].map(({ accountId }) => accountId));
      for (const accountId of accounts) changed(accountId);
    },

    /** The account is gone: its labels and places too. */
    deleteForAccount(accountId: string): void {
      database.delete(labels).where(eq(labels.accountId, accountId)).run();
      database.delete(notePlaces).where(eq(notePlaces.accountId, accountId)).run();
    },
  };
}

export type OrganizationService = ReturnType<typeof createOrganizationService>;

import { EntityPointerSchema, type LiveTopic } from '@ismou-workspace/contracts';
import { z } from 'zod';
import { NoteColorSchema, NoteKindSchema } from '../note-values.ts';

/*
 * The notes app's own API, for its web client: labels, how each account arranges notes (pinned,
 * archived, labelled), its preferences, the trash, and the live editing of a note. Notes
 * themselves go through the core (`notes.note`), their `mine` saying how the account keeps them.
 */

export const NOTES_API_PATHS = {
  /** GET → `LabelList`; POST `LabelInput` → 201 `Label`. */
  labels: '/api/labels',
  /** PATCH `LabelInput` (without `notes`) → `Label`; DELETE → `LabelDeletion`. */
  label: '/api/labels/:labelId',
  /** PUT `NotePlacesInput` → 204. */
  places: '/api/places',
  /** GET → `NotePreferences`; PATCH `NoteDisplayInput` → `NotePreferences`. */
  preferences: '/api/preferences',
  /** DELETE → `TrashEmptied`: the account's own notes in the trash, for good. */
  trash: '/api/trash',
  /**
   * GET, a WebSocket: the live editing of a note (Hocuspocus' protocol), its document named by
   * `collaborationDocumentName`, its token a `CollaborationToken` as JSON.
   */
  collaboration: '/api/collaboration',
} as const;

/**
 * The topics of the app's own data (live updates): its server reports them when that data
 * changes, and they root the query keys of that data in its web client.
 */
export const NOTES_TOPICS = {
  labels: 'labels',
  preferences: 'note-preferences',
} as const satisfies Record<string, LiveTopic>;

/** The web client's page of one note. */
export const NOTE_PAGE_PATH = '/notes/:ownerId/:noteId';

export const LABEL_NAME_MAX = 60;
/** Most labels of an account. */
export const LABELS_MAX = 200;
/** Most labels of one note. */
export const NOTE_LABELS_MAX = 100;
/** Most notes one change of places holds. */
export const PLACES_BATCH_MAX = 200;

/** A note of this app, of any owner. */
export const NoteMemberSchema = z.object({
  ownerId: z.string().min(1),
  noteId: z.string().min(1).max(300),
});

export type NoteMember = z.infer<typeof NoteMemberSchema>;

export const LabelColorSchema = NoteColorSchema;
export type LabelColor = z.infer<typeof LabelColorSchema>;

/** A label of the notes app: a name and a colour. Each account's own, never shared. */
export const LabelSchema = z.object({
  id: z.uuidv4(),
  name: z.string(),
  color: LabelColorSchema,
});

export type Label = z.infer<typeof LabelSchema>;

export const LabelListSchema = z.object({ labels: z.array(LabelSchema) });

export type LabelList = z.infer<typeof LabelListSchema>;

export const LabelInputSchema = z.object({
  name: z.string().trim().min(1).max(LABEL_NAME_MAX),
  color: LabelColorSchema,
  /** Creation: the notes that get it at once (filing, or undoing a deletion). */
  notes: z.array(NoteMemberSchema).max(10_000).optional(),
});

export type LabelInput = z.input<typeof LabelInputSchema>;
export type LabelFields = z.output<typeof LabelInputSchema>;

/** What undoing the deletion of a label sends back. */
export const LabelDeletionSchema = z.object({ notes: z.array(NoteMemberSchema) });

export type LabelDeletion = z.infer<typeof LabelDeletionSchema>;

/**
 * Where an account keeps one note: pinned first, archived out of the way, under labels. Its own
 * arrangement: the people the note is shared with arrange it their way. What it holds changes,
 * the rest stays.
 */
export const NotePlaceInputSchema = NoteMemberSchema.extend({
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
  labelIds: z.array(z.uuidv4()).max(NOTE_LABELS_MAX).optional(),
});

export type NotePlaceInput = z.input<typeof NotePlaceInputSchema>;

export const NotePlacesInputSchema = z.object({
  places: z.array(NotePlaceInputSchema).min(1).max(PLACES_BATCH_MAX),
});

export type NotePlacesInput = z.input<typeof NotePlacesInputSchema>;

export const NotePreferencesSchema = z.object({
  newNoteKind: NoteKindSchema,
  offline: z.boolean(),
  spellcheck: z.boolean(),
  layout: z.enum(['grid', 'list']),
  sort: z.enum(['recent', 'title']),
});

export type NotePreferences = z.infer<typeof NotePreferencesSchema>;

/** Display's choices only: the rest is changed in Settings. */
export const NoteDisplayInputSchema = NotePreferencesSchema.pick({
  layout: true,
  sort: true,
}).partial();

export type NoteDisplayInput = z.input<typeof NoteDisplayInputSchema>;

export const TrashEmptiedSchema = z.object({ deleted: z.int().min(0) });

export type TrashEmptied = z.infer<typeof TrashEmptiedSchema>;

// Collaboration --------------------------------------------------------------------------------

/** The shared type of a note's live document holding its text (Tiptap's default). */
export const COLLABORATION_FIELD = 'default';

/** The document of one note, in the collaboration protocol. */
export function collaborationDocumentName({ ownerId, noteId }: NoteMember): string {
  return `${ownerId}/${noteId}`;
}

export function parseCollaborationDocumentName(name: string): NoteMember | undefined {
  const separator = name.indexOf('/');
  const parsed = NoteMemberSchema.safeParse({
    ownerId: name.slice(0, separator),
    noteId: name.slice(separator + 1),
  });
  return separator > 0 && parsed.success ? parsed.data : undefined;
}

/** How the editor reaches the note: through a share (`via`), or as its owner (`null`). */
export const CollaborationTokenSchema = z.object({ via: EntityPointerSchema.nullable() });
export type CollaborationToken = z.infer<typeof CollaborationTokenSchema>;

/**
 * Why the collaboration server refuses or ends an editor's connection to a note: the reason of
 * its refusal (`onAuthenticationFailed`) or of its closing.
 */
export const COLLABORATION_REFUSALS = {
  /** The session ended: sign in again. */
  unauthorized: 'unauthorized',
  /** The note isn't, or no longer is, reachable by the account. */
  forbidden: 'forbidden',
  /** The note is gone. */
  notFound: 'not-found',
} as const;

export type CollaborationRefusal =
  (typeof COLLABORATION_REFUSALS)[keyof typeof COLLABORATION_REFUSALS];

/** A stateless message of the server: the editor may now write, or no longer. */
export const CollaborationAccessMessageSchema = z.object({
  type: z.literal('access'),
  writable: z.boolean(),
});

export type CollaborationAccessMessage = z.infer<typeof CollaborationAccessMessageSchema>;

/**
 * Awareness of each editor (Yjs awareness `user` field): who it is, and the colour of its caret.
 */
export const CollaboratorSchema = z.object({
  id: z.string(),
  name: z.string(),
  color: NoteColorSchema,
  imageUrl: z.string().optional(),
});

export type Collaborator = z.infer<typeof CollaboratorSchema>;

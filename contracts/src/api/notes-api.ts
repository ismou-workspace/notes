import { EntityPointerSchema, type LiveTopic } from '@ismou-workspace/contracts';
import { z } from 'zod';
import { NoteColorSchema } from '../note.type.ts';

/*
 * The notes app's own API, for its web client: how each account arranges notes (pinned,
 * archived, labelled) and the live editing of a note. Notes themselves go through the core
 * (`notes.note`).
 */

export const NOTES_API_PATHS = {
  /** GET → `NoteOrganization`: the account's labels and its notes' places. */
  organization: '/api/organization',
  /** POST `LabelInput` → `Label`. */
  labels: '/api/labels',
  /** PATCH `LabelInput` → `Label`; DELETE → 204. */
  label: '/api/labels/:labelId',
  /** PUT `NotePlaceInput` → `NotePlace`: pinned, archived, labels of one note. */
  place: '/api/places',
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
  /** An account's labels and its notes' places (`NoteOrganization`). */
  organization: 'organization',
} as const satisfies Record<string, LiveTopic>;

/** The web client's page of one note. */
export const NOTE_PAGE_PATH = '/notes/:ownerId/:noteId';

/** The colours a label can take: the palette of the design system. */
export const LabelColorSchema = NoteColorSchema;
export type LabelColor = z.infer<typeof LabelColorSchema>;

/** A label of the notes app: a name and a colour. Each account's own, never shared. */
export const LabelSchema = z.object({
  id: z.uuidv4(),
  name: z.string(),
  color: LabelColorSchema,
});

export type Label = z.infer<typeof LabelSchema>;

export const LabelInputSchema = z.object({
  name: z.string().trim().min(1).max(60),
  color: LabelColorSchema,
});

export type LabelInput = z.input<typeof LabelInputSchema>;
export type LabelFields = z.output<typeof LabelInputSchema>;

/** A note of this app, of any owner. */
export const NoteMemberSchema = z.object({
  ownerId: z.string().min(1),
  noteId: z.string().min(1).max(300),
});

export type NoteMember = z.infer<typeof NoteMemberSchema>;

/**
 * Where an account keeps one note: pinned first, archived out of the way, under labels. Its own
 * arrangement: the people the note is shared with arrange it their way.
 */
export const NotePlaceSchema = NoteMemberSchema.extend({
  pinned: z.boolean(),
  archived: z.boolean(),
  labelIds: z.array(z.uuidv4()),
});

export type NotePlace = z.infer<typeof NotePlaceSchema>;

/** PUT on a note's place: what it holds changes, the rest stays. */
export const NotePlaceInputSchema = NoteMemberSchema.extend({
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
  labelIds: z.array(z.uuidv4()).max(100).optional(),
});

export type NotePlaceInput = z.input<typeof NotePlaceInputSchema>;

export const NoteOrganizationSchema = z.object({
  labels: z.array(LabelSchema),
  /** The notes the account arranged; any other note is neither pinned, archived nor labelled. */
  places: z.array(NotePlaceSchema),
});

export type NoteOrganization = z.infer<typeof NoteOrganizationSchema>;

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
  color: z.string(),
  imageUrl: z.string().optional(),
});

export type Collaborator = z.infer<typeof CollaboratorSchema>;

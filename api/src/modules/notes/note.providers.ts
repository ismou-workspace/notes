import type {
  ProviderCall,
  ProviderInput,
  Providers,
  TypeProvider,
} from '@ismou-workspace/app-server';
import {
  appEndpoint,
  CORE_API_PATHS,
  ENTITY_PARAMS,
  fillPath,
  formatPointer,
  type ProviderEntity,
} from '@ismou-workspace/contracts';
import {
  NOTE_IMAGE_MAX_BYTES,
  NOTE_OPERATIONS,
  NOTE_TYPE_ID,
  type NoteContent,
  NoteInputSchema,
  NoteItemsChangeSchema,
  NoteListParamsSchema,
  type NoteTextChange,
  type NoteVersion,
  type NoteVersionList,
  NoteVersionRestoreSchema,
} from '@ismou-workspace/notes-contracts';
import { NOTE_PAGE_PATH } from '@ismou-workspace/notes-contracts/api';
import { noteFileName } from '@ismou-workspace/notes-contracts/editor';
import { uploadTooLarge } from '@ismou-workspace/server-kit';
import { HTTPException } from 'hono/http-exception';
import type { z } from 'zod';
import { memberKey, type OrganizationService } from '../organization/organization.service';
import type { NoteRecord } from './note.repository';
import type { NoteService } from './note.service';
import { createNoteTools } from './note.tools';

/** Room for the multipart envelope around the image (boundaries, part headers). */
const MULTIPART_OVERHEAD_BYTES = 64 * 1024;
const IMAGE_TOO_LARGE = `An image must not exceed ${NOTE_IMAGE_MAX_BYTES / (1024 * 1024)} MB.`;

export interface NoteProvidersOptions {
  /** The notes app's manifest id: its notes' provider. */
  appId: string;
  /** The notes app's public URL: each note's page is there. */
  appUrl: string;
  /** The core's public origin: where a note's Markdown points its images. */
  coreUrl: string;
  /** The notes, once the app serves requests: the platform needs its providers first. */
  noteService: () => NoteService;
  /** Where each account keeps notes, under the same condition. */
  organizationService: () => OrganizationService;
}

/** What a consumer sent, validated with the type package's schema: a 400 saying what is wrong. */
function parseOrRefuse<Schema extends z.ZodType>(schema: Schema, value: unknown): z.output<Schema> {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const message = parsed.error.issues
    .map((issue) =>
      issue.path.length ? `${issue.path.join('.')}: ${issue.message}` : issue.message,
    )
    .join('; ');
  throw new HTTPException(400, { message });
}

const parseInput = async (input: ProviderInput) =>
  parseOrRefuse(NoteInputSchema, await input.json());

function requireMethod(request: Request, method: string): void {
  if (request.method !== method) {
    throw new HTTPException(405, { message: `This operation takes ${method}.` });
  }
}

async function jsonOf(request: Request): Promise<unknown> {
  return request.json().catch(() => {
    throw new HTTPException(400, { message: 'Expected a JSON body.' });
  });
}

/** The `id` a query names (`image?id=`, `version?id=`). */
function idParameter(request: Request): string {
  const id = new URL(request.url).searchParams.get('id');
  if (!id) throw new HTTPException(400, { message: 'Expected `?id=`.' });
  return id;
}

/** The image of an `images` operation: one file of at most `NOTE_IMAGE_MAX_BYTES`. */
async function imageOf(request: Request): Promise<File> {
  const length = Number(request.headers.get('content-length'));
  if (length > NOTE_IMAGE_MAX_BYTES + MULTIPART_OVERHEAD_BYTES) {
    throw uploadTooLarge(NOTE_IMAGE_MAX_BYTES, IMAGE_TOO_LARGE);
  }
  const form = await request.formData().catch(() => {
    throw new HTTPException(400, { message: 'Expected a form with the image as `file`.' });
  });
  const file = form.get('file');
  if (!(file instanceof File)) {
    throw new HTTPException(400, { message: 'Expected a form with the image as `file`.' });
  }
  if (file.size > NOTE_IMAGE_MAX_BYTES) throw uploadTooLarge(NOTE_IMAGE_MAX_BYTES, IMAGE_TOO_LARGE);
  return file;
}

/**
 * The notes app's notes, provided as `notes.note` to every consumer (its own web client
 * included, through the core): each call answers for its owner only, and `within` a shared note,
 * for that note only. The acting account and app are the creators.
 */
export function createNoteProviders({
  appId,
  appUrl,
  coreUrl,
  noteService: service,
  organizationService,
}: NoteProvidersOptions): Providers {
  /** Notes as the account acting sees them: each with where it keeps it. */
  const toEntities = (actorId: string, records: NoteRecord[]): ProviderEntity[] => {
    const members = records.map(({ ownerId, id }) => ({ ownerId, noteId: id }));
    const mine = organizationService().mineOf(actorId, members);
    return records.map((note) => ({
      id: note.id,
      parentId: null,
      url: appEndpoint(
        appUrl,
        fillPath(NOTE_PAGE_PATH, { ownerId: note.ownerId, noteId: note.id }),
      ),
      createdAt: note.createdAt,
      updatedAt: note.updatedAt,
      data: {
        ...note.data,
        mine: mine.get(memberKey({ ownerId: note.ownerId, noteId: note.id })),
      },
    }));
  };
  const toEntity = (actorId: string, note: NoteRecord) =>
    toEntities(actorId, [note])[0] as ProviderEntity;

  /** A shared note's call never leaves it. */
  function reach({ within }: ProviderCall, noteId: string): void {
    if (within && (within.type !== NOTE_TYPE_ID || within.id !== noteId)) {
      throw new HTTPException(404, { message: 'Note not found.' });
    }
  }

  /** Where the core serves one of the note's images, for whoever reads its Markdown. */
  const imageUrl =
    ({ ownerId, within }: ProviderCall, noteId: string) =>
    (imageId: string) => {
      const url = new URL(
        fillPath(CORE_API_PATHS.entityOperation, {
          type: NOTE_TYPE_ID,
          providerId: appId,
          ownerId,
          entityId: noteId,
          operation: NOTE_OPERATIONS.image,
        }),
        coreUrl,
      );
      url.searchParams.set('id', imageId);
      if (within) url.searchParams.set(ENTITY_PARAMS.via, formatPointer(within));
      return url.toString();
    };

  const provider: TypeProvider = {
    tools: createNoteTools({ service, organization: organizationService, entity: toEntity }),

    async list(call, params) {
      const { search, trashed, kind, limit } = parseOrRefuse(NoteListParamsSchema, params);
      if (call.within && call.within.type !== NOTE_TYPE_ID) return [];
      const records = service().list(call.ownerId, {
        search: search || undefined,
        trashed: trashed === 'true',
        kind,
        limit,
        noteId: call.within?.id,
      });
      return toEntities(call.actorId, records);
    },

    async read(call, noteId) {
      reach(call, noteId);
      return toEntity(call.actorId, service().get(call.ownerId, noteId));
    },

    async create({ ownerId, actorId, appId: through }, _parentId, input) {
      const fields = await parseInput(input);
      const creator = { accountId: actorId, appId: through };
      return toEntity(actorId, service().create(ownerId, creator, fields));
    },

    async update(call, noteId, { input }) {
      reach(call, noteId);
      // A note has no parent: there is nothing to move it to.
      if (!input) return toEntity(call.actorId, service().get(call.ownerId, noteId));
      const fields = await parseInput(input);
      const note = await service().update(call.ownerId, noteId, call.actorId, fields);
      return toEntity(call.actorId, note);
    },

    async delete(call, noteId) {
      reach(call, noteId);
      await service().delete(call.ownerId, noteId, call.actorId);
    },

    operations: {
      async [NOTE_OPERATIONS.markdown](call, noteId, request) {
        requireMethod(request, 'GET');
        reach(call, noteId);
        const { title, text } = service().markdown(call.ownerId, noteId, imageUrl(call, noteId));
        const name = noteFileName(title, 'Note');
        return new Response(text, {
          headers: {
            'Content-Type': 'text/markdown; charset=utf-8',
            'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(name)}`,
            'Cache-Control': 'no-store',
          },
        });
      },

      async [NOTE_OPERATIONS.content](call, noteId, request) {
        requireMethod(request, 'GET');
        reach(call, noteId);
        return Response.json(service().content(call.ownerId, noteId) satisfies NoteContent);
      },

      async [NOTE_OPERATIONS.images](call, noteId, request) {
        requireMethod(request, 'POST');
        reach(call, noteId);
        const image = await service().addImage(call.ownerId, noteId, await imageOf(request));
        return Response.json(image, { status: 201 });
      },

      async [NOTE_OPERATIONS.image](call, noteId, request) {
        requireMethod(request, 'GET');
        reach(call, noteId);
        return service().image(call.ownerId, noteId, idParameter(request));
      },

      async [NOTE_OPERATIONS.versions](call, noteId, request) {
        requireMethod(request, 'GET');
        reach(call, noteId);
        const versions = service().versions(call.ownerId, noteId);
        return Response.json({ versions } satisfies NoteVersionList);
      },

      async [NOTE_OPERATIONS.version](call, noteId, request) {
        requireMethod(request, 'GET');
        reach(call, noteId);
        const version = service().version(call.ownerId, noteId, idParameter(request));
        return Response.json(version satisfies NoteVersion);
      },

      async [NOTE_OPERATIONS.restoreVersion](call, noteId, request) {
        requireMethod(request, 'POST');
        reach(call, noteId);
        const { id, revision } = parseOrRefuse(NoteVersionRestoreSchema, await jsonOf(request));
        const change = await service().restoreVersion(
          call.ownerId,
          noteId,
          id,
          call.actorId,
          revision,
        );
        return Response.json(change satisfies NoteTextChange);
      },

      async [NOTE_OPERATIONS.items](call, noteId, request) {
        requireMethod(request, 'POST');
        reach(call, noteId);
        const change = parseOrRefuse(NoteItemsChangeSchema, await jsonOf(request));
        const answer = await service().changeItems(call.ownerId, noteId, call.actorId, change);
        return Response.json(answer satisfies NoteTextChange);
      },
    },
  };

  return { [NOTE_TYPE_ID]: provider };
}

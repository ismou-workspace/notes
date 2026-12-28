import {
  callEntityOperationJson,
  entityOperationUrl,
  entityTarget,
} from '@ismou-workspace/app-react';
import {
  NOTE_OPERATIONS,
  type NoteContent,
  NoteContentSchema,
  type NoteInput,
} from '@ismou-workspace/notes-contracts';
import {
  attachmentIdOf,
  attachmentSource,
  imageIdsOf,
  withTitle,
} from '@ismou-workspace/notes-contracts/editor';
import { uploadImage } from './image-files';
import { type NoteEntity, noteImageUrl } from './note-entity';

interface Block {
  type?: string;
  attrs?: Record<string, unknown>;
  content?: Block[];
}

/** The note's text with the images `copies` names, by their id in the note; the others left out. */
function withImages(content: NoteContent, copies: ReadonlyMap<string, string>): NoteContent {
  const place = (blocks: readonly Block[]): Block[] =>
    blocks.flatMap((block) => {
      if (block.type === 'image') {
        const copy = copies.get(attachmentIdOf(block.attrs?.src) ?? '');
        return copy ? [{ ...block, attrs: { ...block.attrs, src: attachmentSource(copy) } }] : [];
      }
      if (!block.content) return [block];
      const inside = place(block.content);
      // A quote or a list item that only held an image keeps an empty line.
      const emptied = inside.length === 0 && block.content.length > 0;
      return [{ ...block, content: emptied ? [{ type: 'paragraph' }] : inside }];
    });
  const [title, ...body] = content.content;
  const kept = place(body as Block[]);
  return {
    ...content,
    content: [
      title,
      ...(kept.length > 0 ? kept : [{ type: 'paragraph' }]),
    ] as NoteContent['content'],
  };
}

export interface DuplicateNoteOptions {
  /** The copy's title. */
  title: string;
  create: (body: NoteInput) => Promise<NoteEntity>;
  update: (note: NoteEntity, body: NoteInput) => Promise<unknown>;
}

/**
 * Another note with the kind, text, colour, images and cover of `note`. A note's images are its
 * own, so the copy is made first, then given a copy of each. `complete`: false when some images
 * could not be copied; the copy is then kept without them.
 */
export async function duplicateNote(
  note: NoteEntity,
  { title, create, update }: DuplicateNoteOptions,
): Promise<{ note: NoteEntity; complete: boolean }> {
  const content = withTitle(
    (await callEntityOperationJson(entityTarget(note), NOTE_OPERATIONS.content, NoteContentSchema, {
      method: 'GET',
    })) as NoteContent,
    title,
  );
  const created = await create({
    kind: note.data.kind,
    content: withImages(content, new Map()),
    color: note.data.color ?? undefined,
  });
  const inline = imageIdsOf(content);
  const cover = note.data.cover?.id;
  const ids = [...new Set(cover ? [...inline, cover] : inline)];
  if (ids.length === 0) return { note: created, complete: true };

  const copies = new Map<string, string>();
  const url = entityOperationUrl(entityTarget(created), NOTE_OPERATIONS.images);
  for (const id of ids) {
    try {
      const response = await fetch(noteImageUrl(note, id));
      if (!response.ok) continue;
      copies.set(id, await uploadImage(url, await response.blob()));
    } catch {
      // Left out of the copy, which `complete` says.
    }
  }
  if (copies.size === 0) return { note: created, complete: false };
  const copiedCover = cover ? copies.get(cover) : undefined;
  try {
    await update(created, {
      ...(inline.some((id) => copies.has(id)) && { content: withImages(content, copies) }),
      ...(copiedCover && { cover: copiedCover }),
    });
  } catch {
    return { note: created, complete: false };
  }
  return { note: created, complete: copies.size === ids.length };
}

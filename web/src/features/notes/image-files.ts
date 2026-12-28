import { NOTE_IMAGE_MAX_BYTES, NoteImageSchema } from '@ismou-workspace/notes-contracts';
import { uploadForm } from '@ismou-workspace/web-kit';

/** Kept as they are. */
const PLAIN = ['image/png', 'image/jpeg', 'image/webp'];
/** Drawn to a WebP by the browser first, where it can read them. */
const CONVERTED = ['image/gif', 'image/avif', 'image/heic', 'image/heif'];

/** What a file picker offers. */
export const IMAGE_ACCEPT = [...PLAIN, ...CONVERTED].join(',');

export class ImageRefusal extends Error {
  readonly reason: 'type' | 'size';

  constructor(reason: 'type' | 'size') {
    super(reason);
    this.reason = reason;
  }
}

async function toWebp(file: Blob): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext('2d')?.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('empty'))), 'image/webp'),
  );
}

/** The picture as a note takes it; `ImageRefusal` when it doesn't. */
export async function prepareImage(file: File): Promise<Blob> {
  let picture: Blob = file;
  if (CONVERTED.includes(file.type)) {
    picture = await toWebp(file).catch(() => {
      throw new ImageRefusal('type');
    });
  } else if (!PLAIN.includes(file.type)) throw new ImageRefusal('type');
  if (picture.size > NOTE_IMAGE_MAX_BYTES) throw new ImageRefusal('size');
  return picture;
}

/** Adds the picture to the note at `url` (its `images` operation); answers its id there. */
export async function uploadImage(url: string, picture: Blob): Promise<string> {
  const form = new FormData();
  form.set('file', picture, 'image');
  return (await uploadForm(url, NoteImageSchema, form)).id;
}

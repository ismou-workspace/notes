import {
  EntityPickerDialog,
  entityOperationUrl,
  type PickedEntity,
  readEntity,
  useEntityProviders,
  useUndoable,
} from '@ismou-workspace/app-react';
import {
  DRIVE_ITEM_OPERATIONS,
  DRIVE_ITEM_TYPE_ID,
  DriveItemSchema,
} from '@ismou-workspace/drive-contracts';
import type { Editor } from '@tiptap/core';
import { useMessages } from '../../translations';
import { addImages } from './image-uploads';

/** What a note holds as a picture; the rest of Drive goes in as links. */
const PICTURES: readonly string[] = ['image/png', 'image/jpeg', 'image/webp'];

/** Whether the account has a Drive of its own to pick from. */
export function useHasDrive(): boolean {
  return (
    useEntityProviders()?.some(
      ({ type, provider }) => type === DRIVE_ITEM_TYPE_ID && provider.consented,
    ) ?? false
  );
}

/** Puts the files picked in Drive at the caret: pictures as pictures, the others as links. */
export async function insertFromDrive(
  editor: Editor,
  picked: readonly PickedEntity[],
  failed: (name: string) => void,
) {
  const pictures: File[] = [];
  const links: { text: string; href: string | null }[] = [];
  for (const one of picked) {
    try {
      const { entity } = await readEntity(one, DriveItemSchema);
      const { name, contentType } = entity.data;
      if (contentType && PICTURES.includes(contentType)) {
        const response = await fetch(entityOperationUrl(one, DRIVE_ITEM_OPERATIONS.content));
        if (!response.ok) throw new Error(String(response.status));
        pictures.push(new File([await response.blob()], name, { type: contentType }));
      } else {
        links.push({ text: name, href: entity.url });
      }
    } catch {
      failed(one.title);
    }
  }
  if (editor.isDestroyed || !editor.isEditable) return;
  if (links.length > 0) {
    editor
      .chain()
      .focus()
      .insertContent(
        links.map(({ text, href }) => ({
          type: 'paragraph',
          content: [
            { type: 'text', text, ...(href && { marks: [{ type: 'link', attrs: { href } }] }) },
          ],
        })),
      )
      .run();
  }
  if (pictures.length > 0) addImages(editor, pictures, editor.state.selection.to);
}

export function DriveDialog({ editor, onClose }: { editor: Editor; onClose: () => void }) {
  const t = useMessages();
  const { done } = useUndoable();
  return (
    <EntityPickerDialog
      open
      onClose={onClose}
      title={t.editor.drive.title}
      text={t.editor.drive.text}
      types={[DRIVE_ITEM_TYPE_ID]}
      filter={(entity) => DriveItemSchema.safeParse(entity.data).data?.kind !== 'folder'}
      multiple
      onPick={(picked) =>
        void insertFromDrive(editor, picked, (name) =>
          done({ message: t.editor.images.failed(name) }),
        )
      }
    />
  );
}

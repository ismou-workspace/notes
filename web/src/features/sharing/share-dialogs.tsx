import { EntityShareDialog, entityTarget, useAppSession } from '@ismou-workspace/app-react';
import { useSharedMessages } from '@ismou-workspace/translations/react';
import { Button, Dialog } from '@ismou-workspace/ui';
import { useMessages } from '../../translations';
import { canShare, type NoteEntity, shownTitle } from '../notes/note-entity';
import { useOwnerNames } from '../notes/note-words';
import { useLeave, useLeft } from './use-leave';

/** Who reaches the note, and, for who may, sharing it. */
export function ShareNote({
  note,
  onClose,
  onGone,
}: {
  note: NoteEntity;
  onClose: () => void;
  onGone?: (() => void) | undefined;
}) {
  const t = useMessages();
  const { permissions } = useAppSession();
  const left = useLeft();
  const title = shownTitle(note, t.notes.untitled);
  return (
    <EntityShareDialog
      open
      onClose={onClose}
      title={canShare(note, permissions) ? t.share.title(title) : t.share.seeTitle(title)}
      text={t.share.text}
      targets={[entityTarget(note)]}
      onLeft={() => {
        void left(note);
        onGone?.();
      }}
    />
  );
}

/** Leaving from the menu: it asks, since it can't be undone. */
export function LeaveNote({
  note,
  onClose,
  onGone,
}: {
  note: NoteEntity;
  onClose: () => void;
  onGone?: (() => void) | undefined;
}) {
  const t = useMessages();
  const shared = useSharedMessages();
  const leave = useLeave();
  const ownerName = useOwnerNames([note]);
  return (
    <Dialog
      open
      onClose={onClose}
      title={t.share.leaveTitle(shownTitle(note, t.notes.untitled))}
      actions={
        <>
          <Button onClick={onClose}>{shared.common.cancel}</Button>
          <Button
            variant="danger"
            onClick={async () => {
              onClose();
              if (await leave(note)) onGone?.();
            }}
          >
            {t.menu.leave}
          </Button>
        </>
      }
    >
      <p>{t.share.leaveText(ownerName(note.ownerId))}</p>
    </Dialog>
  );
}

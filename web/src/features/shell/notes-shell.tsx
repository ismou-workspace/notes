import { useAppSession, useUndoable } from '@ismou-workspace/app-react';
import type { Label } from '@ismou-workspace/notes-contracts/api';
import { useSharedMessages } from '@ismou-workspace/translations/react';
import { Button, Dialog } from '@ismou-workspace/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Outlet } from 'react-router';
import { useMessages } from '../../translations';
import { useNotesPage } from '../artemis/use-notes-page';
import { forgetAllCopies } from '../editor/device-copies';
import { LabelDialog } from '../labels/label-dialogs';
import { LabelPicker } from '../labels/label-picker';
import { ColourDialog } from '../notes/color-picker';
import { IMAGE_ACCEPT } from '../notes/image-files';
import type { NoteEntity } from '../notes/note-entity';
import { useNoteActions } from '../notes/use-note-actions';
import { usePreferences } from '../notes/use-preferences';
import { LeaveNote, ShareNote } from '../sharing/share-dialogs';
import { VersionsDialog } from '../versions/versions-dialog';
import { type NotesDialogs, NotesDialogsContext } from './notes-dialogs';

type Opened =
  | { kind: 'colour'; notes: readonly NoteEntity[] }
  | { kind: 'share'; note: NoteEntity; onGone?: (() => void) | undefined }
  | { kind: 'leave'; note: NoteEntity; onGone?: (() => void) | undefined }
  | { kind: 'versions'; note: NoteEntity }
  | { kind: 'labels'; notes: readonly NoteEntity[] }
  | { kind: 'label'; label?: Label | undefined }
  | { kind: 'delete'; notes: readonly NoteEntity[]; onDone?: (() => void) | undefined };

/** Every page inside the dialogs the app opens: one of each, wherever it was asked from. */
export function NotesShell() {
  const t = useMessages();
  const shared = useSharedMessages();
  useNotesPage();
  const actions = useNoteActions();
  const [opened, setOpened] = useState<Opened>();
  const input = useRef<HTMLInputElement>(null);
  const covered = useRef<NoteEntity>(undefined);
  const { account } = useAppSession();
  const { done } = useUndoable();
  const { loaded, offline } = usePreferences();
  // Offline work turned off: nothing of the notes stays on the device.
  useEffect(() => {
    if (loaded && !offline) void forgetAllCopies(account.id);
  }, [loaded, offline, account.id]);
  const online = useRef((open: () => void) => open());
  online.current = (open) => (navigator.onLine ? open() : done({ message: t.notes.offline }));
  const dialogs = useMemo<NotesDialogs>(
    () => ({
      labels: (notes) => setOpened({ kind: 'labels', notes }),
      editLabel: (label) => setOpened({ kind: 'label', label }),
      share: (note, onGone) => online.current(() => setOpened({ kind: 'share', note, onGone })),
      leave: (note, onGone) => setOpened({ kind: 'leave', note, onGone }),
      versions: (note) => online.current(() => setOpened({ kind: 'versions', note })),
      colour: (notes) => setOpened({ kind: 'colour', notes }),
      deleteForever: (notes, onDone) => setOpened({ kind: 'delete', notes, onDone }),
      pickCover: (note) => {
        covered.current = note;
        input.current?.click();
      },
    }),
    [],
  );
  const close = () => setOpened(undefined);

  return (
    <NotesDialogsContext.Provider value={dialogs}>
      <Outlet />
      <input
        ref={input}
        type="file"
        accept={IMAGE_ACCEPT}
        hidden
        data-testid="cover-file"
        onChange={(event) => {
          const [file] = event.target.files ?? [];
          event.target.value = '';
          if (file && covered.current) actions.setCover(covered.current, file);
        }}
      />
      {opened?.kind === 'labels' && <LabelPicker notes={opened.notes} onClose={close} />}
      {opened?.kind === 'label' && <LabelDialog label={opened.label} onClose={close} />}
      {opened?.kind === 'share' && (
        <ShareNote note={opened.note} onClose={close} onGone={opened.onGone} />
      )}
      {opened?.kind === 'leave' && (
        <LeaveNote note={opened.note} onClose={close} onGone={opened.onGone} />
      )}
      {opened?.kind === 'versions' && <VersionsDialog note={opened.note} onClose={close} />}
      {opened?.kind === 'colour' && (
        <ColourDialog
          notes={opened.notes}
          onClose={close}
          onPick={(color) => actions.colour(opened.notes, color)}
        />
      )}
      {opened?.kind === 'delete' && (
        <Dialog
          open
          onClose={close}
          title={
            opened.notes.length === 1
              ? t.confirm.deleteOne
              : t.confirm.deleteMany(opened.notes.length)
          }
          actions={
            <>
              <Button onClick={close}>{shared.common.cancel}</Button>
              <Button
                variant="danger"
                onClick={async () => {
                  close();
                  if (await actions.deleteForever(opened.notes)) opened.onDone?.();
                }}
              >
                {t.confirm.delete}
              </Button>
            </>
          }
        >
          <p>{t.confirm.deleteText}</p>
        </Dialog>
      )}
    </NotesDialogsContext.Provider>
  );
}

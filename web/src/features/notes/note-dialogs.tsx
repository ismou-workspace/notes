import {
  Button,
  CheckboxField,
  ColorDot,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
  Inline,
  Stack,
  Text,
} from '@ismou-workspace/ui';
import { useState } from 'react';
import { useMessages } from '../../translations';
import { memberOf, type NoteEntity, titleOf } from './note-entity';
import { useDeleteNote } from './use-notes';
import { placeOf, useOrganization, useSetPlace } from './use-organization';

interface NoteDialogProps {
  note: NoteEntity;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/** Mounted while open, so it starts from the note's current labels. */
function NoteLabelsForm({ note, onOpenChange }: Omit<NoteDialogProps, 'open'>) {
  const t = useMessages();
  const organization = useOrganization().data;
  const setPlace = useSetPlace();
  const member = memberOf(note);
  const [checked, setChecked] = useState(() => new Set(placeOf(organization, member).labelIds));
  const labels = organization?.labels ?? [];

  function toggle(labelId: string, on: boolean) {
    const next = new Set(checked);
    if (on) next.add(labelId);
    else next.delete(labelId);
    setChecked(next);
  }

  function save() {
    setPlace.mutate(
      { ...member, labelIds: [...checked] },
      { onSuccess: () => onOpenChange(false) },
    );
  }

  return (
    <Stack gap="lg">
      <DialogHeader>
        <DialogTitle>{t.labels.picker.title(titleOf(note, t.notes.untitled))}</DialogTitle>
        <DialogDescription>{t.labels.picker.description}</DialogDescription>
      </DialogHeader>
      {labels.length === 0 ? (
        <Text muted>{t.labels.picker.none}</Text>
      ) : (
        <Stack gap="sm">
          {labels.map((label) => (
            <CheckboxField
              key={label.id}
              id={`note-label-${label.id}`}
              label={
                <Inline gap="sm">
                  <ColorDot color={label.color} />
                  {label.name}
                </Inline>
              }
              checked={checked.has(label.id)}
              onCheckedChange={(state) => toggle(label.id, state === true)}
            />
          ))}
        </Stack>
      )}
      <ErrorAlert title={t.labels.picker.failed} error={setPlace.error} />
      <DialogFooter>
        <DialogClose asChild>
          <Button variant="outline">{t.common.cancel}</Button>
        </DialogClose>
        <Button onClick={save} loading={setPlace.isPending} disabled={labels.length === 0}>
          {t.common.save}
        </Button>
      </DialogFooter>
    </Stack>
  );
}

/** Picks the account's labels of a note. */
export function NoteLabelsDialog({ note, open, onOpenChange }: NoteDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {open && <NoteLabelsForm note={note} onOpenChange={onOpenChange} />}
      </DialogContent>
    </Dialog>
  );
}

/** Deletes a note for good, from the trash. */
export function DeleteNoteDialog({
  note,
  open,
  onOpenChange,
  onDeleted,
}: NoteDialogProps & { onDeleted?: () => void }) {
  const t = useMessages();
  const remove = useDeleteNote();

  function handleOpenChange(next: boolean) {
    remove.reset();
    onOpenChange(next);
  }

  function handleDelete() {
    remove.mutate(note, {
      onSuccess: () => {
        onOpenChange(false);
        onDeleted?.();
      },
    });
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t.trash.deleteTitle(titleOf(note, t.notes.untitled))}</DialogTitle>
          <DialogDescription>{t.trash.deleteDescription}</DialogDescription>
        </DialogHeader>
        <ErrorAlert title={t.trash.deleteFailed} error={remove.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <Button variant="destructive" loading={remove.isPending} onClick={handleDelete}>
            {t.trash.deleteForever}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Deletes every note of the trash the account owns, for good. */
export function EmptyTrashDialog({
  notes,
  open,
  onOpenChange,
}: {
  notes: readonly NoteEntity[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const t = useMessages();
  const remove = useDeleteNote();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  async function handleEmpty() {
    setPending(true);
    setError(null);
    try {
      for (const note of notes) await remove.mutateAsync(note);
      onOpenChange(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure : new Error(String(failure)));
    } finally {
      setPending(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t.trash.emptyTitle}</DialogTitle>
          <DialogDescription>{t.trash.emptyDescription(notes.length)}</DialogDescription>
        </DialogHeader>
        <ErrorAlert title={t.trash.emptyFailed} error={error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <Button variant="destructive" loading={pending} onClick={handleEmpty}>
            {t.trash.empty}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

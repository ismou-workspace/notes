import type { Label } from '@ismou-workspace/notes-contracts/api';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  ErrorAlert,
} from '@ismou-workspace/ui';
import { useMessages } from '../../translations';
import { useDeleteLabel } from '../notes/use-organization';

export interface DeleteLabelDialogProps {
  label: Label;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Called once the label is deleted. */
  onDeleted: () => void;
}

export function DeleteLabelDialog({
  label,
  open,
  onOpenChange,
  onDeleted,
}: DeleteLabelDialogProps) {
  const t = useMessages();
  const remove = useDeleteLabel();

  function handleOpenChange(nextOpen: boolean) {
    remove.reset();
    onOpenChange(nextOpen);
  }

  async function handleDelete() {
    try {
      await remove.mutateAsync(label);
    } catch {
      return; // Shown by the alert below.
    }
    onOpenChange(false);
    onDeleted();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{t.labels.delete.title(label.name)}</DialogTitle>
          <DialogDescription>{t.labels.delete.description}</DialogDescription>
        </DialogHeader>
        <ErrorAlert title={t.labels.delete.failed} error={remove.error} />
        <DialogFooter>
          <DialogClose asChild>
            <Button variant="outline">{t.common.cancel}</Button>
          </DialogClose>
          <Button variant="destructive" loading={remove.isPending} onClick={handleDelete}>
            {t.labels.delete.submit}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
